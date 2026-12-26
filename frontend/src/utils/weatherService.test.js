import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getCurrentWeather,
  getWeatherForecast,
  resetWeatherCacheForTests,
} from '../services/weatherService.js';

test('weatherService falls back to known Indore coordinates when external geocoders fail', async () => {
  resetWeatherCacheForTests();
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];

  globalThis.fetch = async (url) => {
    const str = String(url);
    requestedUrls.push(str);

    if (str.includes('geocoding-api.open-meteo.com') || str.includes('nominatim.openstreetmap.org')) {
      return { ok: false, status: 503, json: async () => ({}) };
    }

    if (str.includes('api.open-meteo.com/v1/forecast') && str.includes('current=')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          current: {
            temperature_2m: 24.4,
            relative_humidity_2m: 44,
            wind_speed_10m: 9.2,
            precipitation_probability: 10,
            weather_code: 0,
          },
        }),
      };
    }

    if (str.includes('api.open-meteo.com/v1/forecast') && str.includes('daily=')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          daily: {
            time: ['2026-12-26', '2026-12-27'],
            weather_code: [0, 2],
            temperature_2m_max: [27.2, 26.1],
            temperature_2m_min: [12.1, 11.4],
            precipitation_probability_max: [5, 20],
            wind_speed_10m_max: [11, 13],
          },
        }),
      };
    }

    throw new Error(`Unexpected URL: ${str}`);
  };

  try {
    const current = await getCurrentWeather('Sanwer, Indore, Madhya Pradesh');
    assert.equal(current.temperature, 24);
    assert.equal(current.condition, 'साफ आसमान');
    assert.equal(current.humidity, 44);
    assert.equal(current.windSpeed, 9);

    const forecast = await getWeatherForecast('Sanwer, Indore, Madhya Pradesh', 2);
    assert.equal(forecast.days.length, 2);
    assert.equal(forecast.days[0].tempMax, 27);
    assert.ok(requestedUrls.some((u) => u.includes('latitude=22.9718&longitude=75.8286')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('weatherService fails over to wttr.in when open-meteo resets connection', async () => {
  resetWeatherCacheForTests();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url) => {
    const str = String(url);
    if (str.includes('geocoding-api.open-meteo.com') || str.includes('nominatim.openstreetmap.org')) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    if (str.includes('api.open-meteo.com/v1/forecast')) {
      throw new Error('ERR_CONNECTION_RESET');
    }
    if (str.includes('wttr.in')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          current_condition: [{
            temp_C: '22',
            humidity: '48',
            windspeedKmph: '8',
            weatherDesc: [{ value: 'Clear' }],
          }],
          weather: [
            {
              date: '2026-12-26',
              maxtempC: '27',
              mintempC: '12',
              hourly: [{ chanceofrain: '5', windspeedKmph: '8', weatherDesc: [{ value: 'Sunny' }] }],
            },
          ],
        }),
      };
    }
    throw new Error(`Unexpected URL: ${str}`);
  };

  try {
    const current = await getCurrentWeather('Indore, Madhya Pradesh');
    assert.equal(current.temperature, 22);
    assert.equal(current.condition, 'साफ आसमान');

    const forecast = await getWeatherForecast('Indore, Madhya Pradesh', 5);
    assert.equal(forecast.days.length, 1);
    assert.equal(forecast.days[0].tempMax, 27);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
