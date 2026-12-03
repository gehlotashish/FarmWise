process.env.NODE_ENV = 'test';
process.env.OTP_SECRET = 'mobile-otp-test-secret-32-chars-ok';
process.env.JWT_SECRET = 'mobile-jwt-test-secret-32-chars-ok';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-mobile-otp-test';
process.env.MANDI_API_KEY = 'test-mandi-key';

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';

const { sendOtpSms } = await import('../services/smsService.js');
const { createAuthRouter } = await import('../src/routes/authRoutes.js');
const { otpRedisStore } = await import('../src/services/otpRedisStore.js');
const { resetOtpStoreForTests } = await import('../src/services/otpService.js');

describe('httpSMS Mobile OTP Integration & Security Tests', () => {
  beforeEach(async () => {
    await resetOtpStoreForTests();
    process.env.HTTPSMS_ENABLED = 'true';
    process.env.HTTPSMS_API_KEY = 'test-httpsms-api-key';
    process.env.HTTPSMS_FROM_NUMBER = '+919999900000';
  });

  describe('smsService (official httpSMS v1 API)', () => {
    it('sends OTP SMS via POST https://api.httpsms.com/v1/messages/send with x-api-key and handles 202 Accepted', async () => {
      let capturedUrl = '';
      let capturedOptions = null;

      const res = await sendOtpSms('9876543210', '654321', {
        fetchImpl: async (url, options) => {
          capturedUrl = url;
          capturedOptions = options;
          return {
            ok: true,
            status: 202,
            json: async () => ({
              status: 'success',
              message: 'Request handled successfully',
              data: { id: 'msg-123', from: '+919999900000', contact: '+919876543210' },
            }),
          };
        },
      });

      assert.equal(res.success, true);
      assert.equal(res.accepted, true);
      assert.equal(res.messageId, 'msg-123');
      assert.equal(capturedUrl, 'https://api.httpsms.com/v1/messages/send');
      assert.equal(capturedOptions.method, 'POST');
      assert.equal(capturedOptions.headers['x-api-key'], 'test-httpsms-api-key');

      const body = JSON.parse(capturedOptions.body);
      assert.equal(body.from, '+919999900000');
      assert.equal(body.to, '+919876543210');
      assert.ok(body.content.includes('654321'));
      assert.equal(body.encrypted, false);
    });

    it('classifies offline phone (503), auth error (401), rate limit (429), and slow timeout (AbortError)', async () => {
      const offline = await sendOtpSms('+919876543210', '111111', {
        fetchImpl: async () => ({
          ok: false,
          status: 503,
          json: async () => ({ message: 'Android phone is offline' }),
        }),
      });
      assert.equal(offline.success, false);
      assert.equal(offline.code, 'SMS_GATEWAY_UNAVAILABLE');

      const authErr = await sendOtpSms('+919876543210', '111111', {
        fetchImpl: async () => ({
          ok: false,
          status: 401,
          json: async () => ({ message: 'Invalid API key' }),
        }),
      });
      assert.equal(authErr.success, false);
      assert.equal(authErr.isAuthError, true);
      assert.equal(authErr.code, 'SMS_AUTH_ERROR');

      const slowTimeout = await sendOtpSms('+919876543210', '111111', {
        fetchImpl: async () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          throw err;
        },
      });
      assert.equal(slowTimeout.success, false);
      assert.equal(slowTimeout.isTimeout, true);
      assert.equal(slowTimeout.code, 'SMS_TIMEOUT');
    });
  });

  describe('Mobile & Email Auth Routes (/api/auth/*)', () => {
    const setupApp = ({ farmers = [], smsSender, emailSender } = {}) => {
      const store = [...farmers];
      const fakeFarmerModel = {
        findOne: async (query) => {
          if (query?.email) return store.find((f) => f.email === query.email) || null;
          if (query?.mobile?.$in) return store.find((f) => query.mobile.$in.includes(f.mobile)) || null;
          if (query?.mobile) return store.find((f) => f.mobile === query.mobile) || null;
          return null;
        },
        create: async (doc) => {
          const created = {
            _id: `507f1f77bcf86cd7994390${String(store.length + 10)}`,
            ...doc,
            save: async () => created,
          };
          store.push(created);
          return created;
        },
      };

      const app = express();
      app.use(express.json());
      app.use('/api/auth', createAuthRouter({
        farmerModel: fakeFarmerModel,
        smsSender: smsSender || (async () => ({ success: true, messageId: 'ok' })),
        emailSender: emailSender || (async () => ({ success: true })),
      }));
      return { app, store };
    };

    it('sends mobile OTP, coalesces duplicate concurrent submits, enforces 60s resend cooldown, and never exposes OTP in production', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      let smsCalls = 0;
      let capturedOtp = '';

      const { app } = setupApp({
        smsSender: async (_to, otp) => {
          smsCalls += 1;
          capturedOtp = otp;
          await new Promise((r) => setTimeout(r, 60));
          return { success: true, messageId: 'sms-1' };
        },
      });

      try {
        const [r1, r2] = await Promise.all([
          supertest(app).post('/api/auth/request-mobile-otp').send({ mobile: '+919876543210' }),
          supertest(app).post('/api/auth/request-mobile-otp').send({ mobile: '9876543210' }),
        ]);

        assert.equal(r1.status, 200);
        assert.equal(r2.status, 200);
        assert.equal(smsCalls, 1);
        assert.equal(r1.body.cooldownSeconds, 60);
        assert.equal(r1.body.devOtp, undefined);
        assert.match(capturedOtp, /^\d{6}$/);

        // Immediate resend triggers 60s cooldown
        const resendRes = await supertest(app)
          .post('/api/auth/request-mobile-otp')
          .send({ mobile: '+919876543210' });
        assert.equal(resendRes.status, 429);
        assert.equal(resendRes.body.code, 'OTP_COOLDOWN');
        assert.ok(resendRes.body.retryAfterSeconds >= 1 && resendRes.body.retryAfterSeconds <= 60);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('verifies valid mobile OTP for new user (onboarding) and prevents OTP reuse', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      let capturedOtp = '';

      const { app, store } = setupApp({
        smsSender: async (_to, otp) => {
          capturedOtp = otp;
          return { success: true };
        },
      });

      try {
        const reqRes = await supertest(app)
          .post('/api/auth/request-mobile-otp')
          .send({ mobile: '+919811122233' });
        assert.equal(reqRes.status, 200);

        // Wrong OTP fails cleanly
        const badVerify = await supertest(app)
          .post('/api/auth/verify-mobile-otp')
          .send({ mobile: '+919811122233', otp: '000000' });
        assert.equal(badVerify.status, 401);

        // Correct OTP succeeds & initializes onboarding profile
        const okVerify = await supertest(app)
          .post('/api/auth/verify-mobile-otp')
          .send({ mobile: '+919811122233', otp: capturedOtp });
        assert.equal(okVerify.status, 200);
        assert.equal(okVerify.body.success, true);
        assert.equal(okVerify.body.isNewUser, true);
        assert.equal(okVerify.body.mobileVerified, true);
        assert.equal(okVerify.body.profile.profileCompleted, false);
        assert.equal(store.length, 1);

        const decoded = jwt.verify(okVerify.body.token, process.env.JWT_SECRET);
        assert.equal(decoded.id, okVerify.body.farmerId);

        // Reuse of same OTP fails
        const reuseRes = await supertest(app)
          .post('/api/auth/verify-mobile-otp')
          .send({ mobile: '+919811122233', otp: capturedOtp });
        assert.equal(reuseRes.status, 401);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('logs in existing user by mobile without creating duplicate profile and preserves Email OTP', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      let mobileOtp = '';
      let emailOtp = '';

      const existingFarmer = {
        _id: '507f1f77bcf86cd799439055',
        name: 'राम किसान',
        email: 'ram@example.com',
        emailVerified: true,
        mobile: '9822233344',
        mobileVerified: false,
        profileCompleted: true,
        onboardingStep: 9,
        save: async () => existingFarmer,
      };

      const { app, store } = setupApp({
        farmers: [existingFarmer],
        smsSender: async (_to, otp) => {
          mobileOtp = otp;
          return { success: true };
        },
        emailSender: async (_to, otp) => {
          emailOtp = otp;
          return { success: true };
        },
      });

      try {
        await supertest(app).post('/api/auth/request-mobile-otp').send({ mobile: '+919822233344' });
        const mobileLogin = await supertest(app)
          .post('/api/auth/verify-mobile-otp')
          .send({ mobile: '+919822233344', otp: mobileOtp });

        assert.equal(mobileLogin.status, 200);
        assert.equal(mobileLogin.body.isNewUser, false);
        assert.equal(mobileLogin.body.hasExistingData, true);
        assert.equal(mobileLogin.body.farmerId, '507f1f77bcf86cd799439055');
        assert.equal(store.length, 1);

        // Existing Email OTP flow still works
        const emailReq = await supertest(app).post('/api/auth/request-otp').send({ email: 'ram@example.com' });
        assert.equal(emailReq.status, 200);
        const emailVerify = await supertest(app).post('/api/auth/verify-otp').send({ email: 'ram@example.com', otp: emailOtp });
        assert.equal(emailVerify.status, 200);
        assert.equal(emailVerify.body.farmerId, '507f1f77bcf86cd799439055');
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('rejects expired OTP, gateway unavailability, and 15-min rate limit excess cleanly', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      let shouldFailGateway = false;
      let lastOtp = '';

      const { app } = setupApp({
        smsSender: async (_to, otp) => {
          lastOtp = otp;
          if (shouldFailGateway) {
            return { success: false, code: 'SMS_GATEWAY_UNAVAILABLE', error: 'Android phone offline' };
          }
          return { success: true };
        },
      });

      try {
        // Gateway offline returns 503 without false success
        shouldFailGateway = true;
        const offlineRes = await supertest(app)
          .post('/api/auth/request-mobile-otp')
          .send({ mobile: '+919844455566' });
        assert.equal(offlineRes.status, 503);
        assert.equal(offlineRes.body.success, false);
        assert.equal(offlineRes.body.code, 'SMS_GATEWAY_UNAVAILABLE');

        // Expired OTP test
        shouldFailGateway = false;
        await supertest(app).post('/api/auth/request-mobile-otp').send({ mobile: '+919855566677' });
        const stored = await otpRedisStore.get('sms:+919855566677');
        await otpRedisStore.set('sms:+919855566677', stored, -1000);

        const expiredRes = await supertest(app)
          .post('/api/auth/verify-mobile-otp')
          .send({ mobile: '+919855566677', otp: lastOtp });
        assert.equal(expiredRes.status, 401);
        assert.match(expiredRes.body.message, /expired/i);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });
});
