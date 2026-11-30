import CropConfig from '../models/CropConfig.js';
import { farmingAdviceCacheStore as redisCacheStore } from '../services/redisCacheStore.js';

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const CACHE_PREFIX = ''; // Prefix is now part of the store instance

// Weather-based advice rules
const WEATHER_ADVICE = [
  {
    condition: 'heavyRain',
    check: (weather) => weather.rainChance >= 70,
    advice: (cropName, weather) => `भारी बारिश की संभावना (${weather.rainChance}%) है। ${cropName} में जल निकासी सुनिश्चित करें। खेत में पानी न रुकने दें।`,
    alert: (cropName) => `⚠️ भारी बारिश की चेतावनी: ${cropName} के खेत में जल भराव से बचें।`
  },
  {
    condition: 'highTemp',
    check: (weather) => weather.temperature >= 35,
    advice: (cropName, weather) => `तापमान अधिक है (${weather.temperature}°C)। ${cropName} में हल्की सिंचाई करें। दोपहर में छाया दें।`,
    alert: (cropName) => `⚠️ उच्च तापमान चेतावनी: ${cropName} को लू से बचाएं। सुबह/शाम सिंचाई करें।`
  },
  {
    condition: 'highWind',
    check: (weather) => weather.windSpeed >= 25,
    advice: (cropName, weather) => `तेज़ हवा चल रही है (${weather.windSpeed} किमी/घंटा)। ${cropName} में सहारा दें। गिरने से बचाएं।`,
    alert: (cropName) => `⚠️ तेज़ हवा चेतावनी: ${cropName} के पौधों को सहारा दें।`
  },
  {
    condition: 'highHumidity',
    check: (weather) => weather.humidity >= 80,
    advice: (cropName, weather) => `आर्द्रता अधिक है (${weather.humidity}%)। ${cropName} में फफूंदी रोगों की निगरानी करें।`,
    alert: (cropName) => `⚠️ उच्च आर्द्रता चेतावनी: ${cropName} में फफूंदी/रोग का खतरा।`
  }
];

