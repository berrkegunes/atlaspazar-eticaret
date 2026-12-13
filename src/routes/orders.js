const express = require('express');
const { getDb, runTransaction, logAudit } = require('../db/database');
const { requireApprovedUser } = require('../middleware/auth');

const router = express.Router();

// Sadece onaylı kullanıcılar sipariş oluşturabilir ve kendi siparişlerini görebilir
router.use(requireApprovedUser);

// Yeni Sipariş Oluştur (Satın Alma — ACID Atomik Transaction)
router.post('/', (req, res) => {
  try {
    const {
      shipping_address,
      payment_method = 'Kredi Kartı',
      coupon_code = '',
      note = ''
    } = req.body || {};

    const cleanAddress = String(shipping_address || req.user.address || '').trim();
    if (cleanAddress.length < 10) {
      return res.status(400).json({ error: 'Lütfen en az 10 karakter uzunluğunda geçerli bir teslimat adresi giriniz.' });
    }

    const allowedPayments = ['Kredi Kartı', 'Banka Kartı', 'Havale / EFT', 'Kapıda Ödeme'];
    const safePayment = allowedPayments.includes(payment_method) ? payment_method : 'Kredi Kartı';

    const db = getDb();

    const createdOrder = runTransaction(db, () => {
      const cartItems = db.prepare(`
        SELECT ci.product_id, ci.quantity,
               p.name, p.price, p.stock, p.is_active, p.image_url
        FROM cart_items ci
        JOIN products p ON p.id = ci.product_id
        WHERE ci.user_id = ?
      `).all(req.user.id);

      if (cartItems.length === 0) {
        const err = new Error('Sepetiniz boş. Satın alma işlemi için önce ürün ekleyiniz.');
        err.statusCode = 400;
        throw err;
      }

      // Her ürün için aktiflik ve stok kontrolü
      for (const item of cartItems) {
        if (item.is_active !== 1) {
          const err = new Error(`"${item.name}" satıştan kaldırıldığı için sipariş oluşturulamadı.`);
          err.statusCode = 400;
          throw err;
        }
        if (item.stock < item.quantity) {
          const err = new Error(`"${item.name}" için yeterli stok yok (Kalan stok: ${item.stock}).`);
          err.statusCode = 400;
          throw err;
        }
      }

      const subtotal = Number(
        cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2)
      );

      let discount = 0;
      let appliedCoupon = null;
      const cleanCoupon = String(coupon_code || '').trim().toUpperCase();
      if (cleanCoupon) {
        const coupon = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1').get(cleanCoupon);
        if (!coupon) {
          const err = new Error('Girilen kupon kodu geçersiz veya aktif değil.');
          err.statusCode = 400;
          throw err;
        }
        if (subtotal < coupon.min_amount) {
          const err = new Error(`"${coupon.code}" kuponu en az ${coupon.min_amount} ₺ sepet tutarı gerektirir.`);
          err.statusCode = 400;
          throw err;
        }
        discount = Number(((subtotal * coupon.discount_percent) / 100).toFixed(2));
        appliedCoupon = coupon.code;
      }

      const shippingFee = subtotal >= 1000 ? 0 : 79.9;
      const totalAmount = Number(Math.max(0, subtotal - discount + shippingFee).toFixed(2));

      const seq = db.prepare('SELECT COALESCE(MAX(id), 0) + 1001 AS next_num FROM orders').get().next_num;
      const orderNumber = `AP-2026-${seq}`;

      const orderRes = db.prepare(`
        INSERT INTO orders
          (order_number, user_id, status, subtotal, discount, shipping_fee, total_amount, coupon_code, shipping_address, payment_method, note)
        VALUES (?, ?, 'Hazırlanıyor', ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderNumber,
        req.user.id,
        subtotal,
        discount,
        shippingFee,
        totalAmount,
        appliedCoupon,
        cleanAddress,
        safePayment,
        String(note || '').trim()
      );

      const orderId = orderRes.lastInsertRowid;

      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, product_image, unit_price, quantity, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      const decrementStock = db.prepare(`
        UPDATE products
        SET stock = stock - ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `);

      for (const item of cartItems) {
        const lineTotal = Number((item.price * item.quantity).toFixed(2));
        insertItem.run(orderId, item.product_id, item.name, item.image_url, item.price, item.quantity, lineTotal);
        decrementStock.run(item.quantity, item.product_id);
      }

      // Sepeti temizle
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);

      // Denetim kaydı
      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.full_name,
        action: 'SIPARIS_OLUSTURULDU',
        targetType: 'order',
        targetId: orderId,
        details: `${orderNumber} numaralı sipariş oluşturuldu (${totalAmount.toLocaleString('tr-TR')} ₺, ${cartItems.length} kalem).`
      });

      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
      return { ...order, items };
    });

    res.status(201).json({
      message: `Siparişiniz başarıyla oluşturuldu! Sipariş No: ${createdOrder.order_number}`,
      order: createdOrder
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    res.status(500).json({ error: 'Sipariş oluşturulurken bir hata meydana geldi.' });
  }
});

// Kullanıcının kendi sipariş geçmişi
router.get('/my', (req, res) => {
  try {
    const db = getDb();
    const orders = db.prepare(`
      SELECT * FROM orders
      WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
    `).all(req.user.id);

    const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
    const enriched = orders.map((o) => ({
      ...o,
      items: getItems.all(o.id)
    }));

    res.json({ orders: enriched });
  } catch (err) {
    res.status(500).json({ error: 'Sipariş geçmişi yüklenemedi.' });
  }
});

// Tekil sipariş detayı
router.get('/:id', (req, res) => {
  try {
    const db = getDb();
    const id = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);

    if (!order || (order.user_id !== req.user.id && req.user.role !== 'admin')) {
      return res.status(404).json({ error: 'Sipariş bulunamadı.' });
    }

    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    res.json({ order: { ...order, items } });
  } catch (err) {
    res.status(500).json({ error: 'Sipariş detayı yüklenemedi.' });
  }
});

module.exports = router;
