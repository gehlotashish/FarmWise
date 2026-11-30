import MasterData from '../models/MasterData.js';
import { masterDataCacheStore as redisCacheStore } from '../services/redisCacheStore.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_PREFIX = ''; // Prefix is now part of the store instance

// Default data for initialization
const DEFAULT_STATES = [
  { name: 'Madhya Pradesh', nameHindi: 'मध्य प्रदेश', code: 'MP' },
  { name: 'Maharashtra', nameHindi: 'महाराष्ट्र', code: 'MH' },
  { name: 'Rajasthan', nameHindi: 'राजस्थान', code: 'RJ' },
  { name: 'Uttar Pradesh', nameHindi: 'उत्तर प्रदेश', code: 'UP' },
  { name: 'Gujarat', nameHindi: 'गुजरात', code: 'GJ' },
  { name: 'Haryana', nameHindi: 'हरियाणा', code: 'HR' },
  { name: 'Punjab', nameHindi: 'पंजाब', code: 'PB' },
  { name: 'Bihar', nameHindi: 'बिहार', code: 'BR' },
  { name: 'West Bengal', nameHindi: 'पश्चिम बंगाल', code: 'WB' },
  { name: 'Karnataka', nameHindi: 'कर्नाटक', code: 'KA' },
  { name: 'Andhra Pradesh', nameHindi: 'आंध्र प्रदेश', code: 'AP' },
  { name: 'Telangana', nameHindi: 'तेलंगाना', code: 'TS' },
  { name: 'Tamil Nadu', nameHindi: 'तमिल नाडु', code: 'TN' },
  { name: 'Odisha', nameHindi: 'ओडिशा', code: 'OD' },
  { name: 'Chhattisgarh', nameHindi: 'छत्तीसगढ़', code: 'CG' },
  { name: 'Jharkhand', nameHindi: 'झारखंड', code: 'JH' },
  { name: 'Assam', nameHindi: 'असम', code: 'AS' },
  { name: 'Other', nameHindi: 'अन्य', code: 'OT' }
];

const DEFAULT_CROPS = [
  { name: 'Wheat', nameHindi: 'गेहूँ', icon: '🌾', category: 'cereal', season: 'rabi' },
  { name: 'Chickpea', nameHindi: 'चना', icon: '🫘', category: 'pulse', season: 'rabi' },
  { name: 'Soybean', nameHindi: 'सोयाबीन', icon: '🌱', category: 'oilseed', season: 'kharif' },
  { name: 'Mustard', nameHindi: 'सरसों', icon: '🌼', category: 'oilseed', season: 'rabi' },
  { name: 'Rice', nameHindi: 'धान', icon: '🌾', category: 'cereal', season: 'kharif' },
  { name: 'Maize', nameHindi: 'मक्का', icon: '🌽', category: 'cereal', season: 'kharif' },
  { name: 'Pigeon Pea', nameHindi: 'अरहर', icon: '🌱', category: 'pulse', season: 'kharif' },
  { name: 'Black Gram', nameHindi: 'उड़द', icon: '🌱', category: 'pulse', season: 'kharif' },
  { name: 'Green Gram', nameHindi: 'मूंग', icon: '🌱', category: 'pulse', season: 'kharif' },
  { name: 'Garlic', nameHindi: 'लहसुन', icon: '🧄', category: 'spice', season: 'rabi' },
  { name: 'Onion', nameHindi: 'प्याज', icon: '🧅', category: 'vegetable', season: 'kharif' },
  { name: 'Vegetables', nameHindi: 'सब्जियाँ', icon: '🥬', category: 'vegetable', season: 'zaid' }
];

