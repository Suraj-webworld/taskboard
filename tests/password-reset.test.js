const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const nodemailer = require('nodemailer');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_for_password_reset_suite';

const { initDatabase, setDb, closeDb, getDb } = require('../server/db');
const emailService = require('../server/services/email.service');
const { clearRateLimitStores } = require('../server/middleware/rateLimit.middleware');
const app = require('../server/app');

const sentEmails = [];
const jsonTransport = nodemailer.createTransport({ jsonTransport: true });

function installMockTransport() {
  emailService.setTransporterForTesting({
    async sendMail(mailOptions) {
      const info = await jsonTransport.sendMail(mailOptions);
      sentEmails.push(mailOptions);
      return info;
    }
  });
}

function getLatestOtp(email, subject) {
  const message = [...sentEmails]
    .reverse()
    .find(
      (item) =>
        item.subject === subject &&
        String(item.to).toLowerCase().includes(email.toLowerCase())
    );
  if (!message) return null;
  const pattern =
    subject === 'Reset Your TaskBoard Password'
      ? /Password reset code:\s*(\d{6})/i
      : /Verification Code:\s*(\d{6})/;
  const match = String(message.text || '').match(pattern);
  return match ? match[1] : null;
}

async function createVerifiedUser(email, password = 'Password123!') {
  const register = await request(app).post('/api/auth/register').send({
    name: 'Reset Test User',
    email,
    password
  });
  assert.equal(register.status, 201);

  const verificationCode = getLatestOtp(email, 'Verify Your TaskBoard Account');
  assert.ok(verificationCode);
  const verify = await request(app).post('/api/auth/verify-email').send({
    email,
    otp: verificationCode
  });
  assert.equal(verify.status, 200);

  const login = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(login.status, 200);
  return { user: login.body.data.user, sessionToken: login.body.data.token };
}

async function requestReset(email) {
  return request(app).post('/api/auth/forgot-password').send({ email });
}

