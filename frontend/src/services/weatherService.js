// Weather service for FarmWise Home Dashboard
// Uses Open-Meteo API (https://api.open-meteo.com/v1/forecast) for live weather data
// No API key required

// Geocoding services: Open-Meteo Geocoding (primary, fast CORS) + Nominatim fallback
const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const GEOCODING_URL = 'https://nominatim.openstreetmap.org/search';

// Open-Meteo API & direct browser fallback provider
const WEATHER_API_URL = 'https://api.open-meteo.com/v1/forecast';
const WTTR_API_URL = 'https://wttr.in';

const BACKEND_API_BASE = (
  import.meta?.env?.VITE_API_URL
  || import.meta?.env?.VITE_API_BASE_URL
  || (import.meta?.env?.DEV ? 'http://localhost:5000' : '')
).trim().replace(/\/+$/, '');

// Instant coordinate fallback for major Indian farming districts & MP locations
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

// Cache for geocoding and short-lived weather responses to avoid duplicate Home/Header requests
const geocodeCache = new Map();
const inflightGeocode = new Map();
const weatherResponseCache = new Map();
const inflightWeather = new Map();
const inflightBackendBundle = new Map();
const WEATHER_CACHE_TTL_MS = 5 * 60 * 1000;

export function resetWeatherCacheForTests() {
  geocodeCache.clear();
  inflightGeocode.clear();
  weatherResponseCache.clear();
  inflightWeather.clear();
  inflightBackendBundle.clear();
}

function mapTextConditionToHindi(desc) {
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
}

async function fetchBackendWeatherBundle(location, safeDays = 5) {
  if (!BACKEND_API_BASE) return null;
  const normLoc = location.trim().toLowerCase();
  const bundleKey = `${normLoc}::${safeDays}`;
  if (inflightBackendBundle.has(bundleKey)) {
    return inflightBackendBundle.get(bundleKey);
  }

  const task = (async () => {
    try {
      const res = await fetchWithTimeout(
        `${BACKEND_API_BASE}/api/weather?location=${encodeURIComponent(location)}&days=${safeDays}`,
        9000,
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.success || !data?.current) return null;

      const expiresAt = Date.now() + WEATHER_CACHE_TTL_MS;
      weatherResponseCache.set(`current::${normLoc}`, { data: data.current, expiresAt });
      if (data.forecast) {
        weatherResponseCache.set(`forecast::${safeDays}::${normLoc}`, { data: data.forecast, expiresAt });
      }
      return data;
    } catch {
      return null;
    } finally {
      inflightBackendBundle.delete(bundleKey);
    }
  })();

  inflightBackendBundle.set(bundleKey, task);
  return task;
}

