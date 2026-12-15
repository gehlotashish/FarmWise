import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMandiDistrictName, normalizeMandiStateName } from './mandiFilters.js';

test('normalizes Hindi MP and Indore names to Agmarknet English filter values', () => {
  assert.equal(normalizeMandiStateName('मध्य प्रदेश'), 'Madhya Pradesh');
  assert.equal(normalizeMandiStateName('MP'), 'Madhya Pradesh');
  assert.equal(normalizeMandiStateName('Madhya Pradesh'), 'Madhya Pradesh');
  assert.equal(normalizeMandiDistrictName('इंदौर'), 'Indore');
  assert.equal(normalizeMandiDistrictName('indore'), 'Indore');
  assert.equal(normalizeMandiDistrictName(''), '');
});
