import { callFreeLLMAPIChat, clearAiCache, getAiCacheStatus } from '../services/aiService.js';
import { buildFarmerContext, runSahayakConversation } from '../services/voiceAssistantService.js';
import { analyzeCropImage, getCropDiagnosisHistory } from '../services/cropDoctorService.js';

/**
 * Map backend/LLM errors to farmer-friendly Hindi messages.
 * Returns { status, message } or null if the error is not recognized.
 */
const mapError = (error) => {
  if (error?.statusCode) {
    return { status: error.statusCode, message: error.message };
  }

  const msg = (error?.message || '').toLowerCase();

  if (msg.includes('ai_api_key') || msg.includes('ai service not configured') || msg.includes('api_key is required') || msg.includes('freellmapi') || msg.includes('bearer token') || msg.includes('authorization') || msg.includes('invalid api key')) {
    return { status: 503, message: 'एआई सेवा कॉन्फ़िगरेशन में त्रुटि है। कृपया प्रशासन से संपर्क करें।' };
  }
  if (msg.includes('ai api unavailable') || msg.includes('econnreset') || msg.includes('econnrefused') || msg.includes('enotfound') || msg.includes('getaddrinfo')) {
    return { status: 502, message: 'एआई सेवा अभी उपलब्ध नहीं है। कृपया कुछ देर बाद पुनः प्रयास करें।' };
  }
  if (msg.includes('timeout') || msg.includes('esocket') || msg.includes('timed out')) {
    return { status: 504, message: 'एआई से जवाब समय पर नहीं मिला। कृपया पुनः प्रयास करें।' };
  }
  if (msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests')) {
    return { status: 429, message: 'बहुत अधिक अनुरोध हो गए हैं। कृपया कुछ देर बाद पुनः प्रयास करें।' };
  }
  if (msg.includes('401') || msg.includes('403') || msg.includes('unauthorized') || msg.includes('forbidden') || msg.includes('incorrect api key') || msg.includes('authorization failed') || msg.includes('bearer')) {
    return { status: 503, message: 'एआई सेवा कॉन्फ़िगरेशन में त्रुटि है। कृपया प्रशासन से संपर्क करें।' };
  }
  if (msg.includes('vision') || (msg.includes('llm api error (400)') && msg.includes('image'))) {
    return { status: 422, message: 'वर्तमान एआई मॉडल इस तस्वीर का विश्लेषण नहीं कर सका। कृपया स्पष्ट तस्वीर या लक्षण लिखकर पुनः प्रयास करें।' };
  }
  if (msg.includes('404') || msg.includes('not found') || msg.includes('model') || msg.includes('invalid model')) {
    return { status: 503, message: 'एआई मॉडल उपलब्ध नहीं है। कृपया प्रशासन से संपर्क करें।' };
  }
  if (msg.includes('no content') || msg.includes('empty') || msg.includes('choices[0]')) {
    return { status: 502, message: 'एआई से खाली जवाब मिला। कृपया पुनः प्रयास करें।' };
  }
  if (msg.includes('failed to parse') || msg.includes('parse')) {
    return { status: 502, message: 'एआई से अमान्य जवाब मिला। कृपया पुनः प्रयास करें।' };
  }
  if (msg.includes('connection') || msg.includes('dns') || msg.includes('resolve') || msg.includes('network')) {
    return { status: 502, message: 'एआई सेवा अभी उपलब्ध नहीं है। कृपया कुछ देर बाद पुनः प्रयास करें।' };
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
    return res.status(mapped.status).json({ success: false, message: mapped.message });
  }
  console.error(`${label}:`, error?.message);
  return res.status(503).json({ success: false, message: 'एआई सेवा में अस्थायी त्रुटि है। कृपया प्रशासन से संपर्क करें।' });
};

export const chatWithAI = async (req, res) => {
  const { message, history = [], weatherContext = null } = req.body;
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

    const response = await callFreeLLMAPIChat(message.trim(), sanitizedHistory, contextText);

    if (res.headersSent) return;
    if (!response) {
      return res.status(502).json({ success: false, message: 'एआई से खाली जवाब मिला। कृपया पुनः करें।' });
    }

    return res.json({ success: true, response });
  } catch (error) {
    return handleAiControllerError(res, error, 'AI Chat error');
  }
};

export const sahayakChatController = async (req, res) => {
  const { message, history = [], language = 'hi-IN', weatherContext = null } = req.body;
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
    });
    return res.json({
      success: true,
      response: result.reply,
      spokenText: result.spokenText,
      farmerSummary: result.farmerSummary,
      modelUsed: result.modelUsed,
    });
  } catch (error) {
    return handleAiControllerError(res, error, 'Sahayak Chat error');
  }
};

export const sahayakVoiceController = async (req, res) => {
  const { transcript, message, history = [], language = 'hi-IN', weatherContext = null } = req.body;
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
    });
    return res.json({
      success: true,
      transcript: queryText,
      response: result.reply,
      spokenText: result.spokenText,
      farmerSummary: result.farmerSummary,
      modelUsed: result.modelUsed,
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
    } = req.body;

    const record = await analyzeCropImage({
      farmerId,
      cropName,
      cropId,
      fieldId,
      imageDataUrl,
      thumbnailDataUrl,
      symptomsNote,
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