const DEFAULT_CROP_SEASONS = [
  { cropName: 'Wheat', cropNameHindi: 'गेहूँ', sowingStartMonth: 10, sowingEndMonth: 11, harvestStartMonth: 3, harvestEndMonth: 4, region: 'North India' },
  { cropName: 'Chickpea', cropNameHindi: 'चना', sowingStartMonth: 10, sowingEndMonth: 11, harvestStartMonth: 3, harvestEndMonth: 4, region: 'Central India' },
  { cropName: 'Soybean', cropNameHindi: 'सोयाबीन', sowingStartMonth: 6, sowingEndMonth: 7, harvestStartMonth: 9, harvestEndMonth: 10, region: 'Central India' },
  { cropName: 'Mustard', cropNameHindi: 'सरसों', sowingStartMonth: 10, sowingEndMonth: 11, harvestStartMonth: 3, harvestEndMonth: 4, region: 'North India' },
  { cropName: 'Rice', cropNameHindi: 'धान', sowingStartMonth: 6, sowingEndMonth: 7, harvestStartMonth: 10, harvestEndMonth: 11, region: 'All India' },
  { cropName: 'Maize', cropNameHindi: 'मक्का', sowingStartMonth: 6, sowingEndMonth: 7, harvestStartMonth: 9, harvestEndMonth: 10, region: 'All India' },
  { cropName: 'Pigeon Pea', cropNameHindi: 'अरहर', sowingStartMonth: 6, sowingEndMonth: 7, harvestStartMonth: 12, harvestEndMonth: 1, region: 'Central India' },
  { cropName: 'Black Gram', cropNameHindi: 'उड़द', sowingStartMonth: 6, sowingEndMonth: 7, harvestStartMonth: 9, harvestEndMonth: 10, region: 'All India' },
  { cropName: 'Green Gram', cropNameHindi: 'मूंग', sowingStartMonth: 6, sowingEndMonth: 7, harvestStartMonth: 9, harvestEndMonth: 10, region: 'All India' },
  { cropName: 'Garlic', cropNameHindi: 'लहसुन', sowingStartMonth: 10, sowingEndMonth: 11, harvestStartMonth: 3, harvestEndMonth: 4, region: 'Central India' },
  { cropName: 'Onion', cropNameHindi: 'प्याज', sowingStartMonth: 10, sowingEndMonth: 11, harvestStartMonth: 3, harvestEndMonth: 4, region: 'All India' }
];

const DEFAULT_CROP_ICONS = {
  'गेहूँ': '🌾', 'चना': '🫘', 'सोयाबीन': '🌱', 'सरसों': '🌼',
  'धान': '🌾', 'मक्का': '🌽', 'अरहर': '🌱', 'उड़द': '🌱',
  'मूंग': '🌱', 'लहसुन': '🧄', 'प्याज': '🧅', 'सब्जियाँ': '🥬'
};

const DEFAULT_DISTRICTS = {
  'मध्य प्रदेश': ['इंदौर', 'उज्जैन', 'भोपाल', 'जबलपुर', 'ग्वालियर', 'देवास', 'सीहोर', 'नरसिंहपुर', 'होशंगाबाद', 'सागर', 'रतलाम', 'मंदसौर', 'नीमच', 'विदिशा', 'सतना', 'रीवा'],
  'महाराष्ट्र': ['पुणे', 'नासिक', 'नागपुर', 'अहमदनगर', 'कोल्हापुर', 'सोलापुर', 'अमरावती', 'जलगाँव', 'औरंगाबाद', 'सातारा'],
  'राजस्थान': ['जयपुर', 'कोटा', 'जोधपुर', 'उदयपुर', 'अजमेर', 'बीकानेर', 'सीकर', 'अलवर', 'भीलवाड़ा', 'श्रीगंगानगर'],
  'उत्तर प्रदेश': ['लखनऊ', 'कानपुर', 'आगरा', 'मेरठ', 'वाराणसी', 'प्रयागराज', 'गोरखपुर', 'बरेली', 'झाँसी', 'मथुरा', 'मुज़फ़्फ़रनगर'],
  'गुजरात': ['अहमदाबाद', 'सूरत', 'राजकोट', 'वडोदरा', 'जूनागढ़', 'भावनगर', 'आणंद', 'बनासकांठा', 'मेहसाणा'],
  'हरियाणा': ['करनाल', 'हिसार', 'रोहतक', 'सिरसा', 'कुरुक्षेत्र', 'अंबाला', 'पानीपत', 'सोनीपत', 'भिवानी'],
  'पंजाब': ['लुधियाना', 'अमृतसर', 'जालंधर', 'पटियाला', 'बठिंडा', 'मोगा', 'संगरूर', 'फिरोज़पुर', 'होशियारपुर'],
  'बिहार': ['पटना', 'गया', 'मुज़फ़्फ़रपुर', 'भागलपुर', 'पूर्णिया', 'दरभंगा', 'बेगूसराय', 'रोहतास', 'समस्तीपुर'],
  'पश्चिम बंगाल': ['कोलकाता', 'बर्दवान', 'मुर्शिदाबाद', 'हुगली', 'नदिया', 'मालदा', 'सिलीगुड़ी'],
  'कर्नाटक': ['बेंगलुरु', 'मैसूरु', 'बेलगावी', 'धारवाड़', 'कलबुर्गी', 'शिवमोग्गा', 'दावणगेरे'],
  'आंध्र प्रदेश': ['गुंटूर', 'विजयवाड़ा', 'विशाखापत्तनम', 'तिरूपति', 'कुरनूल', 'अनंतपुर'],
  'तेलंगाना': ['हैदराबाद', 'वारंगल', 'निज़ामाबाद', 'करीमनगर', 'खम्मम', 'नलगोंडा'],
  'तमिल नाडु': ['चेन्नई', 'कोयंबटूर', 'मदुरै', 'तंजावुर', 'सलेम', 'तिरुचिरापल्ली', 'इरोड'],
  'ओडिशा': ['भुवनेश्वर', 'कटक', 'संबलपुर', 'बरगढ़', 'पुरी', 'बालासोर'],
  'छत्तीसगढ़': ['रायपुर', 'दुर्ग', 'बिलासपुर', 'धमतरी', 'राजनंदगांव', 'सरगुजा'],
  'झारखंड': ['रांची', 'हजारीबाग', 'धनबाद', 'जमशेदपुर', 'देवघर', 'दुमका'],
  'असम': ['गुवाहाटी', 'जोरहाट', 'डिब्रूगढ़', 'नगाँव', 'सिलचर', 'तेजपुर'],
  'अन्य': ['अन्य जिला'],
};

