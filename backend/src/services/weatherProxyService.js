const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const WTTR_URL = 'https://wttr.in';
const MET_NO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

const CACHE_TTL_MS = 10 * 60 * 1000;
const geocodeCache = new Map();
const weatherCache = new Map();
const inflightRequests = new Map();

let customFetchImpl = null;
export const setWeatherFetchForTests = (fn) => {
  customFetchImpl = typeof fn === 'function' ? fn : null;
};

export const resetWeatherCacheForTests = () => {
  geocodeCache.clear();
  weatherCache.clear();
  inflightRequests.clear();
};

const doFetch = async (url, options = {}, timeoutMs = 8000) => {
  const impl = customFetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await impl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const KNOWN_INDIA_COORDINATES = {
  sanwer: { lat: 22.9718, lon: 75.8286 },
  indore: { lat: 22.7196, lon: 75.8577 },
  'इंदौर': { lat: 22.7196, lon: 75.8577 },
  bhopal: { lat: 23.2599, lon: 77.4126 },
  'भोपाल': { lat: 23.2599, lon: 77.4126 },
  ujjain: { lat: 23.1765, lon: 75.7885 },
  'उज्जैन': { lat: 23.1765, lon: 75.7885 },
  dewas: { lat: 22.9676, lon: 76.0534 },
  sehore: { lat: 23.203, lon: 77.0844 },
  narsinghpur: { lat: 22.9482, lon: 79.1939 },
  'नरसिंहपुर': { lat: 22.9482, lon: 79.1939 },
  jabalpur: { lat: 23.1815, lon: 79.9864 },
  gwalior: { lat: 26.2183, lon: 78.1828 },
  ratlam: { lat: 23.3315, lon: 75.0367 },
  mandsaur: { lat: 24.0768, lon: 75.0693 },
  neemuch: { lat: 24.4764, lon: 74.8726 },
  khandwa: { lat: 21.8257, lon: 76.3526 },
  khargone: { lat: 21.8236, lon: 75.6102 },
  vidisha: { lat: 23.5251, lon: 77.8081 },
  sagar: { lat: 23.8388, lon: 78.7378 },
  rewa: { lat: 24.5373, lon: 81.3042 },
  satna: { lat: 24.6005, lon: 80.8322 },
  jaipur: { lat: 26.9124, lon: 75.7873 },
  nagpur: { lat: 21.1458, lon: 79.0882 },
  nashik: { lat: 19.9975, lon: 73.7898 },
  pune: { lat: 18.5204, lon: 73.8567 },
  lucknow: { lat: 26.8467, lon: 80.9462 },
  patna: { lat: 25.5941, lon: 85.1376 },
  ludhiana: { lat: 30.901, lon: 75.8573 },
  karnal: { lat: 29.6857, lon: 76.9905 },
  delhi: { lat: 28.6139, lon: 77.209 },
  'madhya pradesh': { lat: 23.2599, lon: 77.4126 },
  'मध्य प्रदेश': { lat: 23.2599, lon: 77.4126 },
};

const WEATHER_CODE_MAP = {
  0: 'साफ आसमान',
  1: 'मुख्यतः साफ',
  2: 'आंशिक बादल',
  3: 'भारी बादल',
  45: 'धुंध',
  48: 'धुंध और बर्फ की गुठली',
  51: 'हल्की बूंदाबांदी',
  53: 'बूंदाबांदी',
  55: 'तीव्र बूंदाबांदी',
  56: 'हल्की जमने वाली बूंदाबांदी',
  57: 'जमने वाली बूंदाबांदी',
  61: 'हल्की बारिश',
  63: 'बारिश',
  65: 'तीव्र बारिश',
  66: 'हल्की जमने वाली बारिश',
  67: 'जमने वाली बारिश',
  71: 'हल्की बर्फबारी',
  73: 'बर्फबारी',
  75: 'तीव्र बर्फबारी',
  77: 'बर्फ के दाने',
  80: 'हल्की बारिश की बौछार',
  81: 'बारिश की बौछार',
  82: 'तीव्र बारिश की बौछार',
  85: 'हल्की बर्फ की बौछार',
  86: 'बर्फ की बौछार',
  95: 'गरज के साथ बारिश',
  96: 'गरज के साथ ओलावृष्टि',
  99: 'गरज के साथ तीव्र ओलावृष्टि',
};

const HINDI_DAYS = ['इतवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];

const formatForecastDate = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${HINDI_DAYS[d.getDay()]} (${dateStr.slice(8)})`;
};

const mapTextConditionToHindi = (desc) => {
  const lower = String(desc || '').toLowerCase();
  if (lower.includes('thunder')) return 'गरज के साथ बारिश';
  if (lower.includes('heavy rain') || lower.includes('torrential')) return 'तीव्र बारिश';
  if (lower.includes('light rain') || lower.includes('drizzle') || lower.includes('patchy rain')) return 'हल्की बारिश';
  if (lower.includes('rain') || lower.includes('shower')) return 'बारिश';
  if (lower.includes('fog') || lower.includes('mist') || lower.includes('haze')) return 'धुंध';
  if (lower.includes('overcast')) return 'भारी बादल';
  if (lower.includes('cloud')) return 'आंशिक बादल';
  if (lower.includes('clear') || lower.includes('sunny')) return 'साफ आसमान';
  return 'मुख्यतः साफ';
};

const lookupKnownCoordinates = (location) => {
  const normalized = String(location || '').trim().toLowerCase();
  if (!normalized) return null;
  if (KNOWN_INDIA_COORDINATES[normalized]) return KNOWN_INDIA_COORDINATES[normalized];
  const parts = normalized.split(/[,/|]+/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (KNOWN_INDIA_COORDINATES[part]) return KNOWN_INDIA_COORDINATES[part];
  }
  for (const [place, coords] of Object.entries(KNOWN_INDIA_COORDINATES)) {
    if (normalized.includes(place)) return coords;
  }
  return null;
};

const buildCandidates = (location) => {
  const clean = String(location || '').trim();
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  const candidates = [clean];
  if (parts.length >= 2) {
    candidates.push(parts.slice(1).join(', '));
    candidates.push(parts[0]);
    if (parts.length >= 3) candidates.push(parts[1]);
  }
  return [...new Set(candidates)];
};

async function resolveCoordinates(location) {
  const key = String(location || '').trim().toLowerCase();
  if (geocodeCache.has(key)) return geocodeCache.get(key);

  const knownFirst = lookupKnownCoordinates(location);
  const candidates = buildCandidates(location);

  for (const candidate of candidates) {
    const city = candidate.split(',')[0].trim();
    if (!city) continue;
    try {
      const res = await doFetch(
        `${OPEN_METEO_GEOCODING_URL}?name=${encodeURIComponent(city)}&count=3&language=en&format=json`,
        {},
        6000,
      );
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data?.results) ? data.results : [];
        const match = list.find((r) => r.country_code === 'IN') || list[0];
        if (match && Number.isFinite(match.latitude) && Number.isFinite(match.longitude)) {
          const coords = { lat: match.latitude, lon: match.longitude };
          geocodeCache.set(key, coords);
          return coords;
        }
      }
    } catch {
      // Fall through to Nominatim / known table
    }
  }

  for (const candidate of candidates) {
    try {
      const res = await doFetch(
        `${NOMINATIM_URL}?format=json&q=${encodeURIComponent(candidate)}&limit=1`,
        { headers: { 'User-Agent': 'FarmWise/1.0' } },
        6000,
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const coords = { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
          if (Number.isFinite(coords.lat) && Number.isFinite(coords.lon)) {
            geocodeCache.set(key, coords);
            return coords;
          }
        }
      }
    } catch {
      // Fall through
    }
  }

  if (knownFirst) {
    geocodeCache.set(key, knownFirst);
    return knownFirst;
  }
  throw new Error('Location not found');
}

async function fetchFromOpenMeteo(lat, lon, days, location) {
  const url = `${OPEN_METEO_FORECAST_URL}?latitude=${lat}&longitude=${lon}`
    + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation_probability,weather_code'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max'
    + `&timezone=auto&forecast_days=${days}`;
  const res = await doFetch(url, {}, 7500);
  if (!res.ok) throw new Error(`Open-Meteo status ${res.status}`);
  const data = await res.json();
  if (!data?.current || !Array.isArray(data?.daily?.time)) {
    throw new Error('Invalid Open-Meteo payload');
  }
  const current = {
    temperature: Math.round(data.current.temperature_2m),
    condition: WEATHER_CODE_MAP[data.current.weather_code] || 'साफ आसमान',
    rainChance: Math.round(data.current.precipitation_probability || 0),
    windSpeed: Math.round(data.current.wind_speed_10m || 0),
    humidity: Math.round(data.current.relative_humidity_2m || 0),
  };
  const forecastDays = data.daily.time.map((date, idx) => ({
    date,
    dateHi: formatForecastDate(date),
    condition: WEATHER_CODE_MAP[data.daily.weather_code?.[idx]] || 'साफ आसमान',
    tempMax: Math.round(data.daily.temperature_2m_max?.[idx] ?? current.temperature),
    tempMin: Math.round(data.daily.temperature_2m_min?.[idx] ?? current.temperature),
    rainChance: Math.round(data.daily.precipitation_probability_max?.[idx] || 0),
    windSpeed: Math.round(data.daily.wind_speed_10m_max?.[idx] || 0),
  }));
  return {
    provider: 'open-meteo',
    current,
    forecast: { location, days: forecastDays, count: forecastDays.length },
  };
}

async function fetchFromWttr(lat, lon, days, location) {
  const res = await doFetch(`${WTTR_URL}/${lat},${lon}?format=j1`, {}, 8000);
  if (!res.ok) throw new Error(`wttr.in status ${res.status}`);
  const data = await res.json();
  const curr = data?.current_condition?.[0];
  if (!curr) throw new Error('Invalid wttr.in payload');

  const weatherArr = Array.isArray(data?.weather) ? data.weather.slice(0, days) : [];
  const firstHourly = weatherArr[0]?.hourly || [];
  const maxRainToday = firstHourly.reduce((m, h) => Math.max(m, Number(h?.chanceofrain || 0)), 0);

  const current = {
    temperature: Math.round(Number(curr.temp_C)),
    condition: mapTextConditionToHindi(curr.weatherDesc?.[0]?.value),
    rainChance: Math.round(maxRainToday),
    windSpeed: Math.round(Number(curr.windspeedKmph || 0)),
    humidity: Math.round(Number(curr.humidity || 0)),
  };

  const forecastDays = weatherArr.map((day) => {
    const hourly = Array.isArray(day.hourly) ? day.hourly : [];
    const mid = hourly[Math.floor(hourly.length / 2)] || hourly[0] || {};
    const rainChance = hourly.reduce((m, h) => Math.max(m, Number(h?.chanceofrain || 0)), 0);
    const windSpeed = hourly.reduce((m, h) => Math.max(m, Number(h?.windspeedKmph || 0)), 0);
    return {
      date: day.date,
      dateHi: formatForecastDate(day.date),
      condition: mapTextConditionToHindi(mid.weatherDesc?.[0]?.value),
      tempMax: Math.round(Number(day.maxtempC ?? current.temperature)),
      tempMin: Math.round(Number(day.mintempC ?? current.temperature)),
      rainChance: Math.round(rainChance),
      windSpeed: Math.round(windSpeed),
    };
  });

  return {
    provider: 'wttr.in',
    current,
    forecast: { location, days: forecastDays, count: forecastDays.length },
  };
}

async function fetchFromMetNo(lat, lon, days, location) {
  const res = await doFetch(
    `${MET_NO_URL}?lat=${Number(lat).toFixed(4)}&lon=${Number(lon).toFixed(4)}`,
    { headers: { 'User-Agent': 'FarmWise/1.0 github.com/gehlotashish/FarmWise' } },
    8000,
  );
  if (!res.ok) throw new Error(`met.no status ${res.status}`);
  const data = await res.json();
  const series = data?.properties?.timeseries;
  if (!Array.isArray(series) || series.length === 0) {
    throw new Error('Invalid met.no payload');
  }

  const nowDetails = series[0]?.data?.instant?.details || {};
  const nowSymbol = series[0]?.data?.next_1_hours?.summary?.symbol_code
    || series[0]?.data?.next_6_hours?.summary?.symbol_code
    || 'clearsky';
  const nowRainMm = Number(series[0]?.data?.next_1_hours?.details?.precipitation_amount || 0);

  const current = {
    temperature: Math.round(Number(nowDetails.air_temperature ?? 25)),
    condition: mapTextConditionToHindi(nowSymbol.replace(/_/g, ' ')),
    rainChance: nowRainMm > 0 ? Math.min(100, Math.round(nowRainMm * 25 + 30)) : 5,
    windSpeed: Math.round(Number(nowDetails.wind_speed ?? 0) * 3.6),
    humidity: Math.round(Number(nowDetails.relative_humidity ?? 50)),
  };

  const byDate = new Map();
  for (const entry of series) {
    const dateKey = String(entry.time || '').slice(0, 10);
    if (!dateKey) continue;
    const t = Number(entry?.data?.instant?.details?.air_temperature);
    const w = Number(entry?.data?.instant?.details?.wind_speed || 0) * 3.6;
    const sym = entry?.data?.next_6_hours?.summary?.symbol_code
      || entry?.data?.next_1_hours?.summary?.symbol_code
      || '';
    const rainAmt = Number(entry?.data?.next_6_hours?.details?.precipitation_amount || 0);
    if (!byDate.has(dateKey)) {
      byDate.set(dateKey, { temps: [], winds: [], sym, rainAmt: 0 });
    }
    const bucket = byDate.get(dateKey);
    if (Number.isFinite(t)) bucket.temps.push(t);
    if (Number.isFinite(w)) bucket.winds.push(w);
    if (sym && !bucket.sym) bucket.sym = sym;
    bucket.rainAmt = Math.max(bucket.rainAmt, rainAmt);
  }

  const forecastDays = Array.from(byDate.entries())
    .slice(0, days)
    .map(([date, bucket]) => ({
      date,
      dateHi: formatForecastDate(date),
      condition: mapTextConditionToHindi(bucket.sym.replace(/_/g, ' ')),
      tempMax: Math.round(bucket.temps.length ? Math.max(...bucket.temps) : current.temperature),
      tempMin: Math.round(bucket.temps.length ? Math.min(...bucket.temps) : current.temperature),
      rainChance: bucket.rainAmt > 0 ? Math.min(100, Math.round(bucket.rainAmt * 20 + 25)) : 5,
      windSpeed: Math.round(bucket.winds.length ? Math.max(...bucket.winds) : current.windSpeed),
    }));

  return {
    provider: 'met.no',
    current,
    forecast: { location, days: forecastDays, count: forecastDays.length },
  };
}

export async function fetchServerWeather(location, days = 5) {
  const cleanLocation = String(location || '').trim();
  if (!cleanLocation) throw new Error('Location is required');
  const safeDays = Math.min(Math.max(Number(days) || 5, 1), 7);
  const cacheKey = `${cleanLocation.toLowerCase()}::${safeDays}`;

  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const task = (async () => {
    try {
      const { lat, lon } = await resolveCoordinates(cleanLocation);
      const providers = [
        () => fetchFromOpenMeteo(lat, lon, safeDays, cleanLocation),
        () => fetchFromWttr(lat, lon, safeDays, cleanLocation),
        () => fetchFromMetNo(lat, lon, safeDays, cleanLocation),
      ];

      let lastErr = null;
      for (const runProvider of providers) {
        try {
          const result = await runProvider();
          weatherCache.set(cacheKey, {
            data: result,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
          return result;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr || new Error('All weather providers failed');
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, task);
  return task;
}
