// API service for FarmWise backend
// Uses native fetch, no external dependencies
import { fetchMandiDirectFromDataGov } from './mandiDirectService';

const rawApiUrl = (
  import.meta.env.VITE_API_URL
  || import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV ? 'http://localhost:5000' : '')
).trim().replace(/\/+$/, '');

if (!rawApiUrl && !import.meta.env.DEV) {
  console.error('[FarmWise API] VITE_API_URL is not configured for production build.');
}

export const API_BASE_URL = rawApiUrl;

const getToken = () => {
  try {
    return localStorage.getItem("farmwise_token");
  } catch {
    return null;
  }
};

export { getToken };

export const getTokenRemainingMs = () => {
  const token = getToken();
  if (!token) return 0;
  try {
    const payload = token.split('.')[1];
    if (!payload) return 0;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
    const { exp } = JSON.parse(decoded);
    if (!exp) return Number.POSITIVE_INFINITY;
    return Math.max(0, exp * 1000 - Date.now());
  } catch {
    return 0;
  }
};

/**
 * Check if the stored JWT token is expired (without verifying signature).
 * Returns true if token is missing or expired.
 */
export const isTokenExpired = () => getTokenRemainingMs() <= 0;

const DEFAULT_TIMEOUT_MS = 35000;
const AI_REQUEST_TIMEOUT_MS = 75000;

const inflightGetRequests = new Map();
const inflightOtpRequests = new Map();
const recentGetResponses = new Map();
const SHORT_GET_CACHE_TTL_MS = 15000;
const CACHEABLE_GET_PREFIXES = [
  '/api/crops',
  '/api/fields',
  '/api/settings',
  '/api/completed-tasks',
  '/api/task-config',
  '/api/crop-config',
  '/api/schemes',
];

export const request = async (path, options = {}) => {
  const token = getToken();
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    recentGetResponses.clear();
  }
  const canCoalesce = method === 'GET' && !options.signal && !options.headers;
  const cacheKey = canCoalesce ? `${API_BASE_URL}${path}::${token || ''}` : null;
  const canShortCache = Boolean(
    cacheKey && !options.bypassCache && CACHEABLE_GET_PREFIXES.some((prefix) => path.startsWith(prefix))
  );
  const disableTimeout = Boolean(options.disableTimeout);
  const timeoutMs = disableTimeout ? 0 : (Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS);

  const executeFetch = async () => {
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const controller = new AbortController();
    let timedOut = false;
    const externalSignal = options.signal;

    const handleExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
      }
    }

    const timeoutId = !disableTimeout && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

    const fetchOptions = { ...options, headers, signal: controller.signal };
    delete fetchOptions.timeoutMs;
    delete fetchOptions.disableTimeout;

    let response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, fetchOptions);
    } catch (networkErr) {
      if (timeoutId) clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', handleExternalAbort);

      if (timedOut || networkErr?.name === 'AbortError') {
        const timeoutError = new Error('सर्वर से जवाब मिलने में अधिक समय लग रहा है। कृपया नेटवर्क जांचें या कुछ सेकंड बाद पुनः प्रयास करें।');
        timeoutError.status = 504;
        timeoutError.isTimeout = true;
        throw timeoutError;
      }

      const connectionError = new Error('सर्वर से संपर्क नहीं हो पा रहा है। कृपया अपना इंटरनेट कनेक्शन जांचें और पुनः प्रयास करें।');
      connectionError.status = 0;
      connectionError.isNetworkError = true;
      throw connectionError;
    }

    if (timeoutId) clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener('abort', handleExternalAbort);

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (
        response.status === 401
        && !path.startsWith('/api/auth/')
        && !path.startsWith('/api/mandi/')
      ) {
        try {
          localStorage.removeItem('farmwise_token');
          localStorage.removeItem('farmwise_user');
          window.dispatchEvent(new CustomEvent('farmwise:session-expired'));
        } catch {
          // Storage or window event unavailable
        }
      }

      const retryHeader = Number(response.headers?.get?.('Retry-After'));
      const retryAfterSeconds = Number.isFinite(Number(data.retryAfterSeconds))
        ? Number(data.retryAfterSeconds)
        : (Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : null);

      const fallbackMsg =
        response.status === 429
          ? (retryAfterSeconds
              ? `कृपया ${retryAfterSeconds} सेकंड प्रतीक्षा करें और पुनः प्रयास करें।`
              : 'बहुत अधिक अनुरोध हो गए हैं। कृपया कुछ सेकंड बाद पुनः प्रयास करें।')
          : 'An error occurred';

      const err = new Error(data.message || fallbackMsg);
      err.status = response.status;
      err.data = data;
      err.code = data.code || '';
      if (retryAfterSeconds) err.retryAfterSeconds = retryAfterSeconds;
      if (data.otpPending) err.otpPending = true;
      if (response.status === 504) err.isTimeout = true;
      throw err;
    }
    return data;
  };

  if (cacheKey) {
    if (canShortCache) {
      const hit = recentGetResponses.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return hit.data && typeof hit.data === 'object' ? JSON.parse(JSON.stringify(hit.data)) : hit.data;
      }
      if (hit) recentGetResponses.delete(cacheKey);
    }

    let pending = inflightGetRequests.get(cacheKey);
    if (!pending) {
      pending = executeFetch().then((resData) => {
        if (canShortCache) {
          recentGetResponses.set(cacheKey, {
            data: resData,
            expiresAt: Date.now() + SHORT_GET_CACHE_TTL_MS,
          });
        }
        return resData;
      }).finally(() => {
        inflightGetRequests.delete(cacheKey);
      });
      inflightGetRequests.set(cacheKey, pending);
    }
    const data = await pending;
    return data && typeof data === 'object' ? JSON.parse(JSON.stringify(data)) : data;
  }

  return executeFetch();
};