// Crop-specific stage advice (simplified for backend storage - will be loaded from DB in production)
const STAGE_ADVICE = {
  'गेहूँ': [
    { startDay: 0, endDay: 15, stage: 'बुवाई/अंकुरण', advice: 'बीज उपचार करें। उचित नमी बनाए रखें। बुवाई 5-6 सेमी गहराई पर करें।', alert: '' },
    { startDay: 16, endDay: 30, stage: 'अंकुरण/टिलरिंग', advice: 'पहली सिंचाई 20-25 दिन पर करें। नाइट्रोजन की पहली खुराक दें। खरपतवार नियंत्रण करें।', alert: '' },
    { startDay: 31, endDay: 60, stage: 'टिलरिंग/गांठ बनना', advice: 'दूसरी सिंचाई करें। नाइट्रोजन की दूसरी खुराक दें। पीला रतुआ रोग देखें।', alert: 'पीला रतुआ के लक्षण दिखें तो तुरंत दवा डालें।' },
    { startDay: 61, endDay: 90, stage: 'बालियां निकलना/फूल', advice: 'तीसरी सिंचाई (बालियां निकलते समय) करें। फसल पर निगरानी रखें।', alert: 'कंडुआ रोग से बचाव करें।' },
    { startDay: 91, endDay: 115, stage: 'दाना भरना', advice: 'आखिरी सिंचाई (दूधिया अवस्था) करें। दाना भरने पर ध्यान दें।', alert: '' },
    { startDay: 116, endDay: 130, stage: 'पकना', advice: 'सिंचाई बंद करें। फसल पकने दें। कटाई की तैयारी करें।', alert: 'पकी फसल को समय पर काटें।' }
  ],
  'चना': [
    { startDay: 0, endDay: 15, stage: 'बुवाई/अंकुरण', advice: 'राइजोबियम कल्चर से बीज उपचार करें। 10 सेमी गहराई पर बुवाई करें।', alert: '' },
    { startDay: 16, endDay: 35, stage: 'वनस्पतिक वृद्धि', advice: 'निराई-गुड़ाई करें। पहली सिंचाई 30-35 दिन पर करें।', alert: '' },
    { startDay: 36, endDay: 60, stage: 'फूल आना', advice: 'दूसरी सिंचाई (फूल आने पर) करें। फफूंदी रोग देखें।', alert: 'झुलसा रोग की निगरानी करें।' },
    { startDay: 61, endDay: 85, stage: 'फली बनना', advice: 'तीसरी सिंचाई (फली बनते समय) करें। कीट निगरानी रखें।', alert: 'फली भेदक कीट से बचाव करें।' },
    { startDay: 86, endDay: 110, stage: 'पकना', advice: 'सिंचाई बंद करें। पत्ते पीले होने पर कटाई करें।', alert: '' }
  ],
  'सोयाबीन': [
    { startDay: 0, endDay: 15, stage: 'बुवाई/अंकुरण', advice: 'राइजोबियम+PSB से बीज उपचार। 3-4 सेमी गहराई पर बुवाई।', alert: '' },
    { startDay: 16, endDay: 35, stage: 'वनस्पतिक वृद्धि', advice: 'निराई-गुड़ाई 20-25 दिन पर। खरपतवार नाशक डालें।', alert: '' },
    { startDay: 36, endDay: 55, stage: 'फूल आना', advice: 'पहली सिंचाई (फूल आने पर) करें। सफेद मक्खी देखें।', alert: 'पत्ती खाने वाले कीटों से बचाव।' },
    { startDay: 56, endDay: 80, stage: 'फली बनना', advice: 'दूसरी सिंचाई (फली भरते समय) करें।', alert: 'फली भेदक कीट की निगरानी।' },
    { startDay: 81, endDay: 110, stage: 'पकना', advice: 'पत्ते गिरने पर कटाई करें। नमी 12-14% होने पर भंडारण।', alert: '' }
  ],
  'सरसों': [
    { startDay: 0, endDay: 15, stage: 'बुवाई/अंकुरण', advice: 'बीज उपचार करें। 3-4 सेमी गहराई पर बुवाई। पंक्ति दूरी 30 सेमी।', alert: '' },
    { startDay: 16, endDay: 35, stage: 'वनस्पतिक वृद्धि', advice: 'पहली सिंचाई 30-35 दिन पर। खरपतवार नियंत्रण करें।', alert: '' },
    { startDay: 36, endDay: 55, stage: 'फूल आना', advice: 'दूसरी सिंचाई (फूल आने पर) करें। माहू कीट देखें।', alert: 'माहू प्रकोप होने पर दवा डालें।' },
    { startDay: 56, endDay: 80, stage: 'फली बनना', advice: 'तीसरी सिंचाई (फली भरते समय) करें।', alert: 'चेंपा रोग की निगरानी करें।' },
    { startDay: 81, endDay: 120, stage: 'पकना', advice: 'फली भूरी होने पर कटाई करें। धूप में सुखाएं।', alert: '' }
  ],
  'लहसुन': [
    { startDay: 0, endDay: 20, stage: 'बुवाई/अंकुरण', advice: 'कली उपचार करें। 5-6 सेमी गहराई, 10x15 सेमी दूरी।', alert: '' },
    { startDay: 21, endDay: 50, stage: 'वनस्पतिक वृद्धि', advice: 'निराई-गुड़ाई करें। 15 दिन अंतर पर सिंचाई। नाइट्रोजन दें।', alert: '' },
    { startDay: 51, endDay: 80, stage: 'गांठ बनना', advice: 'गांठ बनते समय सिंचाई जरूरी। पोटाश खाद दें।', alert: 'थ्रिप्स कीट से बचाव करें।' },
    { startDay: 81, endDay: 110, stage: 'गांठ वृद्धि', advice: 'नियमित सिंचाई जारी रखें। रोग निगरानी करें।', alert: 'बैंगनी धब्बा रोग देखें।' },
    { startDay: 111, endDay: 135, stage: 'पकना', advice: 'पत्ते सूखने पर सिंचाई बंद करें। कटाई करें।', alert: '' }
  ],
  'धान': [
    { startDay: 0, endDay: 20, stage: 'नर्सरी/रोपाई', advice: 'नर्सरी तैयार करें। 25-30 दिन के पौधों की रोपाई।', alert: '' },
    { startDay: 21, endDay: 45, stage: 'स्थापना/टिलरिंग', advice: 'खेत में 3-5 सेमी पानी रखें। पहली टॉप ड्रेसिंग।', alert: 'तना छेदक कीट देखें।' },
    { startDay: 46, endDay: 75, stage: 'अधिकतम टिलरिंग', advice: 'दूसरी टॉप ड्रेसिंग। पानी प्रबंधन करें।', alert: 'ब्लास्ट रोग की निगरानी।' },
    { startDay: 76, endDay: 100, stage: 'बाली निकलना/फूल', advice: 'बाली निकलते समय पानी न घटाएं।', alert: 'गंधी बग से बचाव करें।' },
    { startDay: 101, endDay: 120, stage: 'दाना भरना', advice: 'दूधिया अवस्था में पानी रखें।', alert: '' },
    { startDay: 121, endDay: 150, stage: 'पकना', advice: 'पानी निकाल दें। 80% बाली भूरी होने पर कटाई।', alert: '' }
  ],
  'मक्का': [
    { startDay: 0, endDay: 15, stage: 'बुवाई/अंकुरण', advice: 'बीज उपचार। 5-6 सेमी गहराई। पंक्ति 60 सेमी, पौधा 20 सेमी।', alert: '' },
    { startDay: 16, endDay: 35, stage: 'वनस्पतिक वृद्धि', advice: 'निराई-गुड़ाई 20-25 दिन। नाइट्रोजन टॉप ड्रेसिंग।', alert: 'फॉल आर्मीवर्म देखें।' },
    { startDay: 36, endDay: 60, stage: 'नर/मादा फूल', advice: 'परागण अवस्था में नमी जरूरी। दूसरी टॉप ड्रेसिंग।', alert: '' },
    { startDay: 61, endDay: 90, stage: 'दाना भरना', advice: 'दाना भरते समय सिंचाई करें।', alert: 'दाना सड़न रोग देखें।' },
    { startDay: 91, endDay: 120, stage: 'पकना', advice: 'भुट्टे सूखने पर कटाई। नमी 15% पर भंडारण।', alert: '' }
  ],
  'मूंग/उड़द/अरहर': [
    { startDay: 0, endDay: 15, stage: 'बुवाई/अंकुरण', advice: 'राइजोबियम से बीज उपचार। 5-6 सेमी गहराई।', alert: '' },
    { startDay: 16, endDay: 35, stage: 'वनस्पतिक वृद्धि', advice: 'निराई-गुड़ाई। पहली सिंचाई 30 दिन।', alert: 'पीला मोजैक वायरस देखें।' },
    { startDay: 36, endDay: 55, stage: 'फूल आना', advice: 'दूसरी सिंचाई (फूल पर)। सफेद मक्खी नियंत्रण।', alert: 'फली भेदक से बचाव।' },
    { startDay: 56, endDay: 80, stage: 'फली बनना', advice: 'तीसरी सिंचाई (फली भरते समय)।', alert: '' },
    { startDay: 81, endDay: 110, stage: 'पकना', advice: 'पत्ते गिरने पर कटाई। दाल निकालकर सुखाएं।', alert: '' }
  ]
};

