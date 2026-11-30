import Farmer from '../models/Farmer.js';
import Field from '../models/Field.js';
import Crop from '../models/Crop.js';
import Settings from '../models/Settings.js';
import mongoose from 'mongoose';

const profileFields = [
  'name',
  'mobile',
  'state',
  'district',
  'village',
  'location',
  'crops',
  'landArea',
  'landUnit',
  'numberOfFields',
  'hasCurrentCrop',
  'currentCrop',
  'currentCropVariety',
  'onboardingStep',
];

const buildProfileUpdate = (body) => Object.fromEntries(
  profileFields.filter((field) => body[field] !== undefined).map((field) => [field, body[field]]),
);

const completion = (profile) => Boolean(
  profile.name && profile.state && profile.district && profile.village
  && profile.landArea !== undefined && profile.numberOfFields !== undefined,
);

const syncAreaUnitPreference = async (farmerId, landUnit) => {
  if (!landUnit || !['acre', 'bigha', 'hectare'].includes(landUnit)) return;
  try {
    await Settings.findOneAndUpdate(
      { farmerId },
      { $set: { 'preferences.areaUnit': landUnit } },
      { upsert: true }
    );
  } catch {
    // Non-critical preference sync
  }
};

const applyProfileUpdate = async (req, res, statusCode = 200) => {
  const farmer = await Farmer.findById(req.user.id);
  if (!farmer) return res.status(404).json({ success: false, message: 'Farmer account not found' });

  const update = buildProfileUpdate(req.body || {});
  const merged = { ...farmer.toObject(), ...update };
  const coreCompleted = completion(merged);

  const explicitIncomplete =
    req.body?.profileCompleted === false ||
    (req.body?.onboardingStep !== undefined && Number(req.body.onboardingStep) < 9);

  if (req.body?.profileCompleted === true) {
    if (!coreCompleted) {
      return res.status(400).json({
        success: false,
        message: 'Required personal, location, and farm land details must be saved before completing onboarding',
      });
    }
    if (mongoose.connection.readyState === 1) {
      const fieldCount = await Field.countDocuments({ farmerId: req.user.id });
      if (fieldCount === 0) {
        return res.status(400).json({
          success: false,
          message: 'At least one farm field is required to complete onboarding',
        });
      }
      if (merged.hasCurrentCrop === true) {
        const cropCount = await Crop.countDocuments({ farmerId: req.user.id });
        if (cropCount === 0) {
          return res.status(400).json({
            success: false,
            message: 'Please save your current crop details before completing onboarding',
          });
        }
      }
    }
    update.profileCompleted = true;
    update.onboardingStep = 9;
  } else if (explicitIncomplete) {
    // Do not accidentally erase completed status if farmer already completed onboarding
    update.profileCompleted = farmer.profileCompleted ? true : false;
  } else {
    update.profileCompleted = coreCompleted;
    if (coreCompleted && update.onboardingStep === undefined) {
      update.onboardingStep = 9;
    }
  }

  const updated = await Farmer.findOneAndUpdate(
    { _id: req.user.id },
    { $set: update },
    { returnDocument: 'after', runValidators: true }
  );

  if (update.landUnit) {
    await syncAreaUnitPreference(req.user.id, update.landUnit);
  }

  return res.status(statusCode).json({
    success: true,
    message: statusCode === 200 ? 'Farmer profile saved successfully' : undefined,
    data: updated,
  });
};

export const createFarmer = async (req, res) => {
  try {
    return await applyProfileUpdate(req, res, 200);
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getFarmerById = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id) || req.params.id !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  const farmer = await Farmer.findById(req.user.id);
  if (!farmer) return res.status(404).json({ success: false, message: 'Farmer profile not found' });
  return res.json({ success: true, data: farmer });
};

export const updateFarmer = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id) || req.params.id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    return await applyProfileUpdate(req, res, 200);
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
