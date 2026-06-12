// routes/chemicals.js
const express = require('express');
const db      = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const router  = express.Router();

router.use(authMiddleware);

// GET /api/chemicals — list all
router.get('/', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT c.*, s.name AS supplier_name
       FROM chemicals c LEFT JOIN suppliers s ON c.supplier_id = s.supplier_id
       ORDER BY c.name`
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/chemicals/:id
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT c.*, s.name AS supplier_name
       FROM chemicals c LEFT JOIN suppliers s ON c.supplier_id = s.supplier_id
       WHERE c.chemical_id = ?`, [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/chemicals — admin / lab_tech
router.post('/', requireRole('admin', 'lab_tech'), async (req, res) => {
  const { name, formula, cas_number, hazard_class, msds_link, supplier_id } = req.body;
  if (!name) return res.status(400).json({ error: 'Chemical name required' });
  try {
    const [result] = await db.query(
      'INSERT INTO chemicals (name, formula, cas_number, hazard_class, msds_link, supplier_id) VALUES (?,?,?,?,?,?)',
      [name, formula, cas_number, hazard_class || 'none', msds_link, supplier_id || null]
    );
    res.status(201).json({ message: 'Chemical added', chemical_id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'CAS number already exists' });
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/chemicals/:id
router.put('/:id', requireRole('admin', 'lab_tech'), async (req, res) => {
  const { name, formula, cas_number, hazard_class, msds_link, supplier_id } = req.body;
  try {
    await db.query(
      'UPDATE chemicals SET name=?, formula=?, cas_number=?, hazard_class=?, msds_link=?, supplier_id=? WHERE chemical_id=?',
      [name, formula, cas_number, hazard_class, msds_link, supplier_id, req.params.id]
    );
    res.json({ message: 'Chemical updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/chemicals/:id — admin only
router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.query('DELETE FROM chemicals WHERE chemical_id = ?', [req.params.id]);
    res.json({ message: 'Chemical deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
