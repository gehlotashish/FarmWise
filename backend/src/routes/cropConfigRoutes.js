import express from 'express';
import protect from '../middleware/auth.js';
import {
  getAllCropConfigs,
  getCropConfigByName,
  createCropConfig,
  updateCropConfig,
  deleteCropConfig
} from '../controllers/cropConfigController.js';

const router = express.Router();

// Public read endpoints
router.get('/', getAllCropConfigs);
router.get('/:cropName', getCropConfigByName);

// Protected write endpoints
router.post('/', protect, createCropConfig);
router.put('/:cropName', protect, updateCropConfig);
router.delete('/:cropName', protect, deleteCropConfig);

export default router;