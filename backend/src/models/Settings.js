import mongoose from 'mongoose';

const notificationSettingsSchema = new mongoose.Schema({
  weatherAlerts: { type: Boolean, default: true },
  cropCalendarReminders: { type: Boolean, default: true },
  irrigationReminders: { type: Boolean, default: true },
  fertilizerReminders: { type: Boolean, default: true },
  pestDiseaseAlerts: { type: Boolean, default: true },
  mandiPriceAlerts: { type: Boolean, default: true },
  governmentSchemeUpdates: { type: Boolean, default: false },
}, { _id: false });

const languageSettingsSchema = new mongoose.Schema({
  language: { type: String, enum: ['hindi', 'english'], default: 'hindi' },
}, { _id: false });

const preferencesSchema = new mongoose.Schema({
  dateFormat: { type: String, enum: ['DD-MM-YYYY', 'MM-DD-YYYY', 'YYYY-MM-DD'], default: 'DD-MM-YYYY' },
  areaUnit: { type: String, enum: ['acre', 'bigha', 'hectare'], default: 'acre' },
  currency: { type: String, default: 'INR' },
  theme: { type: String, enum: ['light', 'dark', 'system'], default: 'system' },
}, { _id: false });

const settingsSchema = new mongoose.Schema({
  farmerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Farmer',
    required: true,
  },
  notifications: { type: notificationSettingsSchema, default: () => ({}) },
  language: { type: languageSettingsSchema, default: () => ({}) },
  preferences: { type: preferencesSchema, default: () => ({}) },
}, { timestamps: true });

settingsSchema.index({ farmerId: 1 }, { unique: true });

export default mongoose.model('Settings', settingsSchema);