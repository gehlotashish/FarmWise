import assert from 'node:assert/strict';
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import {
  callGeminiChat,
  callLLMCompletion,
  clearAiCache,
  getAiCacheStatus,
  getAvailableAiProviders,
  initializeAiCache,
  setGeminiClientFactoryForTests,
  setNvidiaFetchForTests,
} from '../src/services/aiService.js';
import { aiCacheStore } from '../src/services/redisCacheStore.js';

describe('Gemini AI Service Unit & Error-Handling Tests', () => {
  beforeEach(async () => {
    await clearAiCache();
    await aiCacheStore.disconnect?.();
    setGeminiClientFactoryForTests(null);
    setNvidiaFetchForTests(null);
  });

  afterEach(async () => {
    await clearAiCache();
    setGeminiClientFactoryForTests(null);
    setNvidiaFetchForTests(null);
  });

  describe('initializeAiCache', () => {
    it('should initialize cache store', async () => {
      await initializeAiCache();
      assert.ok(true);
    });
  });

  describe('callGeminiChat validation & configuration', () => {
    it('should reject empty or missing messages cleanly', async () => {
      await assert.rejects(callGeminiChat('', [], null), /message|required/i);
      await assert.rejects(callGeminiChat('   ', [], null), /message|required/i);
      await assert.rejects(callGeminiChat(null, [], null), /message|required/i);
    });

    it('should fail with 503 clearly when GEMINI_API_KEY is missing', async () => {
      const prevKey = process.env.GEMINI_API_KEY;
      const prevNvidia = process.env.NVIDIA_API_KEY;
      delete process.env.GEMINI_API_KEY;
      delete process.env.NVIDIA_API_KEY;
      try {
        await assert.rejects(
          callGeminiChat('गेहूँ में सिंचाई कब करें?', [], null, 'gemini'),
          (err) => err.statusCode === 503 && /GEMINI_API_KEY is required/i.test(err.message),
        );
      } finally {
        if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
        if (prevNvidia !== undefined) process.env.NVIDIA_API_KEY = prevNvidia;
      }
    });

    it('should reject deprecated or unsupported GEMINI_MODEL values cleanly with 503', async () => {
      const prevKey = process.env.GEMINI_API_KEY;
      const prevModel = process.env.GEMINI_MODEL;
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      process.env.GEMINI_MODEL = 'auto';
      try {
        await assert.rejects(
          callGeminiChat('गेहूँ में सिंचाई कब करें?', [], null, 'gemini'),
          (err) => err.statusCode === 503 && err.code === 'GEMINI_UNSUPPORTED_MODEL',
        );
      } finally {
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
        if (prevModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = prevModel;
      }
    });
  });

  describe('Cache Operations', () => {
    it('should clear and inspect cache cleanly', async () => {
      await clearAiCache();
      const status = await getAiCacheStatus();
      assert.equal(typeof status.size, 'number');
      assert.ok(Array.isArray(status.keys));
    });
  });
});

describe('Gemini SDK Integration & Error Mapping Tests', () => {
  let prevKey;
  let prevModel;
  let requestCount = 0;
  let lastGenerateParams = null;
  let nextBehavior = null;

  before(() => {
    prevKey = process.env.GEMINI_API_KEY;
    prevModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  });

  after(() => {
    setGeminiClientFactoryForTests(null);
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
    if (prevModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = prevModel;
  });

  beforeEach(async () => {
    await clearAiCache();
    requestCount = 0;
    lastGenerateParams = null;
    nextBehavior = async () => ({ text: 'गेहूँ में पहली सिंचाई 20-25 दिन पर करें।' });

    setGeminiClientFactoryForTests(() => ({
      models: {
        generateContent: async (params) => {
          requestCount += 1;
          lastGenerateParams = params;
          return nextBehavior(params);
        },
      },
    }));
  });

  it('calls @google/genai models.generateContent with farmer systemInstruction and caches identical replies', async () => {
    const first = await callGeminiChat('गेहूँ में सिंचाई कब करें?', [], 'किसान: अशिष');
    assert.match(first, /सिंचाई/);
    assert.equal(requestCount, 1);
    assert.equal(lastGenerateParams.model, 'gemini-3.8-flash');
    assert.match(lastGenerateParams.config.systemInstruction, /किसान: अशिष/);
    assert.equal(lastGenerateParams.contents[0].role, 'user');
    assert.equal(lastGenerateParams.contents[0].parts[0].text, 'गेहूँ में सिंचाई कब करें?');

    const second = await callGeminiChat('गेहूँ में सिंचाई कब करें?', [], 'किसान: अशिष');
    assert.equal(second, first);
    assert.equal(requestCount, 1);
  });

  it('maps Gemini invalid API key, rate limit (429), quota exceeded, unsupported model, timeout, and safety errors cleanly', async () => {
    nextBehavior = async () => {
      const err = new Error('API_KEY_INVALID: API key not valid');
      err.status = 400;
      throw err;
    };
    await assert.rejects(
      callLLMCompletion({ systemPrompt: 's', userContent: 'q' }),
      (e) => e.statusCode === 503 && e.code === 'GEMINI_INVALID_KEY',
    );

    nextBehavior = async () => {
      const err = new Error('Rate limit exceeded');
      err.status = 429;
      throw err;
    };
    await assert.rejects(
      callLLMCompletion({ systemPrompt: 's', userContent: 'q' }),
      (e) => e.statusCode === 429 && e.code === 'GEMINI_RATE_LIMIT',
    );

    nextBehavior = async () => {
      const err = new Error('RESOURCE_EXHAUSTED: You exceeded your current quota');
      err.status = 429;
      throw err;
    };
    await assert.rejects(
      callLLMCompletion({ systemPrompt: 's', userContent: 'q' }),
      (e) => e.statusCode === 429 && e.code === 'GEMINI_QUOTA_EXCEEDED',
    );

    nextBehavior = async () => {
      const err = new Error('Model models/bad-model is not found or not supported');
      err.status = 404;
      throw err;
    };
    await assert.rejects(
      callLLMCompletion({ systemPrompt: 's', userContent: 'q' }),
      (e) => e.statusCode === 503 && e.code === 'GEMINI_UNSUPPORTED_MODEL',
    );

    nextBehavior = async () => {
      const err = new Error('The operation timed out');
      err.name = 'AbortError';
      throw err;
    };
    await assert.rejects(
      callLLMCompletion({ systemPrompt: 's', userContent: 'q' }),
      (e) => e.statusCode === 504 && e.code === 'GEMINI_TIMEOUT',
    );

    nextBehavior = async () => ({ promptFeedback: { blockReason: 'SAFETY' } });
    await assert.rejects(
      callLLMCompletion({ systemPrompt: 's', userContent: 'q', provider: 'gemini' }),
      (e) => e.statusCode === 422 && e.code === 'GEMINI_SAFETY_BLOCKED',
    );
  });

  it('retries Gemini 503 demand spike on fallback Flash model and fails over to NVIDIA in auto mode', async () => {
    const prevNvidiaKey = process.env.NVIDIA_API_KEY;
    const prevNvidiaModel = process.env.NVIDIA_MODEL;
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    process.env.NVIDIA_API_KEY = 'nvapi-test-key';
    process.env.NVIDIA_MODEL = 'meta/llama-3.3-70b-instruct';

    try {
      const triedModels = [];
      setGeminiClientFactoryForTests(() => ({
        models: {
          generateContent: async (params) => {
            triedModels.push(params.model);
            const err = new Error('This model is currently experiencing high demand');
            err.status = 503;
            throw err;
          },
        },
      }));

      setNvidiaFetchForTests(async (url, opts) => {
        assert.match(url, /integrate\.api\.nvidia\.com\/v1\/chat\/completions$/);
        const body = JSON.parse(opts.body);
        assert.equal(body.model, 'meta/llama-3.3-70b-instruct');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            model: 'meta/llama-3.3-70b-instruct',
            choices: [{ message: { content: 'NVIDIA AI से उत्तर: गेहूँ में समय पर सिंचाई करें।' } }],
          }),
        };
      });

      const autoResult = await callLLMCompletion({
        systemPrompt: 'sys',
        userContent: 'सिंचाई सलाह',
        provider: 'auto',
      });

      assert.deepEqual(triedModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash']);
      assert.equal(autoResult.providerUsed, 'nvidia');
      assert.equal(autoResult.fallbackUsed, true);
      assert.match(autoResult.content, /NVIDIA AI/);

      const status = getAvailableAiProviders();
      assert.equal(status.providers.find((p) => p.id === 'gemini').available, true);
      assert.equal(status.providers.find((p) => p.id === 'nvidia').available, true);
      assert.ok(!JSON.stringify(status).includes('nvapi-test-key'));
      assert.ok(!JSON.stringify(status).includes('test-gemini-key'));
    } finally {
      process.env.GEMINI_MODEL = 'gemini-3.8-flash';
      if (prevNvidiaKey === undefined) delete process.env.NVIDIA_API_KEY; else process.env.NVIDIA_API_KEY = prevNvidiaKey;
      if (prevNvidiaModel === undefined) delete process.env.NVIDIA_MODEL; else process.env.NVIDIA_MODEL = prevNvidiaModel;
    }
  });
});
