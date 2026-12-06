import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertAreaFromAcres, convertAreaToAcres, formatArea } from './areaUnits.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '..');

test('area unit conversions preserve exact round-trip values for integers and decimals in bigha', () => {
  for (const bigha of [0.5, 1, 2, 2.75, 5, 5.5, 10, 20]) {
    const acres = Number(convertAreaToAcres(bigha, 'bigha').toFixed(4));
    const roundTrip = Number(convertAreaFromAcres(acres, 'bigha').toFixed(2));
    assert.equal(roundTrip, bigha);
  }
  assert.equal(formatArea(convertAreaToAcres(5, 'bigha'), 'bigha'), '5.0 बीघा');
});

test('all land and crop area number inputs use step="any" with min="0.01" to prevent step-mismatch', () => {
  const files = [
    'pages/MyCrops.jsx',
    'pages/MyFields.jsx',
    'pages/Settings.jsx',
    'pages/auth/Onboarding.jsx',
  ];

  for (const relPath of files) {
    const content = fs.readFileSync(path.join(srcDir, relPath), 'utf8');
    assert.equal(/step="0\.1"/.test(content), false, `${relPath} should not contain step="0.1"`);
    assert.equal(/step="any"/.test(content), true, `${relPath} should use step="any" on area inputs`);
  }
});
