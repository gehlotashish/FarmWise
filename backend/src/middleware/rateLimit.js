import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const createRateLimiter = (windowMs, max, message, { skipSuccessfulRequests = false } = {}) => rateLimit({
  windowMs,
  max,
  message: { success: false, message },
  standardHeaders: true,
  legacyHeaders: false,
  // Use the client IP as the rate-limit key (handles IPv6 safely)
  keyGenerator: (req) => ipKeyGenerator(req.ip || req.socket.remoteAddress || 'unknown'),
  skipSuccessfulRequests,
  skipFailedRequests: false,
  handler: (req, res, _next, options) => {
    const resetTime = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : 0;
    const retryAfterSeconds = resetTime > Date.now()
      ? Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
      : Math.ceil(windowMs / 1000);
    res.set('Retry-After', String(retryAfterSeconds));
    return res.status(options.statusCode || 429).json({
      success: false,
      message,
      code: 'IP_RATE_LIMIT',
      retryAfterSeconds,
    });
  },
});

// OTP request endpoint: 15 requests per 15 minutes (count all requests to prevent OTP bombing)
export const otpRequestLimiter = createRateLimiter(
  15 * 60 * 1000,
  15,
  'बहुत अधिक अनुरोध हो गए हैं। कृपया 15 मिनट बाद पुनः करें।'
);

// OTP verify endpoint: 10 failed attempts per 15 minutes
export const otpVerifyLimiter = createRateLimiter(
  15 * 60 * 1000,
  10,
  'बहुत अधिक प्रयास हो गए हैं। कृपया 15 मिनट बाद पुनः करें।',
  { skipSuccessfulRequests: true }
);

// AI chat endpoint: 20 requests per minute per IP
export const aiChatLimiter = createRateLimiter(
  60 * 1000,
  20,
  'बहुत अधिक अनुरोध हो गए हैं। कृपया कुछ देर बाद पुनः करें।'
);

// General API limiter: generous per-minute threshold for SPA dashboard & dev StrictMode
const GENERAL_LIMIT_PER_MIN = process.env.NODE_ENV === 'production' ? 300 : 1000;
export const generalLimiter = createRateLimiter(
  60 * 1000,
  GENERAL_LIMIT_PER_MIN,
  'बहुत अधिक अनुरोध हो गए हैं। कृपया कुछ देर बाद पुनः करें।'
);

// Mandi API limiter: 30 requests per minute (data.gov.in has rate limits)
export const mandiLimiter = createRateLimiter(
  60 * 1000,
  30,
  'मंडी डेटा अनुरोध की सीमा है। कृपया कुछ देर बाद पुनः करें।'
);