async function fetchWttrBundle(lat, lon, safeDays, location) {
  const res = await fetchWithTimeout(`${WTTR_API_URL}/${lat},${lon}?format=j1`, 9000);
  if (!res.ok) {
    throw new Error(`wttr.in failed: ${res.status}`);
  }
  const data = await res.json();
  const curr = data?.current_condition?.[0];
  if (!curr) {
    throw new Error('Invalid wttr.in response');
  }

  const weatherArr = Array.isArray(data?.weather) ? data.weather.slice(0, safeDays) : [];
  const firstHourly = weatherArr[0]?.hourly || [];
  const maxRainToday = firstHourly.reduce((m, h) => Math.max(m, Number(h?.chanceofrain || 0)), 0);

  const current = {
    temperature: Math.round(Number(curr.temp_C)),
    condition: mapTextConditionToHindi(curr.weatherDesc?.[0]?.value),
    rainChance: Math.round(maxRainToday),
    windSpeed: Math.round(Number(curr.windspeedKmph || 0)),
    humidity: Math.round(Number(curr.humidity || 0)),
  };

  const days = weatherArr.map((day) => {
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

  return { current, forecast: { location, days, count: days.length } };
}

function lookupKnownCoordinates(location) {
  const normalized = String(location || '').trim().toLowerCase();
  if (!normalized) return null;
  if (KNOWN_INDIA_COORDINATES[normalized]) {
    return KNOWN_INDIA_COORDINATES[normalized];
  }
  const parts = normalized.split(/[,/|]+/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (KNOWN_INDIA_COORDINATES[part]) {
      return KNOWN_INDIA_COORDINATES[part];
    }
  }
  for (const [place, coords] of Object.entries(KNOWN_INDIA_COORDINATES)) {
    if (normalized.includes(place)) {
      return coords;
    }
  }
  return null;
}

function buildLocationCandidates(location) {
  const clean = String(location || '').trim();
  if (!clean) return [];
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  const candidates = [clean];
  if (parts.length >= 2) {
    candidates.push(parts.slice(1).join(', '));
    candidates.push(parts[0]);
    if (parts.length >= 3) {
      candidates.push(parts[1]);
    }
  }
  return [...new Set(candidates)];
}

async function fetchWithTimeout(url, timeoutMs = 8000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, controller ? { signal: controller.signal } : undefined);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Geocode a location string to get latitude and longitude
 * @param {string} location - Location string (e.g., "नरसिंहपुर", "Indore, Madhya Pradesh")
 * @returns {Promise<{lat:number, lon:number}>} Promise resolving to coordinates
 */
async function geocodeLocation(location) {
  const key = String(location || '').trim().toLowerCase();
  if (geocodeCache.has(key)) {
    return geocodeCache.get(key);
  }
  if (inflightGeocode.has(key)) {
    return inflightGeocode.get(key);
  }

  const task = (async () => {
    try {
      const candidates = buildLocationCandidates(location);

      // 1. Try Open-Meteo Geocoding API across progressive city/district candidates
      for (const candidate of candidates) {
        const cityToken = candidate.split(',')[0].trim();
        if (!cityToken) continue;
        try {
          const omRes = await fetchWithTimeout(
            `${OPEN_METEO_GEOCODING_URL}?name=${encodeURIComponent(cityToken)}&count=3&language=en&format=json`,
            7000,
          );
          if (omRes.ok) {
            const omData = await omRes.json();
            const results = Array.isArray(omData?.results) ? omData.results : [];
            const indiaMatch = results.find((r) => r.country_code === 'IN') || results[0];
            if (indiaMatch && Number.isFinite(indiaMatch.latitude) && Number.isFinite(indiaMatch.longitude)) {
              const coords = { lat: indiaMatch.latitude, lon: indiaMatch.longitude };
              geocodeCache.set(key, coords);
              return coords;
            }
          }
        } catch {
          // Try next candidate or fallback provider
        }
      }

      // 2. Fallback to Nominatim (without custom User-Agent header that triggers browser CORS issues)
      for (const candidate of candidates) {
        try {
          const response = await fetchWithTimeout(
            `${GEOCODING_URL}?format=json&q=${encodeURIComponent(candidate)}&limit=1`,
            7000,
          );
          if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data) && data.length > 0) {
              const coords = { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
              if (Number.isFinite(coords.lat) && Number.isFinite(coords.lon)) {
                geocodeCache.set(key, coords);
                return coords;
              }
            }
          }
        } catch {
          // Continue to known coordinate dictionary fallback
        }
      }

      // 3. Offline / rate-limit fallback for known Indian agricultural regions
      const known = lookupKnownCoordinates(location);
      if (known) {
        geocodeCache.set(key, known);
        return known;
      }

      throw new Error('Location not found');
    } catch (error) {
      const known = lookupKnownCoordinates(location);
      if (known) {
        geocodeCache.set(key, known);
        return known;
      }
      throw new Error(`Geocoding error: ${error.message}`, { cause: error });
    } finally {
      inflightGeocode.delete(key);
    }
  })();

  inflightGeocode.set(key, task);
  return task;
}

/**
 * Normalize Open-Meteo API response to FarmWise weather data structure
 * @param {Object} apiResponse - Raw response from Open-Meteo API
 * @returns {Object} Normalized weather data
 */
