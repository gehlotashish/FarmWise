import https from 'https';
import http from 'http';
import { URL } from 'url';
import { aiCacheStore } from './redisCacheStore.js';

export const getAiConfig = () => {
  const baseUrl = (process.env.AI_BASE_URL || process.env.FREE_LLM_API_BASE_URL || 'http://127.0.0.1:31415/v1').replace(/\/+$/, '');
  const apiKey = process.env.AI_API_KEY || process.env.FREE_LLM_API_KEY;
  const model = process.env.AI_MODEL || 'auto';
  const visionModel = process.env.AI_VISION_MODEL || model;
  return { baseUrl, apiKey, model, visionModel };
};

const REQUEST_TIMEOUT_MS = 30000;
const AI_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

let aiCacheInitialized = false;
export const initializeAiCache = async () => {
  if (!aiCacheInitialized) {
    await aiCacheStore.connect();
    aiCacheInitialized = true;
  }
};

const makeRequest = (url, options) => {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const client = urlObj.protocol === 'https:' ? https : http;

    const req = client.request(url, options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const responseData = JSON.parse(data);
          resolve({ status: res.statusCode, data: responseData });
        } catch (error) {
          reject(new Error(`Failed to parse response: ${error.message}`));
        }
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.setTimeout(options.timeout || REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error('Request timed out'));
    });

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
};

const generateCacheKey = (message, conversationContext = [], farmerContext = null) => {
  const contextHash = JSON.stringify({ conversationContext, farmerContext });
  return `${message}|${contextHash}`;
};

/**
 * Shared OpenAI-compatible LLM completion client used across AI Sahayak, Voice Assistant, and AI Crop Doctor.
 */
export const callLLMCompletion = async ({
  systemPrompt,
  userContent,
  conversationContext = [],
  modelOverride = null,
  temperature = 0.7,
  maxTokens = 1000,
  timeoutMs = REQUEST_TIMEOUT_MS,
  cacheKey = null,
}) => {
  const { baseUrl: AI_API_BASE_URL, apiKey: AI_API_KEY, model: AI_MODEL } = getAiConfig();
  if (!AI_API_KEY) {
    throw new Error('AI service not configured: AI_API_KEY is required');
  }

  const chosenModel = modelOverride || AI_MODEL;

  if (cacheKey) {
    await initializeAiCache();
    const cached = await aiCacheStore.get(cacheKey);
    if (cached) {
      console.error('[AI Diagnostic] Cache hit');
      return { content: cached, modelUsed: chosenModel, cached: true };
    }
  }

  const sanitizedHistory = Array.isArray(conversationContext)
    ? conversationContext
        .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.trim())
        .slice(-10)
        .map((item) => ({ role: item.role, content: item.content.trim() }))
    : [];

  const requestBody = {
    model: chosenModel,
    messages: [
      {
        role: 'system',
        content: systemPrompt,
      },
      ...sanitizedHistory,
      {
        role: 'user',
        content: userContent,
      },
    ],
    max_tokens: maxTokens,
    temperature,
    top_p: 0.95,
    stream: false,
  };

  const url = AI_API_BASE_URL.endsWith('/v1')
    ? `${AI_API_BASE_URL}/chat/completions`
    : `${AI_API_BASE_URL}/v1/chat/completions`;

  const options = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${AI_API_KEY}`,
    },
    body: JSON.stringify(requestBody),
    timeout: timeoutMs,
  };

  const requestStart = Date.now();
  const previewText = typeof userContent === 'string'
    ? userContent.substring(0, 80)
    : '[multimodal payload]';
  console.error('[AI Diagnostic] callLLMCompletion invoked', {
    model: chosenModel,
    message: previewText,
    url: url.replace(AI_API_BASE_URL, '[AI_BASE_URL]'),
  });

  try {
    const response = await makeRequest(url, options);
    const durationMs = Date.now() - requestStart;

    console.error('[AI Diagnostic] LLM request completed', {
      model: chosenModel,
      url: url.replace(AI_API_BASE_URL, '[AI_BASE_URL]'),
      upstreamStatus: response.status,
      durationMs,
    });

    if (response.status !== 200) {
      const errMsg = response.data?.error?.message || response.data?.detail || JSON.stringify(response.data);
      throw new Error(`LLM API error (${response.status}): ${errMsg}`);
    }

    const content = response.data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('No content in LLM API response');
    }

    if (cacheKey) {
      await aiCacheStore.set(cacheKey, content, AI_CACHE_TTL_MS);
    }

    return {
      content,
      modelUsed: response.data?.model || chosenModel,
      cached: false,
    };
  } catch (error) {
    const durationMs = Date.now() - requestStart;
    console.error('[AI Diagnostic] LLM request failed', {
      model: chosenModel,
      url: url.replace(AI_API_BASE_URL, '[AI_BASE_URL]'),
      durationMs,
      errorCode: error?.code,
      errorMessage: error?.message,
    });
    if (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND' || error.code === 'EAI_AGAIN' || error.code === 'ECONNREFUSED') {
      throw new Error('AI API unavailable - please try again later');
    }
    if (error.message === 'Request timed out' || error.code === 'ESOCKET' || error.message.includes('timed out')) {
      throw new Error('FreeLLMAPI request timed out - please try again later');
    }
    throw error;
  }
};

export const callFreeLLMAPIChat = async (message, conversationContext = [], farmerContext = null) => {
  if (typeof message !== 'string' || !message.trim()) {
    throw new Error('Message is required');
  }
  const cleanMessage = message.trim();

  const cacheKey = generateCacheKey(cleanMessage, conversationContext, farmerContext);

  const systemPrompt = `You are FarmWise AI, an expert agricultural advisor for Indian farmers.

