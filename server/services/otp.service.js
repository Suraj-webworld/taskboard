const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { getDb } = require('../db');
const { AppError } = require('../utils/errors');

const OTP_EXPIRY_MINUTES = 10;
const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const BCRYPT_OTP_ROUNDS = 10;

function generateSixDigitOtp() {
  return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}

function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 1) return `*@${domain}`;
  if (local.length === 2) return `${local[0]}*@${domain}`;
  const visiblePrefix = local.slice(0, 2);
  const visibleSuffix = local.length > 4 ? local.slice(-1) : '';
  return `${visiblePrefix}***${visibleSuffix}@${domain}`;
}

/**
 * Create a new single-use 6-digit OTP for `userId`, store its bcrypt hash,
 * and invalidate any previously unused OTP tokens for that user.
 */
async function issueVerificationOtp(userId, { enforceCooldown = false } = {}) {
  const db = getDb();

  if (enforceCooldown) {
    const latest = db
      .prepare('SELECT created_at FROM email_verification_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(userId);

    if (latest && latest.created_at) {
      const createdMs = Date.parse(
        latest.created_at.includes('T') ? latest.created_at : `${latest.created_at.replace(' ', 'T')}Z`
      );
      if (!Number.isNaN(createdMs)) {
        const elapsedSeconds = Math.floor((Date.now() - createdMs) / 1000);
        if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
          const retryAfterSeconds = Math.max(1, RESEND_COOLDOWN_SECONDS - elapsedSeconds);
          throw new AppError(
            429,
            `Please wait ${retryAfterSeconds} second(s) before requesting a new verification code.`,
            { code: 'RESEND_COOLDOWN', retryAfterSeconds }
          );
        }
      }
    }
  }

  const otp = generateSixDigitOtp();
  const otpHash = await bcrypt.hash(otp, BCRYPT_OTP_ROUNDS);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + OTP_EXPIRY_MS).toISOString();

  const tokenId = db.transaction(() => {
    db.prepare(
      'UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL'
    ).run(nowIso, userId);

    const res = db
      .prepare(
        'INSERT INTO email_verification_tokens (user_id, otp_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)'
      )
      .run(userId, otpHash, expiresAtIso, nowIso);

    return Number(res.lastInsertRowid);
  })();

  return {
    tokenId,
    otp,
    expiresAt: expiresAtIso,
    expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
    resendCooldownSeconds: RESEND_COOLDOWN_SECONDS
  };
}

function invalidateToken(tokenId) {
  const db = getDb();
  db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(
    new Date().toISOString(),
    tokenId
  );
}

/**
 * Verify a user's 6-digit OTP against the latest unused token in SQLite.
 */
async function verifyUserOtp({ email, otp }) {
  const db = getDb();
  const user = db.prepare('SELECT id, email, email_verified FROM users WHERE email = ?').get(email);

  if (!user) {
    throw new AppError(400, 'Invalid email address or verification code.', { code: 'OTP_INVALID' });
  }

  if (user.email_verified === 1) {
    throw new AppError(400, 'This email address is already verified. Please sign in.', {
      code: 'ALREADY_VERIFIED'
    });
  }

  const token = db
    .prepare(
      'SELECT * FROM email_verification_tokens WHERE user_id = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1'
    )
    .get(user.id);

  if (!token) {
    throw new AppError(400, 'No active verification code found. Please request a new code.', {
      code: 'OTP_NOT_FOUND'
    });
  }

  const nowIso = new Date().toISOString();
  const expiresMs = Date.parse(
    token.expires_at.includes('T') ? token.expires_at : `${token.expires_at.replace(' ', 'T')}Z`
  );

  if (Number.isNaN(expiresMs) || Date.now() > expiresMs) {
    db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?').run(nowIso, token.id);
    throw new AppError(400, 'This verification code has expired. Please request a new code.', {
      code: 'OTP_EXPIRED'
    });
  }

  if (token.attempts >= MAX_OTP_ATTEMPTS) {
    db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?').run(nowIso, token.id);
    throw new AppError(
      429,
      'Maximum verification attempts exceeded. Please request a new verification code.',
      { code: 'OTP_MAX_ATTEMPTS', attemptsRemaining: 0 }
    );
  }

  const isMatch = await bcrypt.compare(otp, token.otp_hash);
  if (!isMatch) {
    const nextAttempts = token.attempts + 1;
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      db.prepare('UPDATE email_verification_tokens SET attempts = ?, used_at = ? WHERE id = ?').run(
        nextAttempts,
        nowIso,
        token.id
      );
      throw new AppError(
        429,
        'Maximum incorrect attempts (5) reached. This code is now invalid — please request a new one.',
        { code: 'OTP_MAX_ATTEMPTS', attemptsRemaining: 0 }
      );
    }

    db.prepare('UPDATE email_verification_tokens SET attempts = ? WHERE id = ?').run(
      nextAttempts,
      token.id
    );
    const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
    throw new AppError(
      400,
      `Incorrect verification code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
      { code: 'OTP_INVALID', attemptsRemaining: remaining }
    );
  }

  const verifyTx = db.transaction(() => {
    db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?').run(nowIso, token.id);
    db.prepare('UPDATE users SET email_verified = 1, verified_at = ? WHERE id = ?').run(
      nowIso,
      user.id
    );
  });

  verifyTx();
  return { verified: true, email: user.email, verifiedAt: nowIso };
}

module.exports = {
  OTP_EXPIRY_MINUTES,
  MAX_OTP_ATTEMPTS,
  RESEND_COOLDOWN_SECONDS,
  generateSixDigitOtp,
  maskEmail,
  issueVerificationOtp,
  invalidateToken,
  verifyUserOtp
};
