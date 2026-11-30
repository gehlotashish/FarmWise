import express from 'express';
import { getCropRecommendations, getCropRotationInfo, getSoilSuitability } from '../controllers/cropRecommendationController.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

// Validation for crop recommendations
const validateRecommendationsQuery = [
  validate.query('currentCrop').notEmpty().withMessage('Current crop is required').trim(),
  validate.query('location').optional().trim(),
  validate.query('soilType').optional().trim(),
  validate.query('area').optional().isFloat({ min: 0.01 }).withMessage('Area must be positive'),
  validate.query('irrigationAvailable').optional().isBoolean().withMessage('Irrigation available must be boolean')
];

// Public endpoints
router.get('/', validateRecommendationsQuery, validate.handleValidationErrors, getCropRecommendations);
router.get('/rotation/:cropName', getCropRotationInfo);
router.get('/soil-suitability', [
  validate.query('soilType').notEmpty().withMessage('Soil type is required').trim()
], validate.handleValidationErrors, getSoilSuitability);

export default router;