process.env.NODE_ENV = 'test';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';
process.env.MANDI_API_KEY = 'test-mandi-key';

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';

import MandiSnapshot from '../src/models/MandiSnapshot.js';
import {
  clearMandiCache,
  fetchMandiPrices,
  resetMandiInternalStateForTests,
  setMandiFetchForTests,
} from '../src/services/mandiService.js';

const TEST_DB = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';

let app;
let request;

describe('Mandi Reliability, MongoDB Snapshot Cache & CEDA Failover Tests', () => {
  before(async () => {
    await mongoose.connect(TEST_DB);
    const mod = await import('../src/app.js');
    app = mod.default;
    request = supertest(app);
  });

  after(async () => {
    setMandiFetchForTests(null);
    resetMandiInternalStateForTests();
    await MandiSnapshot.deleteMany({});
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    setMandiFetchForTests(null);
    resetMandiInternalStateForTests();
    await clearMandiCache();
    await MandiSnapshot.deleteMany({});
    delete process.env.CEDA_API_KEY;
    delete process.env.MANDI_PROVIDER;
  });

  it('serves /api/mandi/states and /api/mandi/commodities without hitting upstream API (never 502)', async () => {
    let upstreamCalls = 0;
    setMandiFetchForTests(async () => {
      upstreamCalls += 1;
      throw new Error('Upstream should not be called for states/commodities');
    });

    const [statesRes, commoditiesRes] = await Promise.all([
      request.get('/api/mandi/states'),
      request.get('/api/mandi/commodities?state=Madhya%20Pradesh'),
    ]);

    assert.equal(statesRes.status, 200);
    assert.equal(statesRes.body.success, true);
    assert.ok(statesRes.body.data.includes('Madhya Pradesh'));

    assert.equal(commoditiesRes.status, 200);
    assert.equal(commoditiesRes.body.success, true);
    assert.ok(commoditiesRes.body.data.includes('Soyabean'));
    assert.ok(commoditiesRes.body.data.includes('Garlic'));
    assert.equal(upstreamCalls, 0);
  });

  it('persists Indore mandi snapshot in MongoDB and falls back to stale cache when upstream returns 429 or times out', async () => {
    let fetchCount = 0;
    setMandiFetchForTests(async () => {
      fetchCount += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          total: 2,
          updated_date: '2026-12-15T06:00:00Z',
          records: [
            {
              state: 'Madhya Pradesh',
              district: 'Indore',
              market: 'Indore',
              commodity: 'Soyabean',
              variety: 'Yellow',
              min_price: '4100',
              max_price: '4450',
              modal_price: '4300',
              arrival_date: '15/12/2026',
            },
            {
              state: 'Madhya Pradesh',
              district: 'Indore',
              market: 'Sanwer',
              commodity: 'Wheat',
              variety: 'Lokwan',
              min_price: '2400',
              max_price: '2750',
              modal_price: '2600',
              arrival_date: '15/12/2026',
            },
          ],
        }),
      };
    });

    const liveRes = await request.get('/api/mandi/prices?state=Madhya%20Pradesh&district=Indore');
    assert.equal(liveRes.status, 200);
    assert.equal(liveRes.body.data.length, 2);
    assert.equal(liveRes.body.meta.stale, false);
    assert.equal(fetchCount, 1);

    // Clear in-memory cache and age the MongoDB snapshot past fresh TTL, then simulate upstream 429
    await clearMandiCache();
    await MandiSnapshot.updateMany({}, { $set: { fetchedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) } });

    setMandiFetchForTests(async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    }));

    const staleRes = await request.get('/api/mandi/prices?state=Madhya%20Pradesh&district=Indore');
    assert.equal(staleRes.status, 200);
    assert.equal(staleRes.body.meta.stale, true);
    assert.equal(staleRes.body.data.length, 2);
    assert.equal(staleRes.body.data[0].market, 'Indore');
    assert.equal(staleRes.body.data[0].modalPrice, 4300);

    // Broader fallback: querying a specific market when upstream times out filters the Indore snapshot
    const timeoutErr = new Error('aborted');
    timeoutErr.name = 'AbortError';
    setMandiFetchForTests(async () => {
      throw timeoutErr;
    });

    const marketFallbackRes = await request.get('/api/mandi/prices?state=Madhya%20Pradesh&district=Indore&market=Sanwer');
    assert.equal(marketFallbackRes.status, 200);
    assert.equal(marketFallbackRes.body.meta.stale, true);
    assert.equal(marketFallbackRes.body.data.length, 1);
    assert.equal(marketFallbackRes.body.data[0].market, 'Sanwer');
  });

  it('coalesces concurrent identical mandi requests into a single upstream call', async () => {
    let fetchCount = 0;
    setMandiFetchForTests(async () => {
      fetchCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          total: 1,
          records: [
            {
              state: 'Madhya Pradesh',
              district: 'Indore',
              market: 'Indore',
              commodity: 'Garlic',
              min_price: '5000',
              max_price: '8000',
              modal_price: '6500',
              arrival_date: '15/12/2026',
            },
          ],
        }),
      };
    });

    const [a, b, c] = await Promise.all([
      fetchMandiPrices({ state: 'Madhya Pradesh', district: 'Indore' }),
      fetchMandiPrices({ state: 'Madhya Pradesh', district: 'Indore' }),
      fetchMandiPrices({ state: 'Madhya Pradesh', district: 'Indore' }),
    ]);

    assert.equal(fetchCount, 1);
    assert.equal(a.records[0].crop, 'Garlic');
    assert.equal(b.records[0].crop, 'Garlic');
    assert.equal(c.records[0].crop, 'Garlic');
  });

  it('fails over from data.gov.in 429 to CEDA Ashoka API when CEDA_API_KEY is configured', async () => {
    process.env.CEDA_API_KEY = 'ceda-test-key';

    setMandiFetchForTests(async (url, opts) => {
      if (String(url).includes('api.data.gov.in')) {
        return { ok: false, status: 429, json: async () => ({}) };
      }
      assert.equal(opts.headers.Authorization, 'Bearer ceda-test-key');
      if (String(url).endsWith('/agmarknet/commodities')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: { type: 'success', data: [{ commodity_id: 1, commodity_name: 'Soyabean' }] },
          }),
        };
      }
      if (String(url).endsWith('/agmarknet/geographies')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: {
              type: 'success',
              data: [{
                census_state_id: 23,
                census_state_name: 'Madhya Pradesh',
                census_district_id: 439,
                census_district_name: 'Indore',
              }],
            },
          }),
        };
      }
      if (String(url).endsWith('/agmarknet/prices')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: {
              type: 'success',
              data: [{
                date: '2026-12-10T00:00:00Z',
                commodity_id: 1,
                census_state_id: 23,
                census_district_id: 439,
                market_id: 999,
                min_price: 4200,
                max_price: 4550,
                modal_price: 4400,
              }],
            },
          }),
        };
      }
      if (String(url).endsWith('/agmarknet/markets')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: { type: 'success', data: [{ market_id: 999, market_name: 'Indore APMC' }] },
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const res = await request.get('/api/mandi/prices?state=Madhya%20Pradesh&district=Indore&commodity=Soyabean');
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.source, 'CEDA Ashoka (Agmarknet)');
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].market, 'Indore APMC');
    assert.equal(res.body.data[0].modalPrice, 4400);
  });

  it('fetches state-wide Madhya Pradesh CEDA prices sequentially using 365-day lookback and retries once on 429', async () => {
    process.env.CEDA_API_KEY = 'ceda-test-key';
    const seenBodies = [];
    let pricesCalls = 0;

    setMandiFetchForTests(async (url, opts) => {
      if (String(url).includes('api.data.gov.in')) {
        return { ok: false, status: 429, json: async () => ({}) };
      }
      if (String(url).endsWith('/agmarknet/commodities')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: {
              type: 'success',
              data: [
                { commodity_id: 1, commodity_name: 'Soyabean' },
                { commodity_id: 2, commodity_name: 'Wheat' },
              ],
            },
          }),
        };
      }
      if (String(url).endsWith('/agmarknet/geographies')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: {
              type: 'success',
              data: [{
                census_state_id: 23,
                census_state_name: 'Madhya Pradesh',
                census_district_id: 439,
                census_district_name: 'Indore',
              }],
            },
          }),
        };
      }
      if (String(url).endsWith('/agmarknet/prices')) {
        pricesCalls += 1;
        if (pricesCalls === 1) {
          return {
            ok: false,
            status: 429,
            headers: { get: () => '0.05' },
            json: async () => ({}),
          };
        }
        const body = JSON.parse(opts.body);
        seenBodies.push(body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            output: {
              type: 'success',
              data: [{
                date: '2026-06-10T00:00:00Z',
                commodity_id: body.commodity_id,
                census_state_id: 23,
                census_district_id: 439,
                market_id: 999,
                min_price: 4100,
                max_price: 4400,
                modal_price: 4250,
              }],
            },
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const res = await request.get('/api/mandi/prices?state=Madhya%20Pradesh');
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.source, 'CEDA Ashoka (Agmarknet)');
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].crop, 'Soyabean');
    assert.equal(pricesCalls, 2);
    assert.equal(seenBodies.length, 1);
    const diffDays = (new Date(seenBodies[0].to_date) - new Date(seenBodies[0].from_date)) / 86400000;
    assert.ok(diffDays >= 360);
  });
});
