import test from 'node:test';
import assert from 'node:assert/strict';
import { responseMock, requestMock, expectStatus } from './helpers.js';
import { createCrop, getCropsByFarmerId, updateCrop, deleteCrop } from '../src/controllers/cropController.js';
import { createField, getFieldById, updateField } from '../src/controllers/fieldController.js';

const farmerA = '507f1f77bcf86cd799439011';
const farmerB = '507f1f77bcf86cd799439012';
const fieldA = '507f1f77bcf86cd799439021';
const cropA = '507f1f77bcf86cd799439031';

test('Farmer A cannot access Farmer B crop list', async () => {
  const response = responseMock();
  await getCropsByFarmerId(requestMock({ userId: farmerA, params: { farmerId: farmerB } }), response);
  expectStatus(response, 403);
});

test('crop creation requires an authenticated farmer-owned field', async () => {
  const response = responseMock();
  await createCrop(requestMock({ userId: farmerA, body: { fieldId: 'invalid', crop: 'Wheat', area: 1, sowingDate: '2026-01-01' } }), response);
  expectStatus(response, 400);
});

test('crop update rejects invalid IDs before any database operation', async () => {
  const response = responseMock();
  await updateCrop(requestMock({ userId: farmerA, params: { id: 'invalid' }, body: { farmerId: farmerB } }), response);
  expectStatus(response, 400);
});

test('crop delete rejects invalid IDs before any database operation', async () => {
  const response = responseMock();
  await deleteCrop(requestMock({ userId: farmerA, params: { id: 'invalid' } }), response);
  expectStatus(response, 400);
});

test('field access rejects invalid IDs before any database operation', async () => {
  const response = responseMock();
  await getFieldById(requestMock({ userId: farmerA, params: { id: 'invalid' } }), response);
  expectStatus(response, 400);
});

test('field update rejects invalid IDs before any database operation', async () => {
  const response = responseMock();
  await updateField(requestMock({ userId: farmerA, params: { id: 'invalid' }, body: { farmerId: farmerB } }), response);
  expectStatus(response, 400);
});

test('field creation rejects missing required fields', async () => {
  const response = responseMock();
  await createField(requestMock({ userId: farmerA, body: { farmerId: farmerB } }), response);
  expectStatus(response, 400);
});

assert.ok(fieldA && cropA);