export const warmupBackend = async () => {
  if (!API_BASE_URL) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await fetch(`${API_BASE_URL}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
    console.info('[FarmWise] Backend warmup ping completed', { status: res.status, durationMs });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

const sendCoalescedOtpRequest = (cacheKey, path, payload, logLabel) => {
  let pending = inflightOtpRequests.get(cacheKey);
  if (!pending) {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    console.info(`[FarmWise OTP] ${logLabel} started (no client short timeout)`);
    pending = request(path, {
      method: 'POST',
      body: JSON.stringify(payload),
      disableTimeout: true,
    })
      .then((res) => {
        const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
        console.info(`[FarmWise OTP] ${logLabel} succeeded`, { durationMs });
        return res;
      })
      .catch((err) => {
        const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
        console.warn(`[FarmWise OTP] ${logLabel} finished with error`, {
          durationMs,
          status: err?.status,
          code: err?.code || '',
          isTimeout: Boolean(err?.isTimeout),
          isNetworkError: Boolean(err?.isNetworkError),
        });
        throw err;
      })
      .finally(() => {
        inflightOtpRequests.delete(cacheKey);
      });
    inflightOtpRequests.set(cacheKey, pending);
  }
  return pending;
};

export const requestOTP = (email) => {
  const normalized = String(email || '').trim().toLowerCase();
  return sendCoalescedOtpRequest(
    `email:${normalized || 'default'}`,
    '/api/auth/request-otp',
    { email: normalized },
    'requestOTP',
  );
};

export const requestMobileOTP = (mobile) => {
  const normalized = String(mobile || '').replace(/[\s()-]/g, '');
  return sendCoalescedOtpRequest(
    `mobile:${normalized || 'default'}`,
    '/api/auth/request-mobile-otp',
    { mobile: normalized },
    'requestMobileOTP',
  );
};

export const verifyOTP = async (email, otp) => {
  const data = await request('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  });
  try {
    if (data?.token) {
      localStorage.setItem('farmwise_token', data.token);
    }
  } catch {
    // Storage may be unavailable; the caller still receives the response.
  }
  return data;
};

export const verifyMobileOTP = async (mobile, otp) => {
  const data = await request('/api/auth/verify-mobile-otp', {
    method: 'POST',
    body: JSON.stringify({ mobile, otp }),
  });
  try {
    if (data?.token) {
      localStorage.setItem('farmwise_token', data.token);
    }
  } catch {
    // Storage may be unavailable; the caller still receives the response.
  }
  return data;
};

export const demoLogin = async () => {
  const data = await request('/api/auth/demo-login', {
    method: 'POST',
    timeoutMs: 35000,
  });
  try {
    if (data?.token) {
      localStorage.setItem('farmwise_token', data.token);
    }
  } catch {
    // Storage may be unavailable
  }
  return data;
};

export const resetDemoData = async () => {
  const data = await request('/api/auth/demo-reset', {
    method: 'POST',
    timeoutMs: 35000,
  });
  try {
    if (data?.token) {
      localStorage.setItem('farmwise_token', data.token);
    }
  } catch {
    // Storage may be unavailable
  }
  return data;
};

const REFRESH_IF_UNDER_MS = 20 * 24 * 60 * 60 * 1000; // Refresh silently when < 20 days remain
let inflightRefreshPromise = null;

export const refreshSessionToken = async ({ force = false } = {}) => {
  const token = getToken();
  if (!token || isTokenExpired()) return null;

  const remainingMs = getTokenRemainingMs();
  if (!force && remainingMs > REFRESH_IF_UNDER_MS) {
    return { skipped: true };
  }

  if (!inflightRefreshPromise) {
    inflightRefreshPromise = request('/api/auth/refresh', {
      method: 'POST',
      timeoutMs: 15000,
    })
      .then((data) => {
        if (data?.token) {
          try {
            localStorage.setItem('farmwise_token', data.token);
          } catch {
            // Storage may be unavailable
          }
        }
        return data;
      })
      .catch((err) => {
        if (err?.status === 401) {
          try {
            localStorage.removeItem('farmwise_token');
            localStorage.removeItem('farmwise_user');
            window.dispatchEvent(new CustomEvent('farmwise:session-expired'));
          } catch {
            // Ignore storage errors
          }
        }
        return null;
      })
      .finally(() => {
        inflightRefreshPromise = null;
      });
  }

  return inflightRefreshPromise;
};

export const createFarmer = (farmerData) => request('/api/farmer/profile', { method: 'POST', body: JSON.stringify(farmerData) });
export const getFarmerById = (id) => request(`/api/farmer/profile/${id}`);
export const updateFarmer = (id, farmerData) => request(`/api/farmer/profile/${id}`, { method: 'PUT', body: JSON.stringify(farmerData) });
export const createField = (fieldData) => request('/api/fields', { method: 'POST', body: JSON.stringify(fieldData) });
export const getFieldsByFarmerId = (farmerId) => request(`/api/fields/farmer/${farmerId}`);
export const getFieldById = (id) => request(`/api/fields/${id}`);
export const updateField = (id, fieldData) => request(`/api/fields/${id}`, { method: 'PUT', body: JSON.stringify(fieldData) });
export const deleteField = (id) => request(`/api/fields/${id}`, { method: 'DELETE' });
export const createCrop = (cropData) => request('/api/crops', { method: 'POST', body: JSON.stringify(cropData) });
export const getCropsByFarmerId = (farmerId) => request(`/api/crops/farmer/${farmerId}`);
export const getCropsByFieldId = (fieldId) => request(`/api/crops/field/${fieldId}`);
export const getCropById = (id) => request(`/api/crops/${id}`);
export const updateCrop = (id, cropData) => request(`/api/crops/${id}`, { method: 'PUT', body: JSON.stringify(cropData) });
export const deleteCrop = (id) => request(`/api/crops/${id}`, { method: 'DELETE' });

export const getMandiPrices = async (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.state) params.set('state', filters.state);
  if (filters.district) params.set('district', filters.district);
  if (filters.market) params.set('market', filters.market);
  if (filters.commodity) params.set('commodity', filters.commodity);
  const query = params.toString() ? `?${params.toString()}` : '';

  try {
    const backendRes = await request(`/api/mandi/prices${query}`, { timeoutMs: 9500 });
    if (Array.isArray(backendRes?.data) && backendRes.data.length > 0) {
      return backendRes;
    }
    try {
      const directRes = await fetchMandiDirectFromDataGov(filters);
      if (Array.isArray(directRes?.data) && directRes.data.length > 0) {
        return directRes;
      }
    } catch {
      // keep backend response if direct fallback fails
    }
    return backendRes;
  } catch (backendErr) {
    try {
      return await fetchMandiDirectFromDataGov(filters);
    } catch {
      throw backendErr;
    }
  }
};

export const getMandiStates = () => request('/api/mandi/states');

export const getMandiCommodities = (state) => {
  const query = state ? `?state=${encodeURIComponent(state)}` : '';
  return request(`/api/mandi/commodities${query}`);
};

export const getCurrentFarmerId = () => {
  try {
    const token = getToken();
    if (!token) return null;
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
    return JSON.parse(decoded).id || null;
  } catch {
    return null;
  }
};

// Settings API
export const getSettings = () => request('/api/settings');
export const updateNotifications = (notifications) => request('/api/settings/notifications', {
  method: 'PUT',
  body: JSON.stringify({ notifications }),
});
export const updateLanguage = (language) => request('/api/settings/language', {
  method: 'PUT',
  body: JSON.stringify({ language }),
});
export const updatePreferences = (preferences) => request('/api/settings/preferences', {
  method: 'PUT',
  body: JSON.stringify({ preferences }),
});
export const deleteAccount = () => request('/api/settings/account', { method: 'DELETE' });

// Completed Agricultural Tasks API
export const getCompletedTasks = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.cropId) params.set('cropId', filters.cropId);
  if (filters.fieldId) params.set('fieldId', filters.fieldId);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/completed-tasks${query}`);
};

