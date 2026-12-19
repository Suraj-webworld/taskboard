const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const config = require('./config');

let dbInstance = null;

/**
 * Safely migrate existing SQLite databases to include authentication
 * metadata on `users` without deleting or overwriting existing user data.
 * Existing pre-migration users retain email_verified = 0 unless explicitly
 * updated via database/migrate.js policy flags.
 * @param {Database} db
 */
function applyMigrations(db) {
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  const columnNames = new Set(userColumns.map((col) => col.name));

  const migrateTx = db.transaction(() => {
    if (!columnNames.has('email_verified')) {
      db.exec(
        'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1))'
      );
    }
    if (!columnNames.has('verified_at')) {
      db.exec('ALTER TABLE users ADD COLUMN verified_at DATETIME DEFAULT NULL');
    }
    if (!columnNames.has('auth_version')) {
      db.exec('ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
    }
  });

  migrateTx();
}

/**
 * Resolve and initialize the SQLite database connection.
 * Enables PRAGMA foreign_keys = ON, applies schema.sql, and runs safe migrations.
 * @param {string} [customDbPath] Optional override path (used by tests)
 * @returns {Database} better-sqlite3 database instance
 */
function initDatabase(customDbPath) {
  const dbPath = customDbPath || config.dbPath;

  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }

  const schemaPath = path.resolve(__dirname, '../database/schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schemaSql);
  applyMigrations(db);

  return db;
}

/**
 * Get the singleton database instance (lazily initialized).
 * @returns {Database}
 */
function getDb() {
  if (!dbInstance) {
    dbInstance = initDatabase();
  }
  return dbInstance;
}

/**
 * Override the singleton instance (primarily for isolated integration tests).
 * @param {Database} db
 */
function setDb(db) {
  if (dbInstance && dbInstance !== db) {
    try {
      dbInstance.close();
    } catch (_) {
      // Ignore already closed connections
    }
  }
  dbInstance = db;
}

/**
 * Close the active database connection cleanly.
 */
function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = {
  initDatabase,
  applyMigrations,
  getDb,
  setDb,
  closeDb
};
