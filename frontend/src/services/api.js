// API service for FarmWise backend
// Uses native fetch, no external dependencies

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

/**
 * Check if the stored JWT token is expired (without verifying signature).
 * Returns true if token is missing or expired.
 */
export const isTokenExpired = () => {
  const token = getToken();
  if (!token) return true;
  try {
    const payload = token.split('.')[1];
    if (!payload) return true;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
    const { exp } = JSON.parse(decoded);
    if (!exp) return false; // No expiration claim - assume valid
    return Date.now() >= exp * 1000;
  } catch {
    return true;
  }
};

const inflightGetRequests = new Map();

export const request = async (path, options = {}) => {
  const token = getToken();
  const method = (options.method || 'GET').toUpperCase();
  const canCoalesce = method === 'GET' && !options.signal && !options.headers;
  const cacheKey = canCoalesce ? `${API_BASE_URL}${path}::${token || ''}` : null;

  const executeFetch = async () => {
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };
    const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && !path.startsWith('/api/auth/')) {
        try {
          localStorage.removeItem('farmwise_token');
          localStorage.removeItem('farmwise_user');
          window.dispatchEvent(new CustomEvent('farmwise:session-expired'));
        } catch {
          // Storage or window event unavailable
        }
      }
      const fallbackMsg =
        response.status === 429
          ? 'बहुत अधिक अनुरोध हो गए हैं। कृपया कुछ सेकंड बाद पुनः प्रयास करें।'
          : 'An error occurred';
      const err = new Error(data.message || fallbackMsg);
      err.status = response.status;
      err.data = data;
      throw err;
    }
    return data;
  };

  if (cacheKey) {
    let pending = inflightGetRequests.get(cacheKey);
    if (!pending) {
      pending = executeFetch().finally(() => {
        inflightGetRequests.delete(cacheKey);
      });
      inflightGetRequests.set(cacheKey, pending);
    }
    const data = await pending;
    return data && typeof data === 'object' ? JSON.parse(JSON.stringify(data)) : data;
  }

  return executeFetch();
};

export const requestOTP = (email) => request('/api/auth/request-otp', {
  method: 'POST',
  body: JSON.stringify({ email }),
});

export const verifyOTP = async (email, otp) => {
  const data = await request('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  });
  try {
    localStorage.setItem('farmwise_token', data.token);
  } catch {
    // Storage may be unavailable; the caller still receives the response.
  }
  return data;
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

export const getMandiPrices = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.state) params.set('state', filters.state);
  if (filters.district) params.set('district', filters.district);
  if (filters.market) params.set('market', filters.market);
  if (filters.commodity) params.set('commodity', filters.commodity);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/mandi/prices${query}`);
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
export const sendSahayakChat = ({ message, history = [], language = 'hi-IN', weatherContext = null }) =>
  request('/api/ai/sahayak/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history, language, weatherContext }),
  });

export const sendSahayakVoice = ({ transcript, history = [], language = 'hi-IN', weatherContext = null }) =>
  request('/api/ai/sahayak/voice', {
    method: 'POST',
    body: JSON.stringify({ transcript, history, language, weatherContext }),
  });

export const analyzeCropDoctor = ({
  cropName,
  cropId = '',
  fieldId = '',
  imageDataUrl,
  thumbnailDataUrl = '',
  symptomsNote = '',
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
    }),
  });

export const getCropDoctorHistory = ({ limit = 20, cropName = '' } = {}) => {
  const params = new URLSearchParams();
  if (limit) params.set('limit', String(limit));
  if (cropName) params.set('cropName', cropName);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/ai/crop-doctor/history${query}`);
};
