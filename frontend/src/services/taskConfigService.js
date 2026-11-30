import { request } from './api';

// Get all task configs (returns object keyed by crop name)
export const getAllTaskConfigs = async () => {
  const response = await request('/api/task-config/');
  return response.data || {};
};

// Get task config for a specific crop
export const getTaskConfigByCrop = async (cropName) => {
  const response = await request(`/api/task-config/${encodeURIComponent(cropName)}`);
  return response.data || null;
};

// Get default task config if crop not found
export const getDefaultTaskConfig = async () => {
  return {
    cropName: 'गेहूँ',
    tasks: {
      inspection: [
        { id: "wheat-check-soil-moisture", title: "मिट्टी में नमी की जाँच करें", type: "inspection", startDay: 0, endDay: 2 }
      ],
      water: [
        { id: "wheat-water-early", title: "हल्की सिंचाई करें", type: "water", startDay: 5, endDay: 15 }
      ],
      fertilizer: [
        { id: "wheat-fertilizer-tillering", title: "नाइट्रोजन खाद दें", type: "fertilizer", startDay: 20, endDay: 30 }
      ],
      weed: [
        { id: "wheat-weed-control", title: "खरपतवार नियंत्रण", type: "weed", startDay: 25, endDay: 35 }
      ],
      pest: [
        { id: "wheat-pest-check", title: "कीट एवं रोग जाँच", type: "pest", startDay: 70, endDay: 80 }
      ]
    }
  };
};
