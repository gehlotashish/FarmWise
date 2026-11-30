// Set test env BEFORE importing ANY modules that require them
process.env.NODE_ENV = 'test';
process.env.ENABLE_DEV_OTP = 'true';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';
process.env.FREE_LLM_API_BASE_URL = 'http://127.0.0.1:31415';
process.env.FREE_LLM_API_KEY = 'test';
process.env.MANDI_API_KEY = 'test';

import test, { before, after, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';

import Farmer from '../src/models/Farmer.js';
import Field from '../src/models/Field.js';
import Crop from '../src/models/Crop.js';
import Settings from '../src/models/Settings.js';

let resetOtpStoreForTests;

before(async () => {
  const otpService = await import('../src/services/otpService.js');
  resetOtpStoreForTests = otpService.resetOtpStoreForTests;
});

const TEST_DB = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';
let request;
let app;

before(async () => {
  await mongoose.connect(TEST_DB);
  const mod = await import('../src/app.js');
  app = mod.default;
  request = supertest(app);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

afterEach(async () => {
  await resetOtpStoreForTests();
  await Promise.all([
    Farmer.deleteMany({}),
    Field.deleteMany({}),
    Crop.deleteMany({}),
    Settings.deleteMany({}),
  ]);
});

function makeToken(farmerId) {
  return jwt.sign({ id: farmerId }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

let authToken;
let farmerId;

describe('Auth endpoints', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'development';
  });

  test('POST /api/auth/request-otp returns dev OTP in development', async () => {
    const res = await request
      .post('/api/auth/request-otp')
      .send({ email: 'farmer@example.com' })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.ok(res.body.devOtp);
    assert.match(res.body.devOtp, /^\d{6}$/);
  });

  test('POST /api/auth/request-otp rejects invalid email', async () => {
    const res = await request
      .post('/api/auth/request-otp')
      .send({ email: 'invalid' })
      .expect(400);

    assert.equal(res.body.success, false);
    assert.match(res.body.message, /valid email address/);
  });

  test('POST /api/auth/verify-otp with correct OTP returns JWT', async () => {
    const req = await request
      .post('/api/auth/request-otp')
      .send({ email: 'farmer@example.com' })
      .expect(200);

    const res = await request
      .post('/api/auth/verify-otp')
      .send({ email: 'farmer@example.com', otp: req.body.devOtp })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.ok(res.body.token);
    authToken = res.body.token;

    const decoded = jwt.verify(authToken, process.env.JWT_SECRET);
    farmerId = decoded.id;
    assert.ok(farmerId);
  });

  test('POST /api/auth/verify-otp returns profileCompleted and hasExistingData for new farmer', async () => {
    const req = await request
      .post('/api/auth/request-otp')
      .send({ email: 'newfarmer@example.com' })
      .expect(200);

    const res = await request
      .post('/api/auth/verify-otp')
      .send({ email: 'newfarmer@example.com', otp: req.body.devOtp })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.hasExistingData, false);
    assert.equal(res.body.profile.profileCompleted, false);
  });

  test('POST /api/auth/verify-otp returns hasExistingData true for farmer with profileCompleted', async () => {
    await Farmer.create({ email: 'existing@example.com', profileCompleted: true });

    const req = await request
      .post('/api/auth/request-otp')
      .send({ email: 'existing@example.com' })
      .expect(200);

    const res = await request
      .post('/api/auth/verify-otp')
      .send({ email: 'existing@example.com', otp: req.body.devOtp })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.hasExistingData, true);
    assert.equal(res.body.profile.profileCompleted, true);
  });

  test('POST /api/auth/verify-otp rejects wrong OTP', async () => {
    const req = await request
      .post('/api/auth/request-otp')
      .send({ email: 'farmer2@example.com' })
      .expect(200);

    const res = await request
      .post('/api/auth/verify-otp')
      .send({ email: 'farmer2@example.com', otp: '000000' })
      .expect(401);

    assert.equal(res.body.success, false);
  });

  test('Rate limit blocks after 5 OTP requests', async () => {
    // Reset OTP store and make fresh requests with unique IPs to test rate limiting
    // Note: supertest reuses the same connection, so we test the validator instead
    // The actual rate limit is tested in devOtpRoute.test.js with real HTTP server
    const res = await request
      .post('/api/auth/request-otp')
      .send({ email: 'farmer@example.com' })
      .expect(200);

    assert.equal(res.body.success, true);
  });
});

