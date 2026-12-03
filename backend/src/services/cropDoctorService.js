import Crop from '../models/Crop.js';
import Field from '../models/Field.js';
import CropDiagnosis from '../models/CropDiagnosis.js';
import { callLLMCompletion, getAiConfig } from './aiService.js';
import { buildFarmerContext } from './voiceAssistantService.js';

const DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i;
const MAX_DECODED_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB decoded limit
const MAX_THUMBNAIL_LENGTH = 550000;

const VALID_CATEGORIES = new Set([
  'disease',
  'pest',
  'nutrient_deficiency',
  'abiotic_stress',
  'healthy_or_unclear',
]);
const VALID_SEVERITY = new Set(['low', 'moderate', 'high', 'unknown']);
const VALID_CONFIDENCE_LEVEL = new Set(['low', 'moderate', 'high']);

const DEFAULT_SAFETY_NOTICE = 'यह एआई-आधारित प्रारंभिक जांच है और केवल तस्वीर से 100% पक्का निदान संभव नहीं है। किसी भी रासायनिक कीटनाशक या फफूंदनाशक के छिड़काव से पहले अपने नजदीकी कृषि विज्ञान केंद्र (KVK) या कृषि विशेषज्ञ से सलाह लें और लेबल के निर्देशों का पालन करें।';

/**
 * Validates uploaded image Data URL (strict MIME allowlist & decoded byte cap).
 */
export const validateDiagnosisImage = (imageDataUrl) => {
  if (typeof imageDataUrl !== 'string' || !imageDataUrl.trim()) {
    const err = new Error('फसल की तस्वीर आवश्यक है।');
    err.statusCode = 400;
    throw err;
  }

  const trimmed = imageDataUrl.trim();
  const match = DATA_URL_REGEX.exec(trimmed);
  if (!match) {
    const err = new Error('केवल JPG, PNG या WEBP तस्वीर ही स्वीकार की जाती है।');
    err.statusCode = 400;
    throw err;
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Body = match[2].replace(/[\r\n]/g, '');
  const decodedBytes = Buffer.byteLength(base64Body, 'base64');

  if (!decodedBytes || decodedBytes < 64) {
    const err = new Error('तस्वीर अमान्य या खाली है। कृपया स्पष्ट तस्वीर चुनें।');
    err.statusCode = 400;
    throw err;
  }

  if (decodedBytes > MAX_DECODED_IMAGE_BYTES) {
    const err = new Error('तस्वीर का आकार 4 MB से अधिक नहीं होना चाहिए।');
    err.statusCode = 400;
    throw err;
  }

  return {
    mimeType,
    base64Body,
    dataUrl: `data:${mimeType};base64,${base64Body}`,
    decodedBytes,
  };
};

const toStringList = (val, fallback = []) => {
  if (!Array.isArray(val)) return fallback;
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : String(item || '').trim()))
    .filter(Boolean)
    .slice(0, 8);
};

const extractJsonFromText = (rawText) => {
  if (typeof rawText !== 'string') {
    throw new Error('Failed to parse diagnosis response');
  }
  const stripped = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(stripped);
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const candidate = stripped.slice(firstBrace, lastBrace + 1);
      return JSON.parse(candidate);
    }
    throw new Error('Failed to parse AI crop diagnosis JSON response');
  }
};

/**
 * Normalizes LLM output to guarantee safe disclaimers, non-100% certainty, and valid structure.
 */
