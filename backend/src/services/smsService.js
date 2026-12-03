import crypto from 'crypto';
import https from 'https';

const DEFAULT_HTTPSMS_URL = 'https://api.httpsms.com/v1/messages/send';
const DEFAULT_HTTPSMS_TIMEOUT_MS = Number(process.env.HTTPSMS_TIMEOUT_MS) || 30000;

const postJsonIpv4 = (endpoint, headers, bodyString, timeoutMs) => new Promise((resolve, reject) => {
  const url = new URL(endpoint);
  const req = https.request({
    hostname: url.hostname,
    port: url.port || 443,
    path: `${url.pathname}${url.search}`,
    method: 'POST',
    family: 4,
    headers: {
      ...headers,
      'Content-Length': Buffer.byteLength(bodyString),
    },
  }, (res) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve({
        ok: res.statusCode >= 200 && res.statusCode < 300,
        status: res.statusCode || 502,
        json: async () => (raw ? JSON.parse(raw) : {}),
      });
    });
  });

  req.setTimeout(timeoutMs, () => {
    const err = new Error('httpSMS IPv4 request timed out');
    err.name = 'AbortError';
    req.destroy(err);
  });
  req.on('error', reject);
  req.write(bodyString);
  req.end();
});

export const normalizeE164IndianNumber = (value) => {
  const cleaned = String(value || '').replace(/[\s()-]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  return '';
};

export const isSmsConfigured = () => {
  if (process.env.HTTPSMS_ENABLED !== 'true') return false;
  const apiKey = (process.env.HTTPSMS_API_KEY || '').trim();
  const fromNumber = normalizeE164IndianNumber(process.env.HTTPSMS_FROM_NUMBER);
  return Boolean(apiKey && fromNumber);
};

/**
 * Send a 6-digit OTP SMS via the official httpSMS v1 API
 * (https://api.httpsms.com/v1/messages/send).
 *
 * httpSMS queues messages to the registered Android phone over FCM and
 * returns 202 Accepted (or 200) on acceptance.
 */
export const sendOtpSms = async (
  mobile,
  otp,
  { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_HTTPSMS_TIMEOUT_MS } = {},
) => {
  if (process.env.HTTPSMS_ENABLED !== 'true') {
    return {
      success: false,
      code: 'SMS_DISABLED',
      error: 'SMS OTP gateway is disabled',
    };
  }

  const apiKey = (process.env.HTTPSMS_API_KEY || '').trim();
  const fromNumber = normalizeE164IndianNumber(process.env.HTTPSMS_FROM_NUMBER);
  const toNumber = normalizeE164IndianNumber(mobile);
  const endpoint = (process.env.HTTPSMS_API_URL || DEFAULT_HTTPSMS_URL).trim();

  if (!apiKey || !fromNumber) {
    return {
      success: false,
      code: 'SMS_NOT_CONFIGURED',
      error: 'httpSMS credentials are not configured',
    };
  }

  if (!toNumber) {
    return {
      success: false,
      code: 'INVALID_MOBILE',
      error: 'Invalid recipient mobile number',
    };
  }

  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const effectiveTimeoutMs = Math.max(5000, Number(timeoutMs) || DEFAULT_HTTPSMS_TIMEOUT_MS);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
  const headers = {
    'x-api-key': apiKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const bodyString = JSON.stringify({
    content: `Your FarmWise verification OTP is ${otp}. Valid for 5 minutes. Do not share this code with anyone.`,
    encrypted: false,
    from: fromNumber,
    request_id: requestId,
    to: toNumber,
  });

  try {
    let response;
    if (fetchImpl !== globalThis.fetch) {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: bodyString,
        signal: controller.signal,
      });
    } else {
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers,
          body: bodyString,
          signal: controller.signal,
        });
      } catch (fetchErr) {
        if (fetchErr?.name === 'AbortError') throw fetchErr;
        // Fallback to direct IPv4 HTTPS request if undici fetch hits a 10s IPv6/connect stall
        response = await postJsonIpv4(endpoint, headers, bodyString, effectiveTimeoutMs);
      }
    }

    const durationMs = Date.now() - startedAt;
    const payload = await response.json().catch(() => ({}));

    if (response.ok) {
      const messageId = payload?.data?.id || null;
      console.info('[httpSMS] OTP SMS queued', {
        status: response.status,
        messageId,
        requestId,
        durationMs,
      });
      return {
        success: true,
        accepted: true,
        messageId,
        requestId,
        durationMs,
      };
    }

    const rawMessage = String(payload?.message || payload?.error || `httpSMS error (${response.status})`);
    const lower = rawMessage.toLowerCase();

    let code = 'SMS_GATEWAY_ERROR';
    let isTimeout = false;
    let isAuthError = false;
    let isRateLimit = false;

    if (response.status === 401 || response.status === 403) {
      code = 'SMS_AUTH_ERROR';
      isAuthError = true;
    } else if (response.status === 429) {
      code = 'SMS_RATE_LIMIT';
      isRateLimit = true;
    } else if (response.status === 504 || lower.includes('timeout')) {
      code = 'SMS_TIMEOUT';
      isTimeout = true;
    } else if (
      response.status === 502
      || response.status === 503
      || lower.includes('offline')
      || lower.includes('phone')
      || lower.includes('fcm')
    ) {
      code = 'SMS_GATEWAY_UNAVAILABLE';
    } else if (response.status === 400 || response.status === 422) {
      code = 'SMS_INVALID_REQUEST';
    }

    console.warn('[httpSMS] OTP SMS rejected', {
      status: response.status,
      code,
      requestId,
      durationMs,
    });

    return {
      success: false,
      code,
      isTimeout,
      isAuthError,
      isRateLimit,
      statusCode: response.status,
      durationMs,
      error: rawMessage,
    };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const causeCode = error?.cause?.code || error?.code || '';
    const causeMsg = error?.cause?.message || error?.message || '';
    const isTimeout = error?.name === 'AbortError'
      || causeCode === 'UND_ERR_CONNECT_TIMEOUT'
      || causeCode === 'ETIMEDOUT'
      || /timeout|timed out/i.test(causeMsg);
    const code = isTimeout ? 'SMS_TIMEOUT' : 'SMS_NETWORK_ERROR';

    console.warn('[httpSMS] OTP SMS transport failure', {
      code,
      causeCode: causeCode || undefined,
      causeMsg: causeMsg || undefined,
      requestId,
      durationMs,
    });

    return {
      success: false,
      code,
      isTimeout,
      durationMs,
      error: isTimeout ? 'httpSMS gateway timed out' : (error?.message || 'Network error reaching httpSMS'),
    };
  } finally {
    clearTimeout(timer);
  }
};
