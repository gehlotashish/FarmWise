import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.OTP_SECRET ||= 'test-only-otp-secret';

const otp = await import('../src/services/otpService.js');

const email = 'farmer@example.com';

beforeEach(async () => await otp.resetOtpStoreForTests());

test('OTP generates exactly six digits', async () => {
  const { otp: code } = await otp.generateOTPForEmail(email);
  assert.match(code, /^\d{6}$/);
});

test('OTP rejects invalid email addresses', async () => {
  await assert.rejects(otp.generateOTPForEmail('not-an-email'), /Invalid email address/);
  await assert.rejects(otp.generateOTPForEmail('12345'), /Invalid email address/);
});

test('OTP verifies the correct code and cannot be reused', async () => {
  const { otp: code } = await otp.generateOTPForEmail(email);
  assert.equal(await otp.verifyOTPForEmail(email, code), email);
  await assert.rejects(otp.verifyOTPForEmail(email, code), /expired or not found/);
});

test('OTP rejects an incorrect code', async () => {
  await otp.generateOTPForEmail(email);
  await assert.rejects(otp.verifyOTPForEmail(email, '000000'), /Invalid OTP/);
});

test('OTP rejects an expired code', async () => {
  const { otp: code } = await otp.generateOTPForEmail(email);
  const state = await otp.getOtpStateForTests(email);
  state.expiresAt = Date.now() - 1;
  await assert.rejects(otp.verifyOTPForEmail(email, code), /expired/);
});

test('OTP enforces resend cooldown', async () => {
  await otp.generateOTPForEmail(email);
  await assert.rejects(otp.generateOTPForEmail(email), /cooldown/);
});

test('OTP enforces maximum verification attempts', async () => {
  await otp.generateOTPForEmail(email);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await assert.rejects(otp.verifyOTPForEmail(email, '000000'), /Invalid OTP/);
  }
  await assert.rejects(otp.verifyOTPForEmail(email, '000000'), /expired or not found|Maximum/);
});

test('OTP request rate limit is enforced with independent OTP state', async () => {
  for (let request = 0; request < 5; request += 1) {
    if (request > 0) {
      const state = await otp.getOtpStateForTests(email);
      state.lastRequested = Date.now() - 61_000;
    }
    await otp.generateOTPForEmail(email);
  }
  const state = await otp.getOtpStateForTests(email);
  state.lastRequested = Date.now() - 61_000;
  await assert.rejects(otp.generateOTPForEmail(email), /Too many OTP requests/);
});
