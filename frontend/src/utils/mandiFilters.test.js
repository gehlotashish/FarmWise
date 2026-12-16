import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMandiDistrictName, normalizeMandiStateName } from './mandiFilters.js';
import { fetchMandiDirectFromDataGov } from '../services/mandiDirectService.js';

test('normalizes Hindi MP and Indore names to Agmarknet English filter values', () => {
  assert.equal(normalizeMandiStateName('मध्य प्रदेश'), 'Madhya Pradesh');
  assert.equal(normalizeMandiStateName('MP'), 'Madhya Pradesh');
  assert.equal(normalizeMandiStateName('Madhya Pradesh'), 'Madhya Pradesh');
  assert.equal(normalizeMandiDistrictName('इंदौर'), 'Indore');
  assert.equal(normalizeMandiDistrictName('indore'), 'Indore');
  assert.equal(normalizeMandiDistrictName(''), '');
});

test('fetchMandiDirectFromDataGov normalizes data.gov.in MP/Indore prices cleanly', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /filters%5Bstate%5D=Madhya\+Pradesh/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        total: 1,
        updated_date: '2026-12-16T04:00:00Z',
        records: [
          {
            state: 'Madhya Pradesh',
            district: 'Indore',
            market: 'Indore APMC',
            commodity: 'Onion',
            variety: 'Red',
            grade: 'FAQ',
            min_price: '1200',
            max_price: '2100',
            modal_price: '1700',
            arrival_date: '16/12/2026',
          },
        ],
      }),
    };
  };

  try {
    const res = await fetchMandiDirectFromDataGov({ state: 'Madhya Pradesh' });
    assert.equal(res.success, true);
    assert.equal(res.meta.direct, true);
    assert.equal(res.data.length, 1);
    assert.equal(res.data[0].crop, 'Onion');
    assert.equal(res.data[0].modalPrice, 1700);
    assert.equal(res.data[0].arrivalDate, '2026-12-16T00:00:00.000Z');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
