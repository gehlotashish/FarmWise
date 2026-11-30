import { request } from './api';

// Normalize API stage format {name, startDay, endDay} -> {stage, minDay, maxDay}
function normalizeStages(stages) {
  return (stages || []).map((s) => ({
    stage: s.name || s.stage,
    minDay: s.minDay ?? s.startDay,
    maxDay: s.maxDay ?? s.endDay
  }));
}

// Get all crop configs (returns object keyed by crop name)
export const getAllCropConfigs = async () => {
  const response = await request('/api/crop-config/');
  const data = response.data || {};
  const normalized = {};
  for (const [key, config] of Object.entries(data)) {
    normalized[key] = {
      ...config,
      stages: normalizeStages(config.stages)
    };
  }
  return normalized;
};

// Get a single crop config by name
export const getCropConfigByName = async (cropName) => {
  const response = await request(`/api/crop-config/${encodeURIComponent(cropName)}`);
  const data = response.data || null;
  if (!data) return null;
  return {
    ...data,
    stages: normalizeStages(data.stages)
  };
};

// Get crop config for display (falls back to default if not found)
export const getCropConfigForDisplay = async (cropName) => {
  try {
    const config = await getCropConfigByName(cropName);
    if (config) return config;
  } catch {
    // 404 or other error, fall through to default
  }

  // Return default config if no config found
  return {
    crop: cropName,
    costPerAcre: 20000,
    yieldPerAcre: 10,
    pricePerQuintal: 3000,
    duration: { min: 90, max: 120, average: 105 },
    stages: [
      { minDay: 0, maxDay: 20, stage: "अंकुरण और प्रारंभिक विकास" },
      { minDay: 21, maxDay: 50, stage: "वृद्धि अवस्था" },
      { minDay: 51, maxDay: 80, stage: "फूल और फल बनना" },
      { minDay: 81, stage: "पकना / कटाई के लिए तैयार" }
    ]
  };
};
