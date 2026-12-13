const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { getDb, logAudit } = require('../db/database');
const { requireAdmin, hashPassword } = require('../middleware/auth');

const router = express.Router();

// Görsel yükleme yapılandırması (Multer)
const uploadDir = path.join(__dirname, '..', '..', 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.png').toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
    cb(null, `urun-${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Yalnızca görsel dosyaları (PNG, JPG, WEBP) yüklenebilir.'));
    }
  }
});

// Tüm admin rotaları RBAC ile korunur
router.use(requireAdmin);

// ==========================================
// 1. DASHBOARD İSTATİSTİKLERİ
// ==========================================
router.get('/stats', (_req, res) => {
  try {
    const db = getDb();

    const kpis = {
      totalRevenue: db.prepare(`SELECT COALESCE(SUM(total_amount), 0) AS val FROM orders WHERE status != 'İptal Edildi'`).get().val,
      totalOrders: db.prepare('SELECT COUNT(*) AS val FROM orders').get().val,
      activeProducts: db.prepare('SELECT COUNT(*) AS val FROM products WHERE is_active = 1').get().val,
      inactiveProducts: db.prepare('SELECT COUNT(*) AS val FROM products WHERE is_active = 0').get().val,
      lowStockProducts: db.prepare('SELECT COUNT(*) AS val FROM products WHERE is_active = 1 AND stock <= 10').get().val,
      totalUsers: db.prepare('SELECT COUNT(*) AS val FROM users').get().val,
      pendingUsers: db.prepare(`SELECT COUNT(*) AS val FROM users WHERE status = 'pending'`).get().val,
      adminCount: db.prepare(`SELECT COUNT(*) AS val FROM users WHERE role = 'admin'`).get().val
    };

    const salesByCategory = db.prepare(`
      SELECT c.name AS category,
             COALESCE(SUM(oi.line_total), 0) AS revenue,
             COALESCE(SUM(oi.quantity), 0) AS units_sold
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      LEFT JOIN order_items oi ON oi.product_id = p.id
      LEFT JOIN orders o ON o.id = oi.order_id AND o.status != 'İptal Edildi'
      GROUP BY c.id
      ORDER BY revenue DESC
    `).all();

    const recentOrders = db.prepare(`
      SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
      FROM orders o
      JOIN users u ON u.id = o.user_id
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT 6
    `).all();

    const recentLogs = db.prepare(`
      SELECT * FROM audit_logs
      ORDER BY id DESC
      LIMIT 12
    `).all();

    res.json({ kpis, salesByCategory, recentOrders, recentLogs });
  } catch (err) {
    res.status(500).json({ error: 'Dashboard verileri yüklenemedi.' });
  }
});

// ==========================================
// 2. ÜRÜN YÖNETİMİ (Ekle, Güncelle, Fiyat Güncelle, Satıştan Kaldır, Çıkar/Sil)
// ==========================================
router.get('/products', (_req, res) => {
  try {
    const db = getDb();
    const products = db.prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p
      JOIN categories c ON c.id = p.category_id
      ORDER BY p.id DESC
    `).all();
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: 'Ürünler yüklenemedi.' });
  }
});

// Ürün görseli yükleme
router.post('/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Görsel dosyası bulunamadı.' });
  }
  res.status(201).json({ image_url: `/uploads/${req.file.filename}` });
});

// Yeni ürün ekle
router.post('/products', (req, res) => {
  try {
    const {
      category_id,
      name,
      sku,
      description,
      price,
      old_price = null,
      stock = 0,
      image_url = '/images/products/el-laptop.png',
      specs = {},
      is_active = 1,
      is_featured = 0
    } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'Ürün adı en az 2 karakter olmalıdır.' });
    }
    const numPrice = Number(price);
    const numStock = Number(stock);
    const catId = Number(category_id);

    if (!Number.isInteger(catId)) {
      return res.status(400).json({ error: 'Geçerli bir kategori seçiniz.' });
    }
    if (Number.isNaN(numPrice) || numPrice < 0) {
      return res.status(400).json({ error: 'Geçerli bir fiyat giriniz.' });
    }
    if (!Number.isInteger(numStock) || numStock < 0) {
      return res.status(400).json({ error: 'Stok sıfır veya pozitif tam sayı olmalıdır.' });
    }

    const db = getDb();
    const cleanName = String(name).trim();
    const baseSlug = slugify(cleanName);
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
    const cleanSku = String(sku || `AP-${Date.now().toString().slice(-6)}`).trim().toUpperCase();
    const parsedOldPrice = old_price !== null && old_price !== '' && !Number.isNaN(Number(old_price))
      ? Number(old_price)
      : null;

    const specsString = typeof specs === 'string' ? specs : JSON.stringify(specs || {});

    const result = db.prepare(`
      INSERT INTO products
        (category_id, name, slug, sku, description, price, old_price, stock, image_url, specs_json, is_active, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      catId,
      cleanName,
      uniqueSlug,
      cleanSku,
      String(description || '').trim() || 'Özenle seçilmiş AtlasPazar ürünü.',
      numPrice,
      parsedOldPrice,
      numStock,
      String(image_url || '').trim() || '/images/products/el-laptop.png',
      specsString,
      is_active ? 1 : 0,
      is_featured ? 1 : 0
    );

    const created = db.prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.id = ?
    `).get(result.lastInsertRowid);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'URUN_EKLENDI',
      targetType: 'product',
      targetId: created.id,
      details: `"${created.name}" (${created.price.toLocaleString('tr-TR')} ₺, Stok: ${created.stock}) kataloğa eklendi.`
    });

    res.status(201).json({ message: 'Yeni ürün başarıyla eklendi.', product: created });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Bu SKU koduna sahip bir ürün zaten mevcut.' });
    }
    res.status(500).json({ error: 'Ürün eklenirken hata oluştu.' });
  }
});

