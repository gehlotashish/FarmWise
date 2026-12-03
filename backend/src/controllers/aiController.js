import {
  callGeminiChat,
  callLLMCompletion,
  clearAiCache,
  getAiCacheStatus,
  getAvailableAiProviders,
} from '../services/aiService.js';
import { buildFarmerContext, runSahayakConversation } from '../services/voiceAssistantService.js';
import { analyzeCropImage, getCropDiagnosisHistory } from '../services/cropDoctorService.js';

/**
 * Map backend/Gemini errors to farmer-friendly Hindi messages.
 * Returns { status, message } or null if the error is not recognized.
 */
const mapError = (error) => {
  if (error?.statusCode) {
    return {
      status: error.statusCode,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    };
  }

  const msg = (error?.message || '').toLowerCase();

  if (msg.includes('gemini_api_key') || msg.includes('not configured') || msg.includes('api_key_invalid') || msg.includes('api key not valid') || msg.includes('unauthorized') || msg.includes('forbidden')) {
    return { status: 503, message: 'Krishi AI सेवा कॉन्फ़िगरेशन में त्रुटि है। कृपया प्रशासन से संपर्क करें।' };
  }
  if (msg.includes('unavailable') || msg.includes('econnreset') || msg.includes('econnrefused') || msg.includes('enotfound') || msg.includes('getaddrinfo')) {
    return { status: 502, message: 'Krishi AI सेवा अभी उपलब्ध नहीं है। कृपया कुछ देर बाद पुनः प्रयास करें।' };
  }
  if (msg.includes('timeout') || msg.includes('esocket') || msg.includes('timed out')) {
    return { status: 504, message: 'Krishi AI से जवाब समय पर नहीं मिला। कृपया पुनः प्रयास करें।' };
  }
  if (msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted') || msg.includes('rate limit') || msg.includes('too many requests')) {
    return { status: 429, message: 'बहुत अधिक अनुरोध या कोटा सीमा पूरी हो गई है। कृपया कुछ देर बाद पुनः प्रयास करें।' };
  }
  if (msg.includes('404') || msg.includes('not found') || msg.includes('model') || msg.includes('unsupported')) {
    return { status: 503, message: 'चयनित Krishi AI मॉडल उपलब्ध नहीं है। कृपया प्रशासन से संपर्क करें।' };
  }
  if (msg.includes('empty')) {
    return { status: 502, message: 'Krishi AI से खाली जवाब मिला। कृपया पुनः प्रयास करें।' };
  }
  if (msg.includes('failed to parse') || msg.includes('parse')) {
    return { status: 502, message: 'AI से अमान्य जवाब मिला। कृपया पुनः प्रयास करें।' };
  }
  return null;
};

const handleAiControllerError = (res, error, label = 'AI error') => {
  if (res.headersSent) {
    console.error(`${label} after response sent:`, error?.message);
    return;
  }
  const mapped = mapError(error);
  if (mapped) {
    return res.status(mapped.status).json({
      success: false,
      message: mapped.message,
      ...(mapped.code ? { code: mapped.code } : {}),
    });
  }
  console.error(`${label}:`, error?.message);
  return res.status(503).json({ success: false, message: 'Krishi AI सेवा में अस्थायी त्रुटि है। कृपया कुछ देर बाद पुनः प्रयास करें।' });
};

export const getAiProvidersController = (req, res) => {
  return res.json({
    success: true,
    data: getAvailableAiProviders(),
  });
};

export const chatWithAI = async (req, res) => {
  const { message, history = [], weatherContext = null, provider = null } = req.body;
  const farmerId = req.user?.id;

  if (!message || !message.trim()) {
    return res.status(400).json({ success: false, message: 'सवाल आवश्यक है' });
  }
  if (!farmerId) {
    return res.status(401).json({ success: false, message: 'लॉगिन आवश्यक है' });
  }

  try {
    const { contextText } = await buildFarmerContext(farmerId, { weatherContext });
    const sanitizedHistory = Array.isArray(history)
      ? history
          .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.trim())
          .slice(-8)
          .map((item) => ({ role: item.role, content: item.content.trim() }))
      : [];

    if (!provider) {
      const response = await callGeminiChat(message.trim(), sanitizedHistory, contextText);
      if (res.headersSent) return;
      if (!response) {
        return res.status(502).json({ success: false, message: 'एआई से खाली जवाब मिला। कृपया पुनः करें।' });
      }
      return res.json({ success: true, response });
    }

    const result = await callLLMCompletion({
      systemPrompt: `You are FarmWise AI, an expert agricultural advisor for Indian farmers.\nFarmer context:\n${contextText || 'No farmer context available'}`,
      userContent: message.trim(),
      conversationContext: sanitizedHistory,
      provider,
    });
    if (res.headersSent) return;
    return res.json({
      success: true,
      response: result.content,
      providerUsed: result.providerUsed,
      modelUsed: result.modelUsed,
      fallbackUsed: Boolean(result.fallbackUsed),
    });
  } catch (error) {
    return handleAiControllerError(res, error, 'AI Chat error');
  }
};

