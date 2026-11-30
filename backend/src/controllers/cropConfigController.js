import CropConfig from '../models/CropConfig.js';
import {
  cropConfigCacheStore as redisCacheStore,
  expenseCacheStore,
  cropRecommendationCacheStore,
} from '../services/redisCacheStore.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_PREFIX = ''; // Prefix is now part of the store instance

async function invalidateConfigDependentCaches(cropName) {
  await Promise.all([
    redisCacheStore.delete(CACHE_PREFIX + 'all'),
    redisCacheStore.delete(CACHE_PREFIX + cropName.toLowerCase()),
    expenseCacheStore.clear(),
    cropRecommendationCacheStore.clear(),
  ]);
}

export const getAllCropConfigs = async (req, res) => {
  try {
    // Try cache first
    const cacheKey = 'all';
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    const configs = await CropConfig.find({ isActive: true }).sort({ cropName: 1 }).lean();

    // Transform to object keyed by cropName for frontend compatibility
    const data = {};
    configs.forEach(config => {
      data[config.cropName] = {
        duration: config.duration,
        costPerAcre: config.costPerAcre,
        yieldPerAcre: config.yieldPerAcre,
        pricePerQuintal: config.pricePerQuintal,
        stages: config.stages,
        icon: config.icon,
        season: config.season
      };
    });

    // Add default config if not present
    if (!data['default']) {
      data['default'] = {
        duration: { min: 100, max: 130, average: 115 },
        costPerAcre: 20000,
        yieldPerAcre: 15,
        pricePerQuintal: 3000,
        stages: [
          { name: "बुवाई", startDay: 0, endDay: 0, description: "बीज बुवाई" },
          { name: "अंकुरण", startDay: 1, endDay: 15, description: "बीज अंकुरण" },
          { name: "वनस्पतिक वृद्धि", startDay: 16, endDay: 45, description: "पत्तियों और तनों का विकास" },
          { name: "फूल आना", startDay: 46, endDay: 75, description: "फूलों का आना" },
          { name: "दाना बनना", startDay: 76, endDay: 100, description: "दानों का निर्माण" },
          { name: "पकना", startDay: 101, endDay: 115, description: "फसल पकना" },
          { name: "कटाई", startDay: 116, endDay: 130, description: "फसल कटाई" }
        ]
      };
    }

    // Cache the result
    await redisCacheStore.set(cacheKey, data, CACHE_TTL_MS);

    return res.json({ success: true, data, cached: false });
  } catch (error) {
    console.error('[CropConfig] Get all error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getCropConfigByName = async (req, res) => {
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

    const config = await CropConfig.findOne({ cropName, isActive: true }).lean();
    if (!config) {
      return res.status(404).json({ success: false, message: 'Crop configuration not found' });
    }

    const data = {
      duration: config.duration,
      costPerAcre: config.costPerAcre,
      yieldPerAcre: config.yieldPerAcre,
      pricePerQuintal: config.pricePerQuintal,
      stages: config.stages,
      icon: config.icon,
      season: config.season
    };

    // Cache the result
    await redisCacheStore.set(cacheKey, data, CACHE_TTL_MS);

    return res.json({ success: true, data, cached: false });
  } catch (error) {
    console.error('[CropConfig] Get by name error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const createCropConfig = async (req, res) => {
  try {
    const { cropName, duration, costPerAcre, yieldPerAcre, pricePerQuintal, stages, icon, season } = req.body;

    if (!cropName || !duration || costPerAcre === undefined || yieldPerAcre === undefined || pricePerQuintal === undefined) {
      return res.status(400).json({ success: false, message: 'Required fields: cropName, duration, costPerAcre, yieldPerAcre, pricePerQuintal' });
    }

    const config = await CropConfig.create({
      cropName: cropName.trim(),
      duration,
      costPerAcre,
      yieldPerAcre,
      pricePerQuintal,
      stages: stages || [],
      icon: icon || '🌱',
      season: season || {}
    });

    // Invalidate caches
    await invalidateConfigDependentCaches(cropName);

    return res.status(201).json({ success: true, data: config });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Crop configuration already exists' });
    }
    console.error('[CropConfig] Create error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updateCropConfig = async (req, res) => {
  try {
    const { cropName } = req.params;
    const { duration, costPerAcre, yieldPerAcre, pricePerQuintal, stages, icon, season, isActive } = req.body;

    const update = {};
    if (duration) update.duration = duration;
    if (costPerAcre !== undefined) update.costPerAcre = costPerAcre;
    if (yieldPerAcre !== undefined) update.yieldPerAcre = yieldPerAcre;
    if (pricePerQuintal !== undefined) update.pricePerQuintal = pricePerQuintal;
    if (stages) update.stages = stages;
    if (icon) update.icon = icon;
    if (season) update.season = season;
    if (isActive !== undefined) update.isActive = isActive;

    if (!Object.keys(update).length) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }

    const config = await CropConfig.findOneAndUpdate(
      { cropName },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );

    if (!config) {
      return res.status(404).json({ success: false, message: 'Crop configuration not found' });
    }

    // Invalidate caches
    await invalidateConfigDependentCaches(cropName);

    return res.json({ success: true, data: config });
  } catch (error) {
    console.error('[CropConfig] Update error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const deleteCropConfig = async (req, res) => {
  try {
    const { cropName } = req.params;

    const config = await CropConfig.findOneAndDelete({ cropName });
    if (!config) {
      return res.status(404).json({ success: false, message: 'Crop configuration not found' });
    }

    // Invalidate caches
    await invalidateConfigDependentCaches(cropName);

    return res.json({ success: true, message: 'Crop configuration deleted' });
  } catch (error) {
    console.error('[CropConfig] Delete error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};