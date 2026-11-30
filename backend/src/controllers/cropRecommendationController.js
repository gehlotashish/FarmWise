import CropConfig from '../models/CropConfig.js';
import MasterData from '../models/MasterData.js';
import { cropRecommendationCacheStore as redisCacheStore } from '../services/redisCacheStore.js';

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const CACHE_PREFIX = ''; // Prefix is now part of the store instance

// Crop rotation and recommendation logic
const ROTATION_RULES = {
  'गेहूँ': {
    recommendedNext: ['चना', 'सोयाबीन', 'मूंग', 'उड़द', 'सब्जियाँ'],
    avoidNext: ['गेहूँ', 'धान', 'मक्का'],
    reason: 'गेहूँ के बाद दलहनी फसलें (चना, सोयाबीन) मिट्टी में नाइट्रोजन बढ़ाती हैं।'
  },
  'चना': {
    recommendedNext: ['गेहूँ', 'सरसों', 'धान', 'मक्का'],
    avoidNext: ['चना', 'अरहर', 'सोयाबीन'],
    reason: 'चना नाइट्रोजन स्थिर करता है, इसलिए अगली फसल को इसका लाभ मिलता है।'
  },
  'सोयाबीन': {
    recommendedNext: ['गेहूँ', 'चना', 'सरसों', 'मक्का'],
    avoidNext: ['सोयाबीन', 'अरहर', 'उड़द', 'मूंग'],
    reason: 'सोयाबीन के बाद अनाज फसलें (गेहूँ, मक्का) अच्छी रहती हैं।'
  },
  'सरसों': {
    recommendedNext: ['धान', 'मक्का', 'मूंग', 'उड़द'],
    avoidNext: ['सरसों', 'गेहूँ', 'चना'],
    reason: 'सरसों गहरी जड़ों वाली है, इसके बाद कम गहरी जड़ों वाली फसलें लें।'
  },
  'धान': {
    recommendedNext: ['गेहूँ', 'चना', 'सरसों', 'मटर'],
    avoidNext: ['धान', 'मक्का', 'सोयाबीन'],
    reason: 'धान के बाद रबी फसलें (गेहूँ, चना) उगाएं। मिट्टी सूखने दें।'
  },
  'मक्का': {
    recommendedNext: ['गेहूँ', 'चना', 'आलू', 'सब्जियाँ'],
    avoidNext: ['मक्का', 'धान', 'बाजरा'],
    reason: 'मक्का अधिक पोषक लेता है, इसलिए दलहन/सब्जी फसलें लें।'
  },
  'लहसुन': {
    recommendedNext: ['मक्का', 'धान', 'सोयाबीन', 'कपास'],
    avoidNext: ['लहसुन', 'प्याज', 'अदरक'],
    reason: 'लहसुन के बाद अलग कुल की फसल लें (लिलिएसी कुल से बचें)।'
  },
  'अरहर': {
    recommendedNext: ['गेहूँ', 'चना', 'सरसों', 'जौ'],
    avoidNext: ['अरहर', 'सोयाबीन', 'उड़द', 'मूंग'],
    reason: 'अरहर गहरी जड़ों वाली दलहन है, अगली फसल को नाइट्रोजन मिलता है।'
  },
  'उड़द': {
    recommendedNext: ['गेहूँ', 'सरसों', 'चना', 'जौ'],
    avoidNext: ['उड़द', 'मूंग', 'अरहर', 'सोयाबीन'],
    reason: 'उड़द के बाद अनाज या तिलहन फसलें लें।'
  },
  'मूंग': {
    recommendedNext: ['गेहूँ', 'सरसों', 'चना', 'जौ'],
    avoidNext: ['मूंग', 'उड़द', 'अरहर', 'सोयाबीन'],
    reason: 'मूंग छोटी अवधि की दलहन, रबी फसल के लिए खाली करती है।'
  },
  'प्याज': {
    recommendedNext: ['मक्का', 'धान', 'बाजरा', 'कपास'],
    avoidNext: ['प्याज', 'लहसुन', 'अदरक'],
    reason: 'प्याज के बाद अलग कुल की फसल लें।'
  },
  'सब्जियाँ': {
    recommendedNext: ['गेहूँ', 'चना', 'धान', 'मक्का'],
    avoidNext: ['सब्जियाँ', 'टमाटर', 'मिर्च', 'बैंगन'],
    reason: 'सब्जियों के बाद मुख्य फसल (अनाज/दलहन/तिलहन) लें।'
  }
};

// Soil type suitability
const SOIL_SUITABILITY = {
  'काली मिट्टी': ['सोयाबीन', 'कपास', 'गेहूँ', 'चना', 'तुअर'],
  'लाल मिट्टी': ['मूंगफली', 'मक्का', 'बाजरा', 'रागी', 'दलहन'],
  'दोमट मिट्टी': ['गेहूँ', 'धान', 'मक्का', 'चना', 'सरसों', 'गन्ना', 'सब्जियाँ'],
  'बलुई मिट्टी': ['मूंगफली', 'बाजरा', 'ज्वार', 'तरबूज', 'खरबूजा'],
  'लेटेराइट': ['काजू', 'नारियल', 'चाय', 'कॉफी', 'रबर'],
  'पहाड़ी मिट्टी': ['मक्का', 'बाजरा', 'रागी', 'दलहन', 'सब्जियाँ'],
  'जलोढ़ मिट्टी': ['धान', 'गेहूँ', 'गन्ना', 'जूट', 'सब्जियाँ']
};

