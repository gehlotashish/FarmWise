import { GoogleGenAI } from '@google/genai';
import { aiCacheStore } from './redisCacheStore.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_TRANSIENT_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];
export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const DEFAULT_NVIDIA_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const DEFAULT_NVIDIA_VISION_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

const REQUEST_TIMEOUT_MS = 35000;
const AI_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const VALID_PROVIDERS = new Set(['auto', 'gemini', 'nvidia']);

const UNSUPPORTED_LEGACY_GEMINI_MODELS = new Set([
  'auto',
  'gemini-pro',
  'gemini-pro-vision',
  'gemini-1.0-pro',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
]);

let cachedGeminiClient = null;
let cachedGeminiApiKey = '';
let geminiClientFactoryOverride = null;
let nvidiaFetchOverride = null;

export const setGeminiClientFactoryForTests = (factory) => {
  geminiClientFactoryOverride = factory || null;
  cachedGeminiClient = null;
  cachedGeminiApiKey = '';
};

export const setNvidiaFetchForTests = (fetchFn) => {
  nvidiaFetchOverride = fetchFn || null;
};

export const getAiConfig = () => {
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const geminiModel = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const nvidiaApiKey = (process.env.NVIDIA_API_KEY || '').trim();
  const nvidiaBaseUrl = (process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL).trim().replace(/\/+$/, '');
  const nvidiaModel = (process.env.NVIDIA_MODEL || DEFAULT_NVIDIA_MODEL).trim();
  const nvidiaVisionModel = (process.env.NVIDIA_VISION_MODEL || DEFAULT_NVIDIA_VISION_MODEL).trim();
  const rawDefaultProvider = (process.env.AI_PROVIDER || 'auto').trim().toLowerCase();
  const defaultProvider = VALID_PROVIDERS.has(rawDefaultProvider) ? rawDefaultProvider : 'auto';

  return {
    // Kept top-level apiKey & model aliases for backward-compatibility with existing callers/tests
    apiKey: geminiApiKey,
    model: geminiModel,
    geminiApiKey,
    geminiModel,
    nvidiaApiKey,
    nvidiaBaseUrl,
    nvidiaModel,
    nvidiaVisionModel,
    defaultProvider,
  };
};

export const getAvailableAiProviders = () => {
  const cfg = getAiConfig();
  const geminiConfigured = Boolean(cfg.geminiApiKey);
  const nvidiaConfigured = Boolean(cfg.nvidiaApiKey);

  return {
    defaultProvider: cfg.defaultProvider,
    providers: [
      {
        id: 'auto',
        label: 'ऑटो (Gemini + NVIDIA बैकअप)',
        available: geminiConfigured || nvidiaConfigured,
      },
      {
        id: 'gemini',
        label: 'Krishi Pro',
        available: geminiConfigured,
        model: cfg.geminiModel,
      },
      {
        id: 'nvidia',
        label: 'Krishi Smart',
        available: nvidiaConfigured,
        model: cfg.nvidiaModel,
        visionModel: cfg.nvidiaVisionModel,
      },
    ],
  };
};

const createAiError = (message, statusCode, code) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
};

