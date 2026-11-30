import express from 'express';
import mongoose from 'mongoose';
import { generateOTPForEmail, verifyOTPForEmail } from '../services/otpService.js';
import { generateToken } from '../services/authService.js';
import { sendOtpEmail, isEmailConfigured } from '../services/emailService.js';
import Farmer from '../models/Farmer.js';
import '../models/Field.js';
import '../models/Crop.js';
import { otpRequestLimiter, otpVerifyLimiter } from '../middleware/rateLimit.js';
import { validateEmail, validateOtp, handleValidationErrors } from '../middleware/validate.js';

export const createAuthRouter = ({ farmerModel = Farmer, emailSender = sendOtpEmail } = {}) => {
  const authRouter = express.Router();
  // Coalesce concurrent in-flight OTP requests for the same email to prevent duplicate sends/rate-limit spikes
  const inflightOtpRequests = new Map();

  authRouter.post('/request-otp', otpRequestLimiter, validateEmail, handleValidationErrors, async (req, res) => {
    const rawEmail = String(req.body.email || '').trim().toLowerCase();
    const requestStartedAt = Date.now();

    const executeRequest = async () => {
      const otpGenStart = Date.now();
      const { email, otp } = await generateOTPForEmail(rawEmail);
      const otpGenMs = Date.now() - otpGenStart;
      const devOtpEnabled = process.env.NODE_ENV === 'development'
        && process.env.ENABLE_DEV_OTP === 'true';
      const providerConfigured = emailSender !== sendOtpEmail || isEmailConfigured();

      if (!devOtpEnabled && !providerConfigured) {
        return {
          status: 503,
          timing: { otpGenMs, smtpMs: 0 },
          body: {
            success: false,
            code: 'EMAIL_NOT_CONFIGURED',
            message: 'Email provider is not configured; OTP delivery is unavailable',
          },
        };
      }
      if (devOtpEnabled) {
        return {
          status: 200,
          timing: { otpGenMs, smtpMs: 0 },
          body: {
            success: true,
            message: 'Development OTP generated',
            devOtp: otp,
            cooldownSeconds: 30,
            expiresInSeconds: 300,
          },
        };
      }

      // Production: send OTP via Email and return response immediately after submission
      const smtpStart = Date.now();
      const emailResult = await emailSender(email, otp);
      const smtpMs = emailResult.durationMs ?? (Date.now() - smtpStart);

      if (!emailResult.success) {
        console.error('[Auth] Email send failed:', emailResult.code || 'ERROR', emailResult.error);
        if (emailResult.isTimeout) {
          return {
            status: 504,
            timing: { otpGenMs, smtpMs },
            body: {
              success: false,
              code: 'EMAIL_TIMEOUT',
              otpPending: true,
              retryAfterSeconds: 30,
              message: 'ईमेल भेजने में समय लग रहा है। यदि कुछ देर में OTP प्राप्त हो जाए तो सीधे सत्यापन पेज पर दर्ज करें, या 30 सेकंड बाद पुनः प्रयास करें।',
            },
          };
        }
        return {
          status: emailResult.isAuthError ? 503 : 502,
          timing: { otpGenMs, smtpMs },
          body: {
            success: false,
            code: emailResult.code || 'EMAIL_SEND_FAILED',
            message: 'Failed to send OTP via Email. Please try again later.',
          },
        };
      }

      return {
        status: 200,
        timing: { otpGenMs, smtpMs },
        body: {
          success: true,
          message: 'OTP sent',
          cooldownSeconds: 30,
          expiresInSeconds: 300,
        },
      };
    };

    try {
      let pending = inflightOtpRequests.get(rawEmail);
      const coalesced = Boolean(pending);
      if (!pending) {
        pending = executeRequest().finally(() => {
          inflightOtpRequests.delete(rawEmail);
        });
        inflightOtpRequests.set(rawEmail, pending);
      }

      const result = await pending;
      const totalMs = Date.now() - requestStartedAt;
      console.info('[Auth OTP] request-otp processed', {
        status: result.status,
        code: result.body?.code || 'OK',
        coalesced,
        otpGenMs: result.timing?.otpGenMs ?? 0,
        smtpMs: result.timing?.smtpMs ?? 0,
        totalMs,
      });

      if (result.body?.retryAfterSeconds) {
        res.set('Retry-After', String(result.body.retryAfterSeconds));
      }
      return res.status(result.status).json(result.body);
    } catch (error) {
      const totalMs = Date.now() - requestStartedAt;
      const isRateOrCooldown = error.code === 'OTP_COOLDOWN'
        || error.code === 'OTP_RATE_LIMIT'
        || error.message.includes('cooldown')
        || error.message.includes('Too many');
      const status = isRateOrCooldown ? 429 : 400;
      console.warn('[Auth OTP] request-otp rejected', {
        status,
        code: error.code || 'OTP_ERROR',
        totalMs,
      });
      if (error.retryAfterSeconds) {
        res.set('Retry-After', String(error.retryAfterSeconds));
      }
      return res.status(status).json({
        success: false,
        message: error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
        ...(error.otpPending ? { otpPending: true } : {}),
      });
    }
  });

  authRouter.post('/verify-otp', otpVerifyLimiter, validateEmail, validateOtp, handleValidationErrors, async (req, res) => {
    try {
      const email = await verifyOTPForEmail(req.body.email, req.body.otp);
      let farmer = await farmerModel.findOne({ email });
      if (!farmer) {
        farmer = await farmerModel.create({
          email,
          emailVerified: true,
          onboardingStep: 2,
          profileCompleted: false,
        });
      } else if (!farmer.emailVerified && typeof farmer.save === 'function') {
        farmer.emailVerified = true;
        await farmer.save();
      }

      // Check if farmer already has onboarding data. Skip the counts when there is
      // no live DB connection (e.g. unit tests injecting a mock farmerModel).
      let fieldCount = 0;
      let cropCount = 0;
      if (mongoose.connection.readyState === 1) {
        [fieldCount, cropCount] = await Promise.all([
          mongoose.model('Field').countDocuments({ farmerId: farmer._id }),
          mongoose.model('Crop').countDocuments({ farmerId: farmer._id }),
        ]);
      }

      const hasExistingData = Boolean(farmer.profileCompleted || fieldCount > 0 || cropCount > 0);
      const isNewUser = !hasExistingData;

      return res.json({
        success: true,
        isNewUser,
        emailVerified: true,
        token: generateToken(farmer._id.toString()),
        farmerId: farmer._id.toString(),
        profile: {
          name: farmer.name,
          email: farmer.email,
          emailVerified: farmer.emailVerified ?? true,
          mobile: farmer.mobile,
          state: farmer.state,
          district: farmer.district,
          village: farmer.village,
          location: farmer.location,
          crops: farmer.crops,
          landArea: farmer.landArea,
          landUnit: farmer.landUnit || 'acre',
          numberOfFields: farmer.numberOfFields,
          hasCurrentCrop: farmer.hasCurrentCrop ?? null,
          currentCrop: farmer.currentCrop,
          currentCropVariety: farmer.currentCropVariety,
          onboardingStep: farmer.onboardingStep ?? (farmer.profileCompleted ? 9 : 2),
          profileCompleted: Boolean(farmer.profileCompleted),
        },
        fieldCount,
        cropCount,
        hasExistingData,
      });
    } catch (error) {
      return res.status(401).json({ success: false, message: error.message });
    }
  });

  return authRouter;
};

export default createAuthRouter();
