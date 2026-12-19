const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { getDb } = require('../db');
const { AppError } = require('../utils/errors');
const emailService = require('./email.service');
const { generateSixDigitOtp, maskEmail } = require('./otp.service');

const OTP_EXPIRY_MINUTES = 10;
const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
const RESET_TOKEN_EXPIRY_SECONDS = 15 * 60;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;
const BCRYPT_ROUNDS = 10;

function parseDate(value) {
  if (typeof value !== 'string') return NaN;
  return Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getGenericRequestResult() {
  return {
    accepted: true,
    message: 'If an eligible account exists for that email, a password reset code will be sent.'
  };
}

async function requestPasswordReset({ email }) {
  if (!emailService.isConfigured()) {
    throw new AppError(
      503,
      'Email delivery is not configured on this server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in .env.'
    );
  }

  const db = getDb();
  const user = db
    .prepare('SELECT id, name, email FROM users WHERE email = ? AND email_verified = 1')
    .get(email);

  if (!user) return getGenericRequestResult();

  const latest = db
    .prepare('SELECT created_at FROM password_reset_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1')
    .get(user.id);
  if (latest) {
    const elapsedSeconds = Math.floor((Date.now() - parseDate(latest.created_at)) / 1000);
    if (Number.isFinite(elapsedSeconds) && elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
      return getGenericRequestResult();
    }
  }

  const otp = generateSixDigitOtp();
  const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();
  const tokenId = db.transaction(() => {
    db.prepare(
      `UPDATE password_reset_tokens
       SET used_at = COALESCE(used_at, ?), reset_token_hash = NULL, reset_token_expires_at = NULL
       WHERE user_id = ? AND reset_completed_at IS NULL`
    ).run(nowIso, user.id);

    const result = db
      .prepare(
        `INSERT INTO password_reset_tokens (user_id, otp_hash, expires_at, attempts, created_at)
         VALUES (?, ?, ?, 0, ?)`
      )
      .run(user.id, otpHash, expiresAt, nowIso);
    return Number(result.lastInsertRowid);
  })();

  try {
    await emailService.sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      otp,
      expiryMinutes: OTP_EXPIRY_MINUTES
    });
  } catch (err) {
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(
      new Date().toISOString(),
      tokenId
    );
    console.error('Password reset email delivery failed.', { error: err.name });
  }

  return getGenericRequestResult();
}

async function verifyPasswordResetOtp({ email, otp }) {
  const db = getDb();
  const user = db
    .prepare('SELECT id FROM users WHERE email = ? AND email_verified = 1')
    .get(email);
  if (!user) {
    throw new AppError(400, 'Invalid email address or password reset code.', { code: 'OTP_INVALID' });
  }

  const token = db
    .prepare(
      `SELECT * FROM password_reset_tokens
       WHERE user_id = ? AND used_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id);
  if (!token) {
    throw new AppError(400, 'Invalid email address or password reset code.', { code: 'OTP_INVALID' });
  }

  const nowIso = new Date().toISOString();
  if (token.attempts >= MAX_OTP_ATTEMPTS) {
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(
      nowIso,
      token.id
    );
    throw new AppError(429, 'Maximum incorrect attempts reached. Request a new code.', {
      code: 'OTP_MAX_ATTEMPTS',
      attemptsRemaining: 0
    });
  }

  const expiresAt = parseDate(token.expires_at);
  if (!Number.isFinite(expiresAt) || Date.now() >= expiresAt) {
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(
      nowIso,
      token.id
    );
    throw new AppError(400, 'This password reset code has expired. Request a new code.', {
      code: 'OTP_EXPIRED'
    });
  }

  const matches = await bcrypt.compare(otp, token.otp_hash);
  if (!matches) {
    db.prepare(
      `UPDATE password_reset_tokens
       SET attempts = attempts + 1
       WHERE id = ? AND used_at IS NULL AND attempts < ?`
    ).run(token.id, MAX_OTP_ATTEMPTS);
    const attempts = db
      .prepare('SELECT attempts FROM password_reset_tokens WHERE id = ?')
      .get(token.id).attempts;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(
        nowIso,
        token.id
      );
      throw new AppError(429, 'Maximum incorrect attempts reached. Request a new code.', {
        code: 'OTP_MAX_ATTEMPTS',
        attemptsRemaining: 0
      });
    }
    throw new AppError(400, 'Incorrect password reset code.', {
      code: 'OTP_INVALID',
      attemptsRemaining: MAX_OTP_ATTEMPTS - attempts
    });
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  const resetTokenHash = hashResetToken(resetToken);
  const resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_SECONDS * 1000).toISOString();
  const consumed = db
    .prepare(
      `UPDATE password_reset_tokens
       SET used_at = ?, reset_token_hash = ?, reset_token_expires_at = ?
       WHERE id = ? AND used_at IS NULL AND attempts < ?`
    )
    .run(nowIso, resetTokenHash, resetTokenExpiresAt, token.id, MAX_OTP_ATTEMPTS);

  if (consumed.changes !== 1) {
    throw new AppError(400, 'This password reset code is no longer valid.', { code: 'OTP_INVALID' });
  }

  return {
    resetToken,
    maskedEmail: maskEmail(email),
    expiresInSeconds: RESET_TOKEN_EXPIRY_SECONDS
  };
}

async function resetPassword({ resetToken, password }) {
  const db = getDb();
  const tokenHash = hashResetToken(resetToken);
  const nowIso = new Date().toISOString();
  const token = db
    .prepare(
      `SELECT t.id, t.user_id
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.reset_token_hash = ?
         AND t.reset_completed_at IS NULL
         AND t.reset_token_expires_at > ?
         AND u.email_verified = 1`
    )
    .get(tokenHash, nowIso);
  if (!token) {
    throw new AppError(401, 'Password reset authorization is invalid or expired.', {
      code: 'RESET_TOKEN_INVALID'
    });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const resetTx = db.transaction(() => {
    const consumed = db
      .prepare(
        `UPDATE password_reset_tokens
         SET reset_completed_at = ?, reset_token_hash = NULL, reset_token_expires_at = NULL
         WHERE id = ? AND reset_token_hash = ? AND reset_completed_at IS NULL
           AND reset_token_expires_at > ?`
      )
      .run(nowIso, token.id, tokenHash, nowIso);
    if (consumed.changes !== 1) return false;

    db.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1 WHERE id = ?').run(
      passwordHash,
      token.user_id
    );
    db.prepare(
      `UPDATE password_reset_tokens
       SET used_at = COALESCE(used_at, ?), reset_token_hash = NULL, reset_token_expires_at = NULL
       WHERE user_id = ? AND id != ? AND reset_completed_at IS NULL`
    ).run(nowIso, token.user_id, token.id);
    return true;
  });

  if (!resetTx()) {
    throw new AppError(401, 'Password reset authorization is invalid or expired.', {
      code: 'RESET_TOKEN_INVALID'
    });
  }
  return { reset: true };
}

module.exports = {
  OTP_EXPIRY_MINUTES,
  RESET_TOKEN_EXPIRY_SECONDS,
  RESEND_COOLDOWN_SECONDS,
  requestPasswordReset,
  verifyPasswordResetOtp,
  resetPassword
};