// Season suitability (current month based)
function getCurrentSeason() {
  const month = new Date().getMonth() + 1; // 1-12
  if (month >= 6 && month <= 9) return 'kharif';
  if (month >= 10 && month <= 12) return 'rabi';
  if (month >= 1 && month <= 2) return 'rabi-late';
  return 'zaid'; // Mar-May
}

export const getCropRecommendations = async (req, res) => {
  try {
    const { location, currentCrop, soilType, area, irrigationAvailable } = req.query;

    if (!currentCrop) {
      return res.status(400).json({
        success: false,
        message: 'Current crop is required'
      });
    }

    // Create cache key
    const cacheKey = `${currentCrop}:${soilType || 'unknown'}:${location || 'unknown'}:${irrigationAvailable || 'unknown'}`;

    // Try cache
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    const rotation = ROTATION_RULES[currentCrop] || {
      recommendedNext: ['गेहूँ', 'चना', 'सोयाबीन', 'सरसों'],
      avoidNext: [currentCrop],
      reason: 'फसल चक्र अपनाएं। एक ही फसल बार-बार न लगाएं।'
    };

    // Get crop configs for recommended crops to add details
    const recommendedCrops = rotation.recommendedNext;
    const cropConfigs = await CropConfig.find({
      cropName: { $in: recommendedCrops },
      isActive: true
    }).lean();

    // Get master crop data for icons and seasons
    const masterDoc = await MasterData.findOne({ type: 'crops' }).lean();
    const masterCrops = masterDoc?.data || [];

    const cropDetails = recommendedCrops.map(cropName => {
      const config = cropConfigs.find(c => c.cropName === cropName);
      const master = masterCrops.find(c => c.nameHindi === cropName);
      const season = getCurrentSeason();

      let suitable = true;
      let suitabilityReason = '';

      // Check soil suitability
      if (soilType && SOIL_SUITABILITY[soilType]) {
        suitable = SOIL_SUITABILITY[soilType].includes(cropName);
        if (!suitable) {
          suitabilityReason = `${soilType} के लिए ${cropName} कम उपयुक्त है।`;
        }
      }

      // Check season
      const cropSeason = master?.season || 'kharif';
      if (season === 'kharif' && cropSeason === 'rabi') {
        suitable = false;
        suitabilityReason = `${cropName} रबी फसल है, अभी खरीफ मौसम है।`;
      } else if (season === 'rabi' && cropSeason === 'kharif') {
        suitable = false;
        suitabilityReason = `${cropName} खरीफ फसल है, अभी रबी मौसम है।`;
      }

      return {
        name: cropName,
        icon: master?.icon || config?.icon || '🌱',
        season: cropSeason,
        suitable,
        suitabilityReason,
        expectedDuration: config?.duration?.average ?? 100,
        expectedYield: config?.yieldPerAcre ?? 15,
        expectedPrice: config?.pricePerQuintal ?? 3000,
        expectedCost: config?.costPerAcre ?? 20000,
        rotationReason: rotation.reason
      };
    });

    // Filter suitable crops and sort by expected profit
    const sorted = cropDetails
      .filter(c => c.suitable !== false)
      .sort((a, b) => {
        const profitA = (a.expectedYield * a.expectedPrice) - a.expectedCost;
        const profitB = (b.expectedYield * b.expectedPrice) - b.expectedCost;
        return profitB - profitA;
      });

    const result = {
      currentCrop,
      currentSeason: getCurrentSeason(),
      soilType: soilType || 'अज्ञात',
      location: location || 'भारत',
      recommendations: sorted,
      rotationAdvice: rotation.reason,
      avoidCrops: rotation.avoidNext,
      generalAdvice: 'फसल चक्र (Crop Rotation) अपनाने से मिट्टी की उर्वरा शक्ति बनी रहती है, कीट-रोग कम होते हैं और उपज बढ़ती है।'
    };

    // Cache result
    await redisCacheStore.set(cacheKey, result, CACHE_TTL_MS);

    return res.json({ success: true, data: result, cached: false });
  } catch (error) {
    console.error('[CropRecommendations] Get error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getCropRotationInfo = async (req, res) => {
  try {
    const { cropName } = req.params;

    if (!cropName) {
      return res.status(400).json({ success: false, message: 'Crop name required' });
    }

    const rotation = ROTATION_RULES[cropName] || {
      recommendedNext: [],
      avoidNext: [cropName],
      reason: 'इस फसल के लिए चक्र जानकारी उपलब्ध नहीं है। कृषि विशेषज्ञ से सलाह लें।'
    };

    return res.json({
      success: true,
      data: {
        cropName,
        ...rotation
      }
    });
  } catch (error) {
    console.error('[CropRecommendations] Rotation info error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getSoilSuitability = async (req, res) => {
  try {
    const { soilType } = req.query;

    if (!soilType) {
      return res.status(400).json({ success: false, message: 'Soil type required' });
    }

    const suitable = SOIL_SUITABILITY[soilType] || [];

    // Get crop details for suitable crops
    const cropConfigs = await CropConfig.find({
      cropName: { $in: suitable },
      isActive: true
    }).lean();

    const masterDoc = await MasterData.findOne({ type: 'crops' }).lean();
    const masterCrops = masterDoc?.data || [];

    const crops = suitable.map(name => {
      const config = cropConfigs.find(c => c.cropName === name);
      const master = masterCrops.find(c => c.nameHindi === name);
      return {
        name,
        icon: master?.icon || config?.icon || '🌱',
        season: master?.season || 'kharif',
        expectedYield: config?.yieldPerAcre || 15,
        expectedPrice: config?.pricePerQuintal || 3000
      };
    });

    return res.json({
      success: true,
      data: {
        soilType,
        suitableCrops: crops
      }
    });
  } catch (error) {
    console.error('[CropRecommendations] Soil suitability error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};