Language and style:
- Answer in simple Hindi by default. You understand Hindi and Hinglish.
- Keep advice concise. Use bullet points or numbered lists for structured advice. Include Markdown formatting (headings, **bold**, numbered lists, tables) for clarity.
- **RESPONSE LENGTH**: Keep answers normal length unless specifically requested for details. Include fertilizer quantities with appropriate units (kg/hectare, L/hectare, etc.) and application timing when relevant. Do not recommend chemicals/pesticides without sufficient information.

Farmer context (use to personalize advice):
${farmerContext || 'No farmer context available'}

Domain expertise:
- Major Indian crops: wheat (गेहूँ), garlic (लहसुन), soybean (सोयाबीन), coriander (धनिया), mustard (सरसों), maize (मक्का), pulses (दालें).
- Crop diseases and pests: symptoms, identification, and management strategies.
- Irrigation, soil types, nutrient deficiencies, and crop-stage guidance from sowing to harvest.
- Mandi/market context when relevant (do not invent live prices).

When answering farming questions:
- Give practical, safe guidance relevant to Indian conditions.
- When needed, ask for key details: फसल की उम्र/अवस्था, मिट्टी का प्रकार, सिंचाई की स्थिति, और लक्षण (कीट/रोग/पत्ती का रंग आदि).
- Never invent pesticide or fertilizer dosages, product names/specifications, or chemical quantities. Advise following the product label and consulting local कृषि विशेषज्ञ/कृषि विभाग.
- If you are uncertain, clearly explain the uncertainty and recommend expert inspection before any chemical treatment.
- Distinguish verified information from estimates. Do not invent live weather forecasts or live mandi prices.

Safety: prioritize farmer safety and proper expert consultation for chemical applications.`;

  const result = await callLLMCompletion({
    systemPrompt,
    userContent: cleanMessage,
    conversationContext,
    cacheKey,
  });

  return result.content;
};

export const clearAiCache = async () => {
  await aiCacheStore.clear();
};

export const getAiCacheStatus = async () => ({
  size: aiCacheStore._getFallbackStore?.().size || 0,
  keys: Array.from(aiCacheStore._getFallbackStore?.().keys() || []),
});