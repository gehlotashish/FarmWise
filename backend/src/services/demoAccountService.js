export const DEMO_FARMER_EMAIL = 'demo@farmwise.in';

const daysAgoDate = (daysAgo) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
};

const DEMO_PROFILE_DEFAULTS = {
  name: 'राजेश पाटीदार (Demo)',
  email: DEMO_FARMER_EMAIL,
  emailVerified: true,
  state: 'Madhya Pradesh',
  district: 'Indore',
  village: 'सांवेर',
  location: 'Indore, Madhya Pradesh',
  crops: ['गेहूँ', 'प्याज', 'चना'],
  landArea: 6.5,
  landUnit: 'acre',
  numberOfFields: 2,
  hasCurrentCrop: true,
  currentCrop: 'गेहूँ',
  currentCropVariety: 'लोकवन (HI-1544)',
  onboardingStep: 9,
  profileCompleted: true,
};

/**
 * Ensure the shared recruiter/visitor demo farmer exists with realistic
 * fields, active crops, and default settings so the dashboard is immediately
 * populated on 1-click demo login.
 */
export async function ensureDemoFarmerData({
  farmerModel,
  fieldModel,
  cropModel,
  settingsModel,
} = {}) {
  if (!farmerModel) {
    throw new Error('farmerModel is required to initialize demo account');
  }

  let farmer = await farmerModel.findOne({ email: DEMO_FARMER_EMAIL });
  if (!farmer) {
    farmer = await farmerModel.create({ ...DEMO_PROFILE_DEFAULTS });
  } else {
    let dirty = false;
    for (const [key, value] of Object.entries(DEMO_PROFILE_DEFAULTS)) {
      if (farmer[key] === undefined || farmer[key] === null || farmer[key] === '' || (key === 'profileCompleted' && !farmer[key])) {
        farmer[key] = value;
        dirty = true;
      }
    }
    if (dirty && typeof farmer.save === 'function') {
      await farmer.save();
    }
  }

  let fields = [];
  if (fieldModel && typeof fieldModel.find === 'function') {
    fields = await fieldModel.find({ farmerId: farmer._id });
    if ((!Array.isArray(fields) || fields.length === 0) && typeof fieldModel.create === 'function') {
      fields = await Promise.all([
        fieldModel.create({
          farmerId: farmer._id,
          name: 'पूर्वी उपजाऊ खेत',
          area: 4.0,
          location: 'Indore, Madhya Pradesh',
          soilType: 'काली दोमट मिट्टी',
          irrigationSource: 'नहर + बोरवेल',
        }),
        fieldModel.create({
          farmerId: farmer._id,
          name: 'पश्चिमी बाग़ान खेत',
          area: 2.5,
          location: 'Indore, Madhya Pradesh',
          soilType: 'दोमट मिट्टी',
          irrigationSource: 'ड्रिप सिंचाई',
        }),
      ]);
    }
  }

  if (cropModel && typeof cropModel.find === 'function' && Array.isArray(fields) && fields.length > 0) {
    const existingCrops = await cropModel.find({ farmerId: farmer._id });
    if ((!Array.isArray(existingCrops) || existingCrops.length === 0) && typeof cropModel.create === 'function') {
      const primaryFieldId = fields[0]._id;
      const secondaryFieldId = fields[1]?._id || primaryFieldId;
      await Promise.all([
        cropModel.create({
          farmerId: farmer._id,
          fieldId: primaryFieldId,
          crop: 'गेहूँ',
          area: 2.5,
          sowingDate: daysAgoDate(45),
          status: 'active',
        }),
        cropModel.create({
          farmerId: farmer._id,
          fieldId: secondaryFieldId,
          crop: 'प्याज',
          area: 2.0,
          sowingDate: daysAgoDate(32),
          status: 'active',
        }),
        cropModel.create({
          farmerId: farmer._id,
          fieldId: primaryFieldId,
          crop: 'चना',
          area: 1.5,
          sowingDate: daysAgoDate(68),
          status: 'active',
        }),
      ]);
    }
  }

  if (settingsModel && typeof settingsModel.findOne === 'function' && typeof settingsModel.create === 'function') {
    const existingSettings = await settingsModel.findOne({ farmerId: farmer._id });
    if (!existingSettings) {
      await settingsModel.create({
        farmerId: farmer._id,
        language: { language: 'hindi' },
        preferences: { areaUnit: 'acre', currency: 'INR', dateFormat: 'DD-MM-YYYY' },
      });
    }
  }

  return farmer;
}