export const normalizeDiagnosisResult = (rawParsed, selectedCrop) => {
  if (!rawParsed || typeof rawParsed !== 'object') {
    throw new Error('Failed to parse AI crop diagnosis JSON response');
  }

  const category = VALID_CATEGORIES.has(rawParsed.problemCategory)
    ? rawParsed.problemCategory
    : 'healthy_or_unclear';

  // Cap image-only confidence score cleanly at 88% so uncertainty is always respected
  const rawConfidence = Number(rawParsed.confidenceScore);
  const confidenceScore = Number.isFinite(rawConfidence)
    ? Math.max(10, Math.min(88, Math.round(rawConfidence)))
    : 50;

  let confidenceLevel = VALID_CONFIDENCE_LEVEL.has(rawParsed.confidenceLevel)
    ? rawParsed.confidenceLevel
    : (confidenceScore >= 70 ? 'moderate' : 'low');
  if (confidenceScore < 45) confidenceLevel = 'low';

  const severity = VALID_SEVERITY.has(rawParsed.severity) ? rawParsed.severity : 'unknown';

  const suspectedProblem = typeof rawParsed.suspectedProblem === 'string' && rawParsed.suspectedProblem.trim()
    ? rawParsed.suspectedProblem.trim()
    : 'प्रारंभिक संदिग्ध समस्या (अतिरिक्त जांच आवश्यक)';

  const safetyText = typeof rawParsed.safetyNotice === 'string' && rawParsed.safetyNotice.trim()
    ? rawParsed.safetyNotice.trim()
    : '';
  const mergedSafetyNotice = safetyText.includes('कृषि') || safetyText.includes('KVK')
    ? `${safetyText} (नोट: केवल फोटो से 100% पक्का निदान नहीं किया जा सकता।)`
    : DEFAULT_SAFETY_NOTICE;

  const whenToConsultExpert = typeof rawParsed.whenToConsultExpert === 'string' && rawParsed.whenToConsultExpert.trim()
    ? rawParsed.whenToConsultExpert.trim()
    : 'यदि लक्षण 2-3 दिनों में बढ़ें, पत्तियां तेजी से सूखें, या खेत के बड़े हिस्से में फैलें तो तुरंत नजदीकी कृषि अधिकारी या KVK विशेषज्ञ को फसल का नमूना दिखाएं।';

  return {
    selectedCrop: String(rawParsed.selectedCrop || selectedCrop).trim(),
    suspectedProblem,
    problemCategory: category,
    confidenceScore,
    confidenceLevel,
    severity,
    visibleSymptoms: toStringList(rawParsed.visibleSymptoms, ['तस्वीर के आधार पर लक्षणों की स्पष्ट पुष्टि के लिए नजदीकी और साफ फोटो आवश्यक हो सकती है।']),
    possibleCauses: toStringList(rawParsed.possibleCauses, ['अधिक नमी, पोषक तत्व असंतुलन या प्रारंभिक कीट/रोग संक्रमण संभव है।']),
    recommendedActions: toStringList(rawParsed.recommendedActions, ['प्रभावित पत्तियों और तने का पास से निरीक्षण करें और जल-निकासी सुनिश्चित करें।']),
    preventionAdvice: toStringList(rawParsed.preventionAdvice, ['खेत में साफ-सफाई रखें और संतुलित सिंचाई व फसल चक्र अपनाएं।']),
    whenToConsultExpert,
    safetyNotice: mergedSafetyNotice,
    needsMoreInfo: Boolean(rawParsed.needsMoreInfo || confidenceScore < 60),
    followUpQuestions: toStringList(rawParsed.followUpQuestions),
  };
};

/**
 * Analyzes an uploaded crop image using farmer-grounded context + multimodal LLM,
 * stores diagnosis history under farmerId ownership, and returns saved analysis.
 */
