import express from 'express';
import protect from '../middleware/auth.js';
import {
  getCompletedTasks,
  markTaskCompleted,
  markTaskIncomplete,
} from '../controllers/completedTaskController.js';
import {
  validateCompletedTaskBody,
  validateCompletedTaskParams,
  handleValidationErrors,
} from '../middleware/validate.js';

const router = express.Router();

router.use(protect);
router.get('/', getCompletedTasks);
router.post('/', validateCompletedTaskBody, handleValidationErrors, markTaskCompleted);
router.delete('/:cropId/:taskId', validateCompletedTaskParams, handleValidationErrors, markTaskIncomplete);

export default router;
