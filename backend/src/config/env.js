/**
 * Startup environment validation for FarmWise backend.
 * Throws early on missing core secrets/database configuration, and warns clearly
 * about optional integrations so Render deployments stay resilient.
 */

const REQUIRED_VARS = ['MONGODB_URI', 'JWT_SECRET', 'OTP_SECRET'];

export const validateRequiredEnv = () => {
  const missing = REQUIRED_VARS.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  if (process.env.NODE_ENV === 'production') {
    if (!process.env.FRONTEND_URL?.trim()) {
      console.warn('[Config] Warning: FRONTEND_URL is not set; browser CORS requests from custom domains will be rejected.');
    }
    if (process.env.ENABLE_DEV_OTP === 'true') {
      console.warn('[Config] Warning: ENABLE_DEV_OTP=true is ignored in production mode for security.');
    }
  }

  if (!process.env.EMAIL_USER?.trim() || !process.env.EMAIL_APP_PASSWORD?.trim()) {
    console.warn('[Config] Notice: EMAIL_USER / EMAIL_APP_PASSWORD not configured; OTP emails cannot be sent in production.');
  }
  if (!process.env.MANDI_API_KEY?.trim()) {
    console.warn('[Config] Notice: MANDI_API_KEY not configured; /api/mandi endpoints will return 503 until configured.');
  }
  if (!(process.env.AI_API_KEY || process.env.FREE_LLM_API_KEY)?.trim()) {
    console.warn('[Config] Notice: AI_API_KEY not configured; AI Sahayak and AI Crop Doctor endpoints will return 503 until configured.');
  }
};
