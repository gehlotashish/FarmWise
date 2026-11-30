// Mandi price service for FarmWise
// Fetches live mandi prices from data.gov.in (Ministry of Agriculture and Farmers Welfare / Agmarknet)
// Dataset: "Current Daily Price of Various Commodities from Various Markets (Mandi)"
// Endpoint: https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070
// Authentication: api-key query parameter (free, from data.gov.in account dashboard)

import { mandiCacheStore } from './redisCacheStore.js';

const MANDI_API_BASE_URL =
  process.env.MANDI_API_BASE_URL ||
  'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070';
const MANDI_REQUEST_TIMEOUT_MS = 15000;
const MANDI_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MANDI_DEFAULT_LIMIT = 100;
const MANDI_MAX_LIMIT = 1000;

const getMandiApiKey = () => {
  const key = (process.env.MANDI_API_KEY || '').trim();
  if (!key) {
    throw new Error('MANDI_API_KEY is not configured');
  }
  return key;
};

let mandiCacheInitialized = false;
export const initializeMandiCache = async () => {
  if (!mandiCacheInitialized) {
    await mandiCacheStore.connect();
    mandiCacheInitialized = true;
  }
};

const cacheKey = (params, page = 1, limit = MANDI_DEFAULT_LIMIT) => {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${encodeURIComponent(params[k])}`)
    .join('&');
  return `p${page}_l${limit}_${sorted}`;
};

const buildRequestUrl = (filters = {}, page = 1, limit = MANDI_DEFAULT_LIMIT) => {
  const apiKey = getMandiApiKey();
  const params = new URLSearchParams();
  params.set('api-key', apiKey);
  params.set('format', 'json');
  params.set('limit', String(Math.min(Math.max(1, limit), MANDI_MAX_LIMIT)));
  params.set('offset', String((Math.max(1, page) - 1) * Math.min(Math.max(1, limit), MANDI_MAX_LIMIT)));

  if (filters.state) params.set('filters[state]', filters.state);
  if (filters.district) params.set('filters[district]', filters.district);
  if (filters.market) params.set('filters[market]', filters.market);
  if (filters.commodity) params.set('filters[commodity]', filters.commodity);

  return `${MANDI_API_BASE_URL}?${params.toString()}`;
};

const parseMandiPrice = (value) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const parseArrivalDate = (rawDate) => {
  if (!rawDate) return null;
  const text = String(rawDate).trim();
  // data.gov.in AGMARKNET commonly sends DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return parsed.toISOString();
    }
    return null;
  }
  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
};

const normalizeMandiRecord = (record) => {
  if (!record) return null;

  return {
    id: `${record.state || ''}|${record.district || ''}|${record.market || ''}|${record.commodity || ''}`,
    state: record.state || null,
    district: record.district || null,
    market: record.market || null,
    crop: record.commodity || null,
    variety: record.variety || null,
    grade: record.grade || null,
    minPrice: parseMandiPrice(record.min_price),
    maxPrice: parseMandiPrice(record.max_price),
    modalPrice: parseMandiPrice(record.modal_price),
    arrivalDate: parseArrivalDate(record.arrival_date),
  };
};

export { parseMandiPrice, parseArrivalDate, normalizeMandiRecord };

export const fetchMandiPrices = async (filters = {}, page = 1, limit = MANDI_DEFAULT_LIMIT) => {
  await initializeMandiCache();
  const key = cacheKey(filters, page, limit);

  const cached = await mandiCacheStore.get(key);
  if (cached) {
    return cached;
  }

  const url = buildRequestUrl(filters, page, limit);

  let response;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), MANDI_REQUEST_TIMEOUT_MS);

    response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    clearTimeout(timeoutId);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Mandi price request timed out');
    }
    throw new Error(`Mandi price request failed: ${error.message}`);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('Mandi API authentication failed');
    }
    if (response.status === 429) {
      throw new Error('Mandi API rate limit exceeded');
    }
    throw new Error(`Mandi API error (${response.status})`);
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error('Failed to parse mandi API response');
  }

  if (!data || data.status !== 'ok') {
    throw new Error('Invalid mandi API response');
  }

  const records = Array.isArray(data.records) ? data.records : [];
  const normalized = records.map(normalizeMandiRecord).filter(Boolean);

  const parsedTotal = Number(data.total);
  const result = {
    records: normalized,
    total: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : normalized.length,
    count: normalized.length,
    updatedDate: data.updated_date || null,
    source: 'data.gov.in (Ministry of Agriculture and Farmers Welfare)',
  };

  await mandiCacheStore.set(key, result, MANDI_CACHE_TTL_MS);
  return result;
};

export const clearMandiCache = async () => {
  await mandiCacheStore.clear();
};

export const getCacheStatus = async () => ({
  size: mandiCacheStore._getFallbackStore?.().size || 0,
  keys: Array.from(mandiCacheStore._getFallbackStore?.().keys() || []),
});
