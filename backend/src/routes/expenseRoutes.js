import express from 'express';
import { getAllExpenseTemplates, getExpenseTemplateByCrop, calculateProfitPlan } from '../controllers/expenseController.js';
import { body, validationResult } from 'express-validator';

const router = express.Router();

// Validation for profit calculation
const validateProfitCalculation = [
  body('cropName').notEmpty().withMessage('Crop name is required').trim(),
  body('area').isFloat({ min: 0.01 }).withMessage('Area must be positive'),
  body('yieldPerAcre').isFloat({ min: 0.1 }).withMessage('Yield per acre must be positive'),
  body('pricePerQuintal').isFloat({ min: 1 }).withMessage('Price per quintal must be positive'),
  body('expenses').optional().isArray().withMessage('Expenses must be an array')
];

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = errors.array().map((err) => err.msg).join('; ');
    return res.status(400).json({ success: false, message: messages });
  }
  next();
};

// Public read endpoints
router.get('/', getAllExpenseTemplates);
router.get('/:cropName', getExpenseTemplateByCrop);

// Profit calculation endpoint
router.post('/calculate-profit', validateProfitCalculation, handleValidation, calculateProfitPlan);

export default router;