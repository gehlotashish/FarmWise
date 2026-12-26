import express from 'express';
import { fetchServerWeather } from '../services/weatherProxyService.js';

const router = express.Router();

router.get('/', async (req, res) => {
  const location = String(req.query.location || '').trim();
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 5, 1), 7);

  if (!location) {
    return res.status(400).json({
      success: false,
      message: 'Location query parameter is required',
    });
  }

  try {
    const data = await fetchServerWeather(location, days);
    return res.json({
      success: true,
      ...data,
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      message: error?.message || 'Unable to fetch weather data',
    });
  }
});

export default router;
