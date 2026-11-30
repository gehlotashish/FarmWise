process.env.NODE_ENV = 'production';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-deploy-test';
process.env.JWT_SECRET = 'prod-test-jwt-secret-32-chars-min';
process.env.OTP_SECRET = 'prod-test-otp-secret-32-chars-min';
process.env.FRONTEND_URL = 'https://farmwise-frontend.onrender.com/';
delete process.env.REDIS_URL;
delete process.env.MANDI_API_KEY;

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';

import { validateRequiredEnv } from '../src/config/env.js';
import { otpRedisStore } from '../src/services/otpRedisStore.js';
import { mandiCacheStore } from '../src/services/redisCacheStore.js';
import { seedDefaultConfigsIfEmpty } from '../scripts/seed-configs.mjs';
import CropConfig from '../src/models/CropConfig.js';
import TaskConfig from '../src/models/TaskConfig.js';

let app;
let request;

describe('Production Deployment Readiness Tests', () => {
  before(async () => {
    await mongoose.connect(process.env.MONGODB_URI);
    const mod = await import('../src/app.js');
    app = mod.default;
    request = supertest(app);
  });

  after(async () => {
    await otpRedisStore.disconnect?.();
    await mandiCacheStore.disconnect?.();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      CropConfig.deleteMany({}),
      TaskConfig.deleteMany({}),
    ]);
  });

  it('validates required env vars cleanly at startup', () => {
    assert.doesNotThrow(() => validateRequiredEnv());

    const prevOtp = process.env.OTP_SECRET;
    delete process.env.OTP_SECRET;
    try {
      assert.throws(() => validateRequiredEnv(), /OTP_SECRET/);
    } finally {
      process.env.OTP_SECRET = prevOtp;
    }
  });

  it('activates clean in-memory fallback when REDIS_URL is omitted', async () => {
    const connected = await otpRedisStore.connect();
    assert.equal(connected, false);
    assert.equal(otpRedisStore.useFallback, true);

    const cacheConnected = await mandiCacheStore.connect();
    assert.equal(cacheConnected, false);
    assert.equal(mandiCacheStore.useFallback, true);
  });

  it('keeps server running without MANDI_API_KEY and returns 503 on live mandi route', async () => {
    const prevKey = process.env.MANDI_API_KEY;
    delete process.env.MANDI_API_KEY;
    try {
      const res = await request.get('/api/mandi/prices');
      assert.equal(res.status, 503);
      assert.match(res.body.message, /MANDI_API_KEY is not configured/i);
    } finally {
      if (prevKey !== undefined) process.env.MANDI_API_KEY = prevKey;
    }
  });

  it('enforces strict production CORS while normalizing trailing slash in FRONTEND_URL', async () => {
    const allowedRes = await request
      .get('/api/health')
      .set('Origin', 'https://farmwise-frontend.onrender.com');
    assert.equal(allowedRes.status, 200);
    assert.equal(allowedRes.headers['access-control-allow-origin'], 'https://farmwise-frontend.onrender.com');
    assert.equal(allowedRes.body.database, 'connected');

    const blockedLocalhostRes = await request
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    assert.equal(blockedLocalhostRes.status, 403);

    const blockedEvilRes = await request
      .get('/api/health')
      .set('Origin', 'https://untrusted-site.example.com');
    assert.equal(blockedEvilRes.status, 403);
  });

  it('seeds default CropConfig and TaskConfig non-destructively when empty without overwriting existing docs', async () => {
    await seedDefaultConfigsIfEmpty();
    const initialCropCount = await CropConfig.countDocuments();
    const initialTaskCount = await TaskConfig.countDocuments();
    assert.ok(initialCropCount > 0);
    assert.ok(initialTaskCount > 0);

    // Customize a config price and re-run seedDefaultConfigsIfEmpty -> must NOT overwrite or delete
    await CropConfig.updateOne({ cropName: 'गेहूँ' }, { $set: { pricePerQuintal: 2999 } });
    await seedDefaultConfigsIfEmpty();
    const wheat = await CropConfig.findOne({ cropName: 'गेहूँ' }).lean();
    assert.equal(wheat.pricePerQuintal, 2999);
  });
});
