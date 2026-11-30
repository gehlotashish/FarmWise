import { test, expect } from '@playwright/test';

test.describe('Onboarding & Dashboard E2E flow', () => {
  test('new user completes 9-step onboarding and reaches dashboard cleanly', async ({ page }, testInfo) => {
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    const email = `e2e-onboard-${testInfo.project.name}-${Date.now()}@example.com`;
    await page.fill('#email', email);
    await page.click('button.login-button');
    await expect(page).toHaveURL(/otp/);

    const devOtpEl = page.locator('.dev-otp');
    await expect(devOtpEl).toBeVisible();
    const text = await devOtpEl.textContent();
    const otp = text.match(/(\d{6})/)[1];

    await page.fill('#otp', otp);
    await page.click('button.verify-button');
    await expect(page).toHaveURL(/profile/);

    // Step 2: Personal Details
    await page.fill('#ob-name', 'रामलाल किसान');
    await page.fill('#ob-mobile', '9876543210');
    await page.click('button[type="submit"]');

    // Step 3: Location Details
    await expect(page.locator('#ob-state')).toBeVisible();
    await page.selectOption('#ob-state', 'मध्य प्रदेश');
    await expect(page.locator('#ob-district option', { hasText: 'इंदौर' })).toBeAttached();
    await page.selectOption('#ob-district', 'इंदौर');
    await page.fill('#ob-village', 'राऊ');
    await page.click('button[type="submit"]');

    // Step 4: Farm Details
    await expect(page.locator('#ob-land-area')).toBeVisible();
    await page.fill('#ob-land-area', '5');
    await page.selectOption('#ob-land-unit', 'bigha');
    const firstFieldCard = page.locator('.ob-field-card').first();
    await firstFieldCard.locator('input[id^="ob-fn-"]').fill('उत्तरी खेत');
    await firstFieldCard.locator('input[id^="ob-fa-"]').fill('5');
    await page.click('button[type="submit"]');

    // Step 5: Current Crop Status -> No current crop (fast path to Review)
    const noCropBtn = page.getByRole('button', { name: /नहीं, अभी खेत खाली है/ });
    await expect(noCropBtn).toBeVisible();
    await noCropBtn.click();

    // Step 8: Review & Complete
    const completeBtn = page.getByRole('button', { name: /सबमिट करें और पूर्ण करें/ });
    await expect(completeBtn).toBeVisible();
    await completeBtn.click();

    // Step 9: Completion Screen -> Go to Dashboard
    const dashboardBtn = page.getByRole('button', { name: /डैशबोर्ड पर जाएँ/ });
    await expect(dashboardBtn).toBeVisible();
    await dashboardBtn.click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('कुल भूमि')).toBeVisible();

    // Navigate to Profit Plan & AI Assistant
    await page.goto('/profit', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'लाभ योजना', exact: true })).toBeVisible();

    await page.goto('/ai', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'AI सहायक', exact: true })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
