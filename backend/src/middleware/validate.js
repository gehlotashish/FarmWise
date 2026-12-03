import { body, param, query, validationResult } from 'express-validator';

/**
 * Middleware that converts express-validator results into the app's standard
 * JSON error response ({ success: false, message }). Returns 400 on failure.
 */
export const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = errors.array().map((err) => err.msg).join('; ');
    return res.status(400).json({ success: false, message: messages });
  }
  next();
};

// Export query for use in route validation, plus the validation handler
export const validate = { query, handleValidationErrors };

/**
 * Validation chain: email address (OTP request/verify).
 * Accepts valid email addresses, e.g. "farmer@example.com".
 */
export const validateEmail = [
  body('email')
    .notEmpty().withMessage('Email is required')
    .trim()
    .isEmail().withMessage('Please enter a valid email address')
    .normalizeEmail(),
];

/**
 * Validation chain: Indian mobile number with optional +91 prefix.
 */
export const validateMobile = [
  body('mobile')
    .notEmpty().withMessage('Mobile number is required')
    .trim()
    .customSanitizer((value) => String(value || '').replace(/[\s()-]/g, ''))
    .matches(/^(\+?91|0)?[6-9]\d{9}$/)
    .withMessage('Please enter a valid 10-digit Indian mobile number (+91)'),
];

/**
 * Validation chain: OTP code (6 digits).
 */
export const validateOtp = [
  body('otp')
    .notEmpty().withMessage('OTP is required')
    .trim()
    .isLength({ min: 6, max: 6 }).withMessage('OTP must be 6 digits')
    .isNumeric().withMessage('OTP must contain only digits'),
];

/**
 * Validation chain: Farmer profile fields.
 */
