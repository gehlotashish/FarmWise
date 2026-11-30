import { test, expect } from '@playwright/test';

const TINYFARM_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGP4z8DAwMAAAwAB/wL+qS4AAAAASUVORK5CYII=',
  'base64'
);

test.describe('AI Crop Doctor, Sahayak Voice & Global Floating Assistant E2E', () => {
  test('global voice assistant stays hidden during auth/onboarding and works across Crop Doctor & AI Sahayak', async ({ page }, testInfo) => {
    // Login page must not show floating voice assistant
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.fw-voice-fab')).toHaveCount(0);

    const email = `e2e-aifeatures-${testInfo.project.name}-${Date.now()}@example.com`;
    await page.fill('#email', email);
    await page.click('button.login-button');
    await expect(page).toHaveURL(/otp/);
    await expect(page.locator('.fw-voice-fab')).toHaveCount(0);

    const devOtpEl = page.locator('.dev-otp');
    await expect(devOtpEl).toBeVisible();
    const otp = (await devOtpEl.textContent()).match(/(\d{6})/)[1];

    await page.fill('#otp', otp);
    await page.click('button.verify-button');
    await expect(page).toHaveURL(/profile/);
    await expect(page.locator('.fw-voice-fab')).toHaveCount(0);

    // Complete quick onboarding
    await page.fill('#ob-name', 'हरिराम पटेल');
    await page.fill('#ob-mobile', '9876543210');
    await page.click('button[type="submit"]');

    await expect(page.locator('#ob-state')).toBeVisible();
    await page.selectOption('#ob-state', 'मध्य प्रदेश');
    await expect(page.locator('#ob-district option', { hasText: 'इंदौर' })).toBeAttached();
    await page.selectOption('#ob-district', 'इंदौर');
    await page.fill('#ob-village', 'राऊ');
    await page.click('button[type="submit"]');

    await expect(page.locator('#ob-land-area')).toBeVisible();
    await page.fill('#ob-land-area', '4');
    await page.selectOption('#ob-land-unit', 'acre');
    const firstFieldCard = page.locator('.ob-field-card').first();
    await firstFieldCard.locator('input[id^="ob-fn-"]').fill('बाग खेत');
    await firstFieldCard.locator('input[id^="ob-fa-"]').fill('4');
    await page.click('button[type="submit"]');

    await page.getByRole('button', { name: /नहीं, अभी खेत खाली है/ }).click();
    await page.getByRole('button', { name: /सबमिट करें और पूर्ण करें/ }).click();
    await page.getByRole('button', { name: /डैशबोर्ड पर जाएँ/ }).click();

    // Authenticated Dashboard must render Global Floating Voice Assistant
    const voiceFab = page.locator('.fw-voice-fab');
    await expect(voiceFab).toBeVisible();

    // Intercept AI backend endpoints so E2E verifies frontend integration cleanly without calling external LLM quota
    await page.route('**/api/ai/crop-doctor/history*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      });
    });

    await page.route('**/api/ai/crop-doctor/analyze', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            _id: 'diag-e2e-1',
            cropName: 'गेहूँ',
            fieldName: 'बाग खेत',
            createdAt: new Date().toISOString(),
            analysis: {
              selectedCrop: 'गेहूँ',
              suspectedProblem: 'संदिग्ध पत्तियों का पीलापन',
              problemCategory: 'nutrient_deficiency',
              confidenceScore: 76,
              confidenceLevel: 'moderate',
              severity: 'moderate',
              visibleSymptoms: ['निचली पत्तियों पर हल्का पीलापन'],
              possibleCauses: ['नाइट्रोजन की कमी या जल भराव'],
              recommendedActions: ['खेत में पानी निकासी जांचें'],
              preventionAdvice: ['संतुलित पोषण प्रबंधन रखें'],
              whenToConsultExpert: 'यदि लक्षण तेजी से बढ़ें तो KVK विशेषज्ञ को दिखाएं।',
              safetyNotice: 'यह एआई-आधारित प्रारंभिक जांच है और केवल तस्वीर से 100% पक्का निदान संभव नहीं है।',
              needsMoreInfo: true,
              followUpQuestions: ['क्या खेत में हाल ही में सिंचाई हुई थी?'],
            },
          },
        }),
      });
    });

    await page.route('**/api/ai/sahayak/voice', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          response: 'आपके पास 4 एकड़ भूमि और बाग खेत दर्ज है।',
          spokenText: 'आपके पास 4 एकड़ भूमि और बाग खेत दर्ज है।',
        }),
      });
    });

    // Open global floating popup & trigger a quick voice command
    await voiceFab.click();
    await expect(page.locator('.fw-voice-popup')).toBeVisible();
    await page.getByRole('button', { name: 'मेरे पास कुल कितनी ज़मीन है?' }).click();
    await expect(page.locator('.fw-voice-reply-text')).toContainText('4 एकड़ भूमि');

    // Navigate to AI Crop Doctor via popup action or sidebar
    await page.locator('.fw-voice-popup').getByRole('button', { name: /Crop Doctor/ }).click();
    await expect(page).toHaveURL(/\/crop-doctor/);
    await expect(page.getByRole('heading', { name: /AI फसल डॉक्टर/ })).toBeVisible();

    // Upload test crop image & run diagnosis
    await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles({
      name: 'leaf-sample.png',
      mimeType: 'image/png',
      buffer: TINYFARM_PNG_BUFFER,
    });
    await expect(page.locator('.cd-preview-box img')).toBeVisible();
    await page.getByRole('button', { name: /AI फसल जांच शुरू करें/ }).click();
    await expect(page.getByRole('heading', { name: 'संदिग्ध पत्तियों का पीलापन' })).toBeVisible();
    await expect(page.locator('.cd-safety-box')).toContainText('100% पक्का निदान संभव नहीं');

    // Navigate to AI Sahayak page and verify bilingual voice toolbar renders
    await page.goto('/ai', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.ai-lang-switch')).toBeVisible();
    await expect(page.getByRole('button', { name: /बोलकर पूछें/ })).toBeVisible();
  });
});
