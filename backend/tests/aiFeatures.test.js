process.env.NODE_ENV = 'test';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';
process.env.MANDI_API_KEY = 'test-mandi-key';
process.env.GEMINI_API_KEY = 'test-gemini-key';
process.env.GEMINI_MODEL = 'gemini-3.6-flash';

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import Farmer from '../src/models/Farmer.js';
import Field from '../src/models/Field.js';
import Crop from '../src/models/Crop.js';
import CropConfig from '../src/models/CropConfig.js';
import TaskConfig from '../src/models/TaskConfig.js';
import CropDiagnosis from '../src/models/CropDiagnosis.js';
import CompletedTask from '../src/models/CompletedTask.js';
import Settings from '../src/models/Settings.js';
import { validateDiagnosisImage, normalizeDiagnosisResult } from '../src/services/cropDoctorService.js';
import { buildFarmerContext, formatTextForSpeech } from '../src/services/voiceAssistantService.js';
import {
  clearAiCache,
  setGeminiClientFactoryForTests,
  setNvidiaFetchForTests,
} from '../src/services/aiService.js';

const TEST_DB = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';

let app;
let request;
let lastGeminiParams = null;
let nextGeminiHandler = null;

const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='.repeat(3);
const VALID_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;

describe('AI Crop Doctor & Voice Assistant Integration Tests (Gemini)', () => {
  before(async () => {
    await mongoose.connect(TEST_DB);
    const mod = await import('../src/app.js');
    app = mod.default;
    request = supertest(app);
  });

  after(async () => {
    setGeminiClientFactoryForTests(null);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await clearAiCache();
    await Promise.all([
      Farmer.deleteMany({}),
      Field.deleteMany({}),
      Crop.deleteMany({}),
      CropConfig.deleteMany({}),
      TaskConfig.deleteMany({}),
      CropDiagnosis.deleteMany({}),
      CompletedTask.deleteMany({}),
      Settings.deleteMany({}),
    ]);

    lastGeminiParams = null;
    nextGeminiHandler = async () => ({
      text: 'आज **गेहूँ** में सिंचाई जांचें।',
    });

    setGeminiClientFactoryForTests(() => ({
      models: {
        generateContent: async (params) => {
          lastGeminiParams = params;
          return nextGeminiHandler(params);
        },
      },
    }));
  });

  const createAuthenticatedFarmer = async (email = 'farmer1@test.in', name = 'रामेश्वर') => {
    const farmer = await Farmer.create({
      email,
      emailVerified: true,
      name,
      state: 'मध्य प्रदेश',
      district: 'इंदौर',
      village: 'सांवेर',
      landArea: 4,
      landUnit: 'acre',
      numberOfFields: 1,
      profileCompleted: true,
    });
    const token = jwt.sign({ id: String(farmer._id), email: farmer.email }, process.env.JWT_SECRET, { expiresIn: '1h' });
    return { farmer, token };
  };

  describe('Pure Helpers & Safety Normalization', () => {
    it('validates image MIME type and size strictly', () => {
      assert.throws(() => validateDiagnosisImage(''), /आवश्यक/);
      assert.throws(() => validateDiagnosisImage('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), /JPG, PNG या WEBP/);
      const valid = validateDiagnosisImage(VALID_DATA_URL);
      assert.equal(valid.mimeType, 'image/png');
      assert.ok(valid.decodedBytes >= 64);
    });

    it('caps AI confidence below certainty and attaches safety disclaimer', () => {
      const normalized = normalizeDiagnosisResult({
        suspectedProblem: 'संदिग्ध पीला रतुआ',
        problemCategory: 'disease',
        confidenceScore: 100,
        severity: 'high',
        visibleSymptoms: ['पीली धारियां'],
        possibleCauses: ['फफूंद संक्रमण'],
        recommendedActions: ['प्रभावित पत्तियों की जांच करें'],
        preventionAdvice: ['संतुलित सिंचाई'],
      }, 'गेहूँ');

      assert.ok(normalized.confidenceScore <= 88);
      assert.match(normalized.safetyNotice, /100% पक्का निदान/);
      assert.equal(normalized.problemCategory, 'disease');
    });

    it('strips markdown formatting cleanly for voice playback', () => {
      const spoken = formatTextForSpeech('**गेहूँ** की सिंचाई:\n| दिन | कार्य |\n|---|---|\n| 21 | पहली सिंचाई |');
      assert.ok(!spoken.includes('**'));
      assert.ok(!spoken.includes('|'));
      assert.match(spoken, /गेहूँ की सिंचाई/);
    });
  });

  describe('AI Crop Doctor Routes (/api/ai/crop-doctor/*)', () => {
    it('rejects unauthenticated access cleanly', async () => {
      const res = await request.post('/api/ai/crop-doctor/analyze').send({
        cropName: 'गेहूँ',
        imageDataUrl: VALID_DATA_URL,
      });
      assert.equal(res.status, 401);
    });

    it('analyzes crop image via Gemini multimodal inlineData, enforces safety rules, persists history, and isolates farmers', async () => {
      const { farmer: farmerA, token: tokenA } = await createAuthenticatedFarmer('a@farm.in', 'किसान अ');
      const { token: tokenB } = await createAuthenticatedFarmer('b@farm.in', 'किसान ब');

      const fieldA = await Field.create({
        farmerId: farmerA._id,
        name: 'पूर्व खेत',
        area: 3,
        soilType: 'काली मिट्टी',
        irrigationSource: 'नलकूप',
      });
      const cropA = await Crop.create({
        farmerId: farmerA._id,
        fieldId: fieldA._id,
        crop: 'गेहूँ',
        area: 3,
        sowingDate: new Date(Date.now() - 25 * 86400000),
        status: 'active',
      });

      nextGeminiHandler = async () => ({
        text: JSON.stringify({
          selectedCrop: 'गेहूँ',
          suspectedProblem: 'संदिग्ध पत्तियों का पीलापन / नाइट्रोजन कमी',
          problemCategory: 'nutrient_deficiency',
          confidenceScore: 98,
          confidenceLevel: 'high',
          severity: 'moderate',
          visibleSymptoms: ['निचली पत्तियों का हल्का पीलापन'],
          possibleCauses: ['नाइट्रोजन या जल भराव तनाव'],
          recommendedActions: ['खेत में जल निकासी की जांच करें', 'कृषि अधिकारी को पत्तियां दिखाकर पुष्टि करें'],
          preventionAdvice: ['संतुलित उर्वरक समय पर दें'],
          whenToConsultExpert: 'यदि पीलापन ऊपर की नई पत्तियों तक फैले तो तुरंत KVK से मिलें।',
          safetyNotice: 'केवल फोटो से अंतिम निदान संभव नहीं है।',
          needsMoreInfo: false,
          followUpQuestions: ['क्या खेत में पानी भरा रहा था?'],
        }),
      });

      const analyzeRes = await request
        .post('/api/ai/crop-doctor/analyze')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          cropName: 'गेहूँ',
          cropId: String(cropA._id),
          fieldId: String(fieldA._id),
          imageDataUrl: VALID_DATA_URL,
          thumbnailDataUrl: VALID_DATA_URL,
          symptomsNote: 'पत्तियां नीचे से पीली पड़ रही हैं',
        });

      assert.equal(analyzeRes.status, 201);
      assert.equal(analyzeRes.body.success, true);
      assert.equal(analyzeRes.body.data.cropName, 'गेहूँ');
      assert.equal(analyzeRes.body.data.fieldName, 'पूर्व खेत');
      assert.ok(analyzeRes.body.data.analysis.confidenceScore <= 88);
      assert.equal(analyzeRes.body.data.analysis.problemCategory, 'nutrient_deficiency');
      assert.equal(lastGeminiParams.model, 'gemini-3.6-flash');
      assert.equal(lastGeminiParams.config.responseMimeType, 'application/json');
      assert.equal(lastGeminiParams.contents[0].parts[1].inlineData.mimeType, 'image/png');
      assert.equal(lastGeminiParams.contents[0].parts[1].inlineData.data, TINY_PNG_BASE64);

      // Farmer B cannot pass Farmer A's cropId
      const forbiddenRefRes = await request
        .post('/api/ai/crop-doctor/analyze')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          cropName: 'गेहूँ',
          cropId: String(cropA._id),
          imageDataUrl: VALID_DATA_URL,
        });
      assert.equal(forbiddenRefRes.status, 404);

      // History scoped strictly to farmer ownership
      const histA = await request
        .get('/api/ai/crop-doctor/history')
        .set('Authorization', `Bearer ${tokenA}`);
      assert.equal(histA.status, 200);
      assert.equal(histA.body.data.length, 1);

      const histB = await request
        .get('/api/ai/crop-doctor/history')
        .set('Authorization', `Bearer ${tokenB}`);
      assert.equal(histB.status, 200);
      assert.equal(histB.body.data.length, 0);
    });

    it('returns clear HTTP errors instead of fake diagnosis when Gemini fails or rate limits', async () => {
      const { token } = await createAuthenticatedFarmer('err@farm.in', 'रमेश');

      nextGeminiHandler = async () => {
        const err = new Error('RESOURCE_EXHAUSTED: quota exceeded');
        err.status = 429;
        throw err;
      };

      const res = await request
        .post('/api/ai/crop-doctor/analyze')
        .set('Authorization', `Bearer ${token}`)
        .send({ cropName: 'गेहूँ', imageDataUrl: VALID_DATA_URL, provider: 'gemini' });

      assert.equal(res.status, 429);
      assert.equal(res.body.success, false);
      assert.match(res.body.message, /कोटा|Quota/i);
    });
  });

  describe('AI Sahayak Chat & Voice Routes (/api/ai/sahayak/*)', () => {
    it('injects grounded MongoDB farm, irrigation, and profit context into Sahayak voice & chat', async () => {
      const { farmer, token } = await createAuthenticatedFarmer('voice@farm.in', 'मोहनलाल');
      const field = await Field.create({
        farmerId: farmer._id,
        name: 'दक्षिण खेत',
        area: 2,
        soilType: 'दोमट मिट्टी',
        irrigationSource: 'नहर',
      });
      await Crop.create({
        farmerId: farmer._id,
        fieldId: field._id,
        crop: 'गेहूँ',
        area: 2,
        sowingDate: new Date(Date.now() - 20 * 86400000),
        status: 'active',
      });
      await CropConfig.create({
        cropName: 'गेहूँ',
        duration: { min: 110, max: 130, average: 120 },
        costPerAcre: 18000,
        yieldPerAcre: 18,
        pricePerQuintal: 2400,
        stages: [{ name: 'कल्ले निकलना', startDay: 15, endDay: 35 }],
      });
      await TaskConfig.create({
        cropName: 'गेहूँ',
        tasks: {
          water: [{ id: 'w1', title: 'पहली CRI सिंचाई', startDay: 21, endDay: 25, type: 'water' }],
          inspection: [],
          fertilizer: [],
          weed: [],
          pest: [],
        },
      });

      nextGeminiHandler = async () => ({
        text: '**गेहूँ** (2 एकड़) की पहली CRI सिंचाई कल देय है। अनुमानित लाभ ₹50,400 है।',
      });

      const voiceRes = await request
        .post('/api/ai/sahayak/voice')
        .set('Authorization', `Bearer ${token}`)
        .send({
          transcript: 'मेरी अगली सिंचाई कब है और लाभ कितना है?',
          language: 'hi-IN',
        });

      assert.equal(voiceRes.status, 200);
      assert.equal(voiceRes.body.success, true);
      assert.match(voiceRes.body.response, /CRI सिंचाई/);
      assert.ok(!voiceRes.body.spokenText.includes('**'));
      assert.equal(voiceRes.body.farmerSummary.activeCropsCount, 1);
      assert.equal(voiceRes.body.farmerSummary.nextIrrigationReminder.title, 'पहली CRI सिंचाई');

      // System instruction sent to Gemini must include verified farmer data
      const sysPrompt = lastGeminiParams.config.systemInstruction;
      assert.match(sysPrompt, /मोहनलाल/);
      assert.match(sysPrompt, /दक्षिण खेत/);
      assert.match(sysPrompt, /कल्ले निकलना/);
      assert.match(sysPrompt, /पहली CRI सिंचाई/);

      const chatRes = await request
        .post('/api/ai/sahayak/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'आज मुझे क्या करना चाहिए?' });

      assert.equal(chatRes.status, 200);
      assert.equal(chatRes.body.success, true);
      assert.ok(chatRes.body.response.length > 0);
    });

    it('rejects empty Sahayak voice transcripts with 400', async () => {
      const { token } = await createAuthenticatedFarmer('empty@farm.in', 'सुरेश');
      const res = await request
        .post('/api/ai/sahayak/voice')
        .set('Authorization', `Bearer ${token}`)
        .send({ transcript: '   ' });
      assert.equal(res.status, 400);
    });

    it('supports GET /api/ai/providers and switching explicitly to NVIDIA AI for chat and Crop Doctor', async () => {
      const { token } = await createAuthenticatedFarmer('nvidia@farm.in', 'राजेश');
      const prevNvidiaKey = process.env.NVIDIA_API_KEY;
      process.env.NVIDIA_API_KEY = 'nvapi-route-test-secret';

      try {
        const providersRes = await request
          .get('/api/ai/providers')
          .set('Authorization', `Bearer ${token}`);
        assert.equal(providersRes.status, 200);
        assert.equal(providersRes.body.data.providers.find((p) => p.id === 'nvidia').available, true);
        assert.ok(!JSON.stringify(providersRes.body).includes('nvapi-route-test-secret'));

        setNvidiaFetchForTests(async (_url, opts) => {
          const payload = JSON.parse(opts.body);
          const userMsg = payload.messages[payload.messages.length - 1].content;
          if (Array.isArray(userMsg)) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                model: 'meta/llama-3.2-90b-vision-instruct',
                choices: [{
                  message: {
                    content: JSON.stringify({
                      selectedCrop: 'गेहूँ',
                      suspectedProblem: 'संदिग्ध पत्ती धब्बा',
                      problemCategory: 'disease',
                      confidenceScore: 72,
                      severity: 'moderate',
                      visibleSymptoms: ['भूरे धब्बे'],
                      possibleCauses: ['नमी अधिक'],
                      recommendedActions: ['निरीक्षण करें'],
                      preventionAdvice: ['जल निकासी रखें'],
                    }),
                  },
                }],
              }),
            };
          }
          return {
            ok: true,
            status: 200,
            json: async () => ({
              model: 'meta/llama-3.3-70b-instruct',
              choices: [{ message: { content: 'NVIDIA AI: आज खेत की नमी जांचें।' } }],
            }),
          };
        });

        const chatRes = await request
          .post('/api/ai/sahayak/chat')
          .set('Authorization', `Bearer ${token}`)
          .send({ message: 'आज क्या करें?', provider: 'nvidia' });
        assert.equal(chatRes.status, 200);
        assert.equal(chatRes.body.providerUsed, 'nvidia');
        assert.match(chatRes.body.response, /NVIDIA AI/);

        const docRes = await request
          .post('/api/ai/crop-doctor/analyze')
          .set('Authorization', `Bearer ${token}`)
          .send({ cropName: 'गेहूँ', imageDataUrl: VALID_DATA_URL, provider: 'nvidia' });
        assert.equal(docRes.status, 201);
        assert.equal(docRes.body.data.providerUsed, 'nvidia');
        assert.equal(docRes.body.data.analysis.suspectedProblem, 'संदिग्ध पत्ती धब्बा');
      } finally {
        setNvidiaFetchForTests(null);
        if (prevNvidiaKey === undefined) delete process.env.NVIDIA_API_KEY;
        else process.env.NVIDIA_API_KEY = prevNvidiaKey;
      }
    });

    it('converts stored acre values back to bigha/hectare accurately in AI context without double-conversion', async () => {
      // 20 bigha = 12.5 acres stored in MongoDB (1 acre = 1.6 bigha)
      const farmer = await Farmer.create({
        email: 'bigha@farm.in',
        emailVerified: true,
        name: 'हरिशंकर',
        state: 'मध्य प्रदेश',
        district: 'उज्जैन',
        village: 'बड़नगर',
        landArea: 12.5,
        landUnit: 'bigha',
        numberOfFields: 1,
        profileCompleted: true,
      });
      const token = jwt.sign({ id: String(farmer._id), email: farmer.email }, process.env.JWT_SECRET, { expiresIn: '1h' });

      const field = await Field.create({
        farmerId: farmer._id,
        name: 'बड़ा खेत',
        area: 12.5,
        soilType: 'काली मिट्टी',
        irrigationSource: 'ट्यूबवेल',
      });
      await Crop.create({
        farmerId: farmer._id,
        fieldId: field._id,
        crop: 'गेहूँ',
        area: 12.5,
        sowingDate: new Date(Date.now() - 15 * 86400000),
        status: 'active',
      });
      await CropConfig.create({
        cropName: 'गेहूँ',
        duration: { min: 110, max: 130, average: 120 },
        costPerAcre: 18000,
        yieldPerAcre: 20,
        pricePerQuintal: 2400,
        stages: [{ name: 'अंकुरण', startDay: 0, endDay: 20 }],
      });

      const chatRes = await request
        .post('/api/ai/sahayak/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'मेरे पास कुल कितनी जमीन है?' });

      assert.equal(chatRes.status, 200);
      assert.equal(chatRes.body.farmerSummary.landArea, 20);
      assert.equal(chatRes.body.farmerSummary.landAreaAcres, 12.5);
      assert.equal(chatRes.body.farmerSummary.landUnit, 'bigha');
      // 12.5 acres * 18000 costPerAcre = 225000; 12.5 * 20 * 2400 = 600000; profit = 375000
      assert.equal(chatRes.body.farmerSummary.estimatedTotalCost, 225000);
      assert.equal(chatRes.body.farmerSummary.estimatedTotalProfit, 375000);

      const sysPrompt = lastGeminiParams.config.systemInstruction;
      assert.match(sysPrompt, /कुल दर्ज कृषि भूमि: 20 बीघा \(12\.5 एकड़\)/);
      assert.match(sysPrompt, /बड़ा खेत \(20 बीघा \(12\.5 एकड़\)/);
      assert.match(sysPrompt, /क्षेत्रफल: 20 बीघा \(12\.5 एकड़\)/);
      assert.doesNotMatch(sysPrompt, /12\.5 बीघा/);
      assert.doesNotMatch(sysPrompt, /7\.81 एकड़/);

      // Switching preference to hectare in Settings updates AI context & syncs Farmer.landUnit
      await request
        .put('/api/settings/preferences')
        .set('Authorization', `Bearer ${token}`)
        .send({ preferences: { areaUnit: 'hectare' } })
        .expect(200);

      const updatedFarmer = await Farmer.findById(farmer._id).lean();
      assert.equal(updatedFarmer.landUnit, 'hectare');

      const { contextText, summary } = await buildFarmerContext(String(farmer._id));
      assert.equal(summary.landUnit, 'hectare');
      assert.equal(summary.landArea, 5.06); // 12.5 / 2.4710538 = 5.05857 -> 5.06
      assert.match(contextText, /5\.06 हेक्टेयर \(12\.5 एकड़\)/);
    });
  });
});
