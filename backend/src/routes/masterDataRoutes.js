import express from 'express';
import protect from '../middleware/auth.js';
import {
  getStates,
  getDistricts,
  getCrops,
  getCropSeasons,
  getCropIcons,
  getAllMasterData,
  updateMasterData
} from '../controllers/masterDataController.js';

const router = express.Router();

// Public read endpoints
router.get('/states', getStates);
router.get('/districts', getDistricts);
router.get('/crops', getCrops);
router.get('/crop-seasons', getCropSeasons);
router.get('/crop-icons', getCropIcons);
router.get('/', getAllMasterData);

// Protected write endpoint
router.put('/:type', protect, updateMasterData);

export default router;