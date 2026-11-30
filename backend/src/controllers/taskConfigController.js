import TaskConfig from '../models/TaskConfig.js';
import { taskConfigCacheStore as redisCacheStore } from '../services/redisCacheStore.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_PREFIX = ''; // Prefix is now part of the store instance

export const getAllTaskConfigs = async (req, res) => {
  try {
    // Try cache first
    const cacheKey = 'all';
    const cached = await redisCacheStore.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached, cached: true });
    }

    const configs = await TaskConfig.find({ isActive: true }).sort({ cropName: 1 }).lean();

    // Transform to object keyed by cropName for frontend compatibility
    const data = {};
    configs.forEach(config => {
      data[config.cropName] = {
        inspection: config.tasks.inspection || [],
        water: config.tasks.water || [],
        fertilizer: config.tasks.fertilizer || [],
        weed: config.tasks.weed || [],
        pest: config.tasks.pest || []
      };
    });

    // Add default config if not present
    if (!data['default']) {
      data['default'] = {
        inspection: [
          { id: "default-inspect-1", title: "नियमित जाँच", description: "फसल की नियमित जाँच करें", startDay: 1, endDay: 120, type: "inspection" },
        ],
        water: [
          { id: "default-water-1", title: "आवश्यकतानुसार सिंचाई", description: "मिट्टी की नमी देखकर सिंचाई करें", startDay: 1, endDay: 120, type: "water" },
        ],
        fertilizer: [
          { id: "default-fert-1", title: "आधार खाद", description: "बुवाई के समय आधार खाद डालें", startDay: 0, endDay: 0, type: "fertilizer" },
        ],
        weed: [
          { id: "default-weed-1", title: "निराई-गुड़ाई", description: "खरपतवार नियंत्रण करें", startDay: 15, endDay: 60, type: "weed" },
        ],
        pest: [
          { id: "default-pest-1", title: "कीट निगरानी", description: "कीटों की नियमित निगरानी रखें", startDay: 1, endDay: 120, type: "pest" },
        ],
      };
    }

    // Cache the result
    await redisCacheStore.set(cacheKey, data, CACHE_TTL_MS);

    return res.json({ success: true, data, cached: false });
  } catch (error) {
    console.error('[TaskConfig] Get all error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getTaskConfigByName = async (req, res) => {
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

    const config = await TaskConfig.findOne({ cropName, isActive: true }).lean();
    if (!config) {
      return res.status(404).json({ success: false, message: 'Task configuration not found' });
    }

    const data = {
      inspection: config.tasks.inspection || [],
      water: config.tasks.water || [],
      fertilizer: config.tasks.fertilizer || [],
      weed: config.tasks.weed || [],
      pest: config.tasks.pest || []
    };

    // Cache the result
    await redisCacheStore.set(cacheKey, data, CACHE_TTL_MS);

    return res.json({ success: true, data, cached: false });
  } catch (error) {
    console.error('[TaskConfig] Get by name error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const createTaskConfig = async (req, res) => {
  try {
    const { cropName, tasks } = req.body;

    if (!cropName || !tasks) {
      return res.status(400).json({ success: false, message: 'Required fields: cropName, tasks' });
    }

    const config = await TaskConfig.create({
      cropName: cropName.trim(),
      tasks: {
        inspection: tasks.inspection || [],
        water: tasks.water || [],
        fertilizer: tasks.fertilizer || [],
        weed: tasks.weed || [],
        pest: tasks.pest || []
      }
    });

    // Invalidate cache
    await redisCacheStore.delete(CACHE_PREFIX + 'all');
    await redisCacheStore.delete(CACHE_PREFIX + cropName.toLowerCase());

    return res.status(201).json({ success: true, data: config });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Task configuration already exists' });
    }
    console.error('[TaskConfig] Create error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updateTaskConfig = async (req, res) => {
  try {
    const { cropName } = req.params;
    const { tasks, isActive } = req.body;

    const update = {};
    if (tasks) {
      update.tasks = {
        inspection: tasks.inspection || [],
        water: tasks.water || [],
        fertilizer: tasks.fertilizer || [],
        weed: tasks.weed || [],
        pest: tasks.pest || []
      };
    }
    if (isActive !== undefined) update.isActive = isActive;

    if (!Object.keys(update).length) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }

    const config = await TaskConfig.findOneAndUpdate(
      { cropName },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );

    if (!config) {
      return res.status(404).json({ success: false, message: 'Task configuration not found' });
    }

    // Invalidate cache
    await redisCacheStore.delete(CACHE_PREFIX + 'all');
    await redisCacheStore.delete(CACHE_PREFIX + cropName.toLowerCase());

    return res.json({ success: true, data: config });
  } catch (error) {
    console.error('[TaskConfig] Update error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const deleteTaskConfig = async (req, res) => {
  try {
    const { cropName } = req.params;

    const config = await TaskConfig.findOneAndDelete({ cropName });
    if (!config) {
      return res.status(404).json({ success: false, message: 'Task configuration not found' });
    }

    // Invalidate cache
    await redisCacheStore.delete(CACHE_PREFIX + 'all');
    await redisCacheStore.delete(CACHE_PREFIX + cropName.toLowerCase());

    return res.json({ success: true, message: 'Task configuration deleted' });
  } catch (error) {
    console.error('[TaskConfig] Delete error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};