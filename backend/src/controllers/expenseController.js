import CropConfig from '../models/CropConfig.js';
import mongoose from 'mongoose';
import { expenseCacheStore as redisCacheStore } from '../services/redisCacheStore.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Realistic Indian per-acre expense templates aligned 1:1 with CropConfig.costPerAcre
export const DEFAULT_EXPENSES = {
  'गेहूँ': [
    { name: 'बीज', amount: 2800, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 40-50 kg/acre' },
    { name: 'खाद', amount: 4200, icon: 'flask', category: 'fertilizer', description: 'DAP, यूरिया व जिंक संतुलित मात्रा' },
    { name: 'सिंचाई', amount: 2400, icon: 'droplets', category: 'irrigation', description: '4-5 सिंचाई (बिजली/डीजल)' },
    { name: 'मजदूरी', amount: 4800, icon: 'users', category: 'labor', description: 'बुवाई, कटाई, थ्रेशिंग श्रम' },
    { name: 'दवाई', amount: 1800, icon: 'pill', category: 'pesticide', description: 'खरपतवार व रतुआ/कीट नियंत्रण' },
    { name: 'अन्य खर्च', amount: 2000, icon: 'calculator', category: 'other', description: 'जुताई, परिवहन, बारदाना' }
  ],
  'चना': [
    { name: 'बीज', amount: 3200, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 30-35 kg/acre' },
    { name: 'खाद', amount: 2800, icon: 'flask', category: 'fertilizer', description: 'DAP 50 kg + सल्फर/जिप्सम' },
    { name: 'सिंचाई', amount: 1600, icon: 'droplets', category: 'irrigation', description: '1-2 हल्की सिंचाई' },
    { name: 'मजदूरी', amount: 4000, icon: 'users', category: 'labor', description: 'बुवाई, निराई, कटाई, मड़ाई' },
    { name: 'दवाई', amount: 1900, icon: 'pill', category: 'pesticide', description: 'फली छेदक व उकठा नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1500, icon: 'calculator', category: 'other', description: 'भूमि तैयारी व परिवहन' }
  ],
  'सोयाबीन': [
    { name: 'बीज', amount: 2800, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 30-35 kg/acre' },
    { name: 'खाद', amount: 2800, icon: 'flask', category: 'fertilizer', description: 'DAP/SSP + PSB कल्चर' },
    { name: 'सिंचाई', amount: 1400, icon: 'droplets', category: 'irrigation', description: 'वर्षा आधारित / 1 जीवन रक्षक सिंचाई' },
    { name: 'मजदूरी', amount: 3600, icon: 'users', category: 'labor', description: 'बुवाई, निराई, कटाई, थ्रेशिंग' },
    { name: 'दवाई', amount: 2000, icon: 'pill', category: 'pesticide', description: 'खरपतवार व इल्ली/सफेद मक्खी नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1400, icon: 'calculator', category: 'other', description: 'जुताई व परिवहन' }
  ],
  'सरसों': [
    { name: 'बीज', amount: 900, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 1.5-2 kg/acre' },
    { name: 'खाद', amount: 3000, icon: 'flask', category: 'fertilizer', description: 'NPK व सल्फर उर्वरक' },
    { name: 'सिंचाई', amount: 2000, icon: 'droplets', category: 'irrigation', description: '2-3 सिंचाई' },
    { name: 'मजदूरी', amount: 3200, icon: 'users', category: 'labor', description: 'बुवाई, कटाई, मड़ाई' },
    { name: 'दवाई', amount: 1500, icon: 'pill', category: 'pesticide', description: 'माहू/चेंपा व फफूंदी नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1400, icon: 'calculator', category: 'other', description: 'भूमि तैयारी व परिवहन' }
  ],
  'लहसुन': [
    { name: 'बीज', amount: 22000, icon: 'wheat', category: 'seed', description: 'उन्नत बीज कली 200-220 kg/acre' },
    { name: 'खाद', amount: 8500, icon: 'flask', category: 'fertilizer', description: 'NPK, पोटाश व सूक्ष्म पोषक तत्व' },
    { name: 'सिंचाई', amount: 5500, icon: 'droplets', category: 'irrigation', description: '10-12 सिंचाई (ड्रिप/फव्वारा)' },
    { name: 'मजदूरी', amount: 11000, icon: 'users', category: 'labor', description: 'रोपाई, निराई, कटाई, कली छंटाई' },
    { name: 'दवाई', amount: 4000, icon: 'pill', category: 'pesticide', description: 'थ्रिप्स व बैंगनी धब्बा नियंत्रण' },
    { name: 'अन्य खर्च', amount: 4000, icon: 'calculator', category: 'other', description: 'मल्चिंग, बारदाना, परिवहन' }
  ],
  'धान': [
    { name: 'बीज', amount: 1800, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज व नर्सरी तैयारी' },
    { name: 'खाद', amount: 4500, icon: 'flask', category: 'fertilizer', description: 'NPK + जिंक सल्फेट' },
    { name: 'सिंचाई', amount: 4200, icon: 'droplets', category: 'irrigation', description: 'रोपाई व नियमित जल प्रबंधन' },
    { name: 'मजदूरी', amount: 6500, icon: 'users', category: 'labor', description: 'रोपाई, निराई, कटाई, मड़ाई' },
    { name: 'दवाई', amount: 2800, icon: 'pill', category: 'pesticide', description: 'तना छेदक, ब्लास्ट व खरपतवार नियंत्रण' },
    { name: 'अन्य खर्च', amount: 2200, icon: 'calculator', category: 'other', description: 'पडलिंग, कटाई मशीन व परिवहन' }
  ],
  'मक्का': [
    { name: 'बीज', amount: 2200, icon: 'wheat', category: 'seed', description: 'संकर बीज 8 kg/acre' },
    { name: 'खाद', amount: 3800, icon: 'flask', category: 'fertilizer', description: 'NPK संतुलित खुराक' },
    { name: 'सिंचाई', amount: 2000, icon: 'droplets', category: 'irrigation', description: '3-4 सिंचाई' },
    { name: 'मजदूरी', amount: 3800, icon: 'users', category: 'labor', description: 'बुवाई, निराई, कटाई, थ्रेशिंग' },
    { name: 'दवाई', amount: 1700, icon: 'pill', category: 'pesticide', description: 'फॉल आर्मीवर्म व खरपतवार नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1500, icon: 'calculator', category: 'other', description: 'भूमि तैयारी व परिवहन' }
  ],
  'अरहर': [
    { name: 'बीज', amount: 1800, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 6-8 kg/acre' },
    { name: 'खाद', amount: 2600, icon: 'flask', category: 'fertilizer', description: 'DAP, सल्फर व राइजोबियम' },
    { name: 'सिंचाई', amount: 1800, icon: 'droplets', category: 'irrigation', description: '2 आवश्यकतानुसार सिंचाई' },
    { name: 'मजदूरी', amount: 4200, icon: 'users', category: 'labor', description: 'बुवाई, निराई, कटाई, गहाई' },
    { name: 'दवाई', amount: 2200, icon: 'pill', category: 'pesticide', description: 'फली छेदक व फली मक्खी नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1400, icon: 'calculator', category: 'other', description: 'जुताई व परिवहन' }
  ],
  'उड़द': [
    { name: 'बीज', amount: 1800, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 8-10 kg/acre' },
    { name: 'खाद', amount: 2200, icon: 'flask', category: 'fertilizer', description: 'DAP व PSB/राइजोबियम' },
    { name: 'सिंचाई', amount: 1400, icon: 'droplets', category: 'irrigation', description: '1-2 हल्की सिंचाई' },
    { name: 'मजदूरी', amount: 3500, icon: 'users', category: 'labor', description: 'बुवाई, निराई, कटाई, गहाई' },
    { name: 'दवाई', amount: 1900, icon: 'pill', category: 'pesticide', description: 'सफेद मक्खी व पीला मोजैक नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1200, icon: 'calculator', category: 'other', description: 'जुताई व परिवहन' }
  ],
  'मूंग': [
    { name: 'बीज', amount: 1800, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज 8-10 kg/acre' },
    { name: 'खाद', amount: 2200, icon: 'flask', category: 'fertilizer', description: 'DAP व सूक्ष्म पोषक तत्व' },
    { name: 'सिंचाई', amount: 1400, icon: 'droplets', category: 'irrigation', description: '2 हल्की सिंचाई' },
    { name: 'मजदूरी', amount: 3500, icon: 'users', category: 'labor', description: 'बुवाई, निराई, तुड़ाई, मड़ाई' },
    { name: 'दवाई', amount: 1900, icon: 'pill', category: 'pesticide', description: 'थ्रिप्स, मक्खी व फली भेदक नियंत्रण' },
    { name: 'अन्य खर्च', amount: 1200, icon: 'calculator', category: 'other', description: 'जुताई व परिवहन' }
  ],
  'प्याज': [
    { name: 'बीज', amount: 6000, icon: 'wheat', category: 'seed', description: 'उन्नत प्याज बीज व नर्सरी' },
    { name: 'खाद', amount: 7500, icon: 'flask', category: 'fertilizer', description: 'NPK, सल्फर व पोटाश' },
    { name: 'सिंचाई', amount: 5500, icon: 'droplets', category: 'irrigation', description: 'ड्रिप/नियमित सिंचाई' },
    { name: 'मजदूरी', amount: 11500, icon: 'users', category: 'labor', description: 'रोपाई, निराई, कटाई व छंटाई' },
    { name: 'दवाई', amount: 4000, icon: 'pill', category: 'pesticide', description: 'थ्रिप्स व झुलसा नियंत्रण' },
    { name: 'अन्य खर्च', amount: 3500, icon: 'calculator', category: 'other', description: 'बोरी, भंडारण व परिवहन' }
  ],
  'सब्जियाँ': [
    { name: 'बीज', amount: 4500, icon: 'wheat', category: 'seed', description: 'हाइब्रिड बीज/पौध' },
    { name: 'खाद', amount: 5000, icon: 'flask', category: 'fertilizer', description: 'जैविक व NPK खाद' },
    { name: 'सिंचाई', amount: 3500, icon: 'droplets', category: 'irrigation', description: 'नियमित ड्रिप/फव्वारा सिंचाई' },
    { name: 'मजदूरी', amount: 7500, icon: 'users', category: 'labor', description: 'रोपाई, निराई व तुड़ाई' },
    { name: 'दवाई', amount: 3000, icon: 'pill', category: 'pesticide', description: 'रस चूसक कीट व रोग नियंत्रण' },
    { name: 'अन्य खर्च', amount: 2500, icon: 'calculator', category: 'other', description: 'क्रेट, मंडी परिवहन व पैकिंग' }
  ],
  'default': [
    { name: 'बीज', amount: 3000, icon: 'wheat', category: 'seed', description: 'प्रमाणित बीज' },
    { name: 'खाद', amount: 4500, icon: 'flask', category: 'fertilizer', description: 'संतुलित उर्वरक' },
    { name: 'सिंचाई', amount: 2500, icon: 'droplets', category: 'irrigation', description: 'आवश्यकतानुसार सिंचाई' },
    { name: 'मजदूरी', amount: 5500, icon: 'users', category: 'labor', description: 'कृषि श्रम' },
    { name: 'दवाई', amount: 2500, icon: 'pill', category: 'pesticide', description: 'कीट/रोग नियंत्रण' },
    { name: 'अन्य खर्च', amount: 2000, icon: 'calculator', category: 'other', description: 'विविध खर्च' }
  ]
};

export function alignExpensesToCostPerAcre(expenses, targetCost) {
  if (!Array.isArray(expenses) || expenses.length === 0) return [];
  const target = Number(targetCost);
  if (!Number.isFinite(target) || target <= 0) {
    return expenses.map((exp) => ({ ...exp }));
  }
  const currentSum = expenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
  if (currentSum <= 0 || Math.round(currentSum) === Math.round(target)) {
    return expenses.map((exp) => ({ ...exp }));
  }

  const ratio = target / currentSum;
  let runningTotal = 0;
  return expenses.map((exp, idx) => {
    if (idx === expenses.length - 1) {
      return { ...exp, amount: Math.max(0, Math.round(target - runningTotal)) };
    }
    const scaled = Math.round(Number(exp.amount || 0) * ratio);
    runningTotal += scaled;
    return { ...exp, amount: scaled };
  });
}

function mapIconToLucide(icon) {
  const iconMap = {
    'wheat': 'Wheat',
    'flask': 'FlaskConical',
    'droplets': 'Droplets',
    'users': 'Users',
    'pill': 'Pill',
    'calculator': 'Calculator'
  };
  return iconMap[icon] || 'Calculator';
}

export const getAllExpenseTemplates = async (req, res) => {
  try {
    // Try cache first
    const cacheKey = 'all';
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    // Get all crop configs to align expense breakdowns with DB costPerAcre
    const cropConfigs = mongoose.connection.readyState === 1
      ? await CropConfig.find({ isActive: true }).select('cropName costPerAcre').lean()
      : [];

    const data = {};

    for (const cfg of cropConfigs) {
      const base = DEFAULT_EXPENSES[cfg.cropName] || DEFAULT_EXPENSES['default'];
      const aligned = alignExpensesToCostPerAcre(base, cfg.costPerAcre);
      data[cfg.cropName] = aligned.map(exp => ({
        ...exp,
        iconComponent: mapIconToLucide(exp.icon)
      }));
    }

    // Add default
    if (!data['default']) {
      data['default'] = DEFAULT_EXPENSES['default'].map(exp => ({
        ...exp,
        iconComponent: mapIconToLucide(exp.icon)
      }));
    }

    // Cache the result
    await redisCacheStore.set(cacheKey, data, CACHE_TTL_MS);

    return res.json({ success: true, data, cached: false });
  } catch (error) {
    console.error('[ExpenseTemplates] Get all error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getExpenseTemplateByCrop = async (req, res) => {
  try {
    const { cropName } = req.params;
    if (!cropName) {
      return res.status(400).json({ success: false, message: 'Crop name is required' });
    }

    // Try cache first
    const cacheKey = cropName.toLowerCase();
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    const baseExpenses = DEFAULT_EXPENSES[cropName] || DEFAULT_EXPENSES['default'];
    const dbConfig = mongoose.connection.readyState === 1
      ? await CropConfig.findOne({ cropName, isActive: true }).select('costPerAcre').lean()
      : null;
    const expenses = dbConfig?.costPerAcre !== undefined
      ? alignExpensesToCostPerAcre(baseExpenses, dbConfig.costPerAcre)
      : baseExpenses;

    const data = expenses.map(exp => ({
      ...exp,
      iconComponent: mapIconToLucide(exp.icon)
    }));

    // Cache the result
    await redisCacheStore.set(cacheKey, data, CACHE_TTL_MS);

    return res.json({ success: true, data, cached: false });
  } catch (error) {
    console.error('[ExpenseTemplates] Get by crop error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

const AREA_TO_ACRE = {
  acre: 1,
  bigha: 0.625, // 1 acre = 1.6 standard bigha (0.625 acres per bigha)
  hectare: 2.4710538, // 1 hectare = 2.4710538 acres
};

export const convertAreaToAcres = (area, areaUnit = 'acre') => {
  const factor = AREA_TO_ACRE[areaUnit];
  if (!factor) return null;
  return area * factor;
};

export const convertAreaFromAcres = (acres, areaUnit = 'acre') => {
  const num = Number(acres);
  if (!Number.isFinite(num)) return null;
  const factor = AREA_TO_ACRE[areaUnit];
  if (!factor) return null;
  return num / factor;
};

export const calculateProfitPlan = async (req, res) => {
  try {
    const {
      cropName,
      area,
      areaUnit = 'acre',
      yieldPerAcre,
      pricePerQuintal,
      expenses: customExpenses,
    } = req.body;

    if (!cropName || area === undefined || yieldPerAcre === undefined || pricePerQuintal === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Required: cropName, area, yieldPerAcre, pricePerQuintal'
      });
    }

    const areaNum = Number(area);
    const yieldNum = Number(yieldPerAcre);
    const priceNum = Number(pricePerQuintal);

    if (
      !Number.isFinite(areaNum) ||
      !Number.isFinite(yieldNum) ||
      !Number.isFinite(priceNum) ||
      areaNum <= 0 ||
      yieldNum <= 0 ||
      priceNum <= 0
    ) {
      return res.status(400).json({ success: false, message: 'Area, yield and price must be valid positive numbers' });
    }

    const areaInAcres = convertAreaToAcres(areaNum, areaUnit);
    if (areaInAcres === null) {
      return res.status(400).json({ success: false, message: 'Invalid areaUnit. Must be acre, bigha, or hectare' });
    }

    // Get default expenses for crop
    const defaultExpenses = DEFAULT_EXPENSES[cropName] || DEFAULT_EXPENSES['default'];

    // Use custom expenses if provided, otherwise defaults
    const useCustom = Array.isArray(customExpenses) && customExpenses.length > 0;
    const rawExpenses = useCustom ? customExpenses : defaultExpenses;

    const expensesToUse = [];
    for (const exp of rawExpenses) {
      const amount = Number(exp?.amount ?? 0);
      if (!Number.isFinite(amount) || amount < 0) {
        return res.status(400).json({ success: false, message: 'Each expense amount must be a non-negative number' });
      }
      expensesToUse.push({
        name: String(exp?.name || 'खर्च'),
        amount,
        category: exp?.category || 'other',
      });
    }

    const totalExpensePerAcre = expensesToUse.reduce((sum, exp) => sum + exp.amount, 0);
    const totalExpense = Math.round(totalExpensePerAcre * areaInAcres * 100) / 100;
    const totalYield = Math.round(yieldNum * areaInAcres * 100) / 100; // quintals
    const totalYieldKg = Math.round(totalYield * 100 * 100) / 100; // 1 quintal = 100 kg
    const totalRevenue = Math.round(totalYield * priceNum * 100) / 100;
    const netProfit = Math.round((totalRevenue - totalExpense) * 100) / 100;
    const profitMargin = totalRevenue > 0 ? parseFloat(((netProfit / totalRevenue) * 100).toFixed(1)) : 0;
    const breakEvenPrice = totalYield > 0 ? Math.round((totalExpense / totalYield) * 100) / 100 : null;

    const breakdown = expensesToUse.map(exp => ({
      name: exp.name,
      amount: Math.round(exp.amount * areaInAcres * 100) / 100,
      perAcre: exp.amount,
      category: exp.category
    }));

    // Add income row
    breakdown.push({
      name: 'कुल आय (उपज × भाव)',
      amount: totalRevenue,
      perAcre: Math.round(yieldNum * priceNum * 100) / 100,
      category: 'income'
    });

    const result = {
      cropName,
      area: areaNum,
      areaUnit,
      areaInAcres: Math.round(areaInAcres * 10000) / 10000,
      yieldPerAcre: yieldNum,
      pricePerQuintal: priceNum,
      totalYield,
      totalYieldKg,
      totalRevenue,
      totalExpense,
      totalExpensePerAcre,
      netProfit,
      profitMargin,
      breakEvenPrice,
      breakdown,
      currency: 'INR',
      unit: 'per acre'
    };

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('[ExpenseTemplates] Calculate profit error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};