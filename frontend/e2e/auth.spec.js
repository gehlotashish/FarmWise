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

  test('prevents duplicate OTP clicks and allows continuing to OTP when backend email request hits cooldown or delay', async ({ page }) => {
    let otpRequestCount = 0;
    await page.route('**/api/auth/request-otp', async (route) => {
      otpRequestCount += 1;
      await new Promise((r) => setTimeout(r, 120));
      await route.fulfill({
        status: 504,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          code: 'EMAIL_TIMEOUT',
          otpPending: true,
          retryAfterSeconds: 25,
          message: 'ईमेल भेजने में समय लग रहा है।',
        }),
      });
    });

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.fill('#email', 'mobile-retry@example.com');
    const submitBtn = page.locator('button.login-button');
    await submitBtn.dblclick();

    await expect(page.locator('[role="alert"]')).toBeVisible();
    expect(otpRequestCount).toBe(1);
    await expect(submitBtn).toBeDisabled();

    const proceedExistingBtn = page.getByRole('button', { name: /पहले से प्राप्त OTP दर्ज करें/ });
    await expect(proceedExistingBtn).toBeVisible();
    await proceedExistingBtn.click();
    await expect(page).toHaveURL(/\/otp/);
    await expect(page.getByText('mobile-retry@example.com')).toBeVisible();

    // Reloading OTP page on mobile preserves email cleanly
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/otp/);
    await expect(page.getByText('mobile-retry@example.com')).toBeVisible();
  });
});