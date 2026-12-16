// Mandi price service for FarmWise
// Supports:
//   1. data.gov.in (Ministry of Agriculture and Farmers Welfare / Agmarknet)
//   2. Optional CEDA Ashoka Agmarknet API (when CEDA_API_KEY is configured)
//   3. MongoDB persistent snapshot cache (MandiSnapshot) + stale-while-revalidate fallback
//      so Vercel serverless never stalls past 10s or throws 502 on upstream hiccups.

import mongoose from 'mongoose';
import MandiSnapshot from '../models/MandiSnapshot.js';
import { mandiCacheStore } from './redisCacheStore.js';

const MANDI_API_BASE_URL =
  process.env.MANDI_API_BASE_URL ||
  'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070';
const CEDA_API_BASE_URL = (process.env.CEDA_API_BASE_URL || 'https://api.ceda.ashoka.edu.in/v1').replace(/\/+$/, '');
const MANDI_REQUEST_TIMEOUT_MS = Number(process.env.MANDI_TIMEOUT_MS) || 6500;
const DATAGOV_FAILOVER_TIMEOUT_MS = Number(process.env.DATAGOV_FAILOVER_TIMEOUT_MS) || 3000;
const CEDA_LOOKBACK_DAYS = Number(process.env.CEDA_LOOKBACK_DAYS) || 730;
const MANDI_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes fresh TTL
const MANDI_STALE_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes short cache for stale fallback in memory/Redis
const MANDI_STALE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days max stale fallback in MongoDB
const MANDI_DEFAULT_LIMIT = 100;
const MANDI_MAX_LIMIT = 1000;

export const DEFAULT_INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export const DEFAULT_MANDI_COMMODITIES = [
  'Arhar (Tur/Red Gram)(Whole)',
  'Bajra(Pearl Millet/Cumbu)',
  'Bengal Gram(Gram)(Whole)',
  'Black Gram (Urd Beans)(Whole)',
  'Chili Red',
  'Coriander(Leaves)',
  'Corriander seed',
  'Cotton',
  'Garlic',
  'Ginger(Green)',
  'Green Chilli',
  'Groundnut',
  'Jowar(Sorghum)',
  'Lentil (Masur)(Whole)',
  'Maize',
  'Methi Seeds',
  'Moong(Green Gram)(Whole)',
  'Mustard',
  'Onion',
  'Paddy(Dhan)(Common)',
  'Peas Wet',
  'Potato',
  'Soyabean',
  'Tomato',
  'Wheat',
];

let mandiFetchOverride = null;
export const setMandiFetchForTests = (fetchFn) => {
  mandiFetchOverride = fetchFn || null;
};

const inFlightRequests = new Map();
const CEDA_CATALOG_CACHE_KEY = '__ceda_catalog__';
const CEDA_CATALOG_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let dataGovCooldownUntil = 0;
let cedaCooldownUntil = 0;
let cedaReferenceCache = {
  commodities: null,
  geographies: null,
  fetchedAt: 0,
  markets: new Map(),
};

export const resetMandiInternalStateForTests = () => {
  inFlightRequests.clear();
  dataGovCooldownUntil = 0;
  cedaCooldownUntil = 0;
  cedaReferenceCache = {
    commodities: null,
    geographies: null,
    fetchedAt: 0,
    markets: new Map(),
  };
};

const getFetchImpl = () => mandiFetchOverride || globalThis.fetch;

const getMandiApiKey = () => (process.env.MANDI_API_KEY || '').trim();
const getCedaApiKey = () => (process.env.CEDA_API_KEY || '').trim();

let mandiCacheInitialized = false;
export const initializeMandiCache = async () => {
  if (!mandiCacheInitialized) {
    await mandiCacheStore.connect();
    mandiCacheInitialized = true;
  }
};

