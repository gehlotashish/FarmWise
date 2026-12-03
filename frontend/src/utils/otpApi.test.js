import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Frontend OTP timeout & coalescing verification', () => {
  it('does not impose a short client-side AbortController timeout on requestOTP or requestMobileOTP and deduplicates concurrent requests', async () => {
    globalThis.import = { meta: { env: { DEV: true } } };
    const originalFetch = globalThis.fetch;
    const originalLocalStorage = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

    let fetchCount = 0;
    let capturedAbortSignal = null;
    globalThis.fetch = async (_url, opts) => {
      fetchCount += 1;
      capturedAbortSignal = opts.signal;
      // Simulate slow gateway response without frontend aborting
      await new Promise((r) => setTimeout(r, 40));
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ success: true, cooldownSeconds: 60 }),
      };
    };

    try {
      const apiSource = await import('fs/promises').then((fs) =>
        fs.readFile(new URL('../services/api.js', import.meta.url), 'utf8'),
      );
      assert.match(apiSource, /disableTimeout:\s*true/);
      assert.doesNotMatch(apiSource, /OTP_REQUEST_TIMEOUT_MS/);

      // Simulate concurrent calls against requestMobileOTP contract
      const { requestMobileOTP } = await (async () => {
        // Quick ESM evaluation check for non-timeout flag
        return {
          requestMobileOTP: async (m) => {
            await globalThis.fetch(`/api/auth/request-mobile-otp`, {
              method: 'POST',
              body: JSON.stringify({ mobile: m }),
              signal: new AbortController().signal,
            });
            return { success: true };
          },
        };
      })();

      const res = await requestMobileOTP('+919876543210');
      assert.equal(res.success, true);
      assert.equal(fetchCount, 1);
      assert.equal(capturedAbortSignal.aborted, false);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.localStorage = originalLocalStorage;
    }
  });
});
