// Set test env BEFORE importing ANY modules that require them
process.env.NODE_ENV = 'test';
process.env.ENABLE_DEV_OTP = 'true';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/farmwise-completed-tasks-test';
process.env.FREE_LLM_API_BASE_URL = 'http://127.0.0.1:31415';
process.env.FREE_LLM_API_KEY = 'test';
process.env.MANDI_API_KEY = 'test';

import test, { before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import Farmer from '../src/models/Farmer.js';
import Field from '../src/models/Field.js';
import Crop from '../src/models/Crop.js';
import CompletedTask from '../src/models/CompletedTask.js';

const TEST_DB = 'mongodb://127.0.0.1:27017/farmwise-completed-tasks-test';
let request;
let app;

function makeToken(farmerId) {
  return jwt.sign({ id: farmerId }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 5000 });
  const mod = await import('../src/app.js');
  app = mod.default;
  request = supertest(app);
  await CompletedTask.syncIndexes();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Promise.all([
    CompletedTask.deleteMany({}),
    Crop.deleteMany({}),
    Field.deleteMany({}),
    Farmer.deleteMany({}),
  ]);
});

async function createFarmerWithCrop(email, cropName = 'गेहूँ') {
  const farmer = await Farmer.create({ email, profileCompleted: true, name: 'Test Farmer' });
  const field = await Field.create({
    farmerId: farmer._id,
    name: 'उत्तरी खेत',
    area: 4,
    location: 'Indore, Madhya Pradesh',
  });
  const crop = await Crop.create({
    farmerId: farmer._id,
    fieldId: field._id,
    crop: cropName,
    area: 2,
    sowingDate: new Date('2026-11-01'),
    status: 'active',
  });
  const token = makeToken(farmer._id.toString());
  return { farmer, field, crop, token };
}

