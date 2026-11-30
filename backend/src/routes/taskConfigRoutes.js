import express from 'express';
import protect from '../middleware/auth.js';
import {
  getAllTaskConfigs,
  getTaskConfigByName,
  createTaskConfig,
  updateTaskConfig,
  deleteTaskConfig
} from '../controllers/taskConfigController.js';

const router = express.Router();

// Public read endpoints
router.get('/', getAllTaskConfigs);
router.get('/:cropName', getTaskConfigByName);

// Protected write endpoints
router.post('/', protect, createTaskConfig);
router.put('/:cropName', protect, updateTaskConfig);
router.delete('/:cropName', protect, deleteTaskConfig);

export default router;