// Ürünü tamamen düzenle
router.put('/products/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    const {
      category_id = existing.category_id,
      name = existing.name,
      sku = existing.sku,
      description = existing.description,
      price = existing.price,
      old_price = existing.old_price,
      stock = existing.stock,
      image_url = existing.image_url,
      specs,
      is_active = existing.is_active,
      is_featured = existing.is_featured
    } = req.body || {};

    const numPrice = Number(price);
    const numStock = Number(stock);
    if (Number.isNaN(numPrice) || numPrice < 0) {
      return res.status(400).json({ error: 'Geçerli bir fiyat giriniz.' });
    }
    if (!Number.isInteger(numStock) || numStock < 0) {
      return res.status(400).json({ error: 'Stok sıfır veya pozitif tam sayı olmalıdır.' });
    }

    const parsedOldPrice = old_price !== null && old_price !== '' && !Number.isNaN(Number(old_price))
      ? Number(old_price)
      : null;

    const specsString = specs === undefined
      ? existing.specs_json
      : typeof specs === 'string'
        ? specs
        : JSON.stringify(specs);

    db.prepare(`
      UPDATE products
      SET category_id = ?, name = ?, sku = ?, description = ?, price = ?, old_price = ?,
          stock = ?, image_url = ?, specs_json = ?, is_active = ?, is_featured = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      Number(category_id),
      String(name).trim(),
      String(sku).trim().toUpperCase(),
      String(description).trim(),
      numPrice,
      parsedOldPrice,
      numStock,
      String(image_url).trim(),
      specsString,
      is_active ? 1 : 0,
      is_featured ? 1 : 0,
      id
    );

    const updated = db.prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.id = ?
    `).get(id);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'URUN_GUNCELLENDI',
      targetType: 'product',
      targetId: id,
      details: `"${updated.name}" güncellendi (Fiyat: ${updated.price.toLocaleString('tr-TR')} ₺, Stok: ${updated.stock}).`
    });

    res.json({ message: 'Ürün bilgileri güncellendi.', product: updated });
  } catch (err) {
    res.status(500).json({ error: 'Ürün güncellenemedi.' });
  }
});

