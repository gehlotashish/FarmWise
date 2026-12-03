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
  if (process.env.HTTPSMS_ENABLED === 'true' && (!process.env.HTTPSMS_API_KEY?.trim() || !process.env.HTTPSMS_FROM_NUMBER?.trim())) {
    console.warn('[Config] Notice: HTTPSMS_ENABLED=true but HTTPSMS_API_KEY or HTTPSMS_FROM_NUMBER is missing; Mobile OTP SMS will return 503.');
  }
  if (!process.env.MANDI_API_KEY?.trim()) {
    console.warn('[Config] Notice: MANDI_API_KEY not configured; /api/mandi endpoints will return 503 until configured.');
  }
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasNvidia = Boolean(process.env.NVIDIA_API_KEY?.trim());
  if (!hasGemini && !hasNvidia) {
    console.warn('[Config] Notice: Neither GEMINI_API_KEY nor NVIDIA_API_KEY is configured; AI Sahayak and Crop Doctor endpoints will return 503 until at least one is configured.');
  } else {
    if (hasGemini && !process.env.GEMINI_MODEL?.trim()) {
      console.log('[Config] GEMINI_MODEL not set; defaulting to gemini-3.5-flash-lite.');
    }
    if (hasNvidia && !process.env.NVIDIA_MODEL?.trim()) {
      console.log('[Config] NVIDIA_MODEL not set; defaulting to nvidia/nemotron-3.5-super-vl-120b-a12b.');
    }
  }
};