const normalizeFilters = (filters = {}) => {
  const clean = {};
  if (typeof filters.state === 'string' && filters.state.trim()) clean.state = filters.state.trim();
  if (typeof filters.district === 'string' && filters.district.trim()) clean.district = filters.district.trim();
  if (typeof filters.market === 'string' && filters.market.trim()) clean.market = filters.market.trim();
  if (typeof filters.commodity === 'string' && filters.commodity.trim()) clean.commodity = filters.commodity.trim();
  return clean;
};

const cacheKey = (params = {}, page = 1, limit = MANDI_DEFAULT_LIMIT) => {
  const clean = normalizeFilters(params);
  const sorted = Object.keys(clean)
    .sort()
    .map((k) => `${k}=${encodeURIComponent(clean[k])}`)
    .join('&');
  return `p${page}_l${limit}_${sorted}`;
};

const buildDataGovRequestUrl = (filters = {}, page = 1, limit = MANDI_DEFAULT_LIMIT) => {
  const apiKey = getMandiApiKey();
  if (!apiKey) {
    throw new Error('MANDI_API_KEY is not configured');
  }
  const params = new URLSearchParams();
  params.set('api-key', apiKey);
  params.set('format', 'json');
  const clampedLimit = Math.min(Math.max(1, limit), MANDI_MAX_LIMIT);
  params.set('limit', String(clampedLimit));
  params.set('offset', String((Math.max(1, page) - 1) * clampedLimit));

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

const fetchJsonWithTimeout = async (url, options = {}, timeoutMs = MANDI_REQUEST_TIMEOUT_MS) => {
  const fetchImpl = getFetchImpl();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('Mandi price request timed out');
    }
    throw new Error(`Mandi price request failed: ${error?.message || 'network error'}`);
  } finally {
    clearTimeout(timeoutId);
  }
};

const fetchFromDataGovIn = async (filters = {}, page = 1, limit = MANDI_DEFAULT_LIMIT, timeoutMs = MANDI_REQUEST_TIMEOUT_MS) => {
  const url = buildDataGovRequestUrl(filters, page, limit);
  const response = await fetchJsonWithTimeout(
    url,
    {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; FarmWise/1.0)',
      },
    },
    timeoutMs
  );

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
  } catch {
    throw new Error('Failed to parse mandi API response');
  }

  if (!data || data.status !== 'ok') {
    throw new Error('Invalid mandi API response');
  }

  const records = Array.isArray(data.records) ? data.records : [];
  const normalized = records.map(normalizeMandiRecord).filter(Boolean);
  const parsedTotal = Number(data.total);

  return {
    records: normalized,
    total: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : normalized.length,
    count: normalized.length,
    updatedDate: data.updated_date || new Date().toISOString(),
    source: 'data.gov.in (Ministry of Agriculture and Farmers Welfare)',
  };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const callCedaApi = async (path, { method = 'GET', body = null, timeoutMs = MANDI_REQUEST_TIMEOUT_MS, retriesOn429 = timeoutMs > 10000 ? 1 : 0 } = {}) => {
  const apiKey = getCedaApiKey();
  if (!apiKey) {
    throw new Error('CEDA_API_KEY is not configured');
  }

  for (let attempt = 0; attempt <= retriesOn429; attempt += 1) {
    const response = await fetchJsonWithTimeout(
      `${CEDA_API_BASE_URL}${path}`,
      {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
      timeoutMs
    );

    if (response.status === 429 && attempt < retriesOn429) {
      const retryAfterSec = Number(response.headers?.get?.('retry-after'));
      const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(retryAfterSec * 1000, 1800)
        : 1100;
      await sleep(delayMs);
      continue;
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('Mandi API authentication failed');
      }
      if (response.status === 429) {
        throw new Error('Mandi API rate limit exceeded');
      }
      throw new Error(`CEDA Mandi API error (${response.status})`);
    }

    const payload = await response.json();
    const output = payload?.output;
    if (!output || output.type !== 'success' || !Array.isArray(output.data)) {
      throw new Error(output?.message || 'Invalid CEDA mandi API response');
    }
    return output.data;
  }

  throw new Error('Mandi API rate limit exceeded');
};

