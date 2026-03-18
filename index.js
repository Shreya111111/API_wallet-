const express = require("express");
const axios = require("axios");
const { randomUUID } = require("crypto");
const { getDb, save } = require("./db");

const app = express();
app.use((req, res, next) => { res.header("Access-Control-Allow-Origin", "*"); res.header("Access-Control-Allow-Headers", "Content-Type, client-id"); next(); });
app.use(express.json());

function query(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function run(db, sql, params = []) {
  db.run(sql, params);
  save();
}

function ensureWallet(db, clientId) {
  run(db, "INSERT OR IGNORE INTO wallets (client_id, balance) VALUES (?, 0)", [clientId]);
}

// POST /admin/wallet/credit
app.post("/admin/wallet/credit", async (req, res) => {
  const { client_id, amount } = req.body;
  if (!client_id || !amount || amount <= 0)
    return res.status(400).json({ error: "Invalid client_id or amount" });

  const db = await getDb();
  ensureWallet(db, client_id);
  run(db, "UPDATE wallets SET balance = balance + ? WHERE client_id = ?", [amount, client_id]);
  run(db, "INSERT INTO ledger (client_id, type, amount) VALUES (?, 'credit', ?)", [client_id, amount]);

  const [{ balance }] = query(db, "SELECT balance FROM wallets WHERE client_id = ?", [client_id]);
  res.json({ client_id, balance });
});

// POST /admin/wallet/debit
app.post("/admin/wallet/debit", async (req, res) => {
  const { client_id, amount } = req.body;
  if (!client_id || !amount || amount <= 0)
    return res.status(400).json({ error: "Invalid client_id or amount" });

  const db = await getDb();
  ensureWallet(db, client_id);
  const [wallet] = query(db, "SELECT balance FROM wallets WHERE client_id = ?", [client_id]);
  if (wallet.balance < amount)
    return res.status(400).json({ error: "Insufficient balance" });

  run(db, "UPDATE wallets SET balance = balance - ? WHERE client_id = ?", [amount, client_id]);
  run(db, "INSERT INTO ledger (client_id, type, amount) VALUES (?, 'debit', ?)", [client_id, amount]);

  const [{ balance }] = query(db, "SELECT balance FROM wallets WHERE client_id = ?", [client_id]);
  res.json({ client_id, balance });
});

// POST /orders
app.post("/orders", async (req, res) => {
  const client_id = req.headers["client-id"];
  const { amount } = req.body;
  if (!client_id) return res.status(400).json({ error: "Missing client-id header" });
  if (!amount || amount <= 0) return res.status(400).json({ error: "Invalid amount" });

  const db = await getDb();
  ensureWallet(db, client_id);

  const [wallet] = query(db, "SELECT balance FROM wallets WHERE client_id = ?", [client_id]);
  if (wallet.balance < amount)
    return res.status(400).json({ error: "Insufficient balance" });

  const order_id = randomUUID();
  run(db, "UPDATE wallets SET balance = balance - ? WHERE client_id = ?", [amount, client_id]);
  run(db, "INSERT INTO ledger (client_id, type, amount) VALUES (?, 'debit', ?)", [client_id, amount]);
  run(db, "INSERT INTO orders (id, client_id, amount) VALUES (?, ?, ?)", [order_id, client_id, amount]);

  try {
    const { data } = await axios.post("https://jsonplaceholder.typicode.com/posts", {
      userId: client_id,
      title: order_id,
    });
    run(db, "UPDATE orders SET fulfillment_id = ? WHERE id = ?", [String(data.id), order_id]);
  } catch {
    // fulfillment failed; order still created
  }

  const [order] = query(db, "SELECT * FROM orders WHERE id = ?", [order_id]);
  res.status(201).json(order);
});

// GET /orders/:order_id
app.get("/orders/:order_id", async (req, res) => {
  const client_id = req.headers["client-id"];
  if (!client_id) return res.status(400).json({ error: "Missing client-id header" });

  const db = await getDb();
  const rows = query(db, "SELECT * FROM orders WHERE id = ? AND client_id = ?", [req.params.order_id, client_id]);
  if (!rows.length) return res.status(404).json({ error: "Order not found" });
  res.json(rows[0]);
});

// GET /wallet/balance
app.get("/wallet/balance", async (req, res) => {
  const client_id = req.headers["client-id"];
  if (!client_id) return res.status(400).json({ error: "Missing client-id header" });

  const db = await getDb();
  ensureWallet(db, client_id);
  const [{ balance }] = query(db, "SELECT balance FROM wallets WHERE client_id = ?", [client_id]);
  res.json({ client_id, balance });
});

app.get("/", (req, res) => res.sendFile(__dirname + "/test.html"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