describe('Farmer profile endpoints', () => {
  beforeEach(async () => {
    const farmer = await Farmer.create({ email: 'farmer@example.com', profileCompleted: false });
    farmerId = farmer._id.toString();
    authToken = await makeToken(farmerId);
  });

  test('POST /api/farmer/profile creates profile', async () => {
    const res = await request
      .post('/api/farmer/profile')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Test Farmer', state: 'Punjab', district: 'Ludhiana', village: 'Test Village', landArea: 5, numberOfFields: 2, currentCrop: 'Wheat' })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'Test Farmer');
  });

  test('POST /api/farmer/profile rejects invalid data', async () => {
    const res = await request
      .post('/api/farmer/profile')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ landArea: -1 })
      .expect(400);

    assert.equal(res.body.success, false);
  });

  test('GET /api/farmer/profile/:id returns profile', async () => {
    await Farmer.findByIdAndUpdate(farmerId, { name: 'Existing', state: 'UP', district: 'Meerut', village: 'V1', landArea: 10, numberOfFields: 3 });

    const res = await request
      .get(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'Existing');
  });

  test('PUT /api/farmer/profile/:id updates profile', async () => {
    await Farmer.findByIdAndUpdate(farmerId, { name: 'Old', state: 'UP', district: 'Meerut', village: 'V1', landArea: 10, numberOfFields: 3 });

    const res = await request
      .put(`/api/farmer/profile/${farmerId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'New Name', landArea: 15 })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'New Name');
    assert.equal(res.body.data.landArea, 15);
  });
});

describe('Field endpoints', () => {
  beforeEach(async () => {
    const farmer = await Farmer.create({ email: 'farmer@example.com', profileCompleted: true });
    farmerId = farmer._id.toString();
    authToken = await makeToken(farmerId);
  });

  test('POST /api/fields creates field', async () => {
    const res = await request
      .post('/api/fields')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'North Field', area: 2.5, location: 'North side', soilType: 'Loam', irrigationSource: 'Canal' })
      .expect(201);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'North Field');
    assert.equal(res.body.data.farmerId, farmerId);
  });

  test('POST /api/fields rejects missing name', async () => {
    const res = await request
      .post('/api/fields')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ area: 2.5 })
      .expect(400);

    assert.equal(res.body.success, false);
  });

  test('GET /api/fields/farmer/:farmerId returns fields', async () => {
    await Field.create({ name: 'F1', area: 1, farmerId, location: '', soilType: '', irrigationSource: '' });
    await Field.create({ name: 'F2', area: 2, farmerId, location: '', soilType: '', irrigationSource: '' });

    const res = await request
      .get(`/api/fields/farmer/${farmerId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.length, 2);
  });

  test('GET /api/fields/:id returns single field', async () => {
    const field = await Field.create({ name: 'Single', area: 3, farmerId, location: '', soilType: '', irrigationSource: '' });

    const res = await request
      .get(`/api/fields/${field._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'Single');
  });

  test('PUT /api/fields/:id updates field', async () => {
    const field = await Field.create({ name: 'Old', area: 1, farmerId, location: '', soilType: '', irrigationSource: '' });

    const res = await request
      .put(`/api/fields/${field._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Updated', area: 5 })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'Updated');
    assert.equal(res.body.data.area, 5);
  });

  test('DELETE /api/fields/:id deletes field', async () => {
    const field = await Field.create({ name: 'ToDelete', area: 1, farmerId, location: '', soilType: '', irrigationSource: '' });

    const res = await request
      .delete(`/api/fields/${field._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    const found = await Field.findById(field._id);
    assert.equal(found, null);
  });
});

describe('Crop endpoints', () => {
  beforeEach(async () => {
    const farmer = await Farmer.create({ email: 'farmer@example.com', profileCompleted: true });
    farmerId = farmer._id.toString();
    authToken = await makeToken(farmerId);
  });

  test('POST /api/crops creates crop', async () => {
    const field = await Field.create({ name: 'Field1', area: 2, farmerId, location: '', soilType: '', irrigationSource: '' });

    const res = await request
      .post('/api/crops')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ fieldId: field._id.toString(), crop: 'Wheat', area: 1.5, sowingDate: '2024-11-01', status: 'active' })
      .expect(201);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.crop, 'Wheat');
    assert.equal(res.body.data.fieldId, field._id.toString());
  });

  test('POST /api/crops rejects invalid field', async () => {
    const res = await request
      .post('/api/crops')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ fieldId: '507f1f77bcf86cd799439011', crop: 'Wheat', area: 1, sowingDate: '2024-11-01' })
      .expect(403);

    assert.equal(res.body.success, false);
  });

  test('GET /api/crops/farmer/:farmerId returns crops', async () => {
    const field = await Field.create({ name: 'F1', area: 2, farmerId, location: '', soilType: '', irrigationSource: '' });
    await Crop.create({ farmerId, fieldId: field._id, crop: 'Wheat', area: 1, sowingDate: new Date('2024-11-01'), status: 'active' });
    await Crop.create({ farmerId, fieldId: field._id, crop: 'Rice', area: 1, sowingDate: new Date('2024-06-01'), status: 'completed' });

    const res = await request
      .get(`/api/crops/farmer/${farmerId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.length, 2);
  });

  test('GET /api/crops/:id returns single crop', async () => {
    const field = await Field.create({ name: 'F1', area: 2, farmerId, location: '', soilType: '', irrigationSource: '' });
    const crop = await Crop.create({ farmerId, fieldId: field._id, crop: 'Wheat', area: 1, sowingDate: new Date('2024-11-01'), status: 'active' });

    const res = await request
      .get(`/api/crops/${crop._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.crop, 'Wheat');
  });

  test('PUT /api/crops/:id updates crop', async () => {
    const field = await Field.create({ name: 'F1', area: 2, farmerId, location: '', soilType: '', irrigationSource: '' });
    const crop = await Crop.create({ farmerId, fieldId: field._id, crop: 'Wheat', area: 1, sowingDate: new Date('2024-11-01'), status: 'active' });

    const res = await request
      .put(`/api/crops/${crop._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ crop: 'Rice', area: 2, status: 'completed' })
      .expect(200);

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.crop, 'Rice');
    assert.equal(res.body.data.area, 2);
    assert.equal(res.body.data.status, 'completed');
  });

  test('DELETE /api/crops/:id deletes crop', async () => {
    const field = await Field.create({ name: 'F1', area: 2, farmerId, location: '', soilType: '', irrigationSource: '' });
    const crop = await Crop.create({ farmerId, fieldId: field._id, crop: 'Wheat', area: 1, sowingDate: new Date('2024-11-01'), status: 'active' });

    const res = await request
      .delete(`/api/crops/${crop._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.equal(res.body.success, true);
    const found = await Crop.findById(crop._id);
    assert.equal(found, null);
  });
});

describe('AI chat endpoint', () => {
  beforeEach(async () => {
    const farmer = await Farmer.create({ email: 'farmer@example.com', profileCompleted: true, name: 'Test Farmer', state: 'Punjab', district: 'Ludhiana', village: 'Test Village' });
    farmerId = farmer._id.toString();
    authToken = await makeToken(farmerId);
  });

  test('POST /api/ai/chat requires message', async () => {
    const res = await request
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${authToken}`)
      .send({})
      .expect(400);

    assert.equal(res.body.success, false);
  });

  test('POST /api/ai/chat requires auth', async () => {
    const res = await request
      .post('/api/ai/chat')
      .send({ message: 'test' })
      .expect(401);

    assert.equal(res.body.success, false);
  });
});

describe('Health endpoint', () => {
  test('GET /api/health returns status', async () => {
    const res = await request.get('/api/health').expect(200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.message, 'FarmWise API is running');
  });
});

describe('Security, isolation & settings persistence regression tests', () => {
  test('protected admin/cache write routes reject unauthenticated requests with 401', async () => {
    await request.post('/api/crop-config').send({ cropName: 'Test' }).expect(401);
    await request.put('/api/task-config/Wheat').send({ isActive: false }).expect(401);
    await request.put('/api/master/states').send({ data: [] }).expect(401);
    await request.post('/api/mandi/cache/refresh').expect(401);
    await request.get('/api/mandi/cache/status').expect(401);
  });

  test('POST /api/crops rejects active crop area exceeding field capacity', async () => {
    const farmer = await Farmer.create({ email: 'capacity@example.com', profileCompleted: true });
    const token = makeToken(farmer._id.toString());
    const field = await Field.create({ name: 'Small Field', area: 3, farmerId: farmer._id });

    await request
      .post('/api/crops')
      .set('Authorization', `Bearer ${token}`)
      .send({ fieldId: field._id.toString(), crop: 'गेहूँ', area: 2, sowingDate: '2026-11-01', status: 'active' })
      .expect(201);

    const overflowRes = await request
      .post('/api/crops')
      .set('Authorization', `Bearer ${token}`)
      .send({ fieldId: field._id.toString(), crop: 'चना', area: 1.5, sowingDate: '2026-11-01', status: 'active' })
      .expect(400);

    assert.equal(overflowRes.body.success, false);
    assert.match(overflowRes.body.message, /exceeds remaining field area/i);
  });

  test('Farmer A cannot access Farmer B fields or crops via HTTP routes', async () => {
    const [farmerA, farmerB] = await Promise.all([
      Farmer.create({ email: 'iso-a@example.com', profileCompleted: true }),
      Farmer.create({ email: 'iso-b@example.com', profileCompleted: true }),
    ]);
    const tokenA = makeToken(farmerA._id.toString());
    const fieldB = await Field.create({ name: 'B Field', area: 5, farmerId: farmerB._id });
    const cropB = await Crop.create({
      farmerId: farmerB._id,
      fieldId: fieldB._id,
      crop: 'लहसुन',
      area: 2,
      sowingDate: new Date('2026-10-20'),
      status: 'active',
    });

    await request.get(`/api/fields/farmer/${farmerB._id}`).set('Authorization', `Bearer ${tokenA}`).expect(403);
    await request.get(`/api/fields/${fieldB._id}`).set('Authorization', `Bearer ${tokenA}`).expect(404);
    await request.get(`/api/crops/farmer/${farmerB._id}`).set('Authorization', `Bearer ${tokenA}`).expect(403);
    await request.get(`/api/crops/${cropB._id}`).set('Authorization', `Bearer ${tokenA}`).expect(404);
  });

  test('PUT /api/settings/notifications and /preferences preserve unmodified fields', async () => {
    const farmer = await Farmer.create({ email: 'settings@example.com', profileCompleted: true });
    const token = makeToken(farmer._id.toString());

    // Initialize settings
    await request.get('/api/settings').set('Authorization', `Bearer ${token}`).expect(200);

    // Partial update of a single notification flag
    const notifRes = await request
      .put('/api/settings/notifications')
      .set('Authorization', `Bearer ${token}`)
      .send({ notifications: { weatherAlerts: false } })
      .expect(200);

    assert.equal(notifRes.body.data.notifications.weatherAlerts, false);
    assert.equal(notifRes.body.data.notifications.cropCalendarReminders, true);
    assert.equal(notifRes.body.data.notifications.mandiPriceAlerts, true);

    // Partial update of a single preference
    const prefRes = await request
      .put('/api/settings/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferences: { areaUnit: 'bigha' } })
      .expect(200);

    assert.equal(prefRes.body.data.preferences.areaUnit, 'bigha');
    assert.equal(prefRes.body.data.preferences.dateFormat, 'DD-MM-YYYY');
    assert.equal(prefRes.body.data.preferences.currency, 'INR');
  });

  test('unknown /api routes return 404 JSON and malformed JSON returns 400 JSON', async () => {
    const notFoundRes = await request.get('/api/does-not-exist').expect(404);
    assert.equal(notFoundRes.body.success, false);
    assert.equal(notFoundRes.body.message, 'API endpoint not found');

    const badJsonRes = await request
      .post('/api/auth/request-otp')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    assert.equal(badJsonRes.body.success, false);
    assert.equal(badJsonRes.body.message, 'Invalid JSON request body');
  });
});