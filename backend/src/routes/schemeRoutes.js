import express from 'express';
import { body } from 'express-validator';
import protect from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { getSchemes, createScheme } from '../controllers/schemeController.js';

const router = express.Router();

const validateSchemeBody = [
  body('slug').trim().notEmpty().withMessage('Slug is required').isLength({ max: 100 }),
  body('badge').trim().notEmpty().withMessage('Badge is required').isLength({ max: 60 }),
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 200 }),
  body('description').trim().notEmpty().withMessage('Description is required').isLength({ max: 1000 }),
  body('eligibility').trim().notEmpty().withMessage('Eligibility is required').isLength({ max: 200 }),
  body('link').trim().isURL({ protocols: ['http', 'https'], require_protocol: true }).withMessage('Valid URL is required'),
  body('category').optional().isIn(['income', 'insurance', 'credit', 'soil', 'irrigation', 'market', 'other']),
];

router.get('/', getSchemes);
router.post('/', protect, validateSchemeBody, handleValidationErrors, createScheme);

export default router;