async function getOrInitMasterData(type, defaultData) {
  // Try cache first
  const cached = await redisCacheStore.get(type);
  if (cached) {
    return cached;
  }

  let doc = await MasterData.findOne({ type }).lean();
  if (!doc) {
    // Initialize with default data
    doc = await MasterData.create({ type, data: defaultData, version: 1 });
  }

  // Cache the result
  await redisCacheStore.set(type, doc.data, CACHE_TTL_MS);
  return doc.data;
}

export const getStates = async (req, res) => {
  try {
    const states = await getOrInitMasterData('states', DEFAULT_STATES);
    return res.json({ success: true, data: states });
  } catch (error) {
    console.error('[MasterData] Get states error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getCrops = async (req, res) => {
  try {
    const crops = await getOrInitMasterData('crops', DEFAULT_CROPS);
    return res.json({ success: true, data: crops });
  } catch (error) {
    console.error('[MasterData] Get crops error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getCropSeasons = async (req, res) => {
  try {
    const seasons = await getOrInitMasterData('cropSeasons', DEFAULT_CROP_SEASONS);
    return res.json({ success: true, data: seasons });
  } catch (error) {
    console.error('[MasterData] Get crop seasons error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getCropIcons = async (req, res) => {
  try {
    const icons = await getOrInitMasterData('cropIcons', DEFAULT_CROP_ICONS);
    return res.json({ success: true, data: icons });
  } catch (error) {
    console.error('[MasterData] Get crop icons error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getDistricts = async (req, res) => {
  try {
    const districtsMap = await getOrInitMasterData('districts', DEFAULT_DISTRICTS);
    const stateParam = String(req.query?.state || '').trim();
    if (!stateParam) {
      return res.json({ success: true, data: districtsMap });
    }
    const list = districtsMap[stateParam] || districtsMap['अन्य'] || [];
    return res.json({ success: true, data: list });
  } catch (error) {
    console.error('[MasterData] Get districts error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getAllMasterData = async (req, res) => {
  try {
    const [states, crops, cropSeasons, cropIcons] = await Promise.all([
      getOrInitMasterData('states', DEFAULT_STATES),
      getOrInitMasterData('crops', DEFAULT_CROPS),
      getOrInitMasterData('cropSeasons', DEFAULT_CROP_SEASONS),
      getOrInitMasterData('cropIcons', DEFAULT_CROP_ICONS)
    ]);

    return res.json({
      success: true,
      data: {
        states,
        crops,
        cropSeasons,
        cropIcons
      }
    });
  } catch (error) {
    console.error('[MasterData] Get all error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Admin endpoints to update master data
export const updateMasterData = async (req, res) => {
  try {
    const { type } = req.params;
    const { data } = req.body;

    const validTypes = ['states', 'districts', 'crops', 'cropSeasons', 'cropIcons'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ success: false, message: 'Invalid master data type' });
    }

    const doc = await MasterData.findOneAndUpdate(
      { type },
      { $set: { data }, $inc: { version: 1 } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    // Invalidate cache
    await redisCacheStore.delete(type);

    return res.json({ success: true, data: doc.data, version: doc.version });
  } catch (error) {
    console.error('[MasterData] Update error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};