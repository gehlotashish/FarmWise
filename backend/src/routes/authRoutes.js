import express from 'express';
import mongoose from 'mongoose';
import {
  generateOTPForEmail,
  verifyOTPForEmail,
  generateOTPForMobile,
  verifyOTPForMobile,
  normalizeMobile,
} from '../services/otpService.js';
import { generateToken } from '../services/authService.js';
import { sendOtpEmail, isEmailConfigured } from '../services/emailService.js';
import { sendOtpSms, isSmsConfigured } from '../services/smsService.js';
import Farmer from '../models/Farmer.js';
import Field from '../models/Field.js';
import Crop from '../models/Crop.js';
import Settings from '../models/Settings.js';
import CompletedTask from '../models/CompletedTask.js';
import {
  DEMO_FARMER_EMAIL,
  ensureDemoFarmerData,
  resetDemoFarmerData,
} from '../services/demoAccountService.js';
import { otpRequestLimiter, otpVerifyLimiter } from '../middleware/rateLimit.js';
import { protect } from '../middleware/auth.js';
import { validateEmail, validateMobile, validateOtp, handleValidationErrors } from '../middleware/validate.js';

export const createAuthRouter = ({
  farmerModel = Farmer,
  fieldModel = Field,
  cropModel = Crop,
  settingsModel = Settings,
  completedTaskModel = CompletedTask,
  emailSender = sendOtpEmail,
  smsSender = sendOtpSms,
} = {}) => {
  const authRouter = express.Router();
  // Coalesce concurrent in-flight OTP requests per channel+target to prevent duplicate sends/rate-limit spikes
  const inflightOtpRequests = new Map();

  const sendOtpErrorResponse = (res, error, requestStartedAt, logLabel) => {
    const totalMs = Date.now() - requestStartedAt;
    const isRateOrCooldown = error.code === 'OTP_COOLDOWN'
      || error.code === 'OTP_RATE_LIMIT'
      || error.message.includes('cooldown')
      || error.message.includes('Too many');
    const status = isRateOrCooldown ? 429 : 400;
    console.warn(`[Auth OTP] ${logLabel} rejected`, {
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
  };

  const buildVerifyAuthResponse = async (farmer, extraFields = {}) => {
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

    return {
      success: true,
      isNewUser,
      ...extraFields,
      token: generateToken(farmer._id.toString()),
      farmerId: farmer._id.toString(),
      profile: {
        name: farmer.name,
        email: farmer.email,
        emailVerified: Boolean(farmer.emailVerified),
        mobile: farmer.mobile,
        mobileVerified: Boolean(farmer.mobileVerified),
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
    };
  };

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

  const isDatabaseError = (error) => (
    error?.name === 'MongooseError'
    || error?.name?.startsWith('Mongo')
    || error?.message?.includes('buffering timed out')
  );

  authRouter.post('/verify-otp', otpVerifyLimiter, validateEmail, validateOtp, handleValidationErrors, async (req, res, next) => {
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

      const payload = await buildVerifyAuthResponse(farmer, { emailVerified: true });
      return res.json(payload);
    } catch (error) {
      if (isDatabaseError(error)) return next(error);
      return res.status(401).json({ success: false, message: error.message });
    }
  });

  authRouter.post('/request-mobile-otp', otpRequestLimiter, validateMobile, handleValidationErrors, async (req, res) => {
    const requestStartedAt = Date.now();
    let normalized;
    try {
      normalized = normalizeMobile(req.body.mobile);
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }

    const inflightKey = `sms:${normalized.e164}`;
    const executeMobileRequest = async () => {
      const otpGenStart = Date.now();
      const { e164, otp } = await generateOTPForMobile(normalized.e164);
      const otpGenMs = Date.now() - otpGenStart;
      const devOtpEnabled = process.env.NODE_ENV === 'development'
        && process.env.ENABLE_DEV_OTP === 'true';
      const providerConfigured = smsSender !== sendOtpSms || isSmsConfigured();

      if (!devOtpEnabled && !providerConfigured) {
        return {
          status: 503,
          timing: { otpGenMs, smsMs: 0 },
          body: {
            success: false,
            code: 'SMS_NOT_CONFIGURED',
            message: 'SMS gateway is not configured; mobile OTP delivery is currently unavailable.',
          },
        };
      }

      if (devOtpEnabled) {
        return {
          status: 200,
          timing: { otpGenMs, smsMs: 0 },
          body: {
            success: true,
            message: 'Development mobile OTP generated',
            mobile: e164,
            devOtp: otp,
            cooldownSeconds: 60,
            expiresInSeconds: 300,
          },
        };
      }

      const smsStart = Date.now();
      const smsResult = await smsSender(e164, otp);
      const smsMs = smsResult.durationMs ?? (Date.now() - smsStart);

      if (!smsResult.success) {
        const status = smsResult.isTimeout
          ? 504
          : smsResult.isRateLimit
            ? 429
            : smsResult.isAuthError || smsResult.code === 'SMS_GATEWAY_UNAVAILABLE' || smsResult.code === 'SMS_DISABLED' || smsResult.code === 'SMS_NOT_CONFIGURED'
              ? 503
              : 502;
        return {
          status,
          timing: { otpGenMs, smsMs },
          body: {
            success: false,
            code: smsResult.code || 'SMS_GATEWAY_ERROR',
            retryAfterSeconds: 60,
            message: smsResult.isTimeout
              ? 'SMS गेटवे (Android फ़ोन) से जवाब मिलने में अधिक समय लगा। कृपया नेटवर्क जांचकर 60 सेकंड बाद पुनः प्रयास करें।'
              : smsResult.code === 'SMS_GATEWAY_UNAVAILABLE'
                ? 'SMS गेटवे फ़ोन अभी ऑफ़लाइन या अनुपलब्ध है। कृपया थोड़ी देर बाद पुनः प्रयास करें।'
                : 'मोबाइल पर OTP SMS भेजने में समस्या आई। कृपया पुनः प्रयास करें।',
          },
        };
      }

      return {
        status: 200,
        timing: { otpGenMs, smsMs },
        body: {
          success: true,
          message: 'OTP sent to mobile',
          mobile: e164,
          cooldownSeconds: 60,
          expiresInSeconds: 300,
        },
      };
    };

    try {
      let pending = inflightOtpRequests.get(inflightKey);
      const coalesced = Boolean(pending);
      if (!pending) {
        pending = executeMobileRequest().finally(() => {
          inflightOtpRequests.delete(inflightKey);
        });
        inflightOtpRequests.set(inflightKey, pending);
      }

      const result = await pending;
      const totalMs = Date.now() - requestStartedAt;
      console.info('[Auth OTP] request-mobile-otp processed', {
        status: result.status,
        code: result.body?.code || 'OK',
        coalesced,
        otpGenMs: result.timing?.otpGenMs ?? 0,
        smsMs: result.timing?.smsMs ?? 0,
        totalMs,
      });

      if (result.body?.retryAfterSeconds) {
        res.set('Retry-After', String(result.body.retryAfterSeconds));
      }
      return res.status(result.status).json(result.body);
    } catch (error) {
      return sendOtpErrorResponse(res, error, requestStartedAt, 'request-mobile-otp');
    }
  });

  authRouter.post('/verify-mobile-otp', otpVerifyLimiter, validateMobile, validateOtp, handleValidationErrors, async (req, res, next) => {
    try {
      const { tenDigit, e164 } = await verifyOTPForMobile(req.body.mobile, req.body.otp);
      let farmer = await farmerModel.findOne({ mobile: { $in: [tenDigit, e164] } });
      if (!farmer) {
        farmer = await farmerModel.create({
          mobile: tenDigit,
          mobileVerified: true,
          onboardingStep: 2,
          profileCompleted: false,
        });
      } else if (!farmer.mobileVerified && typeof farmer.save === 'function') {
        farmer.mobileVerified = true;
        if (farmer.mobile !== tenDigit) {
          farmer.mobile = tenDigit;
        }
        await farmer.save();
      }

      const payload = await buildVerifyAuthResponse(farmer, { mobileVerified: true });
      return res.json(payload);
    } catch (error) {
      if (isDatabaseError(error)) return next(error);
      return res.status(401).json({ success: false, message: error.message });
    }
  });

  // Refresh an active authenticated session and return a fresh long-lived JWT
  authRouter.post('/refresh', protect, async (req, res, next) => {
    try {
      const farmer = await farmerModel.findById(req.user.id);
      if (!farmer) {
        return res.status(401).json({ success: false, message: 'Farmer account not found' });
      }
      const payload = await buildVerifyAuthResponse(farmer);
      return res.json(payload);
    } catch (error) {
      if (isDatabaseError(error)) return next(error);
      return next(error);
    }
  });

  // One-click demo login for recruiters / visitors (no OTP required)
  authRouter.post('/demo-login', async (req, res, next) => {
    if (process.env.DISABLE_DEMO_LOGIN === 'true') {
      return res.status(403).json({ success: false, message: 'Demo login is currently disabled' });
    }
    try {
      const farmer = await ensureDemoFarmerData({
        farmerModel,
        fieldModel,
        cropModel,
        settingsModel,
      });
      const payload = await buildVerifyAuthResponse(farmer, {
        isDemo: true,
        emailVerified: true,
      });
      return res.json(payload);
    } catch (error) {
      if (isDatabaseError(error)) return next(error);
      return next(error);
    }
  });

  // Reset demo account strictly back to pristine defaults (demo account only)
  authRouter.post('/demo-reset', protect, async (req, res, next) => {
    try {
      const currentFarmer = await farmerModel.findById(req.user.id);
      if (!currentFarmer || String(currentFarmer.email || '').toLowerCase() !== DEMO_FARMER_EMAIL) {
        return res.status(403).json({
          success: false,
          message: 'Only the demo account can be reset',
        });
      }
      const farmer = await resetDemoFarmerData({
        farmerModel,
        fieldModel,
        cropModel,
        settingsModel,
        completedTaskModel,
      });
      const payload = await buildVerifyAuthResponse(farmer, {
        isDemo: true,
        emailVerified: true,
      });
      return res.json(payload);
    } catch (error) {
      if (isDatabaseError(error)) return next(error);
      return next(error);
    }
  });

  return authRouter;
};

export default createAuthRouter();
