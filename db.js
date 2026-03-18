const initSqlJs = require("sql.js");
const fs = require("fs");
const path = require("path");

const DB_PATH = path.join(__dirname, "wallet.db");

let db;

async function getDb() {
  if (db) return db;
  const SQL = await initSqlJs();
  db = fs.existsSync(DB_PATH)
    ? new SQL.Database(fs.readFileSync(DB_PATH))
    : new SQL.Database();

  db.run(`
    CREATE TABLE IF NOT EXISTS wallets (
      client_id TEXT PRIMARY KEY,
      balance   REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS ledger (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id  TEXT NOT NULL,
      type       TEXT NOT NULL,
      amount     REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS orders (
      id             TEXT PRIMARY KEY,
      client_id      TEXT NOT NULL,
      amount         REAL NOT NULL,
      status         TEXT NOT NULL DEFAULT 'created',
      fulfillment_id TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  save();
  return db;
}

function save() {
  fs.writeFileSync(DB_PATH, Buffer.from(db.export()));
}

module.exports = { getDb, save };
