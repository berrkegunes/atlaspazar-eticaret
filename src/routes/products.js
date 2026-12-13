const express = require('express');
const { getDb } = require('../db/database');
const { optionalAuth, requireApprovedUser } = require('../middleware/auth');

const router = express.Router();

// Kategorileri listele (Herkese açık — Yetkisiz kullanıcılar gezebilir)
router.get('/categories', (_req, res) => {
  try {
    const db = getDb();
    const categories = db.prepare(`
      SELECT c.*,
             COUNT(CASE WHEN p.is_active = 1 THEN 1 END) AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.id ASC
    `).all();
    res.json({ categories });
  } catch (err) {
    res.status(500).json({ error: 'Kategoriler yüklenemedi.' });
  }
});

// Aktif ürünleri filtrele, ara ve sırala (Herkese açık — Satıştan kaldırılanlar gizlenir)
router.get('/products', optionalAuth, (req, res) => {
  try {
    const db = getDb();
    const {
      q = '',
      category = '',
      minPrice = '',
      maxPrice = '',
      inStock = '',
      featured = '',
      sort = 'featured'
    } = req.query;

    const conditions = ['p.is_active = 1'];
    const params = [];

    if (String(q).trim()) {
      const term = `%${String(q).trim().toLowerCase()}%`;
      conditions.push('(LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(c.name) LIKE ?)');
      params.push(term, term, term, term);
    }

    if (String(category).trim() && category !== 'all') {
      if (/^\d+$/.test(String(category))) {
        conditions.push('p.category_id = ?');
        params.push(Number(category));
      } else {
        conditions.push('c.slug = ?');
        params.push(String(category).trim());
      }
    }

    if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
      conditions.push('p.price >= ?');
      params.push(Number(minPrice));
    }
    if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
      conditions.push('p.price <= ?');
      params.push(Number(maxPrice));
    }
    if (inStock === '1' || inStock === 'true') {
      conditions.push('p.stock > 0');
    }
    if (featured === '1' || featured === 'true') {
      conditions.push('p.is_featured = 1');
    }

    let orderClause = 'p.is_featured DESC, p.id DESC';
    switch (sort) {
      case 'price_asc':
        orderClause = 'p.price ASC';
        break;
      case 'price_desc':
        orderClause = 'p.price DESC';
        break;
      case 'newest':
        orderClause = 'p.created_at DESC, p.id DESC';
        break;
      case 'rating':
        orderClause = 'avg_rating DESC, review_count DESC';
        break;
      case 'name_asc':
        orderClause = 'p.name ASC';
        break;
      default:
        orderClause = 'p.is_featured DESC, p.id ASC';
    }

    const sql = `
      SELECT p.*,
             c.name AS category_name,
             c.slug AS category_slug,
             COALESCE(ROUND(AVG(r.rating), 1), 0) AS avg_rating,
             COUNT(DISTINCT r.id) AS review_count
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN reviews r ON r.product_id = p.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY p.id
      ORDER BY ${orderClause}
    `;

    const rows = db.prepare(sql).all(...params);
    const products = rows.map((row) => ({
      ...row,
      specs: safeParseJson(row.specs_json)
    }));

    res.json({ products, total: products.length });
  } catch (err) {
    res.status(500).json({ error: 'Ürünler listelenirken hata oluştu.' });
  }
});

// Tekil ürün detayı + yorumlar (Herkese açık)
router.get('/products/:id', optionalAuth, (req, res) => {
  try {
    const db = getDb();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Geçersiz ürün kimliği.' });
    }

    const product = db.prepare(`
      SELECT p.*,
             c.name AS category_name,
             c.slug AS category_slug,
             COALESCE(ROUND(AVG(r.rating), 1), 0) AS avg_rating,
             COUNT(DISTINCT r.id) AS review_count
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN reviews r ON r.product_id = p.id
      WHERE p.id = ? AND (p.is_active = 1 OR ? = 'admin')
      GROUP BY p.id
    `).get(id, req.user?.role || '');

    if (!product) {
      return res.status(404).json({ error: 'Ürün bulunamadı veya satıştan kaldırılmış.' });
    }

    const reviews = db.prepare(`
      SELECT r.id, r.rating, r.comment, r.created_at, u.full_name AS author_name
      FROM reviews r
      JOIN users u ON u.id = r.user_id
      WHERE r.product_id = ?
      ORDER BY r.created_at DESC
    `).all(id);

    res.json({
      product: { ...product, specs: safeParseJson(product.specs_json) },
      reviews
    });
  } catch (err) {
    res.status(500).json({ error: 'Ürün detayı yüklenemedi.' });
  }
});

// Ürün değerlendirmesi ekle / güncelle (Sadece onaylı kullanıcılar)
router.post('/products/:id/reviews', requireApprovedUser, (req, res) => {
  try {
    const db = getDb();
    const productId = Number(req.params.id);
    const { rating, comment } = req.body || {};

    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({ error: 'Puan 1 ile 5 arasında tam sayı olmalıdır.' });
    }
    if (!comment || String(comment).trim().length < 3) {
      return res.status(400).json({ error: 'Lütfen en az 3 karakterlik bir yorum yazınız.' });
    }

    const product = db.prepare('SELECT id FROM products WHERE id = ? AND is_active = 1').get(productId);
    if (!product) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    db.prepare(`
      INSERT INTO reviews (user_id, product_id, rating, comment)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, product_id)
      DO UPDATE SET rating = excluded.rating, comment = excluded.comment, created_at = datetime('now', 'localtime')
    `).run(req.user.id, productId, numRating, String(comment).trim());

    res.status(201).json({ message: 'Değerlendirmeniz kaydedildi. Teşekkürler!' });
  } catch (err) {
    res.status(500).json({ error: 'Yorum eklenirken hata oluştu.' });
  }
});

function safeParseJson(str) {
  try {
    return JSON.parse(str || '{}');
  } catch (_) {
    return {};
  }
}

module.exports = router;
