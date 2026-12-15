import Farmer from '../models/Farmer.js';
import Field from '../models/Field.js';
import Crop from '../models/Crop.js';
import CropConfig from '../models/CropConfig.js';
import TaskConfig from '../models/TaskConfig.js';
import CompletedTask from '../models/CompletedTask.js';
import Settings from '../models/Settings.js';
import {
  DEFAULT_EXPENSES,
  alignExpensesToCostPerAcre,
  convertAreaFromAcres,
} from '../controllers/expenseController.js';
import { callLLMCompletion } from './aiService.js';

const UNIT_LABELS_HI = {
  acre: 'एकड़',
  bigha: 'बीघा',
  hectare: 'हेक्टेयर',
};

const roundArea = (value) => Math.round((Number(value) || 0) * 100) / 100;

const formatAreaForContext = (acres, landUnit) => {
  const safeAcres = Number(acres || 0);
  const unitLabel = UNIT_LABELS_HI[landUnit] || 'एकड़';
  const converted = convertAreaFromAcres(safeAcres, landUnit);
  const displayValue = roundArea(converted ?? safeAcres);
  if (landUnit === 'acre') {
    return `${displayValue} ${unitLabel}`;
  }
  return `${displayValue} ${unitLabel} (${roundArea(safeAcres)} एकड़)`;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const calculateAgeDays = (sowingDate) => {
  if (!sowingDate) return null;
  const parsed = new Date(sowingDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - parsed.getTime()) / DAY_MS));
};

