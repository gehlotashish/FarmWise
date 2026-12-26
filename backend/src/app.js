import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from './config/db.js';
import { generalLimiter } from './middleware/rateLimit.js';
import authRoutes from './routes/authRoutes.js';
import farmerRoutes from './routes/farmerRoutes.js';
import fieldRoutes from './routes/fieldRoutes.js';
import cropRoutes from './routes/cropRoutes.js';
import mandiRoutes from './routes/mandiRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import cropConfigRoutes from './routes/cropConfigRoutes.js';
import taskConfigRoutes from './routes/taskConfigRoutes.js';
import farmingAdviceRoutes from './routes/farmingAdviceRoutes.js';
import masterDataRoutes from './routes/masterDataRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import cropRecommendationRoutes from './routes/cropRecommendationRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import completedTaskRoutes from './routes/completedTaskRoutes.js';
import schemeRoutes from './routes/schemeRoutes.js';
import weatherRoutes from './routes/weatherRoutes.js';

dotenv.config();

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api/ai/crop-doctor', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '1mb' }));
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      if (allowedOrigins.includes(normalizedOrigin)) return callback(null, true);
      if (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(normalizedOrigin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.get('/api/health', async (req, res) => {
  try {
    await connectDB();
    return res.json({
      success: true,
      message: 'FarmWise API is running',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    });
  } catch (error) {
    console.error('[Health] Database check failed:', error?.message || error);
    return res.status(503).json({
      success: false,
      message: 'FarmWise API is running, but database connection failed',
      database: 'disconnected',
    });
  }
});

app.use(generalLimiter);
app.use('/api/weather', weatherRoutes);

// Ensure MongoDB connection is established before any API route runs (essential for Vercel serverless)
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (error) {
    console.error('[DB] Request aborted because database connection failed:', error?.message || error);
    return res.status(503).json({
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database connection unavailable. Please try again shortly.',
    });
  }
});
app.use('/api/auth', authRoutes);
app.use('/api/farmer', farmerRoutes);
app.use('/api/fields', fieldRoutes);
app.use('/api/crops', cropRoutes);
app.use('/api/mandi', mandiRoutes);
app.use('/api/ai', aiRoutes);

// New API modules for hardcoded data replacement
app.use('/api/crop-config', cropConfigRoutes);
app.use('/api/task-config', taskConfigRoutes);
app.use('/api/farming-advice', farmingAdviceRoutes);
app.use('/api/master', masterDataRoutes);
app.use('/api/expense-templates', expenseRoutes);
app.use('/api/crop-recommendations', cropRecommendationRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/completed-tasks', completedTaskRoutes);
app.use('/api/schemes', schemeRoutes);

// JSON 404 fallback for unmatched API routes
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found' });
});

// Centralized error handler
app.use((err, req, res, _next) => {
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({ success: false, message: 'Invalid JSON request body' });
  }
  if (err?.message === 'Not allowed by CORS') {
    return res.status(403).json({ success: false, message: 'Origin not allowed by CORS' });
  }
  if (err?.name === 'ValidationError' || err?.name === 'CastError') {
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ success: false, message: 'Duplicate record conflict' });
  }
  if (
    err?.name === 'MongooseError'
    || err?.name === 'MongoNetworkError'
    || err?.name === 'MongoServerSelectionError'
    || err?.message?.includes('buffering timed out')
  ) {
    return res.status(503).json({
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database connection unavailable. Please try again shortly.',
    });
  }
  console.error('[Server] Unhandled error:', err?.message || err);
  return res.status(err?.status || 500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : (err?.message || 'Internal server error'),
  });
});

export default app;
