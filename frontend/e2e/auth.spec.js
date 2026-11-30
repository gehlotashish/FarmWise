import { test, expect } from '@playwright/test';

test.describe('Authentication flow', () => {
  test('login page renders and validates email input', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('FarmWise में आपका स्वागत है')).toBeVisible();
    // Empty submit should not navigate
    await page.click('button.login-button');
    // Still on login page
    await expect(page).toHaveURL(/login/);
  });

  test('entering invalid email shows inline validation error', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.fill('#email', 'invalid');
    await page.click('button.login-button');
    await expect(page.locator('[role="alert"]')).toContainText('सही ईमेल एड्रेस');
  });

  test('full OTP flow reaches profile page (dev mode)', async ({ page }, testInfo) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    const email = `e2e-auth-${testInfo.project.name}-${Date.now()}@example.com`;
    await page.fill('#email', email);
    await page.click('button.login-button');
    await expect(page).toHaveURL(/otp/);
    // Dev OTP should be visible
    const devOtpEl = page.locator('.dev-otp');
    await expect(devOtpEl).toBeVisible();
    const text = await devOtpEl.textContent();
    const match = text.match(/(\d{6})/);
    expect(match).not.toBeNull();
    const otp = match[1];
    await page.fill('#otp', otp);
    await page.click('button.verify-button');
    await expect(page).toHaveURL(/profile/);
  });
});