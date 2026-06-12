// routes/transactions.js
const express = require('express');
const db      = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const router  = express.Router();

router.use(authMiddleware);

// GET /api/transactions — full list (auditor/admin) or own (lab_tech)
router.get('/', async (req, res) => {
  try {
    let sql = `
      SELECT t.*, c.name AS chemical_name, u.full_name AS user_name,
             i.quantity AS current_quantity
      FROM transactions t
      JOIN inventory i ON t.batch_id = i.batch_id
      JOIN chemicals c ON i.chemical_id = c.chemical_id
      JOIN users u ON t.user_id = u.user_id
    `;
    const params = [];
    if (req.user.role === 'lab_tech') {
      sql += ' WHERE t.user_id = ?';
      params.push(req.user.user_id);
    }
    sql += ' ORDER BY t.created_at DESC LIMIT 200';
    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/transactions — record usage / addition / disposal / relocation
router.post('/', requireRole('admin', 'lab_tech'), async (req, res) => {
  const { batch_id, transaction_type, quantity_changed, notes } = req.body;
  if (!batch_id || !transaction_type || quantity_changed == null)
    return res.status(400).json({ error: 'batch_id, transaction_type, quantity_changed required' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Fetch current quantity
    const [[inv]] = await conn.query('SELECT quantity FROM inventory WHERE batch_id = ?', [batch_id]);
    if (!inv) { await conn.rollback(); return res.status(404).json({ error: 'Batch not found' }); }

    let newQty = inv.quantity;
    if (transaction_type === 'usage' || transaction_type === 'disposal') {
      newQty -= Math.abs(quantity_changed);
    } else if (transaction_type === 'addition') {
      newQty += Math.abs(quantity_changed);
    }
    if (newQty < 0) {
      await conn.rollback();
      return res.status(400).json({ error: `Insufficient quantity. Available: ${inv.quantity}` });
    }

    // Update inventory (triggers fire here)
    await conn.query('UPDATE inventory SET quantity = ? WHERE batch_id = ?', [newQty, batch_id]);

    // Insert transaction record
    const [result] = await conn.query(
      'INSERT INTO transactions (batch_id, user_id, transaction_type, quantity_changed, notes) VALUES (?,?,?,?,?)',
      [batch_id, req.user.user_id, transaction_type, quantity_changed, notes || null]
    );

    await conn.commit();
    res.status(201).json({ message: 'Transaction recorded', transaction_id: result.insertId, new_quantity: newQty });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

module.exports = router;