const formatDateHi = (dateVal) => {
  if (!dateVal) return 'अज्ञात';
  const parsed = new Date(dateVal);
  if (Number.isNaN(parsed.getTime())) return 'अज्ञात';
  return parsed.toLocaleDateString('hi-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const flattenTasks = (taskConfig) => {
  if (!taskConfig?.tasks) return [];
  const categories = ['inspection', 'water', 'fertilizer', 'weed', 'pest'];
  const all = [];
  for (const cat of categories) {
    const list = Array.isArray(taskConfig.tasks[cat]) ? taskConfig.tasks[cat] : [];
    for (const item of list) {
      all.push({
        id: item.id,
        title: item.title,
        description: item.description || '',
        startDay: item.startDay,
        endDay: item.endDay,
        type: item.type || cat,
      });
    }
  }
  return all.sort((a, b) => a.startDay - b.startDay);
};

const resolveCurrentStage = (stages = [], ageDays) => {
  if (!Array.isArray(stages) || stages.length === 0 || ageDays === null) {
    return null;
  }
  const active = stages.find((s) => ageDays >= s.startDay && ageDays <= s.endDay);
  if (active) return active;
  const upcoming = stages.find((s) => ageDays < s.startDay);
  if (upcoming) return upcoming;
  return stages[stages.length - 1];
};

/**
 * Strips Markdown formatting so browser Text-to-Speech reads cleanly in Hindi/English.
 */
export const formatTextForSpeech = (markdownText = '') => {
  if (typeof markdownText !== 'string') return '';
  return markdownText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\|/g, ', ')
    .replace(/^\s*[-:|]{3,}\s*$/gm, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[#>*\-•]+\s*/gm, '')
    .replace(/[*#]/g, '')
    .replace(/\n{2,}/g, '। ')
    .replace(/\n/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

/**
 * Builds rich, strictly grounded farmer context from MongoDB records only.
 * Never fabricates missing fields or live weather/mandi values.
 */
export const buildFarmerContext = async (farmerId, { weatherContext = null } = {}) => {
  if (!farmerId) {
    return { contextText: null, summary: null };
  }

  const farmer = await Farmer.findById(farmerId).lean();
  if (!farmer) {
    return { contextText: null, summary: null };
  }

  const [fields, crops, settings, cropConfigs, taskConfigs, completedTasks] = await Promise.all([
    Field.find({ farmerId }).sort({ createdAt: -1 }).lean(),
    Crop.find({ farmerId }).populate('fieldId', 'name area soilType irrigationSource').sort({ createdAt: -1 }).lean(),
    Settings.findOne({ farmerId }).lean(),
    CropConfig.find({ isActive: true }).lean(),
    TaskConfig.find({ isActive: true }).lean(),
    CompletedTask.find({ farmerId }).sort({ completedAt: -1 }).limit(100).lean(),
  ]);

  const rawUnit = settings?.preferences?.areaUnit || farmer.landUnit || 'acre';
  const landUnit = UNIT_LABELS_HI[rawUnit] ? rawUnit : 'acre';

  const configByName = new Map(cropConfigs.map((c) => [c.cropName, c]));
  const taskConfigByName = new Map(taskConfigs.map((t) => [t.cropName, t]));
  const completedKeys = new Set(completedTasks.map((ct) => `${String(ct.cropId)}:${ct.taskId}`));

  const lines = [];
  lines.push(`किसान का नाम: ${farmer.name || 'अज्ञात'}`);

  const locParts = [farmer.village, farmer.district, farmer.state].filter(Boolean);
  if (locParts.length > 0) {
    lines.push(`स्थान: ${locParts.join(', ')}`);
  }

  // Farmer.landArea, Field.area, and Crop.area are always persisted in acres in MongoDB
  const fieldsAreaSumAcres = fields.reduce((sum, f) => sum + (Number(f.area) || 0), 0);
  const totalAcres = fieldsAreaSumAcres > 0 ? fieldsAreaSumAcres : Number(farmer.landArea || 0);
  const totalInPreferredUnit = roundArea(convertAreaFromAcres(totalAcres, landUnit) ?? totalAcres);

  if (totalAcres > 0) {
    lines.push(`कुल दर्ज कृषि भूमि: ${formatAreaForContext(totalAcres, landUnit)}`);
  } else {
    lines.push('कुल दर्ज कृषि भूमि: अभी दर्ज नहीं है');
  }

  if (fields.length > 0) {
    const fieldSummaries = fields.map((f) => {
      const attrs = [formatAreaForContext(Number(f.area || 0), landUnit)];
      if (f.soilType) attrs.push(`मिट्टी: ${f.soilType}`);
      if (f.irrigationSource) attrs.push(`सिंचाई: ${f.irrigationSource}`);
      return `${f.name} (${attrs.join(', ')})`;
    });
    lines.push(`पंजीकृत खेत (${fields.length}): ${fieldSummaries.join('; ')}`);
  } else {
    lines.push(`पंजीकृत खेत: 0 (प्रोफ़ाइल में बताई संख्या: ${farmer.numberOfFields ?? 0})`);
  }

  const activeCrops = crops.filter((c) => c.status === 'active');
  const completedCropsCount = crops.filter((c) => c.status === 'completed').length;

  let estimatedTotalCost = 0;
  let estimatedTotalRevenue = 0;
  let estimatedTotalProfit = 0;
  let nextIrrigationReminder = null;
  const dueTodayTasks = [];
  const upcomingTasks = [];

  if (activeCrops.length > 0) {
    lines.push(`सक्रिय फसलें (${activeCrops.length}, पूर्ण फसलें: ${completedCropsCount}):`);
    for (const crop of activeCrops) {
      const ageDays = calculateAgeDays(crop.sowingDate);
      const cfg = configByName.get(crop.crop);
      const stage = resolveCurrentStage(cfg?.stages, ageDays);
      const fieldName = crop.fieldId?.name || 'खेत अज्ञात';
      const areaInAcres = Number(crop.area || 0);

      let cropLine = `- ${crop.crop} | खेत: ${fieldName} | क्षेत्रफल: ${formatAreaForContext(areaInAcres, landUnit)} | बुवाई: ${formatDateHi(crop.sowingDate)}`;
      if (ageDays !== null) {
        cropLine += ` | आयु: ${ageDays} दिन`;
      }
      if (stage) {
        cropLine += ` | वर्तमान अवस्था: ${stage.name} (दिन ${stage.startDay}-${stage.endDay})`;
      }

      if (cfg) {
        const baseExp = DEFAULT_EXPENSES[crop.crop] || DEFAULT_EXPENSES.default;
        const alignedExp = alignExpensesToCostPerAcre(baseExp, cfg.costPerAcre);
        const perAcreCost = alignedExp.reduce((s, e) => s + Number(e.amount || 0), 0);
        const cropCost = Math.round(perAcreCost * areaInAcres);
        const expectedYield = Math.round(cfg.yieldPerAcre * areaInAcres * 10) / 10;
        const expectedRevenue = Math.round(expectedYield * cfg.pricePerQuintal);
        const expectedProfit = expectedRevenue - cropCost;

        estimatedTotalCost += cropCost;
        estimatedTotalRevenue += expectedRevenue;
        estimatedTotalProfit += expectedProfit;

        cropLine += ` | अनुमानित लागत: ₹${cropCost.toLocaleString('en-IN')} | अनुमानित उपज: ${expectedYield} क्विंटल | अनुमानित शुद्ध लाभ: ₹${expectedProfit.toLocaleString('en-IN')}`;
      }
      lines.push(cropLine);

      // Calendar tasks and irrigation reminders
      const tCfg = taskConfigByName.get(crop.crop);
      const cropTasks = flattenTasks(tCfg);
      if (ageDays !== null && cropTasks.length > 0) {
        for (const t of cropTasks) {
          const done = completedKeys.has(`${String(crop._id)}:${t.id}`);
          if (done) continue;

          if (ageDays >= t.startDay && ageDays <= t.endDay) {
            dueTodayTasks.push(`${crop.crop}: ${t.title} (दिन ${t.startDay}-${t.endDay})`);
          } else if (t.startDay > ageDays && t.startDay <= ageDays + 7) {
            upcomingTasks.push(`${crop.crop}: ${t.title} (${t.startDay - ageDays} दिन बाद)`);
          }

          if (t.type === 'water' && t.endDay >= ageDays) {
            const daysRemaining = Math.max(0, t.startDay - ageDays);
            if (!nextIrrigationReminder || daysRemaining < nextIrrigationReminder.daysRemaining) {
              const dueDate = new Date(new Date(crop.sowingDate).getTime() + t.startDay * DAY_MS);
              nextIrrigationReminder = {
                crop: crop.crop,
                field: fieldName,
                title: t.title,
                daysRemaining,
                dueDateFormatted: formatDateHi(dueDate),
              };
            }
          }
        }
      }
    }
  } else {
    lines.push('सक्रिय फसलें: कोई सक्रिय फसल दर्ज नहीं है।');
    if (farmer.currentCrop) {
      lines.push(`प्रोफ़ाइल में उल्लिखित फसल: ${farmer.currentCrop}${farmer.currentCropVariety ? ` (${farmer.currentCropVariety})` : ''}`);
    }
  }

  if (dueTodayTasks.length > 0) {
    lines.push(`आज/वर्तमान में करने योग्य कार्य: ${dueTodayTasks.slice(0, 6).join('; ')}`);
  }
  if (upcomingTasks.length > 0) {
    lines.push(`अगले 7 दिनों के आगामी कार्य: ${upcomingTasks.slice(0, 6).join('; ')}`);
  }
  if (nextIrrigationReminder) {
    const timingText = nextIrrigationReminder.daysRemaining === 0
      ? 'अभी/आज देय'
      : `${nextIrrigationReminder.daysRemaining} दिन बाद (${nextIrrigationReminder.dueDateFormatted})`;
    lines.push(`अगली सिंचाई अनुस्मारक: ${nextIrrigationReminder.crop} (${nextIrrigationReminder.field}) - ${nextIrrigationReminder.title} (${timingText})`);
  } else {
    lines.push('अगली सिंचाई अनुस्मारक: वर्तमान सक्रिय फसलों के कैलेंडर में कोई आगामी सिंचाई दर्ज नहीं मिली।');
  }

  const fertilizerCompleted = completedTasks.filter((t) => t.taskType === 'fertilizer');
  if (fertilizerCompleted.length > 0) {
    const recentFert = fertilizerCompleted.slice(0, 5).map((t) => `${t.taskTitle || 'उर्वरक कार्य'} (${formatDateHi(t.completedAt)})`);
    lines.push(`हाल ही में पूर्ण किए गए खाद/उर्वरक कार्य: ${recentFert.join('; ')}`);
  } else {
    lines.push('खाद/उर्वरक रिकॉर्ड: अभी तक कोई पूर्ण खाद कार्य दर्ज नहीं है।');
  }

  if (completedTasks.length > 0) {
    const recentActivity = completedTasks.slice(0, 4).map((t) => `${t.taskTitle || t.taskId} (${formatDateHi(t.completedAt)})`);
    lines.push(`कुल पूर्ण कृषि कार्य: ${completedTasks.length} (नवीनतम: ${recentActivity.join(', ')})`);
  }

  if (estimatedTotalCost > 0) {
    lines.push(
      `कुल अनुमानित आर्थिक सारांश (फसल कॉन्फ़िगरेशन के अनुसार): लागत ₹${estimatedTotalCost.toLocaleString('en-IN')}, कुल आय ₹${estimatedTotalRevenue.toLocaleString('en-IN')}, अनुमानित शुद्ध लाभ ₹${estimatedTotalProfit.toLocaleString('en-IN')}`
    );
  }

  if (weatherContext && typeof weatherContext === 'object' && weatherContext.temp !== undefined) {
    lines.push(
      `वर्तमान स्थानीय मौसम (सत्यापित सेंसर/API): तापमान ${weatherContext.temp}°C${weatherContext.condition ? `, स्थिति: ${weatherContext.condition}` : ''}${weatherContext.humidity !== undefined ? `, नमी: ${weatherContext.humidity}%` : ''}${weatherContext.windSpeed !== undefined ? `, हवा: ${weatherContext.windSpeed} km/h` : ''}`
    );
  } else {
    lines.push('मौसम डेटा: इस अनुरोध के साथ लाइव मौसम डेटा संलग्न नहीं है (यदि मौसम से जुड़ा सटीक प्रश्न हो तो किसान से स्थानीय स्थिति पूछें, मनगढ़ंत मौसम न बताएं)।');
  }

  return {
    contextText: lines.join('\n'),
    summary: {
      farmerName: farmer.name || '',
      landArea: totalInPreferredUnit,
      landAreaAcres: roundArea(totalAcres),
      landUnit,
      fieldsCount: fields.length,
      activeCropsCount: activeCrops.length,
      estimatedTotalCost,
      estimatedTotalProfit,
      dueTasksCount: dueTodayTasks.length,
      nextIrrigationReminder,
    },
  };
};

const buildSahayakSystemPrompt = ({ contextText, mode, language }) => {
  const isEnglish = String(language || '').toLowerCase().startsWith('en');
  const voiceRules = mode === 'voice'
    ? `
Voice Assistant Mode:
- Respond briefly and naturally in 2 to 4 clear spoken sentences so it sounds helpful over voice playback.
- Avoid wide Markdown tables or complex formatting symbols in voice mode; use short direct sentences or up to 3 simple bullet points.`
    : `
Text Chat Mode:
- Use clear structured Hindi/English Markdown (short headings, **bold**, clean bullet points or tables where helpful) so farmers can scan quickly.`;

  return `You are FarmWise AI Sahayak, a trusted agricultural advisor and personal farm assistant for Indian farmers.

Language preference:
- ${isEnglish ? 'Answer in clear, simple English (understand Hindi/Hinglish input too).' : 'Answer in simple, respectful Hindi (Devanagari). Understand Hindi, Hinglish, and English input naturally.'}
${voiceRules}

Authenticated Farmer Context (Ground Truth from Database):
${contextText || 'No authenticated farmer records recorded yet.'}

Strict Accuracy & Safety Rules:
1. ONLY use facts and numbers explicitly present in the Authenticated Farmer Context above.
2. NEVER invent missing crops, fields, sowing dates, fertilizer records, live mandi prices, live weather forecasts, or expenses.
3. Distinguish clearly between personal farm records and general farming questions: NEVER invent personal crops, fields, or expenses, but DO answer general crop, disease, pest, and management questions helpfully even if that crop is not currently in the farmer's database.
4. Distinguish clearly between database estimates (e.g., अनुमानित लागत/लाभ) and recorded farm actions.
5. NEVER mention commercial pesticide/fungicide brand names or invent unverified dosages; HOWEVER, DO recommend standard generic chemical / technical active-ingredient formulas (जैसे Mancozeb, Azoxystrobin + Tebuconazole, Copper Oxychloride, Carbendazim, Propiconazole, Imidacloprid आदि) and bio-control options (जैसे Trichoderma) used for that crop disease or pest, and advise confirming exact dosage on the product label or with local कृषि विशेषज्ञ / कृषि विज्ञान केंद्र (KVK) before spraying.`;
};

export const runSahayakConversation = async ({
  farmerId,
  message,
  history = [],
  mode = 'text',
  language = 'hi-IN',
  weatherContext = null,
  provider = null,
}) => {
  if (typeof message !== 'string' || !message.trim()) {
    throw new Error('Message is required');
  }

  const cleanMessage = message.trim();
  const { contextText, summary } = await buildFarmerContext(farmerId, { weatherContext });
  const systemPrompt = buildSahayakSystemPrompt({ contextText, mode, language });

  const conversationContext = Array.isArray(history)
    ? history
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }))
    : [];

  const result = await callLLMCompletion({
    systemPrompt,
    userContent: cleanMessage,
    conversationContext,
    provider,
    maxTokens: mode === 'voice' ? 450 : 1000,
    temperature: mode === 'voice' ? 0.5 : 0.65,
  });

  return {
    reply: result.content,
    spokenText: formatTextForSpeech(result.content),
    modelUsed: result.modelUsed,
    providerUsed: result.providerUsed,
    fallbackUsed: Boolean(result.fallbackUsed),
    farmerSummary: summary,
  };
};
