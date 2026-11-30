import { request } from './api';

function buildParams(crop, cropAge, temperature, rainChance, windSpeed, humidity) {
  const params = new URLSearchParams();
  params.set('crop', crop);
  params.set('cropAge', String(cropAge));
  if (temperature !== undefined && temperature !== null) params.set('temperature', String(temperature));
  if (rainChance !== undefined && rainChance !== null) params.set('rainChance', String(rainChance));
  if (windSpeed !== undefined && windSpeed !== null) params.set('windSpeed', String(windSpeed));
  if (humidity !== undefined && humidity !== null) params.set('humidity', String(humidity));
  return params.toString();
}

// Get farming advice based on crop and weather (GET with query params)
export const getFarmingAdvice = async (crop, cropAge, temperature, rainChance, windSpeed, humidity) => {
  const response = await request(`/api/farming-advice/advice?${buildParams(crop, cropAge, temperature, rainChance, windSpeed, humidity)}`);
  return response.data || null;
};

// Get important weather alert for a crop (GET with query params)
export const getImportantAlert = async (crop, cropAge, temperature, rainChance, windSpeed, humidity) => {
  const response = await request(`/api/farming-advice/alert?${buildParams(crop, cropAge, temperature, rainChance, windSpeed, humidity)}`);
  return response.data || null;
};
