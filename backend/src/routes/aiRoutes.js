import express from 'express';
import protect from '../middleware/auth.js';
import {
  getAiProvidersController,
  chatWithAI,
  sahayakChatController,
  sahayakVoiceController,
  analyzeCropDoctorController,
  getCropDoctorHistoryController,
  clearAiCacheController,
  getAiCacheStatusController,
} from '../controllers/aiController.js';
import { aiChatLimiter } from '../middleware/rateLimit.js';
import {
  validateAiChat,
  validateSahayakVoice,
  validateCropDoctorAnalyze,
  handleValidationErrors,
} from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router.get('/providers', getAiProvidersController);
router.post('/chat', aiChatLimiter, validateAiChat, handleValidationErrors, chatWithAI);
router.post('/sahayak/chat', aiChatLimiter, validateAiChat, handleValidationErrors, sahayakChatController);
router.post('/sahayak/voice', aiChatLimiter, validateSahayakVoice, handleValidationErrors, sahayakVoiceController);

router.post('/crop-doctor/analyze', aiChatLimiter, validateCropDoctorAnalyze, handleValidationErrors, analyzeCropDoctorController);
router.get('/crop-doctor/history', getCropDoctorHistoryController);

router.post('/cache/clear', clearAiCacheController);
router.get('/cache/status', getAiCacheStatusController);

export default router;