export const validateFarmerProfile = [
  body('name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  body('mobile').optional({ values: 'falsy' }).trim().matches(/^[6-9]\d{9}$/).withMessage('Please enter a valid 10-digit Indian mobile number'),
  body('state').optional().trim().isLength({ min: 2, max: 100 }).withMessage('State must be 2-100 characters'),
  body('district').optional().trim().isLength({ min: 2, max: 100 }).withMessage('District must be 2-100 characters'),
  body('village').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Village must be 2-100 characters'),
  body('location').optional({ values: 'falsy' }).trim().isLength({ max: 200 }).withMessage('Location must be at most 200 characters'),
  body('landArea').optional().isNumeric().toFloat().isFloat({ min: 0 }).withMessage('Land area must be a non-negative number'),
  body('landUnit').optional().isIn(['acre', 'bigha', 'hectare']).withMessage('Invalid land unit'),
  body('numberOfFields').optional().isInt({ min: 0 }).withMessage('Number of fields must be a non-negative integer'),
  body('hasCurrentCrop').optional({ nullable: true }).isBoolean().withMessage('hasCurrentCrop must be boolean'),
  body('currentCrop').optional({ values: 'falsy' }).trim().isLength({ min: 1, max: 100 }).withMessage('Current crop must be 1-100 characters'),
  body('currentCropVariety').optional({ values: 'falsy' }).trim().isLength({ max: 100 }).withMessage('Crop variety must be at most 100 characters'),
  body('onboardingStep').optional().isInt({ min: 1, max: 9 }).withMessage('Onboarding step must be between 1 and 9'),
  body('profileCompleted').optional().isBoolean().withMessage('profileCompleted must be boolean'),
  body('crops').optional().isArray().withMessage('Crops must be an array').custom((value) => {
  return value.every((item) => typeof item === 'string');
}).withMessage('Each crop must be a string'),
];

/**
 * Validation chain: Field create/update body.
 */
export const validateFieldBody = [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Field name is required'),
  body('area').isNumeric().toFloat().isFloat({ min: 0.01 }).withMessage('Area must be a positive number'),
  body('location').optional().trim().isLength({ max: 200 }).withMessage('Location too long'),
  body('soilType').optional().trim().isLength({ max: 100 }).withMessage('Soil type too long'),
  body('irrigationSource').optional().trim().isLength({ max: 100 }).withMessage('Irrigation source too long'),
];

/**
 * Validation chain: Field update body (partial — all fields optional).
 */
export const validateFieldUpdate = [
  body('name').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Field name is required'),
  body('area').optional().isNumeric().toFloat().isFloat({ min: 0.01 }).withMessage('Area must be a positive number'),
  body('location').optional().trim().isLength({ max: 200 }).withMessage('Location too long'),
  body('soilType').optional().trim().isLength({ max: 100 }).withMessage('Soil type too long'),
  body('irrigationSource').optional().trim().isLength({ max: 100 }).withMessage('Irrigation source too long'),
];

/**
 * Validation chain: Crop in create body.
 */
export const validateCropBody = [
  body('fieldId').isMongoId().withMessage('Valid field ID is required'),
  body('crop').trim().isLength({ min: 1, max: 100 }).withMessage('Crop name is required'),
  body('area').isNumeric().toFloat().isFloat({ min: 0.01 }).withMessage('Area must be a positive number'),
  body('sowingDate').isISO8601().toDate().withMessage('Valid sowing date is required'),
  body('status').optional().isIn(['active', 'completed']).withMessage('Status must be active or completed'),
];

/**
 * Validation chain: Crop update body (partial — all fields optional).
 */
export const validateCropUpdate = [
  body('fieldId').optional().isMongoId().withMessage('Valid field ID is required'),
  body('crop').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Crop name is required'),
  body('area').optional().isNumeric().toFloat().isFloat({ min: 0.01 }).withMessage('Area must be a positive number'),
  body('sowingDate').optional().isISO8601().toDate().withMessage('Valid sowing date is required'),
  body('status').optional().isIn(['active', 'completed']).withMessage('Status must be active or completed'),
];

/**
 * Validation chain: MongoDB ObjectId path parameter.
 */
export const validateObjectId = (paramName = 'id') => [
  param(paramName).isMongoId().withMessage('Invalid ID'),
];

/**
 * Validation chain: Completed agricultural task body.
 */
export const validateCompletedTaskBody = [
  body('cropId').isMongoId().withMessage('Valid crop ID is required'),
  body('fieldId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid field ID'),
  body('taskId').notEmpty().withMessage('Task ID is required').trim().isLength({ min: 1, max: 120 }).withMessage('Task ID must be 1-120 characters'),
  body('taskTitle').optional().isString().trim().isLength({ max: 200 }).withMessage('Task title too long'),
  body('taskType').optional().isString().trim().isLength({ max: 50 }).withMessage('Task type too long'),
];

/**
 * Validation chain: Completed agricultural task route parameters.
 */
export const validateCompletedTaskParams = [
  param('cropId').isMongoId().withMessage('Invalid crop ID'),
  param('taskId').notEmpty().withMessage('Task ID is required').trim().isLength({ min: 1, max: 120 }).withMessage('Task ID must be 1-120 characters'),
];

/**
 * Generic validation for AI chat message body.
 */
export const validateAiChat = [
  body('message').notEmpty().withMessage('Message is required').trim().isLength({ min: 1, max: 2000 }).withMessage('Message must be between 1 and 2000 characters'),
  body('history').optional().isArray({ max: 20 }).withMessage('History must be an array'),
  body('language').optional().isString().trim().isLength({ min: 2, max: 20 }).withMessage('Invalid language'),
  body('provider').optional({ values: 'falsy' }).isIn(['auto', 'gemini', 'nvidia']).withMessage('Invalid AI provider'),
];

/**
 * Validation chain for AI Sahayak Voice assistant body.
 */
export const validateSahayakVoice = [
  body().custom((value) => {
    const text = (value?.transcript || value?.message || '').toString().trim();
    if (!text) {
      throw new Error('Transcript or message is required');
    }
    if (text.length > 2000) {
      throw new Error('Voice transcript must be at most 2000 characters');
    }
    return true;
  }),
  body('history').optional().isArray({ max: 20 }).withMessage('History must be an array'),
  body('language').optional().isString().trim().isLength({ min: 2, max: 20 }).withMessage('Invalid language'),
  body('provider').optional({ values: 'falsy' }).isIn(['auto', 'gemini', 'nvidia']).withMessage('Invalid AI provider'),
];

/**
 * Validation chain for AI Crop Doctor image analysis.
 */
export const validateCropDoctorAnalyze = [
  body('cropName').notEmpty().withMessage('Crop name is required').trim().isLength({ min: 1, max: 100 }).withMessage('Crop name must be 1-100 characters'),
  body('imageDataUrl').notEmpty().withMessage('Crop image is required').isString().withMessage('Image must be a valid base64 data URL'),
  body('cropId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid crop ID'),
  body('fieldId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid field ID'),
  body('symptomsNote').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }).withMessage('Symptoms note must be at most 1000 characters'),
  body('provider').optional({ values: 'falsy' }).isIn(['auto', 'gemini', 'nvidia']).withMessage('Invalid AI provider'),
];

export default {
  handleValidationErrors,
  validateEmail,
  validateOtp,
  validateFarmerProfile,
  validateFieldBody,
  validateCropBody,
  validateCompletedTaskBody,
  validateCompletedTaskParams,
  validateObjectId,
  validateAiChat,
  validateSahayakVoice,
  validateCropDoctorAnalyze,
};