describe('Completed Tasks API (/api/completed-tasks)', () => {
  test('requires valid JWT authentication on all endpoints', async () => {
    const fakeCropId = new mongoose.Types.ObjectId().toString();

    await request.get('/api/completed-tasks').expect(401);
    await request
      .post('/api/completed-tasks')
      .send({ cropId: fakeCropId, taskId: 'wheat-water-early' })
      .expect(401);
    await request
      .delete(`/api/completed-tasks/${fakeCropId}/wheat-water-early`)
      .expect(401);

    await request
      .get('/api/completed-tasks')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);
  });

  test('marks task as completed, fetches for farmer, marks incomplete, and re-completes', async () => {
    const { farmer, field, crop, token } = await createFarmerWithCrop('owner@example.com');

    const createRes = await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cropId: crop._id.toString(),
        fieldId: field._id.toString(),
        taskId: 'wheat-water-early',
        taskTitle: 'हल्की सिंचाई करें',
        taskType: 'water',
      })
      .expect(201);

    assert.equal(createRes.body.success, true);
    assert.equal(createRes.body.data.farmerId, farmer._id.toString());
    assert.equal(createRes.body.data.cropId, crop._id.toString());
    assert.equal(createRes.body.data.fieldId, field._id.toString());
    assert.equal(createRes.body.data.taskId, 'wheat-water-early');
    assert.equal(createRes.body.data.taskTitle, 'हल्की सिंचाई करें');
    assert.ok(createRes.body.data.completedAt);

    // Fetch completed tasks for farmer
    const listRes = await request
      .get('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    assert.equal(listRes.body.success, true);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.data[0].taskId, 'wheat-water-early');

    // Filter by cropId and fieldId
    const filteredRes = await request
      .get(`/api/completed-tasks?cropId=${crop._id.toString()}&fieldId=${field._id.toString()}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    assert.equal(filteredRes.body.data.length, 1);

    // Mark task incomplete
    const deleteRes = await request
      .delete(`/api/completed-tasks/${crop._id.toString()}/wheat-water-early`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    assert.equal(deleteRes.body.success, true);
    assert.equal(await CompletedTask.countDocuments({ farmerId: farmer._id }), 0);

    // Deleting again returns 404
    await request
      .delete(`/api/completed-tasks/${crop._id.toString()}/wheat-water-early`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    // Can re-complete after marking incomplete
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cropId: crop._id.toString(),
        taskId: 'wheat-water-early',
      })
      .expect(201);
  });

  test('prevents duplicate task completion records for same farmer, crop, and task', async () => {
    const { farmer, field, crop, token } = await createFarmerWithCrop('dup@example.com');

    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cropId: crop._id.toString(),
        fieldId: field._id.toString(),
        taskId: 'wheat-fertilizer-tillering',
      })
      .expect(201);

    const dupRes = await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cropId: crop._id.toString(),
        fieldId: field._id.toString(),
        taskId: 'wheat-fertilizer-tillering',
      })
      .expect(409);

    assert.equal(dupRes.body.success, false);
    assert.equal(
      await CompletedTask.countDocuments({
        farmerId: farmer._id,
        cropId: crop._id,
        taskId: 'wheat-fertilizer-tillering',
      }),
      1
    );

    // Same taskId on a DIFFERENT crop of the same farmer is allowed
    const secondCrop = await Crop.create({
      farmerId: farmer._id,
      fieldId: field._id,
      crop: 'गेहूँ',
      area: 1,
      sowingDate: new Date('2026-11-10'),
      status: 'active',
    });

    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cropId: secondCrop._id.toString(),
        taskId: 'wheat-fertilizer-tillering',
      })
      .expect(201);

    assert.equal(await CompletedTask.countDocuments({ farmerId: farmer._id }), 2);
  });

  test('enforces strict farmer ownership across read, create, and delete', async () => {
    const owner = await createFarmerWithCrop('farmer-a@example.com', 'लहसुन');
    const intruder = await createFarmerWithCrop('farmer-b@example.com', 'सोयाबीन');

    // Intruder cannot complete a task on owner's crop
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${intruder.token}`)
      .send({
        cropId: owner.crop._id.toString(),
        taskId: 'garlic-water-1',
      })
      .expect(403);

    // Owner marks task completed
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        cropId: owner.crop._id.toString(),
        taskId: 'garlic-water-1',
      })
      .expect(201);

    // Intruder cannot see owner's completed tasks
    const intruderList = await request
      .get('/api/completed-tasks')
      .set('Authorization', `Bearer ${intruder.token}`)
      .expect(200);
    assert.equal(intruderList.body.data.length, 0);

    // Intruder cannot filter by owner's cropId
    await request
      .get(`/api/completed-tasks?cropId=${owner.crop._id.toString()}`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .expect(403);

    // Intruder cannot delete owner's completed task
    await request
      .delete(`/api/completed-tasks/${owner.crop._id.toString()}/garlic-water-1`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .expect(403);

    // Owner's record remains intact
    assert.equal(await CompletedTask.countDocuments({ farmerId: owner.farmer._id }), 1);
  });

  test('validates invalid IDs, mismatched fieldId, and cleans up on crop deletion', async () => {
    const { farmer, crop, token } = await createFarmerWithCrop('cleanup@example.com');
    const otherField = await Field.create({
      farmerId: farmer._id,
      name: 'दक्षिणी खेत',
      area: 3,
      location: 'Indore',
    });

    // Invalid cropId
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ cropId: 'not-an-id', taskId: 'task-1' })
      .expect(400);

    // Mismatched fieldId
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cropId: crop._id.toString(),
        fieldId: otherField._id.toString(),
        taskId: 'task-1',
      })
      .expect(400);

    // Non-existent cropId
    const missingCropId = new mongoose.Types.ObjectId().toString();
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ cropId: missingCropId, taskId: 'task-1' })
      .expect(404);

    // Mark task completed, then delete crop -> CompletedTask must be cleaned up
    await request
      .post('/api/completed-tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ cropId: crop._id.toString(), taskId: 'task-cleanup' })
      .expect(201);

    assert.equal(await CompletedTask.countDocuments({ cropId: crop._id }), 1);

    await request
      .delete(`/api/crops/${crop._id.toString()}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    assert.equal(await CompletedTask.countDocuments({ cropId: crop._id }), 0);
  });
});
