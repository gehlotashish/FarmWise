import { request } from './api';

const MASTER_CACHE_TTL_MS = 5 * 60 * 1000;
const masterCache = new Map();

async function getCachedMaster(key, fetcher) {
  const entry = masterCache.get(key);
  if (entry && Date.now() - entry.ts < MASTER_CACHE_TTL_MS) {
    return entry.value;
  }
  const value = await fetcher();
  masterCache.set(key, { value, ts: Date.now() });
  return value;
}

// Get all master data (states, crops, seasons, icons)
export const getMasterData = () =>
  getCachedMaster('all', async () => {
    const response = await request('/api/master/');
    return response.data || {};
  });

// Get states
export const getStates = () =>
  getCachedMaster('states', async () => {
    const response = await request('/api/master/states');
    return response.data || [];
  });

// Get districts (optionally filtered by state)
export const getDistricts = (state) => {
  const query = state ? `?state=${encodeURIComponent(state)}` : '';
  return getCachedMaster(`districts:${state || 'all'}`, async () => {
    const response = await request(`/api/master/districts${query}`);
    return response.data || [];
  });
};

// Get crops
export const getCropsMaster = () =>
  getCachedMaster('crops', async () => {
    const response = await request('/api/master/crops');
    return response.data || [];
  });

// Get crop seasons
export const getCropSeasons = () =>
  getCachedMaster('crop-seasons', async () => {
    const response = await request('/api/master/crop-seasons');
    return response.data || [];
  });

// Get crop icons
export const getCropIcons = () =>
  getCachedMaster('crop-icons', async () => {
    const response = await request('/api/master/crop-icons');
    return response.data || {};
  });
