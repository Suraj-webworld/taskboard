const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { getDb } = require('../db');
const { AppError } = require('../utils/errors');
const otpService = require('./otp.service');
const emailService = require('./email.service');

const BCRYPT_ROUNDS = 10;

function signAuthToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, authVersion: user.auth_version || 0 },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

function signVerificationScopeToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, purpose: 'email_verification' },
    config.jwtSecret,
    { expiresIn: '30m' }
  );
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    email_verified: Boolean(user.email_verified),
    verified_at: user.verified_at || null,
    created_at: user.created_at
  };
}

async function registerUser({ name, email, password }) {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new AppError(400, 'An account with this email already exists.');
  }

  if (!emailService.isConfigured()) {
    throw new AppError(
      503,
      'Email verification is not configured on this server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in .env.'
    );
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const result = db
    .prepare(
      'INSERT INTO users (name, email, password_hash, email_verified, verified_at) VALUES (?, ?, ?, 0, NULL)'
    )
    .run(name, email, passwordHash);

  const userId = Number(result.lastInsertRowid);
  const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(userId);

  try {
    const issued = await otpService.issueVerificationOtp(userId, { enforceCooldown: false });
    await emailService.sendVerificationEmail({
      to: user.email,
      name: user.name,
      otp: issued.otp,
      expiryMinutes: otpService.OTP_EXPIRY_MINUTES
    });

    return {
      requiresVerification: true,
      email: user.email,
      maskedEmail: otpService.maskEmail(user.email),
      verificationToken: signVerificationScopeToken(user),
      expiresInSeconds: issued.expiresInSeconds,
      resendCooldownSeconds: issued.resendCooldownSeconds
    };
  } catch (err) {
    // Clean up newly inserted unverified user if OTP email delivery failed
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    throw err;
  }
}

async function verifyEmail({ email, otp }) {
  return otpService.verifyUserOtp({ email, otp });
}

async function resendVerification({ email }) {
  const db = getDb();
  const user = db
    .prepare('SELECT id, name, email, email_verified FROM users WHERE email = ?')
    .get(email);

  if (!user) {
    throw new AppError(404, 'No account found with this email address.');
  }

  if (user.email_verified === 1) {
    throw new AppError(400, 'This email address is already verified. Please sign in.');
  }

  if (!emailService.isConfigured()) {
    throw new AppError(
      503,
      'Email delivery is not configured on this server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in .env.'
    );
  }

  const issued = await otpService.issueVerificationOtp(user.id, { enforceCooldown: true });

  try {
    await emailService.sendVerificationEmail({
      to: user.email,
      name: user.name,
      otp: issued.otp,
      expiryMinutes: otpService.OTP_EXPIRY_MINUTES
    });
  } catch (err) {
    otpService.invalidateToken(issued.tokenId);
    throw err;
  }

  return {
    email: user.email,
    maskedEmail: otpService.maskEmail(user.email),
    expiresInSeconds: issued.expiresInSeconds,
    resendCooldownSeconds: issued.resendCooldownSeconds
  };
}

async function changeVerificationEmail({ verificationToken, newEmail }) {
  if (!verificationToken) {
    throw new AppError(401, 'Verification session token is required to change your email.');
  }

  let decoded;
  try {
    decoded = jwt.verify(verificationToken, config.jwtSecret);
  } catch (_) {
    throw new AppError(401, 'Verification session expired. Please register or sign in again.');
  }

  if (decoded.purpose !== 'email_verification' || !decoded.userId) {
    throw new AppError(401, 'Invalid verification session token.');
  }

  const db = getDb();
  const user = db
    .prepare('SELECT id, name, email, email_verified FROM users WHERE id = ?')
    .get(decoded.userId);

  if (!user) {
    throw new AppError(404, 'User account not found.');
  }
  if (user.email_verified === 1) {
    throw new AppError(400, 'Verified accounts cannot change email through this endpoint.');
  }
  if (user.email.toLowerCase() === newEmail) {
    throw new AppError(400, 'Please enter a different email address.');
  }

  const conflict = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(newEmail, user.id);
  if (conflict) {
    throw new AppError(400, 'An account with this email already exists.');
  }

  if (!emailService.isConfigured()) {
    throw new AppError(
      503,
      'Email delivery is not configured on this server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in .env.'
    );
  }

  const previousEmail = user.email;
  db.prepare('UPDATE users SET email = ? WHERE id = ?').run(newEmail, user.id);

  try {
    const issued = await otpService.issueVerificationOtp(user.id, { enforceCooldown: false });
    await emailService.sendVerificationEmail({
      to: newEmail,
      name: user.name,
      otp: issued.otp,
      expiryMinutes: otpService.OTP_EXPIRY_MINUTES
    });

    const updatedUser = { id: user.id, name: user.name, email: newEmail };
    return {
      email: newEmail,
      maskedEmail: otpService.maskEmail(newEmail),
      verificationToken: signVerificationScopeToken(updatedUser),
      expiresInSeconds: issued.expiresInSeconds,
      resendCooldownSeconds: issued.resendCooldownSeconds
    };
  } catch (err) {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(previousEmail, user.id);
    throw err;
  }
}

async function loginUser({ email, password }) {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    throw new AppError(401, 'Invalid email or password.');
  }

  if (user.email_verified !== 1) {
    throw new AppError(403, 'Email verification required. Please verify your email before signing in.', {
      code: 'EMAIL_VERIFICATION_REQUIRED',
      email: user.email,
      maskedEmail: otpService.maskEmail(user.email),
      verificationToken: signVerificationScopeToken(user)
    });
  }

  const token = signAuthToken(user);
  return { token, user: sanitizeUser(user) };
}

module.exports = {
  registerUser,
  verifyEmail,
  resendVerification,
  changeVerificationEmail,
  loginUser,
  sanitizeUser
};
