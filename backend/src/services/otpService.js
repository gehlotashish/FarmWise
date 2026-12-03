import crypto from 'crypto';
import { otpRedisStore } from './otpRedisStore.js';

const OTP_EXPIRES_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MOBILE_RESEND_COOLDOWN_MS = 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const MAX_ATTEMPTS = 5;
const OTP_SECRET = process.env.OTP_SECRET;

if (!OTP_SECRET) {
  throw new Error('OTP_SECRET is required');
}

let redisInitialized = false;
export const initializeOtpStore = async () => {
  if (!redisInitialized) {
    await otpRedisStore.connect();
    redisInitialized = true;
  }
};

const hashOtp = (otp) => crypto.createHmac('sha256', OTP_SECRET).update(otp).digest();

const toBuffer = (value) => {
  if (Buffer.isBuffer(value)) return value;
  if (typeof value === 'string') return Buffer.from(value, 'hex');
  if (value && value.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data);
  }
  return null;
};

const safeEqual = (left, right) => {
  const leftBuf = toBuffer(left);
  const rightBuf = toBuffer(right);
  if (!leftBuf || !rightBuf || leftBuf.length !== rightBuf.length) return false;
  return crypto.timingSafeEqual(leftBuf, rightBuf);
};

export const normalizeEmail = (value) => {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid email address');
  }
  return email;
};

export const normalizeMobile = (value) => {
  const cleaned = String(value || '').replace(/[\s()-]/g, '');
  let tenDigit = '';
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) tenDigit = cleaned.slice(3);
  else if (/^91[6-9]\d{9}$/.test(cleaned)) tenDigit = cleaned.slice(2);
  else if (/^0[6-9]\d{9}$/.test(cleaned)) tenDigit = cleaned.slice(1);
  else if (/^[6-9]\d{9}$/.test(cleaned)) tenDigit = cleaned;

  if (!tenDigit) {
    throw new Error('Invalid mobile number');
  }
  return {
    tenDigit,
    e164: `+91${tenDigit}`,
  };
};

const generateOTPForKey = async (storeKey, cooldownMs = RESEND_COOLDOWN_MS) => {
  await initializeOtpStore();
  const now = Date.now();
  const previous = await otpRedisStore.get(storeKey);
  const requestTimes = (previous?.requestTimes || []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );

  if (requestTimes.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldestRequest = Math.min(...requestTimes);
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestRequest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    const err = new Error('Too many OTP requests; try again later');
    err.code = 'OTP_RATE_LIMIT';
    err.retryAfterSeconds = retryAfterSeconds;
    throw err;
  }
  if (previous?.lastRequested && now - previous.lastRequested < cooldownMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - (now - previous.lastRequested)) / 1000));
    const err = new Error('OTP resend cooldown is active');
    err.code = 'OTP_COOLDOWN';
    err.retryAfterSeconds = retryAfterSeconds;
    err.otpPending = Boolean(previous?.hash && previous?.expiresAt > now);
    throw err;
  }

  const otp = crypto.randomInt(100000, 1000000).toString();
  const entry = {
    hash: hashOtp(otp),
    expiresAt: now + OTP_EXPIRES_MS,
    attempts: 0,
    lastRequested: now,
    requestTimes: [...requestTimes, now],
  };
  await otpRedisStore.set(storeKey, entry, OTP_EXPIRES_MS);
  return otp;
};

const verifyOTPForKey = async (storeKey, otp) => {
  await initializeOtpStore();
  const entry = await otpRedisStore.get(storeKey);
  if (!entry || Date.now() >= entry.expiresAt) {
    await otpRedisStore.delete(storeKey);
    throw new Error('OTP expired or not found');
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    await otpRedisStore.delete(storeKey);
    throw new Error('Maximum OTP attempts exceeded');
  }

  const candidate = hashOtp(String(otp || ''));
  if (!safeEqual(entry.hash, candidate)) {
    entry.attempts += 1;
    if (entry.attempts >= MAX_ATTEMPTS) {
      await otpRedisStore.delete(storeKey);
    } else {
      await otpRedisStore.set(storeKey, entry, entry.expiresAt - Date.now());
    }
    throw new Error('Invalid OTP');
  }

  await otpRedisStore.delete(storeKey);
};

export const generateOTPForEmail = async (value) => {
  const email = normalizeEmail(value);
  const otp = await generateOTPForKey(email, RESEND_COOLDOWN_MS);
  return { email, otp };
};

export const verifyOTPForEmail = async (value, otp) => {
  const email = normalizeEmail(value);
  await verifyOTPForKey(email, otp);
  return email;
};

export const generateOTPForMobile = async (value) => {
  const { tenDigit, e164 } = normalizeMobile(value);
  const otp = await generateOTPForKey(`sms:${e164}`, MOBILE_RESEND_COOLDOWN_MS);
  return { tenDigit, e164, otp };
};

export const verifyOTPForMobile = async (value, otp) => {
  const { tenDigit, e164 } = normalizeMobile(value);
  await verifyOTPForKey(`sms:${e164}`, otp);
  return { tenDigit, e164 };
};

const testHelpers = process.env.NODE_ENV === 'test'
  ? {
    reset: async () => otpRedisStore.clear(),
    getState: async (value) => otpRedisStore.get(normalizeEmail(value)),
  }
  : null;

export const resetOtpStoreForTests = async () => {
  if (!testHelpers) throw new Error('Test helper unavailable');
  await testHelpers.reset();
};

export const getOtpStateForTests = async (value) => {
  if (!testHelpers) throw new Error('Test helper unavailable');
  return testHelpers.getState(value);
};