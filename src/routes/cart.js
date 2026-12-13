const express = require('express');
const { getDb } = require('../db/database');
const { requireApprovedUser } = require('../middleware/auth');

const router = express.Router();

// Sepetteki ürünleri hesaplayıp döndüren yardımcı fonksiyon
function buildCartResponse(db, userId) {
  const items = db.prepare(`
    SELECT ci.id, ci.product_id, ci.quantity, ci.added_at,
           p.name, p.price, p.old_price, p.stock, p.image_url, p.is_active, p.sku,
           c.name AS category_name
    FROM cart_items ci
    JOIN products p ON p.id = ci.product_id
    JOIN categories c ON c.id = p.category_id
    WHERE ci.user_id = ?
    ORDER BY ci.added_at DESC
  `).all(userId);

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const shippingFee = subtotal === 0 || subtotal >= 1000 ? 0 : 79.9;

  return {
    items,
    summary: {
      itemCount,
      subtotal: Number(subtotal.toFixed(2)),
      shippingFee,
      freeShippingThreshold: 1000,
      total: Number((subtotal + shippingFee).toFixed(2))
    }
  };
}

// Tüm sepet rotaları SADECE ONAYLI kullanıcılar içindir (yetkisiz kullanıcılar 401/403 alır)
router.use(requireApprovedUser);

// Sepeti getir
router.get('/', (req, res) => {
  try {
    const db = getDb();
    res.json(buildCartResponse(db, req.user.id));
  } catch (err) {
    res.status(500).json({ error: 'Sepet yüklenemedi.' });
  }
});

// Sepete ürün ekle (miktar seçerek)
router.post('/', (req, res) => {
  try {
    const { product_id, quantity = 1 } = req.body || {};
    const productId = Number(product_id);
    const qty = Number(quantity);

    if (!Number.isInteger(productId) || !Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'Geçerli bir ürün ve miktar (en az 1) seçiniz.' });
    }

    const db = getDb();
    const product = db.prepare('SELECT id, name, stock, is_active FROM products WHERE id = ?').get(productId);
    if (!product || product.is_active !== 1) {
      return res.status(404).json({ error: 'Bu ürün şu anda satışta değil.' });
    }
    if (product.stock < 1) {
      return res.status(400).json({ error: 'Bu ürünün stoğu tükenmiştir.' });
    }

    const existing = db.prepare('SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.id, productId);

    const nextQty = (existing ? existing.quantity : 0) + qty;
    if (nextQty > product.stock) {
      return res.status(400).json({
        error: `Stok yetersiz. "${product.name}" için en fazla ${product.stock} adet ekleyebilirsiniz.`
      });
    }

    if (existing) {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(nextQty, existing.id);
    } else {
      db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)').run(
        req.user.id,
        productId,
        qty
      );
    }

    res.status(201).json({
      message: `"${product.name}" sepetinize eklendi.`,
      ...buildCartResponse(db, req.user.id)
    });
  } catch (err) {
    res.status(500).json({ error: 'Ürün sepete eklenirken hata oluştu.' });
  }
});

// Sepetteki ürün miktarını güncelle
router.put('/:productId', (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const qty = Number(req.body?.quantity);

    if (!Number.isInteger(productId) || !Number.isInteger(qty)) {
      return res.status(400).json({ error: 'Geçersiz ürün veya miktar.' });
    }

    const db = getDb();
    if (qty <= 0) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(req.user.id, productId);
      return res.json({ message: 'Ürün sepetten çıkarıldı.', ...buildCartResponse(db, req.user.id) });
    }

    const product = db.prepare('SELECT id, name, stock, is_active FROM products WHERE id = ?').get(productId);
    if (!product || product.is_active !== 1) {
      return res.status(400).json({ error: 'Bu ürün satıştan kaldırılmış.' });
    }
    if (qty > product.stock) {
      return res.status(400).json({ error: `Maksimum stok miktarı: ${product.stock} adet.` });
    }

    db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?').run(
      qty,
      req.user.id,
      productId
    );

    res.json({ message: 'Sepet miktarı güncellendi.', ...buildCartResponse(db, req.user.id) });
  } catch (err) {
    res.status(500).json({ error: 'Miktar güncellenirken hata oluştu.' });
  }
});

// Sepetten tek ürün sil
router.delete('/:productId', (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const db = getDb();
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(req.user.id, productId);
    res.json({ message: 'Ürün sepetten çıkarıldı.', ...buildCartResponse(db, req.user.id) });
  } catch (err) {
    res.status(500).json({ error: 'Ürün sepetten silinemedi.' });
  }
});

// Sepeti tamamen boşalt
router.delete('/', (req, res) => {
  try {
    const db = getDb();
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
    res.json({ message: 'Sepet temizlendi.', ...buildCartResponse(db, req.user.id) });
  } catch (err) {
    res.status(500).json({ error: 'Sepet temizlenemedi.' });
  }
});

// Kupon kodu doğrulama
router.post('/validate-coupon', (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ error: 'Lütfen bir kupon kodu giriniz.' });
    }

    const db = getDb();
    const coupon = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1').get(code);
    if (!coupon) {
      return res.status(404).json({ error: 'Geçersiz veya süresi dolmuş kupon kodu.' });
    }

    const cart = buildCartResponse(db, req.user.id);
    if (cart.summary.subtotal < coupon.min_amount) {
      return res.status(400).json({
        error: `"${coupon.code}" kuponu en az ${coupon.min_amount.toLocaleString('tr-TR')} ₺ tutarındaki alışverişlerde geçerlidir.`
      });
    }

    const discount = Number(((cart.summary.subtotal * coupon.discount_percent) / 100).toFixed(2));
    res.json({
      coupon: {
        code: coupon.code,
        discount_percent: coupon.discount_percent,
        min_amount: coupon.min_amount
      },
      discount,
      message: `%${coupon.discount_percent} indirim uygulandı!`
    });
  } catch (err) {
    res.status(500).json({ error: 'Kupon doğrulanamadı.' });
  }
});

module.exports = router;
