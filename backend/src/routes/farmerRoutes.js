import express from 'express';
import protect from '../middleware/auth.js';
import { createFarmer, getFarmerById, updateFarmer } from '../controllers/farmerController.js';
import { validateFarmerProfile, handleValidationErrors, validateObjectId } from '../middleware/validate.js';

const router = express.Router();
router.use(protect);
router.post('/profile', validateFarmerProfile, handleValidationErrors, createFarmer);
router.get('/profile/:id', validateObjectId('id'), handleValidationErrors, getFarmerById);
router.put('/profile/:id', validateObjectId('id'), validateFarmerProfile, handleValidationErrors, updateFarmer);

export default router;