export const assertAiConfigured = (requestedProvider = 'auto') => {
  const cfg = getAiConfig();
  const provider = VALID_PROVIDERS.has(String(requestedProvider || '').toLowerCase())
    ? String(requestedProvider).toLowerCase()
    : cfg.defaultProvider;

  if (provider === 'gemini') {
    if (!cfg.geminiApiKey) {
      throw createAiError(
        'Gemini AI service is not configured: GEMINI_API_KEY is required in backend environment variables.',
        503,
        'GEMINI_NOT_CONFIGURED',
      );
    }
    if (!cfg.geminiModel || UNSUPPORTED_LEGACY_GEMINI_MODELS.has(cfg.geminiModel.toLowerCase())) {
      throw createAiError(
        `Unsupported or deprecated GEMINI_MODEL "${cfg.geminiModel}". Configure GEMINI_MODEL to ${DEFAULT_GEMINI_MODEL} or gemini-3.5-flash-lite.`,
        503,
        'GEMINI_UNSUPPORTED_MODEL',
      );
    }
    return cfg;
  }

  if (provider === 'nvidia') {
    if (!cfg.nvidiaApiKey) {
      throw createAiError(
        'NVIDIA AI service is not configured: NVIDIA_API_KEY is required in backend environment variables.',
        503,
        'NVIDIA_NOT_CONFIGURED',
      );
    }
    return cfg;
  }

  if (!cfg.geminiApiKey && !cfg.nvidiaApiKey) {
    throw createAiError(
      'No AI provider configured: set GEMINI_API_KEY and/or NVIDIA_API_KEY in backend environment variables.',
      503,
      'AI_NOT_CONFIGURED',
    );
  }
  if (cfg.geminiApiKey && (!cfg.geminiModel || UNSUPPORTED_LEGACY_GEMINI_MODELS.has(cfg.geminiModel.toLowerCase())) && !cfg.nvidiaApiKey) {
    throw createAiError(
      `Unsupported or deprecated GEMINI_MODEL "${cfg.geminiModel}". Configure GEMINI_MODEL to ${DEFAULT_GEMINI_MODEL} or gemini-3.5-flash-lite.`,
      503,
      'GEMINI_UNSUPPORTED_MODEL',
    );
  }

  return cfg;
};

const getGeminiClient = (apiKey) => {
  if (geminiClientFactoryOverride) {
    return geminiClientFactoryOverride(apiKey);
  }
  if (!cachedGeminiClient || cachedGeminiApiKey !== apiKey) {
    cachedGeminiClient = new GoogleGenAI({ apiKey });
    cachedGeminiApiKey = apiKey;
  }
  return cachedGeminiClient;
};

let aiCacheInitialized = false;
export const initializeAiCache = async () => {
  if (!aiCacheInitialized) {
    await aiCacheStore.connect();
    aiCacheInitialized = true;
  }
};

const generateCacheKey = (message, conversationContext = [], farmerContext = null, provider = 'auto', model = '') => {
  const contextHash = JSON.stringify({ conversationContext, farmerContext, provider, model });
  return `${message}|${contextHash}`;
};