const matchCedaEntity = (items, query, keyFn) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const exact = items.find((item) => String(keyFn(item) || '').toLowerCase() === q);
  if (exact) return exact;
  return items.find((item) => String(keyFn(item) || '').toLowerCase().includes(q)) || null;
};

const loadCedaReferenceCatalog = async (timeoutMs) => {
  const memFresh =
    cedaReferenceCache.commodities &&
    cedaReferenceCache.geographies &&
    Date.now() - cedaReferenceCache.fetchedAt < CEDA_CATALOG_TTL_MS;
  if (memFresh) return;

  if (isMongoReady()) {
    try {
      const doc = await MandiSnapshot.findOne({ cacheKey: CEDA_CATALOG_CACHE_KEY }).lean();
      if (doc && Array.isArray(doc.records) && doc.records.length > 0 && Date.now() - new Date(doc.fetchedAt).getTime() < CEDA_CATALOG_TTL_MS) {
        const meta = doc.records[0];
        if (Array.isArray(meta?.commodities) && Array.isArray(meta?.geographies)) {
          cedaReferenceCache.commodities = meta.commodities;
          cedaReferenceCache.geographies = meta.geographies;
          cedaReferenceCache.fetchedAt = new Date(doc.fetchedAt).getTime();
          return;
        }
      }
    } catch {
      // Ignore catalog read failure and fetch live
    }
  }

  // Fetch sequentially with a short pause to stay under CEDA's per-second rate limit
  const commodities = cedaReferenceCache.commodities || await callCedaApi('/agmarknet/commodities', { timeoutMs });
  cedaReferenceCache.commodities = commodities;
  await sleep(250);
  const geographies = cedaReferenceCache.geographies || await callCedaApi('/agmarknet/geographies', { timeoutMs });

  cedaReferenceCache.geographies = geographies;
  cedaReferenceCache.fetchedAt = Date.now();

  if (isMongoReady()) {
    await MandiSnapshot.findOneAndUpdate(
      { cacheKey: CEDA_CATALOG_CACHE_KEY },
      {
        $set: {
          cacheKey: CEDA_CATALOG_CACHE_KEY,
          filters: { state: '__meta__', district: '', market: '', commodity: '' },
          records: [{ id: CEDA_CATALOG_CACHE_KEY, commodities, geographies }],
          total: 0,
          count: 0,
          fetchedAt: new Date(),
        },
      },
      { upsert: true }
    ).catch(() => {});
  }
};

