const nodemailer = require('nodemailer');
const config = require('../config');
const { AppError } = require('../utils/errors');

let testTransporter = null;

function isConfigured() {
  if (process.env.NODE_ENV === 'test' && testTransporter) {
    return true;
  }
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

/**
 * Inject a custom Nodemailer transport strictly in test environments.
 */
function setTransporterForTesting(transporter) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setTransporterForTesting can only be used in NODE_ENV=test');
  }
  testTransporter = transporter;
}

function createSmtpTransporter() {
  if (process.env.NODE_ENV === 'test' && testTransporter) {
    return testTransporter;
  }

  if (!config.smtp.user || !config.smtp.pass) {
    throw new AppError(
      503,
      'Email delivery is not configured on this server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in .env.'
    );
  }

  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass
    }
  });
}

function escapeEmailHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildVerificationEmailHtml({ name, otp, expiryMinutes = 10 }) {
  const safeName = escapeEmailHtml(name);
  const safeOtp = escapeEmailHtml(otp);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Verify Your TaskBoard Account</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6fb;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#2563eb 0%,#4f46e5 100%);padding:24px 32px;color:#ffffff;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="width:32px;height:32px;background-color:rgba(255,255,255,0.18);border-radius:8px;text-align:center;vertical-align:middle;font-weight:700;font-size:16px;color:#ffffff;">
                    TB
                  </td>
                  <td style="padding-left:10px;font-size:19px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">
                    TaskBoard
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:#0f172a;letter-spacing:-0.02em;">
                Verify Your Email Address
              </h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
                Hi ${safeName},
              </p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#334155;">
                Welcome to <strong>TaskBoard</strong>! Enter the 6-digit verification code below to activate your account and access your Kanban workspaces.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                <tr>
                  <td align="center" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:20px 16px;">
                    <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.12em;color:#64748b;margin-bottom:8px;">
                      Verification Code
                    </div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:0.28em;color:#1e293b;">
                      ${safeOtp}
                    </div>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#475569;">
                <strong>Expires in ${expiryMinutes} minutes:</strong> For your security, this single-use code will expire automatically after ${expiryMinutes} minutes.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;">
                <tr>
                  <td style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.5;color:#92400e;">
                    <strong>Security Warning:</strong> Never share this code with anyone. TaskBoard will never ask for your password or verification code by phone, chat, or email.
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">
                If you did not sign up for a TaskBoard account, you can safely ignore this email—no account will be activated without this code.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 32px;font-size:12px;color:#64748b;text-align:center;">
              TaskBoard Kanban Task Management System
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendVerificationEmail({ to, name, otp, expiryMinutes = 10 }) {
  const transporter = createSmtpTransporter();
  const fromAddress = config.smtp.from || config.smtp.user || 'no-reply@taskboard.local';

  const html = buildVerificationEmailHtml({ name, otp, expiryMinutes });
  const text = [
    `Hi ${name},`,
    '',
    'Welcome to TaskBoard! Use the 6-digit code below to verify your email address:',
    '',
    `Verification Code: ${otp}`,
    '',
    `This code expires in ${expiryMinutes} minutes and can only be used once.`,
    'Security Warning: Never share this code with anyone.',
    '',
    'If you did not create a TaskBoard account, you can safely ignore this email.'
  ].join('\n');

  try {
    await transporter.sendMail({
      from: fromAddress,
      to,
      subject: 'Verify Your TaskBoard Account',
      text,
      html
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      503,
      `Unable to send verification email via SMTP (${err.message || 'transport error'}). Check your SMTP configuration.`
    );
  }
}

function buildPasswordResetEmailHtml({ name, otp, expiryMinutes = 10 }) {
  const safeName = escapeEmailHtml(name);
  const safeOtp = escapeEmailHtml(otp);

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Reset Your TaskBoard Password</title></head>
<body style="margin:0;padding:32px 16px;background:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
      <tr><td style="padding:24px 32px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;font-size:20px;font-weight:700;">[TB] TaskBoard</td></tr>
      <tr><td style="padding:32px;">
        <h1 style="margin:0 0 12px;font-size:23px;color:#0f172a;">Reset your password</h1>
        <p style="font-size:15px;line-height:1.6;color:#334155;">Hi ${safeName}, we received a request to reset your TaskBoard password. Enter this 6-digit code to continue:</p>
        <div style="margin:24px 0;padding:20px;text-align:center;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
          <div style="margin-bottom:8px;font-size:11px;font-weight:600;letter-spacing:.12em;color:#64748b;">PASSWORD RESET CODE</div>
          <div style="font-family:Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:.28em;color:#1e293b;">${safeOtp}</div>
        </div>
        <p style="font-size:14px;line-height:1.5;color:#475569;"><strong>This code expires in ${expiryMinutes} minutes</strong> and can only be used once.</p>
        <div style="padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;line-height:1.5;color:#92400e;"><strong>Security warning:</strong> Never share this code. TaskBoard will never ask you to disclose it.</div>
        <p style="font-size:13px;line-height:1.5;color:#64748b;">If you did not request a password reset, ignore this email. Your password will remain unchanged.</p>
      </td></tr>
      <tr><td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;color:#64748b;">TaskBoard Kanban Task Management System</td></tr>
    </table>
  </td></tr></table>
</body>
</html>`;
}

async function sendPasswordResetEmail({ to, name, otp, expiryMinutes = 10 }) {
  const transporter = createSmtpTransporter();
  const fromAddress = config.smtp.from || config.smtp.user || 'no-reply@taskboard.local';
  const html = buildPasswordResetEmailHtml({ name, otp, expiryMinutes });
  const text = [
    `Hi ${name},`,
    '',
    'We received a request to reset your TaskBoard password.',
    `Password reset code: ${otp}`,
    '',
    `This code expires in ${expiryMinutes} minutes and can only be used once.`,
    'Security warning: Never share this code with anyone.',
    'If you did not request a password reset, ignore this email. Your password will remain unchanged.'
  ].join('\n');

  try {
    await transporter.sendMail({
      from: fromAddress,
      to,
      subject: 'Reset Your TaskBoard Password',
      text,
      html
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(503, 'Unable to send password reset email. Check the SMTP configuration.');
  }
}

module.exports = {
  isConfigured,
  setTransporterForTesting,
  buildVerificationEmailHtml,
  sendVerificationEmail,
  buildPasswordResetEmailHtml,
  sendPasswordResetEmail
};
