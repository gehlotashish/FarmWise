import express from 'express';
import {
  getSettings,
  updateNotifications,
  updateLanguage,
  updatePreferences,
  deleteAccount,
} from '../controllers/settingsController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// All settings routes require authentication
router.use(protect);

router.get('/', getSettings);
router.put('/notifications', updateNotifications);
router.put('/language', updateLanguage);
router.put('/preferences', updatePreferences);
router.delete('/account', deleteAccount);

export default router;