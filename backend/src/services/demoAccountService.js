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

const DEMO_FIELD_TEMPLATES = [
  {
    name: 'पूर्वी उपजाऊ खेत',
    area: 4.0,
    location: 'Indore, Madhya Pradesh',
    soilType: 'काली दोमट मिट्टी',
    irrigationSource: 'नहर + बोरवेल',
  },
  {
    name: 'पश्चिमी बाग़ान खेत',
    area: 2.5,
    location: 'Indore, Madhya Pradesh',
    soilType: 'दोमट मिट्टी',
    irrigationSource: 'ड्रिप सिंचाई',
  },
];

const buildDemoCropTemplates = (primaryFieldId, secondaryFieldId) => [
  {
    fieldId: primaryFieldId,
    crop: 'गेहूँ',
    area: 2.5,
    sowingDate: daysAgoDate(45),
    status: 'active',
  },
  {
    fieldId: secondaryFieldId,
    crop: 'प्याज',
    area: 2.0,
    sowingDate: daysAgoDate(32),
    status: 'active',
  },
  {
    fieldId: primaryFieldId,
    crop: 'चना',
    area: 1.5,
    sowingDate: daysAgoDate(68),
    status: 'active',
  },
];

/**
 * Self-healing demo account initializer:
 * Restores any missing canonical demo fields/crops/profile defaults without
 * disrupting IDs of existing records that another concurrent recruiter may be viewing.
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
      if (
        farmer[key] === undefined
        || farmer[key] === null
        || farmer[key] === ''
        || (key === 'profileCompleted' && !farmer[key])
        || (Array.isArray(value) && (!Array.isArray(farmer[key]) || farmer[key].length === 0))
      ) {
        farmer[key] = Array.isArray(value) ? [...value] : value;
        dirty = true;
      }
    }
    if (dirty && typeof farmer.save === 'function') {
      await farmer.save();
    }
  }

  let fields = [];
  if (fieldModel && typeof fieldModel.find === 'function') {
    const existingFields = await fieldModel.find({ farmerId: farmer._id });
    fields = Array.isArray(existingFields) ? [...existingFields] : [];

    if (typeof fieldModel.create === 'function') {
      for (const template of DEMO_FIELD_TEMPLATES) {
        const exists = fields.some((f) => String(f.name || '').trim() === template.name);
        if (!exists) {
          const created = await fieldModel.create({ farmerId: farmer._id, ...template });
          fields.push(created);
        }
      }
    }
  }

  if (cropModel && typeof cropModel.find === 'function' && fields.length > 0) {
    const existingCrops = await cropModel.find({ farmerId: farmer._id });
    const cropsList = Array.isArray(existingCrops) ? [...existingCrops] : [];

    const primaryField = fields.find((f) => f.name === DEMO_FIELD_TEMPLATES[0].name) || fields[0];
    const secondaryField = fields.find((f) => f.name === DEMO_FIELD_TEMPLATES[1].name) || fields[1] || primaryField;

    if (typeof cropModel.create === 'function') {
      const templates = buildDemoCropTemplates(primaryField._id, secondaryField._id);
      for (const template of templates) {
        const existsActive = cropsList.some(
          (c) => String(c.crop || '').trim() === template.crop && c.status === 'active',
        );
        if (!existsActive) {
          const created = await cropModel.create({ farmerId: farmer._id, ...template });
          cropsList.push(created);
        }
      }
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

/**
 * Full pristine reset strictly for the shared demo account (demo@farmwise.in).
 */
export async function resetDemoFarmerData({
  farmerModel,
  fieldModel,
  cropModel,
  settingsModel,
  completedTaskModel,
} = {}) {
  if (!farmerModel) {
    throw new Error('farmerModel is required to reset demo account');
  }

  let farmer = await farmerModel.findOne({ email: DEMO_FARMER_EMAIL });
  if (!farmer) {
    farmer = await farmerModel.create({ ...DEMO_PROFILE_DEFAULTS });
  } else {
    Object.assign(farmer, {
      ...DEMO_PROFILE_DEFAULTS,
      crops: [...DEMO_PROFILE_DEFAULTS.crops],
    });
    if (typeof farmer.save === 'function') {
      await farmer.save();
    }
  }

  if (completedTaskModel && typeof completedTaskModel.deleteMany === 'function') {
    await completedTaskModel.deleteMany({ farmerId: farmer._id });
  }
  if (cropModel && typeof cropModel.deleteMany === 'function') {
    await cropModel.deleteMany({ farmerId: farmer._id });
  }
  if (fieldModel && typeof fieldModel.deleteMany === 'function') {
    await fieldModel.deleteMany({ farmerId: farmer._id });
  }
  if (settingsModel && typeof settingsModel.deleteMany === 'function') {
    await settingsModel.deleteMany({ farmerId: farmer._id });
  }

  return ensureDemoFarmerData({ farmerModel, fieldModel, cropModel, settingsModel });
}