const dataUrlToInlineData = (url) => {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(String(url || '').trim());
  if (!match) {
    throw createAiError('अमान्य तस्वीर प्रारूप। केवल JPG, PNG या WEBP डेटा स्वीकार किया जाता है।', 400, 'INVALID_IMAGE');
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const data = match[2].replace(/[\r\n]/g, '');
  return { inlineData: { mimeType, data } };
};

const toGeminiUserParts = (userContent) => {
  if (typeof userContent === 'string') {
    return [{ text: userContent }];
  }
  if (!Array.isArray(userContent)) {
    throw createAiError('Invalid AI request content.', 400, 'INVALID_CONTENT');
  }
  return userContent
    .map((part) => {
      if (!part) return null;
      if (typeof part === 'string') return { text: part };
      if (part.inlineData?.data && part.inlineData?.mimeType) {
        return { inlineData: { mimeType: part.inlineData.mimeType, data: part.inlineData.data } };
      }
      if (part.type === 'text' && typeof part.text === 'string') {
        return { text: part.text };
      }
      if (part.type === 'image_url' && part.image_url?.url) {
        return dataUrlToInlineData(part.image_url.url);
      }
      if (typeof part.text === 'string') {
        return { text: part.text };
      }
      return null;
    })
    .filter(Boolean);
};

const toOpenAiUserContent = (userContent) => {
  if (typeof userContent === 'string') {
    return userContent;
  }
  if (!Array.isArray(userContent)) {
    throw createAiError('Invalid AI request content.', 400, 'INVALID_CONTENT');
  }
  return userContent
    .map((part) => {
      if (!part) return null;
      if (typeof part === 'string') return { type: 'text', text: part };
      if (part.type === 'text' && typeof part.text === 'string') return { type: 'text', text: part.text };
      if (part.type === 'image_url' && part.image_url?.url) return part;
      if (part.inlineData?.mimeType && part.inlineData?.data) {
        return {
          type: 'image_url',
          image_url: { url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}` },
        };
      }
      if (typeof part.text === 'string') return { type: 'text', text: part.text };
      return null;
    })
    .filter(Boolean);
};

export const buildGeminiContents = (conversationContext = [], userContent) => {
  const historyTurns = Array.isArray(conversationContext)
    ? conversationContext
        .filter((item) => item && (item.role === 'user' || item.role === 'assistant' || item.role === 'model') && typeof item.content === 'string' && item.content.trim())
        .slice(-10)
        .map((item) => ({
          role: item.role === 'assistant' || item.role === 'model' ? 'model' : 'user',
          parts: [{ text: item.content.trim() }],
        }))
    : [];

  return [
    ...historyTurns,
    {
      role: 'user',
      parts: toGeminiUserParts(userContent),
    },
  ];
};

const extractGeminiResponseText = (response) => {
  const blockReason = response?.promptFeedback?.blockReason;
  if (blockReason) {
    throw createAiError(
      'सुरक्षा नीति के कारण Gemini AI इस प्रश्न का उत्तर नहीं दे सका। कृपया प्रश्न या तस्वीर बदलकर पुनः प्रयास करें।',
      422,
      'GEMINI_SAFETY_BLOCKED',
    );
  }

  const finishReason = response?.candidates?.[0]?.finishReason;
  if (finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT' || finishReason === 'BLOCKLIST') {
    throw createAiError(
      'सुरक्षा कारणों से यह उत्तर रोका गया है। कृपया स्पष्ट खेती से जुड़ा प्रश्न पूछें।',
      422,
      'GEMINI_SAFETY_BLOCKED',
    );
  }

  if (typeof response?.text === 'string' && response.text.trim()) {
    return response.text;
  }

  const candidateParts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(candidateParts)) {
    return candidateParts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
  }

  return '';
};

const extractOpenAiMessageText = (rawContent) => {
  if (typeof rawContent === 'string') return rawContent;
  if (Array.isArray(rawContent)) {
    return rawContent
      .map((part) => (typeof part === 'string' ? part : part?.text || part?.content || ''))
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  if (rawContent && typeof rawContent === 'object' && typeof rawContent.text === 'string') {
    return rawContent.text;
  }
  return '';
};

const mapGeminiSdkError = (error) => {
  if (error?.statusCode && error?.code) return error;

  const status = Number(error?.status || error?.statusCode || error?.error?.code) || 0;
  const rawMsg = String(error?.message || error?.error?.message || '');
  const lower = rawMsg.toLowerCase();

  if (error?.name === 'AbortError' || error?.code === 'ETIMEDOUT' || error?.code === 'ESOCKET' || lower.includes('timed out') || lower.includes('timeout')) {
    return createAiError('Krishi Pro से जवाब समय पर नहीं मिला। कृपया पुनः प्रयास करें।', 504, 'GEMINI_TIMEOUT');
  }
  if (status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('permission_denied') || lower.includes('permission denied')) {
    return createAiError('Krishi Pro सेवा की कुंजी अमान्य है या अनुमति नहीं है। कृपया प्रशासन से संपर्क करें।', 503, 'GEMINI_INVALID_KEY');
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit') || lower.includes('too many requests')) {
    const isQuota = lower.includes('quota') || lower.includes('resource_exhausted');
    return createAiError(
      isQuota
        ? 'Krishi Pro की मुफ़्त सीमा (Quota) अभी समाप्त हो गई है। कृपया थोड़ी देर बाद प्रयास करें या Krishi Smart चुनें।'
        : 'बहुत अधिक AI अनुरोध हो गए हैं। कृपया कुछ सेकंड बाद पुनः प्रयास करें।',
      429,
      isQuota ? 'GEMINI_QUOTA_EXCEEDED' : 'GEMINI_RATE_LIMIT',
    );
  }
  if (status === 404 || lower.includes('not found') || lower.includes('not supported') || lower.includes('unsupported model') || lower.includes('deprecated')) {
    return createAiError(
      'चयनित Krishi Pro मॉडल समर्थित या उपलब्ध नहीं है। कृपया प्रशासन से संपर्क करें।',
      503,
      'GEMINI_UNSUPPORTED_MODEL',
    );
  }
  if (status === 400 || lower.includes('invalid argument') || lower.includes('unable to process input image')) {
    return createAiError(
      'Krishi Pro इस इनपुट या तस्वीर को प्रोसेस नहीं कर सका। कृपया स्पष्ट जानकारी या दूसरी तस्वीर के साथ पुनः प्रयास करें।',
      400,
      'GEMINI_BAD_REQUEST',
    );
  }
  if (error?.code === 'ECONNRESET' || error?.code === 'ENOTFOUND' || error?.code === 'EAI_AGAIN' || error?.code === 'ECONNREFUSED' || lower.includes('fetch failed') || lower.includes('network') || status >= 500) {
    return createAiError(
      'Krishi Pro सेवा अभी अत्यधिक व्यस्त या उपलब्ध नहीं है। कृपया कुछ देर बाद प्रयास करें या Krishi Smart चुनें।',
      status === 503 ? 503 : 502,
      'GEMINI_UNAVAILABLE',
    );
  }
  return createAiError(
    rawMsg ? `Krishi Pro त्रुटि: ${rawMsg}` : 'Krishi Pro सेवा में अस्थायी त्रुटि आई। कृपया पुनः प्रयास करें।',
    502,
    'GEMINI_SERVICE_ERROR',
  );
};

const mapNvidiaError = (error, status = 0, rawMsg = '') => {
  if (error?.statusCode && error?.code) return error;
  const msg = String(rawMsg || error?.message || '');
  const lower = msg.toLowerCase();

  if (error?.name === 'AbortError' || lower.includes('timed out') || lower.includes('timeout')) {
    return createAiError('Krishi Smart से जवाब समय पर नहीं मिला। कृपया पुनः प्रयास करें।', 504, 'NVIDIA_TIMEOUT');
  }
  if (status === 401 || status === 403 || lower.includes('unauthorized') || lower.includes('invalid api key')) {
    return createAiError('Krishi Smart सेवा की कुंजी अमान्य है या अनुमति नहीं है। कृपया प्रशासन से संपर्क करें।', 503, 'NVIDIA_INVALID_KEY');
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('quota')) {
    return createAiError('Krishi Smart की अनुरोध सीमा पूरी हो गई है। कृपया कुछ सेकंड बाद प्रयास करें या Krishi Pro चुनें।', 429, 'NVIDIA_RATE_LIMIT');
  }
  if (status === 404 || lower.includes('not found') || lower.includes('model')) {
    return createAiError('चयनित Krishi Smart मॉडल उपलब्ध नहीं है। कृपया प्रशासन से संपर्क करें।', 503, 'NVIDIA_UNSUPPORTED_MODEL');
  }
  if (status === 400) {
    return createAiError('Krishi Smart इस अनुरोध या तस्वीर को प्रोसेस नहीं कर सका। कृपया अन्य इनपुट या Krishi Pro से प्रयास करें।', 400, 'NVIDIA_BAD_REQUEST');
  }
  return createAiError(
    'Krishi Smart सेवा अभी उपलब्ध नहीं है। कृपया कुछ देर बाद पुनः प्रयास करें।',
    status === 503 ? 503 : 502,
    'NVIDIA_UNAVAILABLE',
  );
};

const executeGemini = async ({
  cfg,
  systemPrompt,
  userContent,
  conversationContext,
  modelOverride,
  temperature,
  maxTokens,
  timeoutMs,
  responseMimeType,
}) => {
  if (!cfg.geminiApiKey) {
    throw createAiError(
      'Gemini AI service is not configured: GEMINI_API_KEY is required in backend environment variables.',
      503,
      'GEMINI_NOT_CONFIGURED',
    );
  }

  const primaryModel = (modelOverride || cfg.geminiModel).trim();
  if (!primaryModel || UNSUPPORTED_LEGACY_GEMINI_MODELS.has(primaryModel.toLowerCase())) {
    throw createAiError(
      `Unsupported or deprecated GEMINI_MODEL "${primaryModel}". Use ${DEFAULT_GEMINI_MODEL} or gemini-3.5-flash-lite.`,
      503,
      'GEMINI_UNSUPPORTED_MODEL',
    );
  }

  // Build resilient model candidate list: try primary first, then fallback to healthy Flash variants on 503/504
  const candidateModels = modelOverride
    ? [primaryModel]
    : Array.from(new Set([primaryModel, ...GEMINI_TRANSIENT_FALLBACK_MODELS]));

  const contents = buildGeminiContents(conversationContext, userContent);
  const client = getGeminiClient(cfg.geminiApiKey);
  const previewText = typeof userContent === 'string' ? userContent.substring(0, 80) : '[multimodal payload]';
  const perAttemptTimeoutMs = Math.min(timeoutMs || REQUEST_TIMEOUT_MS, 20000);

  let lastError = null;
  for (let i = 0; i < candidateModels.length; i += 1) {
    const modelName = candidateModels[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), perAttemptTimeoutMs);
    const requestStart = Date.now();

    console.error('[Gemini AI] generateContent invoked', { model: modelName, message: previewText });
    try {
      const response = await client.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction: systemPrompt,
          temperature,
          maxOutputTokens: maxTokens,
          ...(responseMimeType ? { responseMimeType } : {}),
          httpOptions: { timeout: perAttemptTimeoutMs },
          abortSignal: controller.signal,
        },
      });

      const content = extractGeminiResponseText(response);
      if (!content) {
        throw createAiError('Gemini AI से खाली जवाब मिला। कृपया पुनः प्रयास करें।', 502, 'GEMINI_EMPTY_RESPONSE');
      }

      console.error('[Gemini AI] generateContent completed', { model: modelName, durationMs: Date.now() - requestStart });
      return { content, modelUsed: modelName, providerUsed: 'gemini' };
    } catch (error) {
      const mapped = mapGeminiSdkError(error);
      lastError = mapped;
      console.error('[Gemini AI] generateContent failed', {
        model: modelName,
        durationMs: Date.now() - requestStart,
        code: mapped.code,
        statusCode: mapped.statusCode,
        errorMessage: mapped.message,
      });

      // Only retry alternate Gemini Flash model on transient 503 unavailability or 504 timeout
      const canRetryNextGeminiModel = i < candidateModels.length - 1
        && (mapped.code === 'GEMINI_UNAVAILABLE' || mapped.code === 'GEMINI_TIMEOUT' || mapped.statusCode === 503 || mapped.statusCode === 504)
        && mapped.code !== 'GEMINI_INVALID_KEY'
        && mapped.code !== 'GEMINI_NOT_CONFIGURED';
      if (!canRetryNextGeminiModel) {
        throw mapped;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
};

const executeNvidia = async ({
  cfg,
  systemPrompt,
  userContent,
  conversationContext,
  modelOverride,
  temperature,
  maxTokens,
  timeoutMs,
}) => {
  if (!cfg.nvidiaApiKey) {
    throw createAiError(
      'NVIDIA AI service is not configured: NVIDIA_API_KEY is required in backend environment variables.',
      503,
      'NVIDIA_NOT_CONFIGURED',
    );
  }

  const isMultimodal = Array.isArray(userContent);
  const chosenModel = (
    modelOverride || (isMultimodal ? cfg.nvidiaVisionModel : cfg.nvidiaModel)
  ).trim();

  const sanitizedHistory = Array.isArray(conversationContext)
    ? conversationContext
        .filter((item) => item && (item.role === 'user' || item.role === 'assistant' || item.role === 'model') && typeof item.content === 'string' && item.content.trim())
        .slice(-10)
        .map((item) => ({
          role: item.role === 'model' ? 'assistant' : item.role,
          content: item.content.trim(),
        }))
    : [];

  const body = {
    model: chosenModel,
    messages: [
      { role: 'system', content: systemPrompt },
      ...sanitizedHistory,
      { role: 'user', content: toOpenAiUserContent(userContent) },
    ],
    max_tokens: maxTokens,
    temperature,
    stream: false,
    ...(/nemotron|mistral-large-4/i.test(chosenModel)
      ? { chat_template_kwargs: { enable_thinking: false } }
      : {}),
  };

  const url = `${cfg.nvidiaBaseUrl}/chat/completions`;
  const fetchImpl = nvidiaFetchOverride || globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || REQUEST_TIMEOUT_MS);
  const requestStart = Date.now();

  console.error('[NVIDIA AI] chat/completions invoked', {
    model: chosenModel,
    multimodal: isMultimodal,
  });

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.nvidiaApiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg = data?.error?.message || data?.detail || `HTTP ${response.status}`;
      throw mapNvidiaError(null, response.status, errMsg);
    }

    const content = extractOpenAiMessageText(data?.choices?.[0]?.message?.content);
    if (!content) {
      throw createAiError('NVIDIA AI से खाली जवाब मिला। कृपया पुनः प्रयास करें।', 502, 'NVIDIA_EMPTY_RESPONSE');
    }

    console.error('[NVIDIA AI] chat/completions completed', {
      model: data?.model || chosenModel,
      durationMs: Date.now() - requestStart,
    });

    return {
      content,
      modelUsed: data?.model || chosenModel,
      providerUsed: 'nvidia',
    };
  } catch (error) {
    const mapped = mapNvidiaError(error);
    console.error('[NVIDIA AI] chat/completions failed', {
      model: chosenModel,
      durationMs: Date.now() - requestStart,
      code: mapped.code,
      statusCode: mapped.statusCode,
      errorMessage: mapped.message,
    });
    throw mapped;
  } finally {
    clearTimeout(timer);
  }
};

const resolveProviderChain = (cfg, requestedProvider) => {
  const normalized = VALID_PROVIDERS.has(String(requestedProvider || '').toLowerCase())
    ? String(requestedProvider).toLowerCase()
    : cfg.defaultProvider;

  if (normalized === 'gemini') return ['gemini'];
  if (normalized === 'nvidia') return ['nvidia'];

  const chain = [];
  if (cfg.geminiApiKey) chain.push('gemini');
  if (cfg.nvidiaApiKey) chain.push('nvidia');
  return chain;
};

const isFailoverEligibleError = (err) => {
  if (!err) return false;
  if (err.code === 'GEMINI_BAD_REQUEST' || err.code === 'NVIDIA_BAD_REQUEST' || err.code === 'INVALID_IMAGE' || err.code === 'GEMINI_SAFETY_BLOCKED') {
    return false;
  }
  return [429, 502, 503, 504].includes(Number(err.statusCode));
};

/**
 * Shared Dual-AI completion orchestrator supporting Google Gemini (@google/genai) + NVIDIA AI (NIM)
 * with explicit provider selection ('gemini' | 'nvidia') and automatic failover ('auto').
 */
export const callLLMCompletion = async ({
  systemPrompt,
  userContent,
  conversationContext = [],
  provider = null,
  modelOverride = null,
  temperature = 0.7,
  maxTokens = 1000,
  timeoutMs = REQUEST_TIMEOUT_MS,
  cacheKey = null,
  responseMimeType = null,
}) => {
  const normalizedProvider = VALID_PROVIDERS.has(String(provider || '').toLowerCase())
    ? String(provider).toLowerCase()
    : getAiConfig().defaultProvider;

  const cfg = assertAiConfigured(normalizedProvider);
  const chain = resolveProviderChain(cfg, normalizedProvider);

  if (cacheKey) {
    await initializeAiCache();
    const cached = await aiCacheStore.get(cacheKey);
    if (cached) {
      if (typeof cached === 'string') {
        return { content: cached, modelUsed: cfg.geminiModel, providerUsed: chain[0] || 'gemini', fallbackUsed: false, cached: true };
      }
      return { ...cached, cached: true };
    }
  }

  let lastError = null;
  for (let i = 0; i < chain.length; i += 1) {
    const activeProvider = chain[i];
    try {
      const result = activeProvider === 'nvidia'
        ? await executeNvidia({
            cfg,
            systemPrompt,
            userContent,
            conversationContext,
            modelOverride: normalizedProvider === 'nvidia' ? modelOverride : null,
            temperature,
            maxTokens,
            timeoutMs,
          })
        : await executeGemini({
            cfg,
            systemPrompt,
            userContent,
            conversationContext,
            modelOverride: normalizedProvider === 'gemini' ? modelOverride : null,
            temperature,
            maxTokens,
            timeoutMs,
            responseMimeType,
          });

      const finalResult = {
        ...result,
        fallbackUsed: i > 0,
        cached: false,
      };

      if (cacheKey) {
        await aiCacheStore.set(cacheKey, {
          content: finalResult.content,
          modelUsed: finalResult.modelUsed,
          providerUsed: finalResult.providerUsed,
          fallbackUsed: finalResult.fallbackUsed,
        }, AI_CACHE_TTL_MS);
      }

      return finalResult;
    } catch (err) {
      lastError = err;
      const canFailover = i < chain.length - 1 && isFailoverEligibleError(err);
      if (canFailover) {
        console.warn(`[AI Failover] ${activeProvider} failed (${err.code || err.statusCode}); failing over to ${chain[i + 1]}`);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
};

export const callGeminiChat = async (message, conversationContext = [], farmerContext = null, provider = null) => {
  if (typeof message !== 'string' || !message.trim()) {
    throw createAiError('Message is required', 400, 'MESSAGE_REQUIRED');
  }

  const cleanMessage = message.trim();
  const cfg = getAiConfig();
  const effectiveProvider = VALID_PROVIDERS.has(String(provider || '').toLowerCase())
    ? String(provider).toLowerCase()
    : cfg.defaultProvider;
  const cacheKey = generateCacheKey(cleanMessage, conversationContext, farmerContext, effectiveProvider, cfg.geminiModel);

  const systemPrompt = `You are FarmWise AI, an expert agricultural advisor for Indian farmers.

Language and style:
- Answer in simple Hindi by default. You understand Hindi, Hinglish, and English.
- Keep advice concise and practical. Use Markdown headings, **bold**, bullet points, or tables cleanly.
- Include fertilizer, irrigation, or crop disease/pest guidance. Never mention commercial pesticide/fungicide brand names or invent unverified dosages, but DO provide standard generic active-ingredient / technical chemical formulas (जैसे Mancozeb, Azoxystrobin + Tebuconazole, Copper Oxychloride, Carbendazim आदि) and bio-control options for diseases/pests.
- Answer general agricultural and disease questions helpfully even if the crop is not yet saved in the farmer's database.

Farmer context (verified from database):
${farmerContext || 'No farmer context available'}

Safety and accuracy rules:
- Use only verified farmer details from context above when referring to the farmer's own fields/crops; never invent personal farm records.
- Never invent live weather forecasts or live mandi prices.
- Prioritize farmer safety and advise confirming exact dosage on the product label or with local कृषि विशेषज्ञ / कृषि विज्ञान केंद्र (KVK) before chemical sprays.`;

  const result = await callLLMCompletion({
    systemPrompt,
    userContent: cleanMessage,
    conversationContext,
    provider: effectiveProvider,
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