export const sahayakChatController = async (req, res) => {
  const { message, history = [], language = 'hi-IN', weatherContext = null, provider = null } = req.body;
  const farmerId = req.user?.id;

  if (!farmerId) {
    return res.status(401).json({ success: false, message: 'लॉगिन आवश्यक है' });
  }

  try {
    const result = await runSahayakConversation({
      farmerId,
      message,
      history,
      mode: 'text',
      language,
      weatherContext,
      provider,
    });
    return res.json({
      success: true,
      response: result.reply,
      spokenText: result.spokenText,
      farmerSummary: result.farmerSummary,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
      fallbackUsed: result.fallbackUsed,
    });
  } catch (error) {
    return handleAiControllerError(res, error, 'Sahayak Chat error');
  }
};

export const sahayakVoiceController = async (req, res) => {
  const { transcript, message, history = [], language = 'hi-IN', weatherContext = null, provider = null } = req.body;
  const farmerId = req.user?.id;
  const queryText = (typeof transcript === 'string' && transcript.trim())
    ? transcript.trim()
    : (typeof message === 'string' ? message.trim() : '');

  if (!farmerId) {
    return res.status(401).json({ success: false, message: 'लॉगिन आवश्यक है' });
  }
  if (!queryText) {
    return res.status(400).json({ success: false, message: 'वॉइस प्रश्न या ट्रांसक्रिप्ट आवश्यक है।' });
  }

  try {
    const result = await runSahayakConversation({
      farmerId,
      message: queryText,
      history,
      mode: 'voice',
      language,
      weatherContext,
      provider,
    });
    return res.json({
      success: true,
      transcript: queryText,
      response: result.reply,
      spokenText: result.spokenText,
      farmerSummary: result.farmerSummary,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
      fallbackUsed: result.fallbackUsed,
    });
  } catch (error) {
    return handleAiControllerError(res, error, 'Sahayak Voice error');
  }
};

export const analyzeCropDoctorController = async (req, res) => {
  const farmerId = req.user?.id;
  if (!farmerId) {
    return res.status(401).json({ success: false, message: 'लॉगिन आवश्यक है' });
  }

  try {
    const {
      cropName,
      cropId = null,
      fieldId = null,
      imageDataUrl,
      thumbnailDataUrl = '',
      symptomsNote = '',
      provider = null,
    } = req.body;

    const record = await analyzeCropImage({
      farmerId,
      cropName,
      cropId,
      fieldId,
      imageDataUrl,
      thumbnailDataUrl,
      symptomsNote,
      provider,
    });

    return res.status(201).json({
      success: true,
      data: record,
    });
  } catch (error) {
    return handleAiControllerError(res, error, 'Crop Doctor analyze error');
  }
};

export const getCropDoctorHistoryController = async (req, res) => {
  const farmerId = req.user?.id;
  if (!farmerId) {
    return res.status(401).json({ success: false, message: 'लॉगिन आवश्यक है' });
  }

  try {
    const { limit = 20, cropName = '' } = req.query;
    const records = await getCropDiagnosisHistory(farmerId, { limit, cropName });
    return res.json({
      success: true,
      data: records,
    });
  } catch (error) {
    return handleAiControllerError(res, error, 'Crop Doctor history error');
  }
};

export const clearAiCacheController = async (req, res) => {
  await clearAiCache();
  res.json({
    success: true,
    message: 'AI cache cleared',
  });
};

export const getAiCacheStatusController = async (req, res) => {
  const status = await getAiCacheStatus();
  res.json({
    success: true,
    data: status,
  });
};