import nodemailer from 'nodemailer';

const SMTP_CONNECTION_TIMEOUT_MS = Number(process.env.SMTP_CONNECTION_TIMEOUT_MS) || 8000;
const SMTP_GREETING_TIMEOUT_MS = Number(process.env.SMTP_GREETING_TIMEOUT_MS) || 8000;
const SMTP_SOCKET_TIMEOUT_MS = Number(process.env.SMTP_SOCKET_TIMEOUT_MS) || 12000;

let transporter = null;
let transporterConfigKey = '';

const buildConfigKey = () => [
  process.env.EMAIL_HOST || 'smtp.gmail.com',
  process.env.EMAIL_PORT || '465',
  process.env.EMAIL_USER || '',
  process.env.EMAIL_APP_PASSWORD ? 'set' : 'unset',
].join(':');

const getTransporter = () => {
  const user = (process.env.EMAIL_USER || '').trim();
  const pass = (process.env.EMAIL_APP_PASSWORD || '').trim();
  if (!user || !pass) return null;

  const key = buildConfigKey();
  if (transporter && transporterConfigKey === key) {
    return transporter;
  }

  const host = (process.env.EMAIL_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.EMAIL_PORT) || 465;
  const secure = process.env.EMAIL_SECURE !== undefined
    ? process.env.EMAIL_SECURE === 'true'
    : port === 465;

  transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    // Fresh TLS connection per OTP avoids stale pooled sockets after Render/Gmail idle timeouts
    pool: false,
    // Prefer IPv4 on cloud hosts (e.g., Render) to avoid long IPv6 SMTP handshake stalls
    family: 4,
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: { user, pass },
  });
  transporterConfigKey = key;
  return transporter;
};

export const isEmailConfigured = () => {
  return Boolean(process.env.EMAIL_USER?.trim() && process.env.EMAIL_APP_PASSWORD?.trim());
};

export const resetEmailTransporterForTests = () => {
  if (transporter?.close) {
    try {
      transporter.close();
    } catch {
      // ignore close errors
    }
  }
  transporter = null;
  transporterConfigKey = '';
};

export const sendOtpEmail = async (email, otp, { customTransporter = null } = {}) => {
  const activeTransporter = customTransporter || getTransporter();
  if (!activeTransporter) {
    return {
      success: false,
      code: 'EMAIL_NOT_CONFIGURED',
      error: 'Email provider not configured',
    };
  }

  const smtpStart = Date.now();
  try {
    await activeTransporter.sendMail({
      from: `"FarmWise" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'FarmWise - OTP Verification',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 400px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #16a34a;">FarmWise</h2>
          <p>Your OTP for verification is:</p>
          <h1 style="color: #16a34a; letter-spacing: 8px; text-align: center;">${otp}</h1>
          <p>This OTP is valid for 5 minutes.</p>
          <p style="color: #888; font-size: 12px;">If you didn't request this, please ignore.</p>
        </div>
      `,
    });
    const durationMs = Date.now() - smtpStart;
    console.info('[SMTP] OTP email submitted', { durationMs });
    return { success: true, durationMs };
  } catch (error) {
    const durationMs = Date.now() - smtpStart;
    const code = error?.code || '';
    const msg = error?.message || 'SMTP delivery failed';
    const isTimeout = code === 'ETIMEDOUT' || code === 'ESOCKET' || /timeout|timed out/i.test(msg);
    const isAuthError = code === 'EAUTH' || error?.responseCode === 535 || /invalid login|authentication/i.test(msg);

    console.warn('[SMTP] OTP email failed', {
      durationMs,
      code: isTimeout ? 'EMAIL_TIMEOUT' : isAuthError ? 'EMAIL_AUTH_ERROR' : 'EMAIL_SEND_FAILED',
      smtpCode: code || undefined,
    });

    return {
      success: false,
      code: isTimeout ? 'EMAIL_TIMEOUT' : isAuthError ? 'EMAIL_AUTH_ERROR' : 'EMAIL_SEND_FAILED',
      isTimeout,
      isAuthError,
      durationMs,
      error: msg,
    };
  }
};
