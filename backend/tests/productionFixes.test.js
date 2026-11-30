process.env.NODE_ENV = 'test';
process.env.OTP_SECRET = 'prod-fix-test-otp-secret-32chars';
process.env.JWT_SECRET = 'prod-fix-test-jwt-secret-32chars';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-prod-fix-test';
process.env.MANDI_API_KEY = 'test-mandi-key';

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';

const { createAuthRouter } = await import('../src/routes/authRoutes.js');
const { sendOtpEmail } = await import('../src/services/emailService.js');
const { resetOtpStoreForTests, getOtpStateForTests } = await import('../src/services/otpService.js');
const {
  assertAiConfigured,
  callLLMCompletion,
  clearAiCache,
  setGeminiClientFactoryForTests,
} = await import('../src/services/aiService.js');

describe('Mobile OTP Reliability & Production AI Configuration Tests', () => {
  beforeEach(async () => {
    await resetOtpStoreForTests();
    await clearAiCache();
  });

  describe('Email Service & Slow/Timeout Delivery', () => {
    it('classifies SMTP timeout and authentication failures accurately', async () => {
      const timeoutRes = await sendOtpEmail('user@example.com', '123456', {
        customTransporter: {
          sendMail: async () => {
            const err = new Error('Connection timeout');
            err.code = 'ETIMEDOUT';
            throw err;
          },
        },
      });
      assert.equal(timeoutRes.success, false);
      assert.equal(timeoutRes.isTimeout, true);
      assert.equal(timeoutRes.code, 'EMAIL_TIMEOUT');

      const authRes = await sendOtpEmail('user@example.com', '123456', {
        customTransporter: {
          sendMail: async () => {
            const err = new Error('Invalid login');
            err.code = 'EAUTH';
            throw err;
          },
        },
      });
      assert.equal(authRes.success, false);
      assert.equal(authRes.isAuthError, true);
      assert.equal(authRes.code, 'EMAIL_AUTH_ERROR');
    });
  });

  describe('Auth OTP Request Coalescing, Cooldown Metadata & Delayed Delivery', () => {
    it('coalesces simultaneous duplicate OTP submissions cleanly and returns Retry-After on subsequent cooldown', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      let emailSendCount = 0;
      const fakeFarmer = {
        _id: '507f1f77bcf86cd799439099',
        emailVerified: true,
        profileCompleted: true,
        name: 'टेस्ट किसान',
      };
      const fakeFarmerModel = {
        findOne: async () => fakeFarmer,
      };

      const app = express();
      app.use(express.json());
      app.use('/api/auth', createAuthRouter({
        farmerModel: fakeFarmerModel,
        emailSender: async () => {
          emailSendCount += 1;
          await new Promise((r) => setTimeout(r, 80));
          return { success: true };
        },
      }));

      try {
        // Simulate rapid mobile double-tap hitting endpoint simultaneously
        const [res1, res2] = await Promise.all([
          supertest(app).post('/api/auth/request-otp').send({ email: 'mobile.farmer@example.com' }),
          supertest(app).post('/api/auth/request-otp').send({ email: 'mobile.farmer@example.com' }),
        ]);

        assert.equal(res1.status, 200);
        assert.equal(res2.status, 200);
        assert.equal(emailSendCount, 1);
        assert.equal(res1.body.cooldownSeconds, 30);

        // Sequential resend immediately after receives 429 with retryAfterSeconds + otpPending
        const cooldownRes = await supertest(app)
          .post('/api/auth/request-otp')
          .send({ email: 'mobile.farmer@example.com' });
        assert.equal(cooldownRes.status, 429);
        assert.equal(cooldownRes.body.code, 'OTP_COOLDOWN');
        assert.equal(cooldownRes.body.otpPending, true);
        assert.ok(cooldownRes.body.retryAfterSeconds >= 1 && cooldownRes.body.retryAfterSeconds <= 30);
        assert.ok(cooldownRes.headers['retry-after']);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('keeps OTP valid when SMTP times out (504) so delayed 1-2 minute inbox delivery still verifies', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      let capturedOtp = '';
      const fakeFarmer = {
        _id: '507f1f77bcf86cd799439088',
        emailVerified: true,
        profileCompleted: true,
        name: 'विलंबित ईमेल किसान',
      };
      const fakeFarmerModel = {
        findOne: async () => fakeFarmer,
      };

      const app = express();
      app.use(express.json());
      app.use('/api/auth', createAuthRouter({
        farmerModel: fakeFarmerModel,
        emailSender: async (_email, otp) => {
          capturedOtp = otp;
          return { success: false, isTimeout: true, code: 'EMAIL_TIMEOUT', error: 'SMTP socket timeout' };
        },
      }));

      try {
        const reqRes = await supertest(app)
          .post('/api/auth/request-otp')
          .send({ email: 'slow.email@example.com' });
        assert.equal(reqRes.status, 504);
        assert.equal(reqRes.body.code, 'EMAIL_TIMEOUT');
        assert.equal(reqRes.body.otpPending, true);
        assert.match(capturedOtp, /^\d{6}$/);

        // Delayed email arrives -> farmer verifies OTP -> succeeds cleanly!
        const verifyRes = await supertest(app)
          .post('/api/auth/verify-otp')
          .send({ email: 'slow.email@example.com', otp: capturedOtp });
        assert.equal(verifyRes.status, 200);
        assert.equal(verifyRes.body.success, true);
        assert.ok(jwt.verify(verifyRes.body.token, process.env.JWT_SECRET));
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('enforces per-email rate limit with numeric retryAfterSeconds', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const app = express();
      app.use(express.json());
      app.use('/api/auth', createAuthRouter({
        farmerModel: { findOne: async () => null },
        emailSender: async () => ({ success: true }),
      }));

      try {
        const targetEmail = 'ratelimit@example.com';
        for (let i = 0; i < 5; i += 1) {
          if (i > 0) {
            const state = await getOtpStateForTests(targetEmail);
            state.lastRequested = Date.now() - 61_000;
          }
          const okRes = await supertest(app).post('/api/auth/request-otp').send({ email: targetEmail });
          assert.equal(okRes.status, 200);
        }

        const state = await getOtpStateForTests(targetEmail);
        state.lastRequested = Date.now() - 61_000;

        const limitedRes = await supertest(app).post('/api/auth/request-otp').send({ email: targetEmail });
        assert.equal(limitedRes.status, 429);
        assert.equal(limitedRes.body.code, 'OTP_RATE_LIMIT');
        assert.ok(Number.isFinite(limitedRes.body.retryAfterSeconds) && limitedRes.body.retryAfterSeconds > 0);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });

  describe('Production Gemini AI Configuration & Compatibility', () => {
    it('blocks missing GEMINI_API_KEY and unsupported/legacy models with clear 503', async () => {
      const prevEnv = process.env.NODE_ENV;
      const prevKey = process.env.GEMINI_API_KEY;
      const prevModel = process.env.GEMINI_MODEL;

      const prevNvidiaKey = process.env.NVIDIA_API_KEY;
      process.env.NODE_ENV = 'production';
      try {
        delete process.env.GEMINI_API_KEY;
        delete process.env.NVIDIA_API_KEY;
        assert.throws(() => assertAiConfigured('auto'), (err) => err.statusCode === 503 && /No AI provider configured/i.test(err.message));
        assert.throws(() => assertAiConfigured('gemini'), (err) => err.statusCode === 503 && /GEMINI_API_KEY is required/i.test(err.message));

        process.env.GEMINI_API_KEY = 'prod-gemini-test-key';
        process.env.GEMINI_MODEL = 'auto';
        assert.throws(() => assertAiConfigured('gemini'), (err) => err.statusCode === 503 && err.code === 'GEMINI_UNSUPPORTED_MODEL');

        process.env.GEMINI_MODEL = 'gemini-1.5-flash';
        assert.throws(() => assertAiConfigured('gemini'), (err) => err.statusCode === 503 && err.code === 'GEMINI_UNSUPPORTED_MODEL');

        delete process.env.GEMINI_MODEL;
        const defaultCfg = assertAiConfigured('gemini');
        assert.equal(defaultCfg.model, 'gemini-3.5-flash-lite');

        process.env.GEMINI_MODEL = 'gemini-3.6-flash';
        const customCfg = assertAiConfigured('gemini');
        assert.equal(customCfg.model, 'gemini-3.6-flash');
      } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
        if (prevModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = prevModel;
        if (prevNvidiaKey === undefined) delete process.env.NVIDIA_API_KEY; else process.env.NVIDIA_API_KEY = prevNvidiaKey;
      }
    });

    it('extracts candidate parts cleanly when Gemini SDK response.text is absent and maps service outage cleanly', async () => {
      const prevKey = process.env.GEMINI_API_KEY;
      const prevModel = process.env.GEMINI_MODEL;
      try {
        process.env.GEMINI_API_KEY = 'prod-gemini-test-key';
        process.env.GEMINI_MODEL = 'gemini-3.6-flash';

        setGeminiClientFactoryForTests(() => ({
          models: {
            generateContent: async () => ({
              candidates: [{
                content: {
                  parts: [{ text: 'गेहूँ में संतुलित सिंचाई करें।' }],
                },
              }],
            }),
          },
        }));

        const result = await callLLMCompletion({
          systemPrompt: 'Test system prompt',
          userContent: 'सलाह दें',
          provider: 'gemini',
        });
        assert.equal(result.content, 'गेहूँ में संतुलित सिंचाई करें।');
        assert.equal(result.modelUsed, 'gemini-3.6-flash');

        setGeminiClientFactoryForTests(() => ({
          models: {
            generateContent: async () => {
              const err = new Error('fetch failed');
              err.code = 'ENOTFOUND';
              throw err;
            },
          },
        }));

        await assert.rejects(
          callLLMCompletion({ systemPrompt: 'Test', userContent: 'सलाह दें', provider: 'gemini' }),
          (e) => e.statusCode === 502 && e.code === 'GEMINI_UNAVAILABLE',
        );
      } finally {
        setGeminiClientFactoryForTests(null);
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
        if (prevModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = prevModel;
      }
    });
  });
});
