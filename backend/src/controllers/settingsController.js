import Settings from '../models/Settings.js';
import Farmer from '../models/Farmer.js';
import mongoose from 'mongoose';

const ownerId = (req) => req.user?.id;

const DEFAULT_NOTIFICATIONS = {
  weatherAlerts: true,
  cropCalendarReminders: true,
  irrigationReminders: true,
  fertilizerReminders: true,
  pestDiseaseAlerts: true,
  mandiPriceAlerts: true,
  governmentSchemeUpdates: false,
};

const DEFAULT_LANGUAGE = {
  language: 'hindi',
};

const DEFAULT_PREFERENCES = {
  dateFormat: 'DD-MM-YYYY',
  areaUnit: 'acre',
  currency: 'INR',
  theme: 'system',
};

async function getOrCreateSettings(farmerId) {
  let settings = await Settings.findOne({ farmerId }).lean();
  if (!settings) {
    settings = await Settings.create({
      farmerId,
      notifications: DEFAULT_NOTIFICATIONS,
      language: DEFAULT_LANGUAGE,
      preferences: DEFAULT_PREFERENCES,
    });
  }
  return settings;
}

export const getSettings = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const settings = await getOrCreateSettings(farmerId);
    return res.json({ success: true, data: settings });
  } catch (error) {
    console.error('[Settings] Get error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updateNotifications = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { notifications } = req.body;
    if (!notifications || typeof notifications !== 'object' || Array.isArray(notifications)) {
      return res.status(400).json({ success: false, message: 'Invalid notifications data' });
    }

    const allowedKeys = Object.keys(DEFAULT_NOTIFICATIONS);
    const setPaths = {};
    for (const [key, value] of Object.entries(notifications)) {
      if (!allowedKeys.includes(key)) continue;
      if (typeof value !== 'boolean') {
        return res.status(400).json({ success: false, message: `Notification setting "${key}" must be a boolean` });
      }
      setPaths[`notifications.${key}`] = value;
    }

    if (!Object.keys(setPaths).length) {
      return res.status(400).json({ success: false, message: 'No valid notification settings provided' });
    }

    await getOrCreateSettings(farmerId);
    const settings = await Settings.findOneAndUpdate(
      { farmerId },
      { $set: setPaths },
      { returnDocument: 'after', runValidators: true }
    );

    return res.json({ success: true, data: settings });
  } catch (error) {
    console.error('[Settings] Update notifications error:', error);
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updateLanguage = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { language } = req.body;
    if (!language || !['hindi', 'english'].includes(language)) {
      return res.status(400).json({ success: false, message: 'Invalid language. Must be hindi or english' });
    }

    const settings = await Settings.findOneAndUpdate(
      { farmerId },
      { $set: { language: { language } } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    return res.json({ success: true, data: settings });
  } catch (error) {
    console.error('[Settings] Update language error:', error);
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updatePreferences = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { preferences } = req.body;
    if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
      return res.status(400).json({ success: false, message: 'Invalid preferences data' });
    }

    const allowedKeys = Object.keys(DEFAULT_PREFERENCES);
    const filtered = Object.fromEntries(
      Object.entries(preferences).filter(([key]) => allowedKeys.includes(key))
    );

    // Validate enum values
    if (filtered.dateFormat !== undefined && !['DD-MM-YYYY', 'MM-DD-YYYY', 'YYYY-MM-DD'].includes(filtered.dateFormat)) {
      return res.status(400).json({ success: false, message: 'Invalid date format' });
    }
    if (filtered.areaUnit !== undefined && !['acre', 'bigha', 'hectare'].includes(filtered.areaUnit)) {
      return res.status(400).json({ success: false, message: 'Invalid area unit' });
    }
    if (filtered.theme !== undefined && !['light', 'dark', 'system'].includes(filtered.theme)) {
      return res.status(400).json({ success: false, message: 'Invalid theme' });
    }
    if (filtered.currency !== undefined) {
      if (typeof filtered.currency !== 'string' || !filtered.currency.trim() || filtered.currency.trim().length > 10) {
        return res.status(400).json({ success: false, message: 'Invalid currency' });
      }
      filtered.currency = filtered.currency.trim();
    }

    const setPaths = Object.fromEntries(
      Object.entries(filtered).map(([key, value]) => [`preferences.${key}`, value])
    );

    if (!Object.keys(setPaths).length) {
      return res.status(400).json({ success: false, message: 'No valid preferences provided' });
    }

    await getOrCreateSettings(farmerId);
    const settings = await Settings.findOneAndUpdate(
      { farmerId },
      { $set: setPaths },
      { returnDocument: 'after', runValidators: true }
    );

    if (filtered.areaUnit) {
      await Farmer.findByIdAndUpdate(farmerId, { $set: { landUnit: filtered.areaUnit } }).catch(() => {});
    }

    return res.json({ success: true, data: settings });
  } catch (error) {
    console.error('[Settings] Update preferences error:', error);
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const deleteAccount = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    // This is a soft delete - mark account as deleted
    // Actual hard delete would require cascade deletion of fields, crops, etc.
    // For now, we return a message indicating this needs admin action
    return res.status(501).json({
      success: false,
      message: 'Account deletion requires admin assistance. Please contact support.'
    });
  } catch (error) {
    console.error('[Settings] Delete account error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};