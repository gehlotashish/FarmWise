process.env.NODE_ENV = 'test';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';
process.env.MANDI_API_KEY = 'test-mandi-key';

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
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
import { validateDiagnosisImage, normalizeDiagnosisResult } from '../src/services/cropDoctorService.js';
import { formatTextForSpeech } from '../src/services/voiceAssistantService.js';
import { clearAiCache } from '../src/services/aiService.js';

const TEST_DB = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/farmwise-test';

let app;
let request;
let mockAiServer;
let lastAiPayload = null;
let nextAiResponse = null;
let nextAiStatus = 200;
let prevAiBaseUrl;
let prevAiKey;
let prevVisionModel;

const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='.repeat(3);
const VALID_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;

describe('AI Crop Doctor & Voice Assistant Integration Tests', () => {
  before(async () => {
    prevAiBaseUrl = process.env.AI_BASE_URL;
    prevAiKey = process.env.AI_API_KEY;
    prevVisionModel = process.env.AI_VISION_MODEL;

    await mongoose.connect(TEST_DB);

    mockAiServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        lastAiPayload = JSON.parse(body || '{}');
        res.statusCode = nextAiStatus;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(
          nextAiResponse || {
            model: 'mock-vision-v1',
            choices: [{ message: { content: 'आज **गेहूँ** में सिंचाई जांचें।\n| कार्य | समय |\n|---|---|\n| सिंचाई | आज |' } }],
          }
        ));
      });
    });

    await new Promise((resolve) => mockAiServer.listen(0, '127.0.0.1', resolve));
    const { port } = mockAiServer.address();
    process.env.AI_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.AI_API_KEY = 'test-ai-secret';
    process.env.AI_VISION_MODEL = 'mock-vision-v1';

    const mod = await import('../src/app.js');
    app = mod.default;
    request = supertest(app);
  });

  after(async () => {
    if (prevAiBaseUrl === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = prevAiBaseUrl;

    if (prevAiKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = prevAiKey;

    if (prevVisionModel === undefined) delete process.env.AI_VISION_MODEL;
    else process.env.AI_VISION_MODEL = prevVisionModel;

    if (mockAiServer) {
      await new Promise((resolve) => mockAiServer.close(resolve));
    }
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
    ]);
    lastAiPayload = null;
    nextAiResponse = null;
    nextAiStatus = 200;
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

    it('analyzes crop image, enforces safety rules, persists history, and isolates farmers', async () => {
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

      nextAiResponse = {
        model: 'mock-vision-v1',
        choices: [{
          message: {
            content: JSON.stringify({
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
          },
        }],
      };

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
      assert.ok(Array.isArray(lastAiPayload.messages[1].content));
      assert.equal(lastAiPayload.messages[1].content[1].type, 'image_url');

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

      nextAiResponse = {
        model: 'mock-text-v1',
        choices: [{
          message: {
            content: '**गेहूँ** (2 एकड़) की पहली CRI सिंचाई कल देय है। अनुमानित लाभ ₹50,400 है।',
          },
        }],
      };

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

      // System prompt sent to LLM must include verified farmer data
      const sysPrompt = lastAiPayload.messages[0].content;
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
  });
});
