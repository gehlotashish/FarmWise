import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

import weatherRoutes from '../src/routes/weatherRoutes.js';
import {
  fetchServerWeather,
  resetWeatherCacheForTests,
  setWeatherFetchForTests,
} from '../src/services/weatherProxyService.js';

afterEach(() => {
  setWeatherFetchForTests(null);
  resetWeatherCacheForTests();
});

test('fetchServerWeather falls back to wttr.in when open-meteo resets connection', async () => {
  setWeatherFetchForTests(async (url) => {
    const str = String(url);
    if (str.includes('geocoding-api.open-meteo.com') || str.includes('nominatim.openstreetmap.org')) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    if (str.includes('api.open-meteo.com/v1/forecast')) {
      throw new Error('read ECONNRESET');
    }
    if (str.includes('wttr.in')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          current_condition: [{
            temp_C: '23',
            humidity: '46',
            windspeedKmph: '10',
            weatherDesc: [{ value: 'Clear' }],
          }],
          weather: [
            {
              date: '2026-12-26',
              maxtempC: '27',
              mintempC: '12',
              hourly: [{ chanceofrain: '10', windspeedKmph: '11', weatherDesc: [{ value: 'Sunny' }] }],
            },
            {
              date: '2026-12-27',
              maxtempC: '26',
              mintempC: '11',
              hourly: [{ chanceofrain: '20', windspeedKmph: '12', weatherDesc: [{ value: 'Partly cloudy' }] }],
            },
          ],
        }),
      };
    }
    throw new Error(`Unexpected URL: ${str}`);
  });

  const result = await fetchServerWeather('Indore, Madhya Pradesh', 2);
  assert.equal(result.provider, 'wttr.in');
  assert.equal(result.current.temperature, 23);
  assert.equal(result.current.condition, 'साफ आसमान');
  assert.equal(result.forecast.days.length, 2);
  assert.equal(result.forecast.days[1].condition, 'आंशिक बादल');
});

test('GET /api/weather validates query and serves weather payload via met.no fallback', async () => {
  setWeatherFetchForTests(async (url) => {
    const str = String(url);
    if (str.includes('geocoding-api.open-meteo.com') || str.includes('nominatim.openstreetmap.org')) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    if (str.includes('api.open-meteo.com') || str.includes('wttr.in')) {
      throw new Error('ECONNRESET');
    }
    if (str.includes('api.met.no')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          properties: {
            timeseries: [
              {
                time: '2026-12-26T12:00:00Z',
                data: {
                  instant: { details: { air_temperature: 25.1, relative_humidity: 40, wind_speed: 3 } },
                  next_1_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0 } },
                },
              },
            ],
          },
        }),
      };
    }
    throw new Error(`Unexpected URL: ${str}`);
  });

  const app = express();
  app.use('/api/weather', weatherRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const badRes = await fetch(`${baseUrl}/api/weather`);
    assert.equal(badRes.status, 400);

    const res = await fetch(`${baseUrl}/api/weather?location=Indore&days=5`);
    const data = await res.json();
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.equal(data.success, true);
    assert.equal(data.provider, 'met.no');
    assert.equal(data.current.temperature, 25);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
