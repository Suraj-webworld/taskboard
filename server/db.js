const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const config = require('./config');

let dbInstance = null;

/**
 * Resolve and initialize the SQLite database connection.
 * Enables PRAGMA foreign_keys = ON and applies schema.sql if needed.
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
  getDb,
  setDb,
  closeDb
};