export function normalizeWeatherData(apiResponse) {
  if (!apiResponse) {
    return null;
  }

  const current = apiResponse.current;
  if (!current) {
    return null;
  }

  // Map weather_code to Hindi condition
  const weatherCodeMap = {
    0: "साफ आसमान",
    1: "मुख्यतः साफ",
    2: "आंशिक बादल",
    3: "भारी बादल",
    45: "धुंध",
    48: "धुंध और बर्फ की गुठली",
    51: "हल्की बूंदाबांदी",
    53: "बूंदाबांदी",
    55: "तीव्र बूंदाबांदी",
    56: "हल्की जमने वाली बूंदाबांदी",
    57: "जमने वाली बूंदाबांदी",
    61: "हल्की बारिश",
    63: "बारिश",
    65: "तीव्र बारिश",
    66: "हल्की जमने वाली बारिश",
    67: "जमने वाली बारिश",
    71: "हल्की बर्फबारी",
    73: "बर्फबारी",
    75: "तीव्र बर्फबारी",
    77: "बर्फ के दाने",
    80: "हल्की बारिश की बौछार",
    81: "बारिश की बौछार",
    82: "तीव्र बारिश की बौछार",
    85: "हल्की बर्फ की बौछार",
    86: "बर्फ की बौछार",
    95: "गरज के साथ बारिश",
    96: "गरज के साथ ओलावृष्टि",
    99: "गरज के साथ तीव्र ओलावृष्टि"
  };

  const condition = weatherCodeMap[current.weather_code] || "अज्ञात";

  return {
    temperature: Math.round(current.temperature_2m), // Round to nearest integer
    condition: condition,
    rainChance: Math.round(current.precipitation_probability || 0), // Use hourly precipitation probability if available, else 0
    windSpeed: Math.round(current.wind_speed_10m), // Convert m/s to km/h? Wait, Open-Meteo returns wind_speed_10m in km/h? Let's check.
    // According to Open-Meteo documentation, wind_speed_10m is in km/h. So we can use it directly.
    humidity: Math.round(current.relative_humidity_2m)
  };
}

/**
 * Get current weather for a location string
 * @param {string} location - Location string (e.g., "नरसिंहपुर")
 * @returns {Promise<Object>} Promise resolving to normalized weather data
 */
export async function getCurrentWeather(location) {
  if (!location || location.trim() === '') {
    throw new Error('Location is empty');
  }

  const cacheKey = `current::${location.trim().toLowerCase()}`;
  const hit = weatherResponseCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }
  if (inflightWeather.has(cacheKey)) {
    return inflightWeather.get(cacheKey);
  }

  const task = (async () => {
    try {
      const backendData = await fetchBackendWeatherBundle(location, 5);
      if (backendData?.current) {
        return backendData.current;
      }

      const { lat, lon } = await geocodeLocation(location);
      const url = `${WEATHER_API_URL}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation_probability,weather_code&hourly=precipitation_probability&timezone=auto`;

      try {
        const response = await fetchWithTimeout(url, 10000);
        if (!response.ok) {
          throw new Error(`Weather API failed: ${response.status}`);
        }

        const data = await response.json();
        const normalized = normalizeWeatherData(data);

        if (!normalized) {
          throw new Error('Failed to normalize weather data');
        }

        weatherResponseCache.set(cacheKey, {
          data: normalized,
          expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
        });
        return normalized;
      } catch {
        const wttr = await fetchWttrBundle(lat, lon, 5, location);
        const expiresAt = Date.now() + WEATHER_CACHE_TTL_MS;
        weatherResponseCache.set(cacheKey, { data: wttr.current, expiresAt });
        weatherResponseCache.set(`forecast::5::${location.trim().toLowerCase()}`, { data: wttr.forecast, expiresAt });
        return wttr.current;
      }
    } catch (error) {
      throw new Error(`Weather service error: ${error.message}`, { cause: error });
    } finally {
      inflightWeather.delete(cacheKey);
    }
  })();

  inflightWeather.set(cacheKey, task);
  return task;
}

/**
 * Get multi-day weather forecast for a location
 * @param {string} location - Location string (e.g., "नरसिंहपुर")
 * @param {number} days - Number of days to forecast (1-7)
 * @returns {Promise<Object>} Promise resolving to forecast data with daily arrays
 */
