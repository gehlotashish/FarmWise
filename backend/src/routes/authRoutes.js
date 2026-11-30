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

export const createAuthRouter = ({ farmerModel = Farmer } = {}) => {
  const authRouter = express.Router();

  authRouter.post('/request-otp', otpRequestLimiter, validateEmail, handleValidationErrors, async (req, res) => {
    try {
      const { email, otp } = await generateOTPForEmail(req.body.email);
      const devOtpEnabled = process.env.NODE_ENV === 'development'
        && process.env.ENABLE_DEV_OTP === 'true';
      const providerConfigured = isEmailConfigured();

      if (!devOtpEnabled && !providerConfigured) {
        return res.status(503).json({
          success: false,
          message: 'Email provider is not configured; OTP delivery is unavailable',
        });
      }
      if (devOtpEnabled) {
        return res.json({ success: true, message: 'Development OTP generated', devOtp: otp });
      }

      // Production: send OTP via Email
      const emailResult = await sendOtpEmail(email, otp);
      if (!emailResult.success) {
        console.error('[Auth] Email send failed:', emailResult.error);
        return res.status(502).json({
          success: false,
          message: 'Failed to send OTP via Email. Please try again later.',
        });
      }

      return res.json({ success: true, message: 'OTP sent' });
    } catch (error) {
      const status = error.message.includes('cooldown') || error.message.includes('Too many') ? 429 : 400;
      return res.status(status).json({ success: false, message: error.message });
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