// Hızlı Fiyat Güncelleme (Talimat 2a: fiyat güncelle)
router.patch('/products/:id/price', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { price, old_price } = req.body || {};
    const numPrice = Number(price);

    if (Number.isNaN(numPrice) || numPrice < 0) {
      return res.status(400).json({ error: 'Geçerli bir fiyat giriniz.' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT id, name, price FROM products WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    // Eğer yeni fiyat eskisinden düşükse ve old_price gönderilmediyse eski fiyatı çizili fiyat olarak sakla
    let nextOldPrice = old_price === undefined
      ? (numPrice < existing.price ? existing.price : null)
      : (old_price === null || old_price === '' ? null : Number(old_price));

    db.prepare(`
      UPDATE products
      SET price = ?, old_price = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(numPrice, nextOldPrice, id);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'FIYAT_GUNCELLEME',
      targetType: 'product',
      targetId: id,
      details: `"${existing.name}" fiyatı ${existing.price.toLocaleString('tr-TR')} ₺ -> ${numPrice.toLocaleString('tr-TR')} ₺ olarak güncellendi.`
    });

    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.json({ message: 'Ürün fiyatı güncellendi.', product: updated });
  } catch (err) {
    res.status(500).json({ error: 'Fiyat güncellenemedi.' });
  }
});

// Satıştan Kaldır / Tekrar Satışa Al (Talimat 2a: satıştan kaldır)
router.patch('/products/:id/status', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { is_active } = req.body || {};
    const nextStatus = is_active ? 1 : 0;

    const db = getDb();
    const existing = db.prepare('SELECT id, name FROM products WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    db.prepare(`
      UPDATE products
      SET is_active = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(nextStatus, id);

    // Satıştan kaldırılan ürün kullanıcı sepetlerinden de temizlenir
    if (nextStatus === 0) {
      db.prepare('DELETE FROM cart_items WHERE product_id = ?').run(id);
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: nextStatus === 1 ? 'SATISA_ALINDI' : 'SATISTAN_KALDIRILDI',
      targetType: 'product',
      targetId: id,
      details: `"${existing.name}" ${nextStatus === 1 ? 'tekrar satışa açıldı' : 'satıştan kaldırıldı'}.`
    });

    res.json({
      message: nextStatus === 1 ? 'Ürün satışa açıldı.' : 'Ürün satıştan kaldırıldı.',
      is_active: nextStatus
    });
  } catch (err) {
    res.status(500).json({ error: 'Satış durumu değiştirilemedi.' });
  }
});

// Ürünü Çıkar / Kalıcı Sil (Talimat 2a: ürün çıkar)
router.delete('/products/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT id, name FROM products WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    db.prepare('DELETE FROM products WHERE id = ?').run(id);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'URUN_SILINDI',
      targetType: 'product',
      targetId: id,
      details: `"${existing.name}" kalıcı olarak katalogdan çıkarıldı.`
    });

    res.json({ message: `"${existing.name}" katalogdan çıkarıldı.` });
  } catch (err) {
    res.status(500).json({ error: 'Ürün silinemedi.' });
  }
});

// ==========================================
// 3. KULLANICI YÖNETİMİ (Tanımlama, Onaylama, Yetkilendirme)
// ==========================================
router.get('/users', (_req, res) => {
  try {
    const db = getDb();
    const users = db.prepare(`
      SELECT u.id, u.full_name, u.email, u.phone, u.address, u.role, u.status, u.created_at,
             COUNT(DISTINCT o.id) AS order_count,
             COALESCE(SUM(CASE WHEN o.status != 'İptal Edildi' THEN o.total_amount ELSE 0 END), 0) AS total_spent
      FROM users u
      LEFT JOIN orders o ON o.user_id = u.id
      GROUP BY u.id
      ORDER BY CASE u.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, u.id DESC
    `).all();
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: 'Kullanıcılar yüklenemedi.' });
  }
});

// Admin tarafından yeni kullanıcı tanımlama (Talimat 2a: Kullanıcı tanımlama)
router.post('/users', (req, res) => {
  try {
    const {
      full_name,
      email,
      password,
      phone = '',
      address = '',
      role = 'customer',
      status = 'approved'
    } = req.body || {};

    if (!full_name || String(full_name).trim().length < 2) {
      return res.status(400).json({ error: 'Ad soyad zorunludur.' });
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Geçerli bir e-posta giriniz.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
    }
    if (!['admin', 'customer'].includes(role)) {
      return res.status(400).json({ error: 'Geçersiz rol.' });
    }
    if (!['pending', 'approved', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Geçersiz hesap durumu.' });
    }

    const db = getDb();
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (exists) {
      return res.status(409).json({ error: 'Bu e-posta zaten kayıtlı.' });
    }

    const resInsert = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, phone, address, role, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(full_name).trim(),
      cleanEmail,
      hashPassword(String(password)),
      String(phone).trim(),
      String(address).trim(),
      role,
      status
    );

    const created = db.prepare(`
      SELECT id, full_name, email, phone, address, role, status, created_at
      FROM users WHERE id = ?
    `).get(resInsert.lastInsertRowid);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'KULLANICI_TANIMLANDI',
      targetType: 'user',
      targetId: created.id,
      details: `${created.full_name} (${created.email}) — Rol: ${created.role}, Durum: ${created.status}`
    });

    res.status(201).json({ message: 'Kullanıcı başarıyla tanımlandı.', user: created });
  } catch (err) {
    res.status(500).json({ error: 'Kullanıcı oluşturulamadı.' });
  }
});

// Kullanıcı Onaylama / Askıya Alma (Talimat 2a: Kullanıcı onaylama)
router.patch('/users/:id/status', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body || {};

    if (!['pending', 'approved', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Geçersiz durum. (pending, approved, suspended)' });
    }
    if (id === req.user.id && status !== 'approved') {
      return res.status(400).json({ error: 'Kendi yönetici hesabınızı askıya alamazsınız.' });
    }

    const db = getDb();
    const target = db.prepare('SELECT id, full_name, email FROM users WHERE id = ?').get(id);
    if (!target) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    db.prepare(`
      UPDATE users SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?
    `).run(status, id);

    const labels = { approved: 'Onaylandı', pending: 'Onay Bekliyor', suspended: 'Askıya Alındı' };

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: status === 'approved' ? 'KULLANICI_ONAY' : 'KULLANICI_DURUM',
      targetType: 'user',
      targetId: id,
      details: `${target.full_name} (${target.email}) durumu "${labels[status]}" olarak güncellendi.`
    });

    res.json({ message: `${target.full_name} hesabının durumu: ${labels[status]}.`, status });
  } catch (err) {
    res.status(500).json({ error: 'Kullanıcı durumu güncellenemedi.' });
  }
});

