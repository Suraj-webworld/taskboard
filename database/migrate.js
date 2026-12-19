/**
 * Safe, idempotent SQLite migration script for existing TaskBoard databases.
 *
 * Migration Policy:
 * - Preserves all existing users, boards, columns, tasks, comments, and activity logs.
 * - Adds authentication metadata to `users`, plus separate email-verification
 *   and password-reset token tables and indexes.
 * - Existing accounts are NOT silently auto-verified by default; they remain unverified
 *   until they complete OTP verification via POST /api/auth/resend-verification.
 * - Optional explicit flags:
 *     --verify-demo-accounts   Marks only the synthetic @taskboard.dev sample accounts verified.
 *     --grandfather-existing   Explicitly verifies all pre-existing unverified users.
 */
const { initDatabase } = require('../server/db');

const DEMO_EMAILS = ['alice@taskboard.dev', 'bob@taskboard.dev', 'charlie@taskboard.dev'];

function run() {
  const args = process.argv.slice(2);
  const verifyDemo = args.includes('--verify-demo-accounts');
  const grandfatherAll = args.includes('--grandfather-existing');

  const db = initDatabase();
  const nowIso = new Date().toISOString();

  if (verifyDemo) {
    const placeholders = DEMO_EMAILS.map(() => '?').join(', ');
    const info = db
      .prepare(
        `UPDATE users SET email_verified = 1, verified_at = COALESCE(verified_at, ?) WHERE email IN (${placeholders}) AND email_verified = 0`
      )
      .run(nowIso, ...DEMO_EMAILS);
    console.log(`Explicitly verified ${info.changes} synthetic demo account(s).`);
  }

  if (grandfatherAll) {
    const info = db
      .prepare(
        'UPDATE users SET email_verified = 1, verified_at = COALESCE(verified_at, ?) WHERE email_verified = 0'
      )
      .run(nowIso);
    console.log(`Explicitly grandfathered ${info.changes} existing user account(s).`);
  }

  const users = db
    .prepare('SELECT id, name, email, email_verified, verified_at FROM users ORDER BY id ASC')
    .all();

  const tokenTableExists = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'email_verification_tokens'"
    )
    .get();
  const resetTableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'password_reset_tokens'")
    .get();

  console.log('Migration complete. email_verification_tokens table present:', Boolean(tokenTableExists));
  console.log('password_reset_tokens table present:', Boolean(resetTableExists));
  console.table(users);
  db.close();
}

run();