const fetchFromCeda = async (filters = {}, timeoutMs = MANDI_REQUEST_TIMEOUT_MS) => {
  const apiKey = getCedaApiKey();
  if (!apiKey) {
    throw new Error('CEDA_API_KEY is not configured');
  }

  await loadCedaReferenceCatalog(timeoutMs);

  const targetStateName = filters.state || 'Madhya Pradesh';
  const stateMatch = matchCedaEntity(cedaReferenceCache.geographies, targetStateName, (g) => g.census_state_name);
  if (!stateMatch) {
    throw new Error(`CEDA state not found: ${targetStateName}`);
  }

  // Query 1 staple commodity at a time (trying Wheat only if Soyabean is empty) to avoid CEDA 429 burst limits
  const targetCommodities = filters.commodity
    ? [matchCedaEntity(cedaReferenceCache.commodities, filters.commodity, (c) => c.commodity_name)].filter(Boolean)
    : ['Soyabean', 'Wheat']
        .map((name) => matchCedaEntity(cedaReferenceCache.commodities, name, (c) => c.commodity_name))
        .filter(Boolean);

  if (targetCommodities.length === 0) {
    throw new Error('CEDA commodity not found');
  }

  let districtId = null;
  if (filters.district) {
    const inState = cedaReferenceCache.geographies.filter((g) => g.census_state_id === stateMatch.census_state_id);
    const distMatch = matchCedaEntity(inState, filters.district, (g) => g.census_district_name);
    if (distMatch) districtId = distMatch.census_district_id;
  }

  const toDate = new Date();
  const fromDate = new Date(toDate.getTime() - CEDA_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const toStr = toDate.toISOString().slice(0, 10);
  const fromStr = fromDate.toISOString().slice(0, 10);

  const distNames = new Map(
    cedaReferenceCache.geographies.map((g) => [g.census_district_id, g.census_district_name])
  );

  const perCallTimeoutMs = Math.min(timeoutMs, 4500);
  const cedaRetries = timeoutMs > 10000 ? 1 : 0;
  const allRecords = [];

  for (let idx = 0; idx < targetCommodities.length; idx += 1) {
    const commodityObj = targetCommodities[idx];
    if (idx > 0) await sleep(250);

    const rows = await callCedaApi('/agmarknet/prices', {
      method: 'POST',
      body: {
        commodity_id: commodityObj.commodity_id,
        state_id: stateMatch.census_state_id,
        ...(districtId ? { district_id: [districtId] } : {}),
        from_date: fromStr,
        to_date: toStr,
      },
      timeoutMs: perCallTimeoutMs,
      retriesOn429: cedaRetries,
    });

    if (!rows.length) continue;

    // Keep only the latest reported date so results mirror daily mandi rates
    const latestDate = rows.reduce((max, r) => (r.date && r.date > max ? r.date : max), '');
    const latestRows = rows.filter((r) => !latestDate || r.date === latestDate);

    // Resolve market names only when a specific district is requested (1 call max) to avoid 429 bursts
    const marketMap = new Map();
    if (districtId) {
      const mKey = `${commodityObj.commodity_id}:${stateMatch.census_state_id}:${districtId}`;
      let markets = cedaReferenceCache.markets.get(mKey);
      if (!markets) {
        await sleep(200);
        markets = await callCedaApi('/agmarknet/markets', {
          method: 'POST',
          body: {
            commodity_id: commodityObj.commodity_id,
            state_id: stateMatch.census_state_id,
            district_id: districtId,
            indicator: 'price',
          },
          timeoutMs: Math.min(timeoutMs, 2500),
          retriesOn429: 0,
        }).catch(() => []);
        cedaReferenceCache.markets.set(mKey, markets);
      }
      for (const m of markets) {
        marketMap.set(m.market_id, m.market_name);
      }
    }

    for (const row of latestRows) {
      const districtName = distNames.get(row.census_district_id) || filters.district || null;
      const marketName = marketMap.get(row.market_id) || districtName || stateMatch.census_state_name;
      if (filters.market && !String(marketName).toLowerCase().includes(filters.market.toLowerCase())) {
        continue;
      }
      allRecords.push({
        id: `${stateMatch.census_state_name}|${districtName || ''}|${marketName}|${commodityObj.commodity_name}`,
        state: stateMatch.census_state_name,
        district: districtName,
        market: marketName,
        crop: commodityObj.commodity_name,
        variety: null,
        grade: null,
        minPrice: parseMandiPrice(row.min_price),
        maxPrice: parseMandiPrice(row.max_price),
        modalPrice: parseMandiPrice(row.modal_price),
        arrivalDate: parseArrivalDate(row.date ? String(row.date).slice(0, 10) : null),
      });
    }

    // Stop once we have records for unfiltered/state queries to preserve rate-limit headroom
    if (!filters.commodity && allRecords.length > 0) {
      break;
    }
  }

  return {
    records: allRecords,
    total: allRecords.length,
    count: allRecords.length,
    updatedDate: allRecords[0]?.arrivalDate || new Date().toISOString(),
    source: 'CEDA Ashoka (Agmarknet)',
  };
};

const isMongoReady = () => mongoose.connection.readyState === 1;

const matchesRecordFilters = (record, filters = {}) => {
  if (!record) return false;
  if (filters.state && String(record.state || '').toLowerCase() !== filters.state.toLowerCase()) return false;
  if (filters.district && String(record.district || '').toLowerCase() !== filters.district.toLowerCase()) return false;
  if (filters.market && !String(record.market || '').toLowerCase().includes(filters.market.toLowerCase())) return false;
  if (filters.commodity && String(record.crop || '').toLowerCase() !== filters.commodity.toLowerCase()) return false;
  return true;
};

const readMongoSnapshot = async (key, maxAgeMs) => {
  if (!isMongoReady()) return null;
  try {
    const doc = await MandiSnapshot.findOne({ cacheKey: key }).lean();
    if (!doc || !Array.isArray(doc.records) || doc.records.length === 0) return null;
    const ageMs = Date.now() - new Date(doc.fetchedAt).getTime();
    if (ageMs > maxAgeMs) return null;
    return {
      records: doc.records,
      total: doc.total || doc.records.length,
      count: doc.count || doc.records.length,
      updatedDate: doc.updatedDate || new Date(doc.fetchedAt).toISOString(),
      source: doc.source || 'data.gov.in (Cached)',
      fetchedAt: doc.fetchedAt,
      ageMs,
    };
  } catch {
    return null;
  }
};

const findBroaderMongoFallback = async (filters = {}, page = 1, limit = MANDI_DEFAULT_LIMIT) => {
  if (!isMongoReady()) return null;
  try {
    const cutoff = new Date(Date.now() - MANDI_STALE_MAX_AGE_MS);
    const candidateKeys = [];
    if (filters.state && filters.district) {
      candidateKeys.push(cacheKey({ state: filters.state, district: filters.district }, 1, limit));
      candidateKeys.push(cacheKey({ state: filters.state, district: filters.district }, 1, MANDI_MAX_LIMIT));
    }
    if (filters.state) {
      candidateKeys.push(cacheKey({ state: filters.state }, 1, limit));
      candidateKeys.push(cacheKey({ state: filters.state }, 1, MANDI_MAX_LIMIT));
    }
    candidateKeys.push(cacheKey({}, 1, limit));
    candidateKeys.push(cacheKey({}, 1, MANDI_MAX_LIMIT));

    const docs = await MandiSnapshot.find({
      cacheKey: { $not: /^__ceda_/ },
      fetchedAt: { $gte: cutoff },
      count: { $gt: 0 },
    })
      .sort({ fetchedAt: -1 })
      .limit(12)
      .lean();

    // Prefer exact/specific candidate snapshots first, then scan recent snapshots for matching rows
    const prioritized = [
      ...docs.filter((d) => candidateKeys.includes(d.cacheKey)),
      ...docs.filter((d) => !candidateKeys.includes(d.cacheKey)),
    ];

    for (const doc of prioritized) {
      const matched = (doc.records || []).filter((r) => matchesRecordFilters(r, filters));
      if (matched.length > 0) {
        const start = (Math.max(1, page) - 1) * limit;
        const sliced = matched.slice(start, start + limit);
        return {
          records: sliced,
          total: matched.length,
          count: sliced.length,
          updatedDate: doc.updatedDate || new Date(doc.fetchedAt).toISOString(),
          source: doc.source || 'data.gov.in (Cached)',
          stale: true,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
};

export const saveMongoSnapshot = async (key, filters, result) => {
  if (!isMongoReady() || !result || !Array.isArray(result.records) || result.records.length === 0) {
    return;
  }
  try {
    const clean = normalizeFilters(filters);
    await MandiSnapshot.findOneAndUpdate(
      { cacheKey: key },
      {
        $set: {
          cacheKey: key,
          filters: {
            state: clean.state || '',
            district: clean.district || '',
            market: clean.market || '',
            commodity: clean.commodity || '',
          },
          records: result.records,
          total: result.total ?? result.records.length,
          count: result.count ?? result.records.length,
          updatedDate: result.updatedDate || new Date().toISOString(),
          source: result.source || 'data.gov.in (Ministry of Agriculture and Farmers Welfare)',
          fetchedAt: new Date(),
        },
      },
      { upsert: true }
    );
  } catch (err) {
    console.warn('[Mandi] Failed to persist MongoDB snapshot:', err?.message);
  }
};

const resolveProviderChain = () => {
  const preferred = String(process.env.MANDI_PROVIDER || 'auto').trim().toLowerCase();
  const hasDataGov = Boolean(getMandiApiKey());
  const hasCeda = Boolean(getCedaApiKey());

  if (preferred === 'ceda') {
    return hasCeda ? ['ceda'] : [];
  }
  if (preferred === 'datagovin') {
    return hasDataGov ? ['datagovin'] : [];
  }

  const chain = [];
  if (hasDataGov) chain.push('datagovin');
  if (hasCeda) chain.push('ceda');
  return chain;
};

const fetchLiveFromProviders = async (filters = {}, page = 1, limit = MANDI_DEFAULT_LIMIT, timeoutMs = MANDI_REQUEST_TIMEOUT_MS) => {
  const chain = resolveProviderChain();
  if (chain.length === 0) {
    throw new Error('MANDI_API_KEY is not configured');
  }

  let lastError = null;
  for (let i = 0; i < chain.length; i += 1) {
    const provider = chain[i];
    const hasBackupProvider = i < chain.length - 1;
    if (provider === 'datagovin' && hasBackupProvider && Date.now() < dataGovCooldownUntil) {
      continue;
    }
    if (provider === 'ceda' && Date.now() < cedaCooldownUntil) {
      lastError = new Error('Mandi API rate limit exceeded');
      continue;
    }
    const providerTimeout = provider === 'datagovin' && hasBackupProvider
      ? Math.min(timeoutMs, DATAGOV_FAILOVER_TIMEOUT_MS)
      : timeoutMs;
    try {
      const result = provider === 'ceda'
        ? await fetchFromCeda(filters, providerTimeout)
        : await fetchFromDataGovIn(filters, page, limit, providerTimeout);
      if (result.records.length === 0 && hasBackupProvider) {
        console.warn(`[Mandi] Provider ${provider} returned 0 records; trying next provider`);
        continue;
      }
      return result;
    } catch (err) {
      lastError = err;
      const isRateLimit = String(err?.message || '').toLowerCase().includes('rate limit');
      if (provider === 'datagovin' && hasBackupProvider && isRateLimit) {
        dataGovCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
      if (provider === 'ceda' && isRateLimit) {
        cedaCooldownUntil = Date.now() + 60 * 1000;
      }
      console.warn(`[Mandi] Provider ${provider} failed: ${err?.message}`);
    }
  }
  throw lastError;
};

export const fetchMandiPrices = async (
  filters = {},
  page = 1,
  limit = MANDI_DEFAULT_LIMIT,
  { forceRefresh = false, timeoutMs = MANDI_REQUEST_TIMEOUT_MS } = {}
) => {
  await initializeMandiCache();
  const cleanFilters = normalizeFilters(filters);
  const key = cacheKey(cleanFilters, page, limit);

  if (!forceRefresh) {
    const cached = await mandiCacheStore.get(key);
    if (cached) {
      return cached;
    }

    const freshMongo = await readMongoSnapshot(key, MANDI_CACHE_TTL_MS);
    if (freshMongo) {
      const payload = {
        records: freshMongo.records,
        total: freshMongo.total,
        count: freshMongo.count,
        updatedDate: freshMongo.updatedDate,
        source: freshMongo.source,
        stale: false,
      };
      await mandiCacheStore.set(key, payload, MANDI_CACHE_TTL_MS);
      return payload;
    }
  }

  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const fetchPromise = (async () => {
    try {
      const liveResult = await fetchLiveFromProviders(cleanFilters, page, limit, timeoutMs);
      const finalResult = { ...liveResult, stale: false };

      if (finalResult.records.length > 0) {
        await mandiCacheStore.set(key, finalResult, MANDI_CACHE_TTL_MS);
        await saveMongoSnapshot(key, cleanFilters, finalResult);
      } else {
        // If upstream temporarily returned 0 records for an unfiltered/state query, prefer stale snapshot over blank screen
        const fallbackOnEmpty = await readMongoSnapshot(key, MANDI_STALE_MAX_AGE_MS);
        if (fallbackOnEmpty && fallbackOnEmpty.records.length > 0) {
          return {
            records: fallbackOnEmpty.records,
            total: fallbackOnEmpty.total,
            count: fallbackOnEmpty.count,
            updatedDate: fallbackOnEmpty.updatedDate,
            source: fallbackOnEmpty.source,
            stale: true,
          };
        }
      }

      return finalResult;
    } catch (liveError) {
      // Stale-while-revalidate fallback from MongoDB before ever returning 502/429
      const exactStale = await readMongoSnapshot(key, MANDI_STALE_MAX_AGE_MS);
      if (exactStale) {
        const stalePayload = {
          records: exactStale.records,
          total: exactStale.total,
          count: exactStale.count,
          updatedDate: exactStale.updatedDate,
          source: exactStale.source,
          stale: true,
          fallbackReason: liveError.message,
        };
        await mandiCacheStore.set(key, stalePayload, MANDI_STALE_CACHE_TTL_MS);
        return stalePayload;
      }

      const broaderStale = await findBroaderMongoFallback(cleanFilters, page, limit);
      if (broaderStale) {
        const stalePayload = {
          ...broaderStale,
          fallbackReason: liveError.message,
        };
        await mandiCacheStore.set(key, stalePayload, MANDI_STALE_CACHE_TTL_MS);
        return stalePayload;
      }

      throw liveError;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, fetchPromise);
  return fetchPromise;
};

export const getAvailableMandiStates = async () => {
  const states = new Set(DEFAULT_INDIAN_STATES);
  if (isMongoReady()) {
    try {
      const dbStates = await MandiSnapshot.distinct('records.state', { cacheKey: { $not: /^__ceda_/ } });
      for (const s of dbStates) {
        if (typeof s === 'string' && s.trim()) states.add(s.trim());
      }
    } catch {
      // Ignore DB distinct errors and serve defaults
    }
  }
  return Array.from(states).sort();
};

export const getAvailableMandiCommodities = async (state = '') => {
  const commodities = new Set(DEFAULT_MANDI_COMMODITIES);
  if (isMongoReady()) {
    try {
      const query = state
        ? { cacheKey: { $not: /^__ceda_/ }, 'records.state': state }
        : { cacheKey: { $not: /^__ceda_/ } };
      const snapshots = await MandiSnapshot.find(query).select('records.crop records.state').sort({ fetchedAt: -1 }).limit(8).lean();
      for (const snap of snapshots) {
        for (const r of snap.records || []) {
          if (state && String(r.state || '').toLowerCase() !== state.toLowerCase()) continue;
          if (typeof r.crop === 'string' && r.crop.trim()) commodities.add(r.crop.trim());
        }
      }
    } catch {
      // Ignore DB lookup errors and serve defaults
    }
  }
  return Array.from(commodities).sort();
};

export const clearMandiCache = async () => {
  await mandiCacheStore.clear();
  if (isMongoReady()) {
    try {
      // Mark snapshots stale rather than deleting them so fallback protection remains intact if upstream fails
      await MandiSnapshot.updateMany({}, { $set: { fetchedAt: new Date(0) } });
    } catch {
      // Ignore non-critical error
    }
  }
};

export const getCacheStatus = async () => {
  const snapshotCount = isMongoReady()
    ? await MandiSnapshot.countDocuments({ cacheKey: { $not: /^__ceda_/ } }).catch(() => 0)
    : 0;
  return {
    size: mandiCacheStore._getFallbackStore?.().size || 0,
    keys: Array.from(mandiCacheStore._getFallbackStore?.().keys() || []),
    mongoSnapshots: snapshotCount,
  };
};
