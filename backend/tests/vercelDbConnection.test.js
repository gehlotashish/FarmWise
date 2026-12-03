process.env.NODE_ENV = 'test';
process.env.ENABLE_DEV_OTP = 'true';
process.env.OTP_SECRET = 'vercel-db-test-otp-secret-32chars';
process.env.JWT_SECRET = 'vercel-db-test-jwt-secret-32chars';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-vercel-db-test';
process.env.MANDI_API_KEY = 'test-mandi-key';

import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import supertest from 'supertest';

const { default: connectDB } = await import('../src/config/db.js');
const { default: vercelApp } = await import('../api/index.js');
const { default: Farmer } = await import('../src/models/Farmer.js');
const { resetOtpStoreForTests } = await import('../src/services/otpService.js');

const clearDbCache = () => {
  delete globalThis.__farmwiseMongooseCache;
};

describe('Vercel Serverless MongoDB Connection & Routing', () => {
  beforeEach(async () => {
    await resetOtpStoreForTests();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    clearDbCache();
  });

  after(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    clearDbCache();
  });

  it('caches Mongoose connection across concurrent and sequential connectDB() calls', async () => {
    const originalConnect = mongoose.connect.bind(mongoose);
    let connectCalls = 0;

    mongoose.connect = async (...args) => {
      connectCalls += 1;
      return originalConnect(...args);
    };

    try {
      const [c1, c2] = await Promise.all([connectDB(), connectDB()]);
      const c3 = await connectDB();

      assert.equal(connectCalls, 1);
      assert.equal(c1, c2);
      assert.equal(c2, c3);
      assert.equal(mongoose.connection.readyState, 1);
    } finally {
      mongoose.connect = originalConnect;
    }
  });

  it('resets cached promise on connection failure so subsequent calls can retry', async () => {
    const originalConnect = mongoose.connect.bind(mongoose);
    let attempt = 0;

    mongoose.connect = async (...args) => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('Simulated Atlas network failure');
      }
      return originalConnect(...args);
    };

    try {
      await assert.rejects(() => connectDB(), /Simulated Atlas network failure/);
      const conn = await connectDB();
      assert.ok(conn);
      assert.equal(attempt, 2);
      assert.equal(mongoose.connection.readyState, 1);
    } finally {
      mongoose.connect = originalConnect;
    }
  });

  it('returns 503 DATABASE_UNAVAILABLE when DB connection fails instead of buffering timeout', async () => {
    const originalConnect = mongoose.connect.bind(mongoose);
    mongoose.connect = async () => {
      throw new Error('Simulated Atlas timeout');
    };

    try {
      const request = supertest(vercelApp);
      const healthRes = await request.get('/api/health');
      assert.equal(healthRes.status, 503);
      assert.equal(healthRes.body.success, false);
      assert.equal(healthRes.body.database, 'disconnected');

      const verifyRes = await request
        .post('/api/auth/verify-otp')
        .send({ email: 'farmer@example.com', otp: '123456' });
      assert.equal(verifyRes.status, 503);
      assert.equal(verifyRes.body.success, false);
      assert.equal(verifyRes.body.code, 'DATABASE_UNAVAILABLE');
    } finally {
      mongoose.connect = originalConnect;
    }
  });

  it('connects automatically on cold-start request via api/index.js and completes OTP auth', async () => {
    const request = supertest(vercelApp);

    const healthRes = await request.get('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.success, true);
    assert.equal(healthRes.body.database, 'connected');

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const otpReq = await request
        .post('/api/auth/request-otp')
        .send({ email: 'vercel-coldstart@example.com' });
      assert.equal(otpReq.status, 200);
      assert.match(otpReq.body.devOtp, /^\d{6}$/);

      const otpVerify = await request
        .post('/api/auth/verify-otp')
        .send({ email: 'vercel-coldstart@example.com', otp: otpReq.body.devOtp });
      assert.equal(otpVerify.status, 200);
      assert.equal(otpVerify.body.success, true);
      assert.ok(otpVerify.body.token);

      const savedFarmer = await Farmer.findOne({ email: 'vercel-coldstart@example.com' });
      assert.ok(savedFarmer);
      assert.equal(savedFarmer.emailVerified, true);
    } finally {
      process.env.NODE_ENV = prevEnv;
      await Farmer.deleteMany({ email: 'vercel-coldstart@example.com' });
    }
  });
});
