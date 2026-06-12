// routes/notifications.js
const express = require('express');
const db      = require('../db');
const { authMiddleware } = require('../middleware/auth');
const router  = express.Router();

router.use(authMiddleware);

// GET /api/notifications
router.get('/', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT n.*, c.name AS chemical_name
       FROM notifications n
       LEFT JOIN inventory i ON n.batch_id = i.batch_id
       LEFT JOIN chemicals c ON i.chemical_id = c.chemical_id
       ORDER BY n.created_at DESC LIMIT 50`
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/notifications/unread-count
router.get('/unread-count', async (req, res) => {
  try {
    const [[{ count }]] = await db.query(
      'SELECT COUNT(*) AS count FROM notifications WHERE is_read = FALSE'
    );
    res.json({ count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/notifications/:id/read
router.patch('/:id/read', async (req, res) => {
  try {
    await db.query('UPDATE notifications SET is_read = TRUE WHERE notification_id = ?', [req.params.id]);
    res.json({ message: 'Marked as read' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/notifications/read-all
router.patch('/read-all', async (req, res) => {
  try {
    await db.query('UPDATE notifications SET is_read = TRUE');
    res.json({ message: 'All notifications marked as read' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;


// ── Locations ──────────────────────────────────────────────────
const locRouter = express.Router();
locRouter.use(authMiddleware);

locRouter.get('/', async (req, res) => {
  const [rows] = await db.query('SELECT * FROM locations ORDER BY room_number').catch(e => { throw e; });
  res.json(rows);
});
locRouter.post('/', async (req, res) => {
  const { room_number, shelf, required_temp_min, required_temp_max, description } = req.body;
  const [r] = await db.query(
    'INSERT INTO locations (room_number, shelf, required_temp_min, required_temp_max, description) VALUES (?,?,?,?,?)',
    [room_number, shelf, required_temp_min, required_temp_max, description]
  );
  res.status(201).json({ location_id: r.insertId });
});
locRouter.delete('/:id', async (req, res) => {
  await db.query('DELETE FROM locations WHERE location_id = ?', [req.params.id]);
  res.json({ message: 'Deleted' });
});

module.exports.locRouter = locRouter;


// ── Suppliers ──────────────────────────────────────────────────
const supRouter = express.Router();
supRouter.use(authMiddleware);

supRouter.get('/', async (req, res) => {
  const [rows] = await db.query('SELECT * FROM suppliers ORDER BY name');
  res.json(rows);
});
supRouter.post('/', async (req, res) => {
  const { name, contact_email, phone, address } = req.body;
  const [r] = await db.query(
    'INSERT INTO suppliers (name, contact_email, phone, address) VALUES (?,?,?,?)',
    [name, contact_email, phone, address]
  );
  res.status(201).json({ supplier_id: r.insertId });
});

module.exports.supRouter = supRouter;


// ── Dashboard Stats ────────────────────────────────────────────
const statsRouter = express.Router();
statsRouter.use(authMiddleware);

statsRouter.get('/', async (req, res) => {
  try {
    const [[totals]] = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM inventory)                                AS total_batches,
        (SELECT COUNT(*) FROM chemicals)                               AS total_chemicals,
        (SELECT COUNT(*) FROM v_low_stock)                             AS low_stock_count,
        (SELECT COUNT(*) FROM v_expiring_soon)                         AS expiring_soon_count,
        (SELECT COUNT(*) FROM notifications WHERE is_read = FALSE)     AS unread_notifications,
        (SELECT COUNT(*) FROM transactions WHERE DATE(created_at) = CURRENT_DATE) AS transactions_today
    `);
    const [hazardDist] = await db.query(`
      SELECT hazard_class, COUNT(*) AS count FROM chemicals GROUP BY hazard_class
    `);
    const [recentTx] = await db.query(`
      SELECT t.transaction_type, t.quantity_changed, t.created_at, c.name AS chemical_name, u.full_name
      FROM transactions t
      JOIN inventory i ON t.batch_id = i.batch_id
      JOIN chemicals c ON i.chemical_id = c.chemical_id
      JOIN users u ON t.user_id = u.user_id
      ORDER BY t.created_at DESC LIMIT 5
    `);
    res.json({ totals, hazardDist, recentTx });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports.statsRouter = statsRouter;
