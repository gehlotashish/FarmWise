import nodemailer from 'nodemailer';

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_APP_PASSWORD;
  if (!user || !pass) return null;
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
  return transporter;
};

export const isEmailConfigured = () => {
  return Boolean(process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD);
};

export const sendOtpEmail = async (email, otp) => {
  const t = getTransporter();
  if (!t) {
    return { success: false, error: 'Email provider not configured' };
  }
  try {
    await t.sendMail({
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
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
};