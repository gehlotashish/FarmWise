import { request } from './api';

// Get crop recommendations based on criteria (GET with query params)
export const getCropRecommendations = async (currentCrop, location, soilType, area, irrigationAvailable) => {
  const params = new URLSearchParams();
  params.set('currentCrop', currentCrop);
  if (location) params.set('location', location);
  if (soilType) params.set('soilType', soilType);
  if (area !== undefined && area !== null) params.set('area', String(area));
  if (irrigationAvailable !== undefined && irrigationAvailable !== null) params.set('irrigationAvailable', String(irrigationAvailable));

  const response = await request(`/api/crop-recommendations?${params.toString()}`);
  return response.data || null;
};

// Get crop rotation info
export const getCropRotationInfo = async (cropName) => {
  const response = await request(`/api/crop-recommendations/rotation/${encodeURIComponent(cropName)}`);
  return response.data || null;
};

// Get soil suitability
export const getSoilSuitability = async (soilType) => {
  const response = await request(`/api/crop-recommendations/soil-suitability?soilType=${encodeURIComponent(soilType)}`);
  return response.data || null;
};
