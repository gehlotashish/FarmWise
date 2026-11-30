import express from 'express';
import { getFarmingAdvice, getImportantAlert } from '../controllers/farmingAdviceController.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

// Validation for farming advice query params
const validateFarmingAdviceQuery = [
  validate.query('crop').notEmpty().withMessage('Crop is required').trim(),
  validate.query('cropAge').notEmpty().withMessage('Crop age is required').isInt({ min: 0 }).withMessage('Crop age must be a non-negative integer'),
  validate.query('temperature').optional().isFloat().withMessage('Temperature must be a number'),
  validate.query('rainChance').optional().isFloat({ min: 0, max: 100 }).withMessage('Rain chance must be 0-100'),
  validate.query('windSpeed').optional().isFloat({ min: 0 }).withMessage('Wind speed must be a positive number'),
  validate.query('humidity').optional().isFloat({ min: 0, max: 100 }).withMessage('Humidity must be 0-100'),
];

// Public endpoints
router.get('/advice', validateFarmingAdviceQuery, validate.handleValidationErrors, getFarmingAdvice);
router.get('/alert', validateFarmingAdviceQuery, validate.handleValidationErrors, getImportantAlert);

export default router;