export const analyzeCropImage = async ({
  farmerId,
  cropName,
  cropId = null,
  fieldId = null,
  imageDataUrl,
  thumbnailDataUrl = '',
  symptomsNote = '',
  provider = null,
}) => {
  const cleanCropName = typeof cropName === 'string' ? cropName.trim() : '';
  if (!cleanCropName) {
    const err = new Error('फसल का नाम चुनना आवश्यक है।');
    err.statusCode = 400;
    throw err;
  }

  const { dataUrl, mimeType, base64Body } = validateDiagnosisImage(imageDataUrl);

  // Verify farmer ownership of optional cropId and fieldId references
  let verifiedCrop = null;
  let verifiedField = null;
  if (cropId) {
    verifiedCrop = await Crop.findOne({ _id: cropId, farmerId }).populate('fieldId', 'name soilType irrigationSource').lean();
    if (!verifiedCrop) {
      const err = new Error('चयनित फसल आपके खाते में नहीं मिली।');
      err.statusCode = 404;
      throw err;
    }
  }
  if (fieldId) {
    verifiedField = await Field.findOne({ _id: fieldId, farmerId }).lean();
    if (!verifiedField) {
      const err = new Error('चयनित खेत आपके खाते में नहीं मिला।');
      err.statusCode = 404;
      throw err;
    }
  } else if (verifiedCrop?.fieldId) {
    verifiedField = verifiedCrop.fieldId;
  }

  const { contextText } = await buildFarmerContext(farmerId);

  const systemPrompt = `You are FarmWise AI Crop Doctor, an expert Indian agricultural plant-health specialist.

Analyze the crop image and farmer notes carefully and return ONLY valid JSON matching the exact schema below (no markdown outside JSON).
Language: Simple, farmer-friendly Hindi (Devanagari). Keep JSON keys strictly in English as specified.

CRITICAL DIAGNOSTIC & SAFETY RULES:
1. NEVER claim 100% certainty from an image alone. Always treat visual inspection as a preliminary assessment ("संदिग्ध" / suspected). Set confidenceScore <= 85.
2. Distinguish clearly among problemCategory values:
   - "disease" (फफूंद/जीवाणु/विषाणु रोग)
   - "pest" (कीट/सुंडी/माहू/थ्रिप्स क्षति)
   - "nutrient_deficiency" (नाइट्रोजन/पोटाश/जिंक/आयरन आदि की कमी)
   - "abiotic_stress" (सूखा, जलभराव, पाला, लू, रासायनिक झुलसा)
   - "healthy_or_unclear" (स्वस्थ या तस्वीर धुंधली/अस्पष्ट)
3. If the image is blurry, too far, dark, or does not clearly show a plant/leaf symptom, honestly set problemCategory="healthy_or_unclear", needsMoreInfo=true, confidenceScore <= 40, and ask clear followUpQuestions (e.g., पास की साफ फोटो, पत्ती के निचले हिस्से की फोटो, फसल की उम्र).
4. NEVER mention commercial pesticide/fungicide brand names or invent unverified ml/g/acre dosages. However, DO include standard generic technical / active-ingredient chemical formulas (जैसे Mancozeb, Azoxystrobin + Tebuconazole, Copper Oxychloride, Carbendazim, Imidacloprid आदि) and bio-control options in recommendedActions alongside safe cultural, field hygiene, moisture management, and IPM practices, and advise checking the product label or consulting KVK / कृषि विशेषज्ञ before chemical spray.

Authenticated Farmer Context:
${contextText || 'No additional farmer context'}

Required JSON Schema:
{
  "selectedCrop": "string",
  "suspectedProblem": "string (concise Hindi name of suspected issue, marked as संदिग्ध / संभावित)",
  "problemCategory": "disease | pest | nutrient_deficiency | abiotic_stress | healthy_or_unclear",
  "confidenceScore": number (10 to 85),
  "confidenceLevel": "low | moderate | high",
  "severity": "low | moderate | high | unknown",
  "visibleSymptoms": ["string", "..."],
  "possibleCauses": ["string", "..."],
  "recommendedActions": ["string (safe next steps without invented chemical dosages)", "..."],
  "preventionAdvice": ["string", "..."],
  "whenToConsultExpert": "string",
  "safetyNotice": "string",
  "needsMoreInfo": boolean,
  "followUpQuestions": ["string", "..."]
}`;

  const noteLines = [
    `चुनी गई फसल: ${cleanCropName}`,
    verifiedField ? `खेत: ${verifiedField.name}${verifiedField.soilType ? `, मिट्टी: ${verifiedField.soilType}` : ''}${verifiedField.irrigationSource ? `, सिंचाई: ${verifiedField.irrigationSource}` : ''}` : null,
    verifiedCrop?.sowingDate ? `बुवाई तिथि: ${new Date(verifiedCrop.sowingDate).toLocaleDateString('hi-IN')}` : null,
    symptomsNote ? `किसान द्वारा बताए गए लक्षण/विवरण: ${symptomsNote.trim()}` : 'किसान ने अतिरिक्त नोट नहीं लिखा है।',
    'कृपया इस तस्वीर का परीक्षण करके केवल JSON प्रारूप में सुरक्षित प्राथमिक जांच रिपोर्ट दें।',
  ].filter(Boolean);

  const userContent = [
    { type: 'text', text: noteLines.join('\n') },
    { inlineData: { mimeType, data: base64Body } },
  ];

  const { model } = getAiConfig();
  const completion = await callLLMCompletion({
    systemPrompt,
    userContent,
    provider,
    temperature: 0.3,
    maxTokens: 1200,
    timeoutMs: 45000,
    responseMimeType: 'application/json',
  });

  const parsed = extractJsonFromText(completion.content);
  const analysis = normalizeDiagnosisResult(parsed, cleanCropName);

  const safeThumbnail = typeof thumbnailDataUrl === 'string'
    && thumbnailDataUrl.startsWith('data:image/')
    && thumbnailDataUrl.length <= MAX_THUMBNAIL_LENGTH
    ? thumbnailDataUrl
    : (dataUrl.length <= MAX_THUMBNAIL_LENGTH ? dataUrl : '');

  const saved = await CropDiagnosis.create({
    farmerId,
    cropId: verifiedCrop?._id || null,
    fieldId: verifiedField?._id || null,
    cropName: cleanCropName,
    fieldName: verifiedField?.name || '',
    symptomsNote: typeof symptomsNote === 'string' ? symptomsNote.trim() : '',
    imageThumbnail: safeThumbnail,
    analysis,
    modelUsed: completion.modelUsed || model,
  });

  return {
    ...saved.toObject(),
    providerUsed: completion.providerUsed || 'gemini',
    fallbackUsed: Boolean(completion.fallbackUsed),
  };
};

export const getCropDiagnosisHistory = async (farmerId, { limit = 20, cropName = '' } = {}) => {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const query = { farmerId };
  if (typeof cropName === 'string' && cropName.trim()) {
    query.cropName = cropName.trim();
  }

  return CropDiagnosis.find(query)
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();
};