export const markTaskCompleted = ({ cropId, fieldId, taskId, taskTitle, taskType }) =>
  request('/api/completed-tasks', {
    method: 'POST',
    body: JSON.stringify({ cropId, fieldId, taskId, taskTitle, taskType }),
  });

export const markTaskIncomplete = (cropId, taskId) =>
  request(`/api/completed-tasks/${encodeURIComponent(cropId)}/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });

// Government Schemes API
export const getSchemes = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters.state && filters.state !== 'all') params.set('state', filters.state);
  if (filters.search) params.set('search', filters.search);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/schemes${query}`);
};

// Shared AI Sahayak & Crop Doctor APIs
export const getAiProviders = () => request('/api/ai/providers');

export const sendSahayakChat = ({ message, history = [], language = 'hi-IN', weatherContext = null, provider = 'auto' }) =>
  request('/api/ai/sahayak/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history, language, weatherContext, provider }),
    timeoutMs: AI_REQUEST_TIMEOUT_MS,
  });

export const sendSahayakVoice = ({ transcript, history = [], language = 'hi-IN', weatherContext = null, provider = 'auto' }) =>
  request('/api/ai/sahayak/voice', {
    method: 'POST',
    body: JSON.stringify({ transcript, history, language, weatherContext, provider }),
    timeoutMs: AI_REQUEST_TIMEOUT_MS,
  });

export const analyzeCropDoctor = ({
  cropName,
  cropId = '',
  fieldId = '',
  imageDataUrl,
  thumbnailDataUrl = '',
  symptomsNote = '',
  provider = 'auto',
}) =>
  request('/api/ai/crop-doctor/analyze', {
    method: 'POST',
    body: JSON.stringify({
      cropName,
      cropId: cropId || undefined,
      fieldId: fieldId || undefined,
      imageDataUrl,
      thumbnailDataUrl,
      symptomsNote,
      provider,
    }),
    timeoutMs: AI_REQUEST_TIMEOUT_MS,
  });

export const getCropDoctorHistory = ({ limit = 20, cropName = '' } = {}) => {
  const params = new URLSearchParams();
  if (limit) params.set('limit', String(limit));
  if (cropName) params.set('cropName', cropName);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/ai/crop-doctor/history${query}`);
};
