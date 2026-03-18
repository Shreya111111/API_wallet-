const { getDb } = require("./db");

(async () => {
  const db = await getDb();
  const tables = ["wallets", "ledger", "orders"];
  tables.forEach(t => {
    console.log(`\n--- ${t} ---`);
    const stmt = db.prepare(`SELECT * FROM ${t}`);
    while (stmt.step()) console.log(stmt.getAsObject());
    stmt.free();
  });
  process.exit(0);
})();
