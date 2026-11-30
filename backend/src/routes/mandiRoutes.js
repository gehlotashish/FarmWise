import express from 'express';
import protect from '../middleware/auth.js';
import {
  getMandiPrices,
  getMandiStates,
  getMandiCommodities,
  refreshMandiCache,
  getMandiCacheStatus,
} from '../controllers/mandiController.js';
import { mandiLimiter } from '../middleware/rateLimit.js';

const router = express.Router();

router.get('/prices', mandiLimiter, getMandiPrices);
router.get('/states', getMandiStates);
router.get('/commodities', getMandiCommodities);
router.post('/cache/refresh', protect, refreshMandiCache);
router.get('/cache/status', protect, getMandiCacheStatus);

export default router;
