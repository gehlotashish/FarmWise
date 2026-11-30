// Weather service for FarmWise Home Dashboard
// Uses Open-Meteo API (https://api.open-meteo.com/v1/forecast) for live weather data
// No API key required

// Dashboard helpers (API-backed)
export { getFarmingAdvice, getImportantAlert } from "./farmingAdviceService";

// Geocoding service: Nominatim (OpenStreetMap) - free, no API key required for low usage
const GEOCODING_URL = 'https://nominatim.openstreetmap.org/search';

// Open-Meteo API
const WEATHER_API_URL = 'https://api.open-meteo.com/v1/forecast';

// Cache for geocoding results to avoid repeated requests
const geocodeCache = new Map();

/**
 * Geocode a location string to get latitude and longitude
 * @param {string} location - Location string (e.g., "नरसिंहपुर", "Indore, Madhya Pradesh")
 * @returns {Promise<{lat:number, lon:number}>} Promise resolving to coordinates
 */
async function geocodeLocation(location) {
  // Check cache first
  if (geocodeCache.has(location)) {
    return geocodeCache.get(location);
  }

  try {
    const response = await fetch(
      `${GEOCODING_URL}?format=json&q=${encodeURIComponent(location)}&limit=1`,
      {
        headers: {
          "User-Agent": "FarmWise/1.0"
        }
      }
    );

    if (!response.ok) {
      throw new Error(`Geocoding failed: ${response.status}`);
    }

    const data = await response.json();

    if (data.length === 0) {
      throw new Error('Location not found');
    }

    const { lat, lon } = data[0];
    const coordinates = { lat: parseFloat(lat), lon: parseFloat(lon) };

    // Cache the result
    geocodeCache.set(location, coordinates);
    return coordinates;
  } catch (error) {
    throw new Error(`Geocoding error: ${error.message}`, { cause: error });
  }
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

  try {
    // Step 1: Geocode the location to get latitude and longitude
    const { lat, lon } = await geocodeLocation(location);

    // Step 2: Call Open-Meteo API for current weather
    const url = `${WEATHER_API_URL}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation_probability,weather_code&hourly=precipitation_probability&timezone=auto`;

    const response = await fetch(url, {
      headers: {
        "User-Agent": "FarmWise/1.0"
      }
    });

    if (!response.ok) {
      throw new Error(`Weather API failed: ${response.status}`);
    }

    const data = await response.json();

    // Step 3: Normalize the response
    const normalized = normalizeWeatherData(data);

    if (!normalized) {
      throw new Error('Failed to normalize weather data');
    }

    return normalized;
  } catch (error) {
    throw new Error(`Weather service error: ${error.message}`, { cause: error });
  }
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

  try {
    const { lat, lon } = await geocodeLocation(location);

    const url = `${WEATHER_API_URL}?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&forecast_days=${safeDays}`;

    const response = await fetch(url, {
      headers: { "User-Agent": "FarmWise/1.0" }
    });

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

    return {
      location,
      days: daysList,
      count: daysList.length
    };
  } catch (error) {
    throw new Error(`Weather forecast error: ${error.message}`, { cause: error });
  }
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