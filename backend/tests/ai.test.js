import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import { callFreeLLMAPIChat, clearAiCache, getAiCacheStatus, initializeAiCache } from '../src/services/aiService.js';
import { aiCacheStore } from '../src/services/redisCacheStore.js';

describe('AI Service Unit Tests', () => {
  beforeEach(async () => {
    await clearAiCache();
    await aiCacheStore.disconnect?.();
  });

  afterEach(async () => {
    await clearAiCache();
  });

  describe('initializeAiCache', () => {
    it('should initialize cache store', async () => {
      await initializeAiCache();
      assert.ok(true);
    });
  });

  describe('callFreeLLMAPIChat', () => {
    it('should reject empty message', async () => {
      await assert.rejects(
        callFreeLLMAPIChat('', [], null),
        /message|required/i
      );
      await assert.rejects(
        callFreeLLMAPIChat('   ', [], null),
        /message|required/i
      );
    });

    it('should handle missing message', async () => {
      await assert.rejects(
        callFreeLLMAPIChat(null, [], null),
        /message|required/i
      );
    });

    it('should fail clearly when AI API key is missing', async () => {
      const prevAiKey = process.env.AI_API_KEY;
      const prevFreeKey = process.env.FREE_LLM_API_KEY;
      delete process.env.AI_API_KEY;
      delete process.env.FREE_LLM_API_KEY;
      try {
        await assert.rejects(
          callFreeLLMAPIChat('गेहूँ में सिंचाई कब करें?', [], null),
          /AI_API_KEY is required/i
        );
      } finally {
        if (prevAiKey !== undefined) process.env.AI_API_KEY = prevAiKey;
        if (prevFreeKey !== undefined) process.env.FREE_LLM_API_KEY = prevFreeKey;
      }
    });
  });

  describe('Cache Operations', () => {
    it('should clear cache', async () => {
      await clearAiCache();
      const status = await getAiCacheStatus();
      assert.equal(typeof status.size, 'number');
    });

    it('should get cache status', async () => {
      const status = await getAiCacheStatus();
      assert.ok(typeof status.size === 'number');
      assert.ok(Array.isArray(status.keys));
    });
  });
});

describe('AI Service Integration Tests (Local Mock HTTP Server)', () => {
  let mockServer;
  let requestCount = 0;
  let lastPayload = null;
  let nextStatus = 200;
  let nextBody = null;
  let prevAiBaseUrl;
  let prevAiKey;

  before(async () => {
    prevAiBaseUrl = process.env.AI_BASE_URL;
    prevAiKey = process.env.AI_API_KEY;

    mockServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        requestCount += 1;
        lastPayload = JSON.parse(body || '{}');
        res.statusCode = nextStatus;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(
          nextBody || {
            choices: [{ message: { content: 'गेहूँ में पहली सिंचाई 20-25 दिन पर करें।' } }],
          }
        ));
      });
    });

    await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const { port } = mockServer.address();
    process.env.AI_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.AI_API_KEY = 'test-local-key';
  });

  after(async () => {
    if (prevAiBaseUrl === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = prevAiBaseUrl;
    if (prevAiKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = prevAiKey;

    if (mockServer) {
      await new Promise((resolve) => mockServer.close(resolve));
    }
  });

  beforeEach(async () => {
    await clearAiCache();
    requestCount = 0;
    lastPayload = null;
    nextStatus = 200;
    nextBody = null;
  });

  it('should call LLM API with farmer context and cache identical responses', async () => {
    const first = await callFreeLLMAPIChat('गेहूँ में सिंचाई कब करें?', [], 'किसान: अशिष');
    assert.match(first, /सिंचाई/);
    assert.equal(requestCount, 1);
    assert.equal(lastPayload.messages[0].role, 'system');
    assert.match(lastPayload.messages[0].content, /किसान: अशिष/);
    assert.equal(lastPayload.messages[1].content, 'गेहूँ में सिंचाई कब करें?');

    const second = await callFreeLLMAPIChat('गेहूँ में सिंचाई कब करें?', [], 'किसान: अशिष');
    assert.equal(second, first);
    assert.equal(requestCount, 1); // Served from cache
  });

  it('should reject upstream non-200 LLM responses cleanly', async () => {
    nextStatus = 429;
    nextBody = { error: { message: 'rate limit exceeded' } };
    await assert.rejects(
      callFreeLLMAPIChat('खाद की मात्रा बताएं', [], null),
      /LLM API error \(429\)/
    );
  });
});
