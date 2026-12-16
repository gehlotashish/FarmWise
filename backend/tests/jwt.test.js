import test, { beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

const originalSecret = process.env.JWT_SECRET;

const response = () => ({
  statusCode: 200,
  body: undefined,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

let authService;
let protect;

beforeEach(async () => {
  process.env.JWT_SECRET = 'test-only-jwt-secret';
  authService = await import('../src/services/authService.js');
  protect = (await import('../src/middleware/auth.js')).default;
});

afterEach(() => {
  process.env.JWT_SECRET = 'test-only-jwt-secret';
});

after(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

test('JWT generates and verifies a valid token with 30-day default lifetime', () => {
  const token = authService.generateToken('507f1f77bcf86cd799439011');
  const payload = authService.verifyToken(token);
  assert.equal(payload.id, '507f1f77bcf86cd799439011');
  assert.ok(payload.exp && payload.iat);
  assert.ok(payload.exp - payload.iat >= 29 * 24 * 60 * 60);
});

test('JWT rejects an invalid token', () => {
  assert.throws(() => authService.verifyToken('not-a-token'));
});

test('JWT rejects an expired token', () => {
  const token = jwt.sign({ id: 'user' }, process.env.JWT_SECRET, { expiresIn: -1 });
  assert.throws(() => authService.verifyToken(token), /expired/);
});

test('JWT generation rejects a missing secret', () => {
  delete process.env.JWT_SECRET;
  assert.throws(() => authService.generateToken('user'), /JWT_SECRET/);
});

test('protected middleware rejects a missing token', () => {
  const req = { get: () => undefined };
  const res = response();
  protect(req, res, () => assert.fail('next should not be called'));
  assert.equal(res.statusCode, 401);
});

test('protected middleware rejects an invalid token', () => {
  const req = { get: () => 'Bearer invalid' };
  const res = response();
  protect(req, res, () => assert.fail('next should not be called'));
  assert.equal(res.statusCode, 401);
});

test('protected middleware accepts a valid token', () => {
  const token = authService.generateToken('507f1f77bcf86cd799439011');
  const req = { get: () => `Bearer ${token}` };
  const res = response();
  let nextCalled = false;
  protect(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.user.id, '507f1f77bcf86cd799439011');
});

if (originalSecret === undefined) delete process.env.JWT_SECRET;