export async function getWeatherForecast(location, days = 5) {
  if (!location || location.trim() === '') {
    throw new Error('Location is empty');
  }
  const safeDays = Math.min(Math.max(Number(days) || 5, 1), 7);
  const cacheKey = `forecast::${safeDays}::${location.trim().toLowerCase()}`;
  const hit = weatherResponseCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }
  if (inflightWeather.has(cacheKey)) {
    return inflightWeather.get(cacheKey);
  }

  const task = (async () => {
    try {
      const backendData = await fetchBackendWeatherBundle(location, safeDays);
      if (backendData?.forecast) {
        return backendData.forecast;
      }

      const { lat, lon } = await geocodeLocation(location);

      const url = `${WEATHER_API_URL}?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&forecast_days=${safeDays}`;

      try {
        const response = await fetchWithTimeout(url, 10000);

        if (!response.ok) {
          throw new Error(`Weather API failed: ${response.status}`);
        }

        const data = await response.json();
        const daily = data.daily;
        if (!daily || !daily.time || daily.time.length === 0) {
          throw new Error('No forecast data available');
        }

        const daysList = daily.time.map((date, index) => {
          const code = daily.weather_code[index];
          const condition = WEATHER_CODE_MAP[code] || "अज्ञात";
          return {
            date,
            dateHi: formatForecastDate(date),
            condition,
            tempMax: Math.round(daily.temperature_2m_max[index]),
            tempMin: Math.round(daily.temperature_2m_min[index]),
            rainChance: Math.round(daily.precipitation_probability_max[index] || 0),
            windSpeed: Math.round(daily.wind_speed_10m_max[index])
          };
        });

        const result = {
          location,
          days: daysList,
          count: daysList.length
        };
        weatherResponseCache.set(cacheKey, {
          data: result,
          expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
        });
        return result;
      } catch {
        const wttr = await fetchWttrBundle(lat, lon, safeDays, location);
        const expiresAt = Date.now() + WEATHER_CACHE_TTL_MS;
        weatherResponseCache.set(`current::${location.trim().toLowerCase()}`, { data: wttr.current, expiresAt });
        weatherResponseCache.set(cacheKey, { data: wttr.forecast, expiresAt });
        return wttr.forecast;
      }
    } catch (error) {
      throw new Error(`Weather forecast error: ${error.message}`, { cause: error });
    } finally {
      inflightWeather.delete(cacheKey);
    }
  })();

  inflightWeather.set(cacheKey, task);
  return task;
}

/**
 * Format a YYYY-MM-DD date string into a Hindi day label
 */
function formatForecastDate(dateStr) {
  const days = ["इतवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"];
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  return `${days[d.getDay()]} (${dateStr.slice(8)})`;
}

const WEATHER_CODE_MAP = {
  0: "साफ आसमान",
  1: "मुख्यतः साफ",
  2: "आंशिक बादल",
  3: "भारी बादल",
  45: "धुंध",
  48: "धुंध और बर्फ की गुठली",
  51: "हल्की बूंदाबांदी",
  53: "बूंदाबांदी",
  55: "तीव्र बूंदाबांदी",
  56: "हल्की जमने वाली बूंदाबांदी",
  57: "जमने वाली बूंदाबांदी",
  61: "हल्की बारिश",
  63: "बारिश",
  65: "तीव्र बारिश",
  66: "हल्की जमने वाली बारिश",
  67: "जमने वाली बारिश",
  71: "हल्की बर्फबारी",
  73: "बर्फबारी",
  75: "तीव्र बर्फबारी",
  77: "बर्फ के दाने",
  80: "हल्की बारिश की बौछार",
  81: "बारिश की बौछार",
  82: "तीव्र बारिश की बौछार",
  85: "हल्की बर्फ की बौछार",
  86: "बर्फ की बौछार",
  95: "गरज के साथ बारिश",
  96: "गरज के साथ ओलावृष्टि",
  99: "गरज के साथ तीव्र ओलावृष्टि"
};