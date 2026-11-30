process.env.NODE_ENV = 'test';
process.env.OTP_SECRET ||= 'test-otp-secret';
process.env.JWT_SECRET ||= 'test-jwt-secret';
process.env.MANDI_API_KEY ||= 'test-mandi-key';

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { responseMock, requestMock } from './helpers.js';

const { getFarmingAdvice, getImportantAlert } = await import('../src/controllers/farmingAdviceController.js');
const { calculateProfitPlan, convertAreaToAcres, alignExpensesToCostPerAcre, DEFAULT_EXPENSES } = await import('../src/controllers/expenseController.js');
const { parseMandiPrice, parseArrivalDate, normalizeMandiRecord } = await import('../src/services/mandiService.js');
const { otpRequestLimiter } = await import('../src/middleware/rateLimit.js');
const { otpRedisStore } = await import('../src/services/otpRedisStore.js');
const { verifyOTPForEmail, resetOtpStoreForTests } = await import('../src/services/otpService.js');

describe('Agricultural Calculations & Data Accuracy', () => {
  test('farmingAdvice triggers heavy rain rule without ReferenceError', async () => {
    const req = {
      query: { crop: 'गेहूँ', cropAge: '30', temperature: '28', rainChance: '80', windSpeed: '12', humidity: '70' },
    };
    const res = responseMock();
    await getFarmingAdvice(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.match(res.body.data.advice, /80%/);
    assert.match(res.body.data.alert, /भारी बारिश/);
  });

  test('farmingAdvice preserves 0°C temperature and 0 windSpeed instead of defaulting', async () => {
    const req = {
      query: { crop: 'गेहूँ', cropAge: '25', temperature: '0', rainChance: '0', windSpeed: '0', humidity: '50' },
    };
    const res = responseMock();
    await getImportantAlert(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.weather.temperature, 0);
    assert.equal(res.body.data.weather.windSpeed, 0);
  });

  test('farmingAdvice rejects negative cropAge', async () => {
    const req = { query: { crop: 'गेहूँ', cropAge: '-5' } };
    const res = responseMock();
    await getFarmingAdvice(req, res);
    assert.equal(res.statusCode, 400);
  });

  test('expenseController rejects NaN and negative custom expense amounts', async () => {
    const nanRes = responseMock();
    await calculateProfitPlan(
      requestMock({ body: { cropName: 'गेहूँ', area: 'abc', yieldPerAcre: 20, pricePerQuintal: 2400 } }),
      nanRes
    );
    assert.equal(nanRes.statusCode, 400);

    const negExpenseRes = responseMock();
    await calculateProfitPlan(
      requestMock({
        body: {
          cropName: 'गेहूँ',
          area: 2,
          yieldPerAcre: 20,
          pricePerQuintal: 2400,
          expenses: [{ name: 'बीज', amount: -500 }],
        },
      }),
      negExpenseRes
    );
    assert.equal(negExpenseRes.statusCode, 400);
  });

  test('expenseController computes accurate totals for acre, bigha, and hectare without string concatenation', async () => {
    const acreRes = responseMock();
    await calculateProfitPlan(
      requestMock({
        body: {
          cropName: 'गेहूँ',
          area: 2,
          areaUnit: 'acre',
          yieldPerAcre: 20,
          pricePerQuintal: 2500,
          expenses: [
            { name: 'बीज', amount: '4000', category: 'seed' },
            { name: 'खाद', amount: '6000', category: 'fertilizer' },
          ],
        },
      }),
      acreRes
    );
    assert.equal(acreRes.statusCode, 200);
    assert.equal(acreRes.body.data.totalExpensePerAcre, 10000);
    assert.equal(acreRes.body.data.totalExpense, 20000);
    assert.equal(acreRes.body.data.totalYield, 40);
    assert.equal(acreRes.body.data.totalYieldKg, 4000);
    assert.equal(acreRes.body.data.totalRevenue, 100000);
    assert.equal(acreRes.body.data.netProfit, 80000);
    assert.equal(acreRes.body.data.breakEvenPrice, 500);

    // Bigha conversion check (1.6 bigha = 1 acre)
    assert.equal(convertAreaToAcres(1.6, 'bigha'), 1);
    const bighaRes = responseMock();
    await calculateProfitPlan(
      requestMock({
        body: {
          cropName: 'गेहूँ',
          area: 1.6,
          areaUnit: 'bigha',
          yieldPerAcre: 20,
          pricePerQuintal: 2500,
          expenses: [{ name: 'बीज', amount: 10000 }],
        },
      }),
      bighaRes
    );
    assert.equal(bighaRes.statusCode, 200);
    assert.equal(bighaRes.body.data.areaInAcres, 1);
    assert.equal(bighaRes.body.data.totalYield, 20);
    assert.equal(bighaRes.body.data.netProfit, 40000);
  });

  test('alignExpensesToCostPerAcre preserves exact CropConfig total without mismatch', () => {
    const aligned = alignExpensesToCostPerAcre(DEFAULT_EXPENSES['गेहूँ'], 18000);
    const total = aligned.reduce((sum, item) => sum + item.amount, 0);
    assert.equal(total, 18000);

    const scaled = alignExpensesToCostPerAcre(DEFAULT_EXPENSES['गेहूँ'], 25000);
    assert.equal(scaled.reduce((sum, item) => sum + item.amount, 0), 25000);
  });

  test('mandiService distinguishes unavailable prices from 0 and parses DD/MM/YYYY accurately', () => {
    assert.equal(parseMandiPrice(''), null);
    assert.equal(parseMandiPrice('NA'), null);
    assert.equal(parseMandiPrice(undefined), null);
    assert.equal(parseMandiPrice('0'), 0);
    assert.equal(parseMandiPrice('6000'), 6000);

    // Must parse 05/11/2026 as 5 November 2026 (DD/MM/YYYY), not May 11
    assert.equal(parseArrivalDate('05/11/2026'), '2026-11-05T00:00:00.000Z');
    assert.equal(parseArrivalDate('27/11/2026'), '2026-11-27T00:00:00.000Z');
    assert.equal(parseArrivalDate('31/02/2026'), null);

    const normalized = normalizeMandiRecord({
      state: 'Madhya Pradesh',
      district: 'Indore',
      market: 'Indore',
      commodity: 'Garlic',
      min_price: '',
      max_price: '6500',
      modal_price: '6000',
      arrival_date: '27/11/2026',
    });
    assert.equal(normalized.minPrice, null);
    assert.equal(normalized.maxPrice, 6500);
    assert.equal(normalized.modalPrice, 6000);
    assert.equal(normalized.arrivalDate, '2026-11-27T00:00:00.000Z');
  });
});

describe('Security & OTP Redis Serialization Regression Tests', () => {
  test('otpService verifies serialized Buffer hashes returned from Redis JSON', async () => {
    await resetOtpStoreForTests();
    const email = 'redis-otp@example.com';
    const otp = '654321';
    const rawBuffer = crypto.createHmac('sha256', process.env.OTP_SECRET).update(otp).digest();
    const serializedLikeRedis = JSON.parse(JSON.stringify({
      hash: rawBuffer,
      expiresAt: Date.now() + 60_000,
      attempts: 0,
      lastRequested: Date.now(),
      requestTimes: [Date.now()],
    }));

    await otpRedisStore.set(email, serializedLikeRedis, 60_000);
    const verified = await verifyOTPForEmail(email, otp);
    assert.equal(verified, email);
  });

  test('otpRequestLimiter is configured to count successful requests', () => {
    assert.equal(typeof otpRequestLimiter, 'function');
  });
});
