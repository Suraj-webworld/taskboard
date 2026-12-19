const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const nodemailer = require('nodemailer');
const Database = require('better-sqlite3');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_for_otp_suite';

const { initDatabase, applyMigrations, setDb, closeDb, getDb } = require('../server/db');
const emailService = require('../server/services/email.service');
const { clearRateLimitStores } = require('../server/middleware/rateLimit.middleware');
const app = require('../server/app');

const sentEmails = [];
const jsonTransport = nodemailer.createTransport({ jsonTransport: true });

function installMockTransport() {
  emailService.setTransporterForTesting({
    async sendMail(mailOptions) {
      const info = await jsonTransport.sendMail(mailOptions);
      sentEmails.push({
        raw: mailOptions,
        parsed: JSON.parse(info.message)
      });
      return info;
    }
  });
}

function getLatestOtp(email) {
  const entry = [...sentEmails]
    .reverse()
    .find((m) => m.raw.to.toLowerCase() === email.toLowerCase());
  if (!entry) return null;
  const match = String(entry.raw.text || '').match(/Verification Code:\s*(\d{6})/);
  return match ? match[1] : null;
}

describe('Email OTP Verification & Migration Security Tests', () => {
  beforeEach(() => {
    sentEmails.length = 0;
    clearRateLimitStores();
    installMockTransport();
    const db = initDatabase(':memory:');
    setDb(db);
  });

  afterEach(() => {
    emailService.setTransporterForTesting(null);
    closeDb();
  });

  it('registers user as unverified, hashes OTP in DB, sends responsive HTML email, and blocks unverified login', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Maya Lin',
      email: 'maya@example.com',
      password: 'Password123!'
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.requiresVerification, true);
    assert.equal(res.body.data.token, undefined);
    assert.ok(res.body.data.verificationToken);
    assert.equal(res.body.data.otp, undefined);

    // Check DB: email_verified = 0, OTP stored hashed (never plaintext)
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get('maya@example.com');
    assert.equal(user.email_verified, 0);
    assert.equal(user.verified_at, null);

    const tokenRow = db
      .prepare('SELECT * FROM email_verification_tokens WHERE user_id = ?')
      .get(user.id);
    assert.ok(tokenRow.otp_hash.startsWith('$2'));

    const otp = getLatestOtp('maya@example.com');
    assert.match(otp, /^\d{6}$/);
    assert.notEqual(tokenRow.otp_hash, otp);

    // Check HTML email content
    const emailSent = sentEmails[sentEmails.length - 1].raw;
    assert.equal(emailSent.subject, 'Verify Your TaskBoard Account');
    assert.ok(emailSent.html.includes('TaskBoard'));
    assert.ok(emailSent.html.includes(otp));
    assert.ok(emailSent.html.includes('10 minutes'));
    assert.ok(emailSent.html.includes('Security Warning'));
    assert.ok(emailSent.html.includes('safely ignore this email'));

    // Unverified user login rejected with 403 and no JWT
    const loginAttempt = await request(app).post('/api/auth/login').send({
      email: 'maya@example.com',
      password: 'Password123!'
    });
    assert.equal(loginAttempt.status, 403);
    assert.equal(loginAttempt.body.error.details.code, 'EMAIL_VERIFICATION_REQUIRED');
    assert.equal(loginAttempt.body.data, undefined);

    // Scoped verificationToken cannot access protected board/auth routes
    const badScope = await request(app)
      .get('/api/boards')
      .set('Authorization', `Bearer ${res.body.data.verificationToken}`);
    assert.equal(badScope.status, 401);
  });

  it('verifies valid OTP once, prevents OTP reuse, and allows login afterward', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Liam Carter',
      email: 'liam@example.com',
      password: 'Password123!'
    });

    const otp = getLatestOtp('liam@example.com');

    const verifyOk = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'liam@example.com', otp });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.body.data.verified, true);

    // Reusing the same OTP must fail
    const reuse = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'liam@example.com', otp });
    assert.equal(reuse.status, 400);

    // Verified login succeeds and issues JWT
    const loginOk = await request(app).post('/api/auth/login').send({
      email: 'liam@example.com',
      password: 'Password123!'
    });
    assert.equal(loginOk.status, 200);
    assert.ok(loginOk.body.data.token);
    assert.equal(loginOk.body.data.user.email_verified, true);
  });

  it('rejects expired OTPs', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Expired User',
      email: 'expired@example.com',
      password: 'Password123!'
    });

    const otp = getLatestOtp('expired@example.com');
    const pastIso = new Date(Date.now() - 60 * 1000).toISOString();
    getDb().prepare('UPDATE email_verification_tokens SET expires_at = ?').run(pastIso);

    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'expired@example.com', otp });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details.code, 'OTP_EXPIRED');
  });

  it('enforces 5-attempt lockout on incorrect OTPs', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Brute Test',
      email: 'brute@example.com',
      password: 'Password123!'
    });

    const realOtp = getLatestOtp('brute@example.com');
    const wrongOtp = realOtp === '000000' ? '111111' : '000000';

    for (let i = 1; i <= 4; i++) {
      const failRes = await request(app)
        .post('/api/auth/verify-email')
        .send({ email: 'brute@example.com', otp: wrongOtp });
      assert.equal(failRes.status, 400);
      assert.equal(failRes.body.error.details.attemptsRemaining, 5 - i);
    }

    // 5th wrong attempt locks out the token
    const fifthFail = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'brute@example.com', otp: wrongOtp });
    assert.equal(fifthFail.status, 429);
    assert.equal(fifthFail.body.error.details.code, 'OTP_MAX_ATTEMPTS');

    // Even the real OTP is now rejected because the token was invalidated
    const realAfterLockout = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'brute@example.com', otp: realOtp });
    assert.equal(realAfterLockout.status, 400);
  });

  it('enforces 60s resend cooldown, invalidates old OTP on resend, and enforces rate limiting', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Resend User',
      email: 'resend@example.com',
      password: 'Password123!'
    });
    const firstOtp = getLatestOtp('resend@example.com');

    // Immediate resend blocked by 60s cooldown
    const tooSoon = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'resend@example.com' });
    assert.equal(tooSoon.status, 429);
    assert.equal(tooSoon.body.error.details.code, 'RESEND_COOLDOWN');

    // Backdate token created_at by 65 seconds to test valid resend
    const oldCreated = new Date(Date.now() - 65 * 1000).toISOString();
    getDb().prepare('UPDATE email_verification_tokens SET created_at = ?').run(oldCreated);

    const resendOk = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'resend@example.com' });
    assert.equal(resendOk.status, 200);
    const secondOtp = getLatestOtp('resend@example.com');
    assert.match(secondOtp, /^\d{6}$/);

    // Old OTP is invalidated (if secondOtp happens to differ, firstOtp fails; verify token row count)
    const activeCount = getDb()
      .prepare('SELECT COUNT(*) AS c FROM email_verification_tokens WHERE used_at IS NULL')
      .get().c;
    assert.equal(activeCount, 1);

    if (firstOtp !== secondOtp) {
      const tryOld = await request(app)
        .post('/api/auth/verify-email')
        .send({ email: 'resend@example.com', otp: firstOtp });
      assert.equal(tryOld.status, 400);
    }

    const tryNew = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'resend@example.com', otp: secondOtp });
    assert.equal(tryNew.status, 200);
  });

  it('allows safely changing email for an unverified user with verificationToken', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Typo User',
      email: 'typo@example.com',
      password: 'Password123!'
    });
    const verificationToken = reg.body.data.verificationToken;
    const oldOtp = getLatestOtp('typo@example.com');

    const changeRes = await request(app)
      .post('/api/auth/change-verification-email')
      .set('Authorization', `Bearer ${verificationToken}`)
      .send({ newEmail: 'corrected@example.com' });

    assert.equal(changeRes.status, 200);
    assert.equal(changeRes.body.data.email, 'corrected@example.com');
    const newOtp = getLatestOtp('corrected@example.com');

    // Old email + old OTP no longer verify
    const oldAttempt = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'typo@example.com', otp: oldOtp });
    assert.equal(oldAttempt.status, 400);

    // New email + new OTP succeeds
    const newAttempt = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'corrected@example.com', otp: newOtp });
    assert.equal(newAttempt.status, 200);
  });

  it('fails clearly with 503 if SMTP is not configured instead of faking delivery', async () => {
    emailService.setTransporterForTesting(null);
    const savedUser = process.env.SMTP_USER;
    const savedPass = process.env.SMTP_PASS;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    const res = await request(app).post('/api/auth/register').send({
      name: 'No Smtp',
      email: 'nosmtp@example.com',
      password: 'Password123!'
    });

    assert.equal(res.status, 503);
    assert.match(res.body.error.message, /not configured/i);

    // Ensure no orphaned unverified user was left behind
    const row = getDb().prepare('SELECT * FROM users WHERE email = ?').get('nosmtp@example.com');
    assert.equal(row, undefined);

    if (savedUser) process.env.SMTP_USER = savedUser;
    if (savedPass) process.env.SMTP_PASS = savedPass;
  });

  it('migrates legacy pre-upgrade SQLite databases safely without data loss or silent verification', () => {
    const legacyDb = new Database(':memory:');
    legacyDb.pragma('foreign_keys = ON');
    legacyDb.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE boards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        owner_id INTEGER NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO users (id, name, email, password_hash) VALUES (1, 'Legacy Owner', 'legacy@example.com', '$2b$10$hash');
      INSERT INTO boards (id, name, description, owner_id) VALUES (1, 'Legacy Board', 'Keep me safe', 1);
    `);

    const schemaSql = require('node:fs').readFileSync(
      require('node:path').resolve(__dirname, '../database/schema.sql'),
      'utf8'
    );
    legacyDb.exec(schemaSql);
    applyMigrations(legacyDb);

    const migratedUser = legacyDb.prepare('SELECT * FROM users WHERE id = 1').get();
    assert.equal(migratedUser.email, 'legacy@example.com');
    assert.equal(migratedUser.email_verified, 0);
    assert.equal(migratedUser.verified_at, null);

    const preservedBoard = legacyDb.prepare('SELECT * FROM boards WHERE id = 1').get();
    assert.equal(preservedBoard.name, 'Legacy Board');

    const evtTable = legacyDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'email_verification_tokens'")
      .get();
    assert.ok(evtTable);
    legacyDb.close();
  });
});