describe('Password recovery and reset security', () => {
  beforeEach(() => {
    sentEmails.length = 0;
    clearRateLimitStores();
    installMockTransport();
    setDb(initDatabase(':memory:'));
  });

  afterEach(() => {
    emailService.setTransporterForTesting(null);
    closeDb();
  });

  it('sends a generic response and a hashed, expiring reset code by email', async () => {
    const email = 'recovery@example.com';
    await createVerifiedUser(email);

    const unknown = await requestReset('unknown@example.com');
    const known = await requestReset(email);
    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.deepEqual(unknown.body.data, known.body.data);
    assert.equal(known.body.data.resetToken, undefined);
    assert.match(known.body.message, /If an eligible account exists/i);

    const user = getDb().prepare('SELECT id FROM users WHERE email = ?').get(email);
    const row = getDb()
      .prepare('SELECT * FROM password_reset_tokens WHERE user_id = ?')
      .get(user.id);
    const otp = getLatestOtp(email, 'Reset Your TaskBoard Password');
    assert.match(otp, /^\d{6}$/);
    assert.notEqual(row.otp_hash, otp);
    assert.ok(row.otp_hash.startsWith('$2'));
    assert.equal(row.attempts, 0);
    assert.equal(row.reset_token_hash, null);
    assert.ok(Date.parse(row.expires_at) > Date.now());
    assert.ok(Date.parse(row.expires_at) <= Date.now() + 10 * 60 * 1000 + 1000);

    const mail = sentEmails.find((item) => item.subject === 'Reset Your TaskBoard Password');
    assert.ok(mail.html.includes('TaskBoard'));
    assert.ok(mail.html.includes(otp));
    assert.ok(mail.html.includes('10 minutes'));
    assert.ok(mail.html.includes('Security warning'));
    assert.ok(mail.html.includes('did not request'));
  });

  it('requires verified email, consumes OTP and authorization once, updates password, and revokes sessions', async () => {
    const email = 'complete@example.com';
    const { user, sessionToken } = await createVerifiedUser(email);
    await requestReset(email);
    const otp = getLatestOtp(email, 'Reset Your TaskBoard Password');

    const verified = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp });
    assert.equal(verified.status, 200);
    const resetToken = verified.body.data.resetToken;
    assert.match(resetToken, /^[a-f0-9]{64}$/);

    const row = getDb()
      .prepare('SELECT * FROM password_reset_tokens WHERE user_id = ?')
      .get(user.id);
    assert.ok(row.used_at);
    assert.notEqual(row.reset_token_hash, resetToken);
    assert.equal(row.reset_token_hash.length, 64);
    assert.equal(row.reset_completed_at, null);

    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ resetToken, password: 'NewPassword456!' });
    assert.equal(reset.status, 200);
    assert.equal(
      reset.body.message,
      'Password reset successfully. Please log in with your new password.'
    );

    const oldPasswordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });
    assert.equal(oldPasswordLogin.status, 401);

    const newPasswordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'NewPassword456!' });
    assert.equal(newPasswordLogin.status, 200);

    const oldSession = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionToken}`);
    assert.equal(oldSession.status, 401);

    const reusedToken = await request(app)
      .post('/api/auth/reset-password')
      .send({ resetToken, password: 'AnotherPassword789!' });
    assert.equal(reusedToken.status, 401);

    const completed = getDb()
      .prepare('SELECT reset_completed_at, reset_token_hash FROM password_reset_tokens WHERE id = ?')
      .get(row.id);
    assert.ok(completed.reset_completed_at);
    assert.equal(completed.reset_token_hash, null);
  });

  it('expires OTPs and requires an unexpired reset authorization token', async () => {
    const email = 'expiry@example.com';
    const { user } = await createVerifiedUser(email);
    await requestReset(email);
    const otp = getLatestOtp(email, 'Reset Your TaskBoard Password');
    getDb()
      .prepare('UPDATE password_reset_tokens SET expires_at = ? WHERE user_id = ?')
      .run(new Date(Date.now() - 1000).toISOString(), user.id);

    const expiredOtp = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp });
    assert.equal(expiredOtp.status, 400);
    assert.equal(expiredOtp.body.error.details.code, 'OTP_EXPIRED');

    getDb()
      .prepare('UPDATE password_reset_tokens SET created_at = ? WHERE user_id = ?')
      .run(new Date(Date.now() - 61 * 1000).toISOString(), user.id);
    await request(app).post('/api/auth/resend-reset-otp').send({ email });
    const newOtp = getLatestOtp(email, 'Reset Your TaskBoard Password');
    const verified = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp: newOtp });
    assert.equal(verified.status, 200);

    getDb()
      .prepare('UPDATE password_reset_tokens SET reset_token_expires_at = ? WHERE user_id = ?')
      .run(new Date(Date.now() - 1000).toISOString(), user.id);
    const expiredAuthorization = await request(app)
      .post('/api/auth/reset-password')
      .send({ resetToken: verified.body.data.resetToken, password: 'StrongPassword456!' });
    assert.equal(expiredAuthorization.status, 401);
    assert.equal(expiredAuthorization.body.error.details.code, 'RESET_TOKEN_INVALID');
  });

  it('locks a code after five incorrect attempts and invalidates it on resend', async () => {
    const email = 'attempts@example.com';
    const { user } = await createVerifiedUser(email);
    await requestReset(email);
    const oldOtp = getLatestOtp(email, 'Reset Your TaskBoard Password');
    const wrongOtp = oldOtp === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/verify-reset-otp')
        .send({ email, otp: wrongOtp });
      assert.equal(response.status, 400);
      assert.equal(response.body.error.details.attemptsRemaining, 5 - attempt);
    }
    const fifthAttempt = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp: wrongOtp });
    assert.equal(fifthAttempt.status, 429);
    assert.equal(fifthAttempt.body.error.details.code, 'OTP_MAX_ATTEMPTS');

    const oldCodeRejected = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp: oldOtp });
    assert.equal(oldCodeRejected.status, 400);

    getDb()
      .prepare(
        `UPDATE password_reset_tokens SET created_at = ?
         WHERE id = (SELECT id FROM password_reset_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1)`
      )
      .run(new Date(Date.now() - 61 * 1000).toISOString(), user.id);
    const resend = await request(app).post('/api/auth/resend-reset-otp').send({ email });
    assert.equal(resend.status, 200);
    const newOtp = getLatestOtp(email, 'Reset Your TaskBoard Password');
    assert.notEqual(newOtp, oldOtp);
    const rows = getDb()
      .prepare('SELECT used_at FROM password_reset_tokens WHERE user_id = ? ORDER BY id ASC')
      .all(user.id);
    assert.ok(rows.every((row) => row.used_at));

    const verifiedNewCode = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp: newOtp });
    assert.equal(verifiedNewCode.status, 200);
  });

  it('does not make unverified users eligible and rate-limits public recovery requests', async () => {
    const email = 'unverified@example.com';
    const register = await request(app).post('/api/auth/register').send({
      name: 'Unverified User',
      email,
      password: 'Password123!'
    });
    assert.equal(register.status, 201);
    const user = getDb().prepare('SELECT id, email_verified FROM users WHERE email = ?').get(email);

    const response = await requestReset(email);
    assert.equal(response.status, 200);
    assert.equal(user.email_verified, 0);
    assert.equal(
      getDb().prepare('SELECT COUNT(*) AS count FROM password_reset_tokens WHERE user_id = ?').get(user.id)
        .count,
      0
    );

    clearRateLimitStores();
    for (let count = 0; count < 10; count += 1) {
      assert.equal((await requestReset(`visitor${count}@example.com`)).status, 200);
    }
    const limited = await requestReset('visitor10@example.com');
    assert.equal(limited.status, 429);
  });

  it('does not permit reset by email and OTP alone or accept a weak password', async () => {
    const email = 'validation@example.com';
    await createVerifiedUser(email);
    await requestReset(email);
    const otp = getLatestOtp(email, 'Reset Your TaskBoard Password');

    const otpOnly = await request(app)
      .post('/api/auth/reset-password')
      .send({ email, otp, password: 'StrongPassword456!' });
    assert.equal(otpOnly.status, 400);

    const verified = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp });
    assert.equal(verified.status, 200);
    const weakPassword = await request(app)
      .post('/api/auth/reset-password')
      .send({ resetToken: verified.body.data.resetToken, password: 'password' });
    assert.equal(weakPassword.status, 400);
  });
});
