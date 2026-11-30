process.env.NODE_ENV = 'test';
process.env.ENABLE_DEV_OTP = 'true';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/farmwise-onboarding-test';
process.env.FREE_LLM_API_BASE_URL = 'http://127.0.0.1:31415';
process.env.FREE_LLM_API_KEY = 'test';
process.env.MANDI_API_KEY = 'test';

import test, { before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';

import Farmer from '../src/models/Farmer.js';
import Field from '../src/models/Field.js';
import Crop from '../src/models/Crop.js';
import Settings from '../src/models/Settings.js';
import MasterData from '../src/models/MasterData.js';

const TEST_DB = 'mongodb://127.0.0.1:27017/farmwise-onboarding-test';
let request;
let app;
let resetOtpStoreForTests;

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 5000 });
  const otpMod = await import('../src/services/otpService.js');
  resetOtpStoreForTests = otpMod.resetOtpStoreForTests;
  const appMod = await import('../src/app.js');
  app = appMod.default;
  request = supertest(app);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await resetOtpStoreForTests();
  await Promise.all([
    Farmer.deleteMany({}),
    Field.deleteMany({}),
    Crop.deleteMany({}),
    Settings.deleteMany({}),
    MasterData.deleteMany({}),
  ]);
});

async function verifyEmail(email) {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    const otpReq = await request
      .post('/api/auth/request-otp')
      .send({ email })
      .expect(200);
    const res = await request
      .post('/api/auth/verify-otp')
      .send({ email, otp: otpReq.body.devOtp })
      .expect(200);
    return res.body;
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
}

describe('Complete Onboarding Flow Integration', () => {
  test('new user completes 9-step onboarding with crop, unit sync, and field ownership', async () => {
    const auth = await verifyEmail('new-onboarding@example.com');
    assert.equal(auth.emailVerified, true);
    assert.equal(auth.isNewUser, true);
    assert.equal(auth.profile.profileCompleted, false);
    assert.equal(auth.profile.onboardingStep, 2);

    const { token, farmerId } = auth;

    // Step 2: Personal details
    const step2 = await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'अशिष शर्मा', mobile: '9876543210', onboardingStep: 3, profileCompleted: false })
      .expect(200);
    assert.equal(step2.body.data.mobile, '9876543210');
    assert.equal(step2.body.data.profileCompleted, false);

    // Step 3: Dependent districts + location
    const distRes = await request
      .get('/api/master/districts?state=' + encodeURIComponent('मध्य प्रदेश'))
      .expect(200);
    assert.ok(distRes.body.data.includes('इंदौर'));

    const step3 = await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        state: 'मध्य प्रदेश',
        district: 'इंदौर',
        village: 'राऊ',
        location: 'राऊ, इंदौर, मध्य प्रदेश',
        onboardingStep: 4,
        profileCompleted: false,
      })
      .expect(200);
    assert.equal(step3.body.data.onboardingStep, 4);

    // Step 4: Farm details + field creation (bigha unit synced to Settings)
    const fieldRes = await request
      .post('/api/fields')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'उत्तरी खेत', area: 5, location: 'राऊ, इंदौर' })
      .expect(201);

    const step4 = await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        landArea: 5,
        landUnit: 'bigha',
        numberOfFields: 1,
        onboardingStep: 5,
        profileCompleted: false,
      })
      .expect(200);
    assert.equal(step4.body.data.profileCompleted, false);

    const settings = await Settings.findOne({ farmerId }).lean();
    assert.equal(settings.preferences.areaUnit, 'bigha');

    // Step 5–7: Crop planted -> reject crop area exceeding field area, then create valid crop
    await request
      .post('/api/crops')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fieldId: fieldRes.body.data._id,
        crop: 'लहसुन',
        area: 10,
        sowingDate: '2026-11-01',
      })
      .expect(400);

    await request
      .post('/api/crops')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fieldId: fieldRes.body.data._id,
        crop: 'लहसुन',
        area: 3,
        sowingDate: '2026-11-01',
      })
      .expect(201);

    await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        hasCurrentCrop: true,
        currentCrop: 'लहसुन',
        currentCropVariety: 'ऊटी (Ooty)',
        onboardingStep: 8,
        profileCompleted: false,
      })
      .expect(200);

    // Step 9: Complete onboarding
    const completeRes = await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ onboardingStep: 9, profileCompleted: true })
      .expect(200);
    assert.equal(completeRes.body.data.profileCompleted, true);
    assert.equal(completeRes.body.data.onboardingStep, 9);

    // Re-login returns completed status directly
    await resetOtpStoreForTests();
    const relogin = await verifyEmail('new-onboarding@example.com');
    assert.equal(relogin.profile.profileCompleted, true);
    assert.equal(relogin.hasExistingData, true);
  });

  test('allows skipping crop details when field is empty and validates incomplete completion attempts', async () => {
    const auth = await verifyEmail('empty-field@example.com');
    const { token, farmerId } = auth;

    // Cannot mark complete before profile & field exist
    await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ onboardingStep: 9, profileCompleted: true })
      .expect(400);

    // Reject invalid mobile number
    await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'राम', mobile: '12345' })
      .expect(400);

    await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'राम पटेल',
        mobile: '9826012345',
        state: 'मध्य प्रदेश',
        district: 'उज्जैन',
        village: 'नागदा',
        landArea: 4,
        landUnit: 'acre',
        numberOfFields: 1,
        hasCurrentCrop: false,
        onboardingStep: 8,
        profileCompleted: false,
      })
      .expect(200);

    // Still requires at least 1 field before completion
    await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ onboardingStep: 9, profileCompleted: true })
      .expect(400);

    await request
      .post('/api/fields')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'मुख्य खेत', area: 4, location: 'नागदा' })
      .expect(201);

    // Succeeds cleanly without any Crop record when hasCurrentCrop === false
    const done = await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ onboardingStep: 9, profileCompleted: true })
      .expect(200);
    assert.equal(done.body.data.profileCompleted, true);

    // Incomplete user resumes at saved onboardingStep on re-login
    const partial = await verifyEmail('partial-user@example.com');
    await request
      .put(`/api/farmer/profile/${partial.farmerId}`)
      .set('Authorization', `Bearer ${partial.token}`)
      .send({ name: 'सोहन', mobile: '9876500001', onboardingStep: 3, profileCompleted: false })
      .expect(200);

    await resetOtpStoreForTests();
    const resumedAuth = await verifyEmail('partial-user@example.com');
    assert.equal(resumedAuth.profile.profileCompleted, false);
    assert.equal(resumedAuth.profile.onboardingStep, 3);
    assert.equal(resumedAuth.profile.mobile, '9876500001');
  });
});
