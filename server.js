// server.js — Autonomous Chemical Record Keeper API
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();

// ── Middleware ─────────────────────────────────────────────────
app.use(cors({ origin: "*" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend static files
app.use(express.static(__dirname));

// ── Routes ─────────────────────────────────────────────────────
const authRoutes = require("./routes/auth");
const chemicalRoutes = require("./routes/chemicals");
const inventoryRoutes = require("./routes/inventory");
const transactionRoutes = require("./routes/transactions");
const notifModule = require("./routes/notifications");

app.use("/api/auth", authRoutes);
app.use("/api/chemicals", chemicalRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/notifications", notifModule);
app.use("/api/locations", notifModule.locRouter);
app.use("/api/suppliers", notifModule.supRouter);
app.use("/api/dashboard", notifModule.statsRouter);

// Audit history (read-only)
const db = require("./db");
const { authMiddleware } = require("./middleware/auth");
app.get("/api/history", authMiddleware, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT h.*, c.name AS chemical_name, u.full_name AS changed_by_name
      FROM inventory_history h
      LEFT JOIN inventory i ON h.batch_id = i.batch_id
      LEFT JOIN chemicals c ON i.chemical_id = c.chemical_id
      LEFT JOIN users u ON h.changed_by = u.user_id
      ORDER BY h.changed_at DESC LIMIT 100
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fallback → serve index.html for SPA routing
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ── Start ──────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(
    `\n🚀  Chemical Record Keeper running at http://localhost:${PORT}`,
  );
  console.log(`📋  API base: http://localhost:${PORT}/api`);
  console.log(`🔑  Login: POST /api/auth/login\n`);
});