function getStageAdvice(cropName, cropAge) {
  const cropAdvice = STAGE_ADVICE[cropName] || STAGE_ADVICE['default'] || [];
  for (const stage of cropAdvice) {
    if (cropAge >= stage.startDay && cropAge <= stage.endDay) {
      return stage;
    }
  }
  return null;
}

const parseOptionalNumber = (value, fallback) => {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const getFarmingAdvice = async (req, res) => {
  try {
    const { crop, cropAge, temperature, rainChance, windSpeed, humidity } = req.query;

    if (!crop || cropAge === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Required parameters: crop, cropAge'
      });
    }

    const age = Number(cropAge);
    if (!Number.isInteger(age) || age < 0) {
      return res.status(400).json({
        success: false,
        message: 'cropAge must be a non-negative integer'
      });
    }

    const weather = {
      temperature: parseOptionalNumber(temperature, 25),
      rainChance: parseOptionalNumber(rainChance, 0),
      windSpeed: parseOptionalNumber(windSpeed, 10),
      humidity: parseOptionalNumber(humidity, 60)
    };

    // Create cache key
    const cacheKey = `${crop}:${age}:${weather.temperature}:${weather.rainChance}:${weather.windSpeed}:${weather.humidity}`;

    // Try cache
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    // 1. Check weather-based rules (highest priority)
    let advice = null;
    let alert = null;

    for (const rule of WEATHER_ADVICE) {
      if (rule.check(weather)) {
        advice = rule.advice(crop, weather);
        alert = rule.alert(crop, weather);
        break;
      }
    }

    // 2. If no weather alert, get crop-stage specific advice
    if (!advice) {
      const stage = getStageAdvice(crop, age);
      if (stage) {
        advice = stage.advice;
        alert = stage.alert || null;
      }
    }

    // 3. Fallback generic advice
    if (!advice) {
      advice = `${crop} की फसल ${age} दिन की है। नियमित निगरानी रखें। मौसम अनुसार सिंचाई करें।`;
      alert = null;
    }

    const result = {
      advice,
      alert,
      crop,
      cropAge: age,
      weather,
      timestamp: new Date().toISOString()
    };

    // Cache result
    await redisCacheStore.set(cacheKey, result, CACHE_TTL_MS);

    return res.json({ success: true, data: result, cached: false });
  } catch (error) {
    console.error('[FarmingAdvice] Get advice error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getImportantAlert = async (req, res) => {
  try {
    const { crop, cropAge, temperature, rainChance, windSpeed, humidity } = req.query;

    if (!crop || cropAge === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Required parameters: crop, cropAge'
      });
    }

    const age = Number(cropAge);
    if (!Number.isInteger(age) || age < 0) {
      return res.status(400).json({
        success: false,
        message: 'cropAge must be a non-negative integer'
      });
    }

    const weather = {
      temperature: parseOptionalNumber(temperature, 25),
      rainChance: parseOptionalNumber(rainChance, 0),
      windSpeed: parseOptionalNumber(windSpeed, 10),
      humidity: parseOptionalNumber(humidity, 60)
    };

    // Create cache key
    const cacheKey = `alert:${crop}:${age}:${weather.temperature}:${weather.rainChance}:${weather.windSpeed}:${weather.humidity}`;

    // Try cache
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    // 1. Check weather-based alerts (highest priority)
    let alert = null;

    for (const rule of WEATHER_ADVICE) {
      if (rule.check(weather)) {
        alert = rule.alert(crop, weather);
        break;
      }
    }

    // 2. If no weather alert, get crop-stage specific alert
    if (!alert) {
      const stage = getStageAdvice(crop, age);
      if (stage && stage.alert) {
        alert = stage.alert;
      }
    }

    const result = {
      alert,
      crop,
      cropAge: age,
      weather,
      timestamp: new Date().toISOString()
    };

    // Cache result
    await redisCacheStore.set(cacheKey, result, CACHE_TTL_MS);

    return res.json({ success: true, data: result, cached: false });
  } catch (error) {
    console.error('[FarmingAdvice] Get alert error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};