// routes/inventory.js
const express = require('express');
const db      = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const router  = express.Router();

router.use(authMiddleware);

// GET /api/inventory — full dashboard view
router.get('/', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM v_inventory_dashboard ORDER BY chemical_name');
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/inventory/low-stock
router.get('/low-stock', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM v_low_stock');
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/inventory/expiring-soon
router.get('/expiring-soon', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM v_expiring_soon');
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/inventory/:id
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT * FROM v_inventory_dashboard WHERE batch_id = ?', [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Batch not found' });
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/inventory — add new batch
router.post('/', requireRole('admin', 'lab_tech'), async (req, res) => {
  const { chemical_id, location_id, quantity, unit, reorder_level, expiry_date } = req.body;
  if (!chemical_id || !location_id || quantity == null)
    return res.status(400).json({ error: 'chemical_id, location_id, quantity required' });
  try {
    const [result] = await db.query(
      'INSERT INTO inventory (chemical_id, location_id, quantity, unit, reorder_level, expiry_date) VALUES (?,?,?,?,?,?)',
      [chemical_id, location_id, quantity, unit || 'g', reorder_level || 100, expiry_date || null]
    );
    res.status(201).json({ message: 'Batch added', batch_id: result.insertId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/inventory/:id — update quantity / location
router.put('/:id', requireRole('admin', 'lab_tech'), async (req, res) => {
  const { quantity, location_id, reorder_level, expiry_date } = req.body;
  try {
    await db.query(
      'UPDATE inventory SET quantity=?, location_id=?, reorder_level=?, expiry_date=? WHERE batch_id=?',
      [quantity, location_id, reorder_level, expiry_date, req.params.id]
    );
    res.json({ message: 'Inventory updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/inventory/:id — admin only
router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.query('DELETE FROM inventory WHERE batch_id = ?', [req.params.id]);
    res.json({ message: 'Batch deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
