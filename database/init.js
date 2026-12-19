const fs = require('fs');
const path = require('path');
const { initDatabase } = require('../server/db');

function run() {
  const args = process.argv.slice(2);
  const shouldSeed = args.includes('--seed');
  const shouldReset = args.includes('--reset');

  const db = initDatabase();

  if (shouldReset) {
    console.log('Resetting database tables...');
    db.exec(`
      PRAGMA foreign_keys = OFF;
      DROP TABLE IF EXISTS password_reset_tokens;
      DROP TABLE IF EXISTS email_verification_tokens;
      DROP TABLE IF EXISTS activity_log;
      DROP TABLE IF EXISTS comments;
      DROP TABLE IF EXISTS tasks;
      DROP TABLE IF EXISTS columns;
      DROP TABLE IF EXISTS board_members;
      DROP TABLE IF EXISTS boards;
      DROP TABLE IF EXISTS users;
      PRAGMA foreign_keys = ON;
    `);
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    db.exec(schemaSql);
    console.log('Database schema recreated.');
  }

  if (shouldSeed) {
    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    if (userCount > 0 && !shouldReset) {
      console.log('Database already contains data. Use "--reset --seed" to wipe and re-seed.');
    } else {
      const seedSql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
      db.exec(seedSql);
      console.log('Seed data inserted successfully.');
    }
  }

  const counts = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    boards: db.prepare('SELECT COUNT(*) AS c FROM boards').get().c,
    columns: db.prepare('SELECT COUNT(*) AS c FROM columns').get().c,
    tasks: db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c,
    comments: db.prepare('SELECT COUNT(*) AS c FROM comments').get().c
  };
  console.log('Database summary:', counts);
  db.close();
}

run();