// Kullanıcı Yetkilendirme / Rol Değiştirme (Talimat 2a: Yetkilendirme)
router.patch('/users/:id/role', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { role } = req.body || {};

    if (!['admin', 'customer'].includes(role)) {
      return res.status(400).json({ error: 'Geçersiz rol. (admin veya customer)' });
    }
    if (id === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'Kendi yönetici yetkinizi kaldıramazsınız.' });
    }

    const db = getDb();
    const target = db.prepare('SELECT id, full_name, email FROM users WHERE id = ?').get(id);
    if (!target) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    db.prepare(`
      UPDATE users SET role = ?, updated_at = datetime('now', 'localtime') WHERE id = ?
    `).run(role, id);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'YETKILENDIRME',
      targetType: 'user',
      targetId: id,
      details: `${target.full_name} (${target.email}) rolü "${role === 'admin' ? 'Yönetici (Admin)' : 'Müşteri'}" olarak değiştirildi.`
    });

    res.json({
      message: `${target.full_name} için yetki güncellendi: ${role === 'admin' ? 'Yönetici (Admin)' : 'Müşteri'}.`,
      role
    });
  } catch (err) {
    res.status(500).json({ error: 'Kullanıcı yetkisi güncellenemedi.' });
  }
});

// Kullanıcı sil
router.delete('/users/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Kendi hesabınızı silemezsiniz.' });
    }
    const db = getDb();
    const target = db.prepare('SELECT id, full_name, email FROM users WHERE id = ?').get(id);
    if (!target) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    const orderCount = db.prepare('SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ?').get(id).cnt;
    if (orderCount > 0) {
      return res.status(400).json({
        error: 'Sipariş geçmişi bulunan kullanıcı silinemez. Bunun yerine hesabı askıya alabilirsiniz.'
      });
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'KULLANICI_SILINDI',
      targetType: 'user',
      targetId: id,
      details: `${target.full_name} (${target.email}) sistemden silindi.`
    });

    res.json({ message: `${target.full_name} silindi.` });
  } catch (err) {
    res.status(500).json({ error: 'Kullanıcı silinemedi.' });
  }
});

// ==========================================
// 4. SİPARİŞ YÖNETİMİ VE DENETİM KAYITLARI
// ==========================================
router.get('/orders', (_req, res) => {
  try {
    const db = getDb();
    const orders = db.prepare(`
      SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
      FROM orders o
      JOIN users u ON u.id = o.user_id
      ORDER BY o.created_at DESC, o.id DESC
    `).all();
    const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
    res.json({ orders: orders.map((o) => ({ ...o, items: getItems.all(o.id) })) });
  } catch (err) {
    res.status(500).json({ error: 'Siparişler yüklenemedi.' });
  }
});

router.patch('/orders/:id/status', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    const valid = ['Hazırlanıyor', 'Kargoya Verildi', 'Teslim Edildi', 'İptal Edildi'];
    if (!valid.includes(status)) {
      return res.status(400).json({ error: 'Geçersiz sipariş durumu.' });
    }

    const db = getDb();
    const order = db.prepare('SELECT id, order_number, status FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ error: 'Sipariş bulunamadı.' });
    }

    // İptal ediliyorsa ve daha önce iptal edilmemişse stokları iade et
    if (status === 'İptal Edildi' && order.status !== 'İptal Edildi') {
      const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(id);
      const restoreStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
      for (const item of items) {
        if (item.product_id) restoreStock.run(item.quantity, item.product_id);
      }
    }

    db.prepare(`UPDATE orders SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(status, id);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: 'SIPARIS_DURUM',
      targetType: 'order',
      targetId: id,
      details: `${order.order_number} durumu "${order.status}" -> "${status}" olarak güncellendi.`
    });

    res.json({ message: `${order.order_number} durumu güncellendi: ${status}`, status });
  } catch (err) {
    res.status(500).json({ error: 'Sipariş durumu güncellenemedi.' });
  }
});

router.get('/audit-logs', (_req, res) => {
  try {
    const db = getDb();
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: 'Denetim kayıtları yüklenemedi.' });
  }
});

function slugify(text) {
  const trMap = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };
  return String(text)
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (ch) => trMap[ch] || ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = router;
