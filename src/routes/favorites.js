const express = require('express');
const { getDb } = require('../db/database');
const { requireApprovedUser } = require('../middleware/auth');

const router = express.Router();
router.use(requireApprovedUser);

// Favorileri listele
router.get('/', (req, res) => {
  try {
    const db = getDb();
    const favorites = db.prepare(`
      SELECT p.*, c.name AS category_name, f.created_at AS favorited_at
      FROM favorites f
      JOIN products p ON p.id = f.product_id
      JOIN categories c ON c.id = p.category_id
      WHERE f.user_id = ? AND p.is_active = 1
      ORDER BY f.created_at DESC
    `).all(req.user.id);

    res.json({ favorites, ids: favorites.map((f) => f.id) });
  } catch (err) {
    res.status(500).json({ error: 'Favoriler yüklenemedi.' });
  }
});

// Favori ekle / çıkar (Toggle)
router.post('/:productId', (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const db = getDb();

    const exists = db.prepare('SELECT id FROM favorites WHERE user_id = ? AND product_id = ?')
      .get(req.user.id, productId);

    if (exists) {
      db.prepare('DELETE FROM favorites WHERE id = ?').run(exists.id);
      return res.json({ favorited: false, message: 'Ürün favorilerden çıkarıldı.' });
    }

    const product = db.prepare('SELECT id FROM products WHERE id = ? AND is_active = 1').get(productId);
    if (!product) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    db.prepare('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)').run(req.user.id, productId);
    res.status(201).json({ favorited: true, message: 'Ürün favorilerinize eklendi.' });
  } catch (err) {
    res.status(500).json({ error: 'Favori güncellenemedi.' });
  }
});

module.exports = router;
