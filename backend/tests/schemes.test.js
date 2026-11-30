process.env.NODE_ENV = 'test';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/farmwise-schemes-test';
process.env.FREE_LLM_API_BASE_URL = 'http://127.0.0.1:31415';
process.env.FREE_LLM_API_KEY = 'test';
process.env.MANDI_API_KEY = 'test';

import test, { before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Scheme from '../src/models/Scheme.js';

const TEST_DB = 'mongodb://127.0.0.1:27017/farmwise-schemes-test';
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
  await Scheme.syncIndexes();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Scheme.deleteMany({});
});

describe('Government Schemes API (/api/schemes)', () => {
  test('auto-seeds default schemes and supports category and search filters', async () => {
    const res = await request.get('/api/schemes').expect(200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data));
    assert.ok(res.body.data.length >= 4);

    const incomeRes = await request.get('/api/schemes?category=income').expect(200);
    assert.ok(incomeRes.body.data.length >= 1);
    assert.ok(incomeRes.body.data.every((s) => s.category === 'income'));

    const searchRes = await request.get('/api/schemes?search=PM-KISAN').expect(200);
    assert.equal(searchRes.body.data.length, 1);
    assert.equal(searchRes.body.data[0].slug, 'pm-kisan');
  });

  test('POST /api/schemes requires auth, validates input, and prevents duplicate slugs', async () => {
    const payload = {
      slug: 'mp-solar-pump',
      badge: 'सौर ऊर्जा',
      title: 'सोलर पंप अनुदान योजना',
      description: 'सिंचाई के लिए सोलर पंप पर अनुदान।',
      eligibility: 'मध्य प्रदेश के किसान',
      category: 'irrigation',
      state: 'मध्य प्रदेश',
      link: 'https://pmkusum.mnre.gov.in/',
    };

    await request.post('/api/schemes').send(payload).expect(401);

    const token = makeToken(new mongoose.Types.ObjectId().toString());
    const created = await request
      .post('/api/schemes')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)
      .expect(201);
    assert.equal(created.body.data.slug, 'mp-solar-pump');

    await request
      .post('/api/schemes')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)
      .expect(409);

    await request
      .post('/api/schemes')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...payload, slug: 'bad-url', link: 'not-a-url' })
      .expect(400);
  });
});
