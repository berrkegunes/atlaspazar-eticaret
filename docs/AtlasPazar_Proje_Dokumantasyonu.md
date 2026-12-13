# PİRİ REİS ÜNİVERSİTESİ BİLGİSAYAR PROGRAMCILIĞI BÖLÜMÜ
## İNTERNET PROGRAMCILIĞI BIP2035

**PROJE ADI: ATLASPAZAR; Çok Kategorili, Rol Tabanlı Yetkilendirme ve ACID Stok Yönetimli Tam Fonksiyonel E-Ticaret Web Uygulaması**

- MİRAY ÖZDEMİR 20240108041
- BERKE BERAT GÜNEŞ 20240108039
- ÖĞRETİM GÖREVLİSİ: ERKAN AYDIN
- PROJE VERİLİŞ TARİHİ: 26.10.2026
- PROJE TESLİM TARİHİ: 23.11.2026

---

## 1. KONU
Bu projenin konusu; SQLite ilişkisel veritabanı destekli, çok kategorili (Elektronik, Moda & Giyim, Ev & Yaşam, Kitap & Kültür), Yönetici (Admin), Onaylı Kullanıcı ve Yetkisiz Kullanıcı (Misafir) rollerini tam yetki denetimiyle sunan tam fonksiyonel bir e-ticaret web uygulamasının (AtlasPazar) tasarlanması ve geliştirilmesidir.

## 2. AMAÇ
- **Kapsamlı Yönetici (Admin) Kontrolü:** Ürün ekleme, düzenleme, hızlı fiyat güncelleme, satıştan kaldırma/satışa alma ve kalıcı çıkarma.
- **Kullanıcı Tanımlama, Onaylama ve Yetkilendirme:** Yeni üyelerin yönetici onayından (`pending` → `approved`) geçmesi, doğrudan kullanıcı tanımlama ve Admin/Müşteri yetkilendirmesi.
- **Yetkisiz Kullanıcı Kısıtı:** Misafir ve onaysız kullanıcıların yalnızca sitede gezinebilmesi (`401`/`403` API koruması).
- **Güvenli Müşteri Alışveriş Deneyimi:** Miktar seçimi, sepet, kupon (`ATLAS10`), atomik satın alma, sipariş geçmişi, favoriler ve yorumlar.
- **Veritabanı Bütünlüğü:** 3NF 10 tablolu SQLite şeması ve ACID stok yönetimi.

## 3. HANGİ BİLİMSEL YÖNTEM VEYA YÖNTEMLER KULLANILDI?
1. **Rol Tabanlı Erişim Kontrolü (RBAC)**
2. **Atomik İşlem Yönetimi (ACID Transaction Model)**
3. **İlişkisel Veritabanı Modelleme ve Normalizasyon (1NF–3NF)**
4. **Üç Katmanlı Modüler Yazılım Mimarisi**
5. **İteratif Geliştirme ve Otomatik Kara-Kutu Entegrasyon Testi (`npm test` — 4/4 PASS)**

## 4. TARİHÇE VE TEMEL BİLGİLER
### 4.1. Elektronik Ticaret ve Web Programlama Tarihçesi
1960'larda EDI, 1979'da Michael Aldrich'in çevrimiçi alışveriş prototipi, 1990'da WWW, 1994'te SSL ile ilk güvenli çevrimiçi satış ve günümüzde RESTful API tabanlı modern web mimarileri.

### 4.2. Kullanılan Temel Teknolojiler ve Kavramlar
- Node.js v24 & Express.js, SQLite (`node:sqlite`), REST API & CRUD, `scrypt` & `JWT` güvenliği, HTML5/CSS3/ES6+.

## 5. YAPILAN ÇALIŞMANIN ANLATILMASI
- **5.1. Misafir Gezinme ve Ürün Kataloğu:** ![Ana Sayfa](screenshots/01_magaza_misafir.png)
- **5.2. Kayıt, Giriş ve Yönetici Onayı:** ![Giriş Modalı](screenshots/02_giris_kayit_modal.png)
- **5.3. Sepet, Kupon ve Atomik Satın Alma:** ![Sepet ve Kupon](screenshots/03_sepet_ve_kupon.png)
- **5.4. Admin Dashboard ve Ürün Yönetimi:** ![Admin Ürün Yönetimi](screenshots/04_admin_urun_yonetimi.png)
- **5.5. Admin Kullanıcı Onaylama ve Yetkilendirme:** ![Admin Kullanıcılar](screenshots/05_admin_kullanici_onay.png)

## 6. EK'LER
### EK-1: Veritabanı E-R Diyagramı
![E-R Diyagramı](diagrams/er_diagram.png)

### EK-2: Uygulama Akış Şemaları (Flowcharts)
![RBAC Akışı](diagrams/flowchart_auth_rbac.png)
![Satın Alma Akışı](diagrams/flowchart_checkout.png)
![Yönetici Akışı](diagrams/flowchart_admin.png)

### EK-3: Sistem Algoritmaları
#### Algoritma 1: Kimlik Doğrulama, Onay Durumu ve RBAC Yetkilendirme
```text
GİRDİ: HTTP İsteği (Authorization: Bearer <JWT>), Gerekli Yetki Seviyesi (guest | approved | admin)
ÇIKTI: İzin Ver (next()) veya Hata Yanıtı (401 Unauthorized / 403 Forbidden)

1. İstek başlığından "Bearer " ön ekli JWT token bilgisini ayıkla.
2. EĞER token yoksa veya geçersiz/süresi dolmuşsa:
     2.1. EĞER uç nokta herkese açıksa (guest) -> req.user = NULL; next() ile devam et.
     2.2. DEĞİLSE -> HTTP 401 ("Yetkisiz kullanıcılar yalnızca sitede gezinebilir") döndür.
3. Token içindeki user.id ile SQLite 'users' tablosundan güncel rol ve onay durumunu (status) sorgula.
4. EĞER kullanıcı bulunamazsa -> HTTP 401 döndür.
5. EĞER user.status == 'suspended' ise -> HTTP 403 ("Hesabınız askıya alındı") döndür.
6. EĞER uç nokta 'approved' gerektiriyor VE user.status == 'pending' ise:
     -> HTTP 403 ("Hesabınız yönetici onayı beklemektedir") döndür.
7. EĞER uç nokta 'admin' gerektiriyor VE (user.role != 'admin' VEYA user.status != 'approved') ise:
     -> HTTP 403 ("Yönetici yetkisi gereklidir") döndür.
8. req.user = kullanıcı kaydı; next() ile iş mantığı katmanına geç.
```

#### Algoritma 2: Stok Kontrollü Atomik (ACID) Satın Alma (Checkout)
```text
GİRDİ: Onaylı Kullanıcı (user_id), Teslimat Adresi, Ödeme Yöntemi, İsteğe Bağlı Kupon Kodu
ÇIKTI: Oluşturulan Sipariş Nesnesi (order_number, items) veya Geri Alınmış Hata

1. Teslimat adresinin uzunluğunu (>= 10 karakter) doğrula.
2. SQLite üzerinde "BEGIN IMMEDIATE" ile atomik işlem (transaction) başlat.
3. Kullanıcının 'cart_items' kayıtlarını 'products' tablosu ile JOIN ederek çek.
4. EĞER sepet boşsa -> ROLLBACK ve HTTP 400 hata fırlat.
5. Sepetteki her kalem (item) için DÖNGÜ:
     5.1. EĞER item.is_active != 1 ise -> ROLLBACK ("Ürün satıştan kaldırıldı").
     5.2. EĞER item.stock < item.quantity ise -> ROLLBACK ("Yetersiz stok").
6. Ara toplamı hesapla: subtotal = TOPLAM(item.price * item.quantity).
7. EĞER kupon kodu verilmişse:
     7.1. 'coupons' tablosundan aktif kuponu kontrol et; subtotal >= min_amount ise indirim hesapla.
8. Kargo ücretini belirle: subtotal >= 1000 ise 0 ₺, değilse 79.90 ₺.
9. Genel toplam: total_amount = MAX(0, subtotal - discount + shipping_fee).
10. 'orders' tablosuna yeni sipariş kaydı ekle ve benzersiz order_number (AP-2026-XXXX) ata.
11. Her sepet kalemi için 'order_items' satırı ekle VE products.stock = products.stock - quantity güncelle.
12. Kullanıcının 'cart_items' kayıtlarını sil ve 'audit_logs' tablosuna denetim kaydı ekle.
13. "COMMIT" ile tüm değişiklikleri kalıcı hale getir ve HTTP 201 döndür.
```

#### Algoritma 3: Dinamik Ürün Arama, Filtreleme ve Sıralama
```text
GİRDİ: Arama Metni (q), Kategori (category), Min/Max Fiyat, Stok Durumu (inStock), Sıralama (sort)
ÇIKTI: Aktif Ürünler Listesi (Ortalama Puan ve Yorum Sayısı ile)

1. Koşul listesini başlat: conditions = ["p.is_active = 1"], params = [].
2. EĞER q boş değilse -> LOWER(name, description, sku, category) LIKE ? koşulunu parametrik ekle.
3. EĞER category != 'all' ise -> c.slug = ? (veya p.category_id = ?) koşulunu ekle.
4. EĞER minPrice geçerli sayıysa -> p.price >= ? ekle; maxPrice geçerliyse -> p.price <= ? ekle.
5. EĞER inStock == true ise -> p.stock > 0 ekle.
6. Sıralama ölçütünü güvenli beyaz listeden (whitelist) seç (price_asc, price_desc, rating, newest, featured).
7. products JOIN categories LEFT JOIN reviews GROUP BY p.id sorgusunu parametreli (SQL Injection korumalı) çalıştır.
8. JSON teknik özelliklerini (specs_json) ayrıştır ve istemciye döndür.
```

#### Algoritma 4: Yönetici Ürün Satıştan Kaldırma ve Kullanıcı Onaylama
```text
GİRDİ: Admin İsteği (requireAdmin doğrulaması geçmiş), Hedef Kimliği (id), Yeni Durum
ÇIKTI: Güncellenmiş Kayıt ve Denetim Günlüğü (Audit Log)

A) ÜRÜN SATIŞTAN KALDIRMA (PATCH /api/admin/products/:id/status):
   1. 'products' tablosunda is_active = 0 olarak güncelle.
   2. Satıştan kaldırılan ürünün açık sepetlerde kalmaması için 'cart_items' tablosundan ilgili satırları sil.
   3. 'audit_logs' tablosuna 'SATISTAN_KALDIRILDI' kaydı ekle.

B) KULLANICI ONAYLAMA / YETKİLENDİRME (PATCH /api/admin/users/:id/status | /role):
   1. Yöneticinin kendi hesabını askıya almasını veya kendi Admin yetkisini kaldırmasını engelle.
   2. 'users' tablosunda status ('approved'|'pending'|'suspended') veya role ('admin'|'customer') alanını güncelle.
   3. 'audit_logs' tablosuna işlemi yapan yönetici ve hedef kullanıcı bilgisiyle denetim kaydı yaz.
```

### EK-4: Kaynak Kodlar ve Kod Açıklamaları
#### src/db/database.js — Veritabanı Bağlantısı, 3NF Şema ve ACID Transaction Yürütücüsü
Node.js v24 yerleşik SQLite (node:sqlite) motorunu Singleton deseniyle yönetir. Yabancı anahtar kısıtları (PRAGMA foreign_keys = ON) ve WAL eşzamanlılık modu etkinleştirilir. Atomik sipariş işlemleri için runTransaction ve yönetici izleme kayıtları için logAudit fonksiyonları burada yer alır.
```javascript
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DEFAULT_DB_PATH = path.join(DATA_DIR, 'atlaspazar.db');

let dbInstance = null;
let currentDbPath = null;

/**
 * Veritabanı bağlantısını döndürür (Singleton).
 * Test ortamında özel veritabanı yolu (DB_PATH) desteklenir.
 */
function getDb(customPath = null) {
  const targetPath = customPath || process.env.DB_PATH || DEFAULT_DB_PATH;

  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch (_) {
      // ignore
    }
  }

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  dbInstance = new DatabaseSync(targetPath);
  currentDbPath = targetPath;

  // İlişkisel bütünlük ve eşzamanlılık performansı için PRAGMA ayarları
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  dbInstance.exec('PRAGMA journal_mode = WAL;');

  initializeSchema(dbInstance);
  return dbInstance;
}

/**
 * Veritabanı şemasını (10 normalize edilmiş tablo — 3NF) oluşturur.
 */
function initializeSchema(db) {
  db.exec(`
    -- 1. Kullanıcılar Tablosu (Admin, Onaylı Müşteri, Onay Bekleyen, Askıya Alınmış)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('admin', 'customer')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'suspended')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 2. Kategoriler Tablosu
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      icon TEXT DEFAULT 'grid',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 3. Ürünler Tablosu
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      sku TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      price REAL NOT NULL CHECK (price >= 0),
      old_price REAL DEFAULT NULL CHECK (old_price IS NULL OR old_price >= 0),
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      image_url TEXT NOT NULL DEFAULT '',
      specs_json TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    -- 4. Alışveriş Sepeti Tablosu
    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
      added_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      UNIQUE(user_id, product_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    -- 5. Siparişler Tablosu
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Hazırlanıyor'
        CHECK (status IN ('Hazırlanıyor', 'Kargoya Verildi', 'Teslim Edildi', 'İptal Edildi')),
      subtotal REAL NOT NULL CHECK (subtotal >= 0),
      discount REAL NOT NULL DEFAULT 0 CHECK (discount >= 0),
      shipping_fee REAL NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
      total_amount REAL NOT NULL CHECK (total_amount >= 0),
      coupon_code TEXT DEFAULT NULL,
      shipping_address TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Kredi Kartı',
      note TEXT DEFAULT '',
```

#### src/middleware/auth.js — scrypt Parola Özetleme, JWT ve RBAC Ara Katmanı
Parolalar rastgele 16 byte salt ve crypto.scryptSync ile güvenli biçimde saklanır, timingSafeEqual ile doğrulanır. requireApprovedUser yetkisiz misafirleri (401) ve yönetici onayı bekleyen üyeleri (403) engelleyerek erişim sınırlarını sunucu tarafında garanti altına alır.
```javascript
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getDb } = require('../db/database');

const JWT_SECRET = process.env.JWT_SECRET || 'atlaspazar-internet-programciligi-2026-gizli-anahtar';
const JWT_EXPIRES_IN = '7d';

/**
 * Şifreyi rastgele salt ile Node.js yerleşik scrypt algoritmasıyla güvenli hashler.
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Düz metin şifreyi veritabanındaki hash ile zamanlama saldırısına karşı güvenli biçimde doğrular.
 */
function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/**
 * Kullanıcı için JWT erişim bileti üretir.
 */
function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/**
 * HTTP Authorization header üzerinden token çözer ve kullanıcıyı veritabanından güncel olarak çeker.
 */
function extractUserFromRequest(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    const user = db.prepare(`
      SELECT id, full_name, email, phone, address, role, status, created_at, updated_at
      FROM users WHERE id = ?
    `).get(payload.id);
    return user || null;
  } catch (_) {
    return null;
  }
}

/**
 * İsteğe bağlı kimlik doğrulama: Misafir ziyaretçilere de izin verir.
 */
function optionalAuth(req, _res, next) {
  req.user = extractUserFromRequest(req);
  next();
}

/**
 * Sadece giriş yapmış kullanıcıları kabul eder (onay durumu ne olursa olsun profil bilgisi için).
 */
function requireLogin(req, res, next) {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({
      error: 'Bu işlem için giriş yapmanız gerekmektedir. Yetkisiz ziyaretçiler yalnızca sitede gezinebilir.'
    });
  }
  if (user.status === 'suspended') {
    return res.status(403).json({
      error: 'Hesabınız yönetici tarafından askıya alınmıştır.'
    });
  }
  req.user = user;
  next();
}

/**
 * Onaylı (approved) kullanıcı gerektirir.
 * Misafir (yetkisiz) veya admin onayı bekleyen kullanıcıların alışveriş/sepet/yorum yapmasını engeller.
 */
function requireApprovedUser(req, res, next) {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({
      error: 'Alışveriş yapmak için giriş yapmanız gerekmektedir. Yetkisiz kullanıcılar sadece sitede gezinebilir.',
      code: 'GUEST_RESTRICTED'
    });
  }
  if (user.status === 'pending') {
    return res.status(403).json({
      error: 'Hesabınız henüz yönetici tarafından onaylanmadı. Onaylanana kadar yalnızca ürünleri inceleyebilirsiniz.',
      code: 'APPROVAL_PENDING'
    });
  }
  if (user.status === 'suspended') {
    return res.status(403).json({
      error: 'Hesabınız askıya alınmıştır. Lütfen yönetici ile iletişime geçiniz.',
      code: 'ACCOUNT_SUSPENDED'
    });
  }
  req.user = user;
  next();
}

/**
 * Yönetici (Admin) yetkisi gerektirir (RBAC).
 */
function requireAdmin(req, res, next) {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({
      error: 'Yönetici paneline erişmek için giriş yapmalısınız.',
      code: 'UNAUTHORIZED'
    });
  }
  if (user.status !== 'approved' || user.role !== 'admin') {
    return res.status(403).json({
      error: 'Bu işlem için yönetici (Admin) yetkisi gerekmektedir.',
```

#### src/routes/orders.js — ACID Atomik Satın Alma ve Stok Güncelleme Rotası
Satın alma (POST /api/orders) isteğinde aktif ürün kontrolü, stok yeterliliği, kupon indirimi, sipariş/kalem kaydı, stok düşümü ve sepet temizliği tek bir BEGIN IMMEDIATE ... COMMIT işlemi içinde atomik olarak yürütülür.
```javascript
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
```

#### src/routes/admin.js — Yönetici Hızlı Fiyat Güncelleme, Satıştan Kaldırma ve Ürün Çıkarma
requireAdmin ara katmanıyla korunan bu modül; satır içi hızlı fiyat güncelleme (PATCH /products/:id/price), satıştan kaldırma (PATCH /products/:id/status), kalıcı ürün çıkarma (DELETE /products/:id), kullanıcı tanımlama (POST /users), onaylama (PATCH /users/:id/status) ve yetkilendirme (PATCH /users/:id/role) uç noktalarını içerir.
```javascript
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
```

#### src/server.js — Express Uygulama Sunucusu ve Başlangıç Yapılandırması
Express sunucusunu ayağa kaldırır, ilk çalışmada SQLite şemasını ve 16 ürünlü kataloğu otomatik oluşturur, güvenlik başlıklarını ekler ve tüm REST API ile statik mağaza/admin dosyalarını sunar.
```javascript
const express = require('express');
const path = require('path');
const { getDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const cartRoutes = require('./routes/cart');
const orderRoutes = require('./routes/orders');
const favoriteRoutes = require('./routes/favorites');
const adminRoutes = require('./routes/admin');

function createApp() {
  // Veritabanını başlat ve boşsa örnek verilerle doldur
  getDb();
  seedDatabase({ reset: false });

  const app = express();

  // Temel güvenlik başlıkları
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Statik dosyalar (HTML, CSS, JS, Ürün Görselleri, Yüklemeler)
  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  // REST API Uç Noktaları
  app.use('/api/auth', authRoutes);
  app.use('/api', productRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/favorites', favoriteRoutes);
  app.use('/api/admin', adminRoutes);

  // Sağlık kontrolü
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'AtlasPazar E-Ticaret API', timestamp: new Date().toISOString() });
  });

  // Yönetici paneli doğrudan rota desteği
  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(publicDir, 'admin.html'));
  });

  // Bilinmeyen API rotaları için 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'İstenen API uç noktası bulunamadı.' });
  });

  // Hata yakalayıcı middleware (Multer vb.)
  app.use((err, _req, res, _next) => {
    if (err && err.message) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: 'Beklenmeyen bir sunucu hatası oluştu.' });
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 4000;
  const HOST = process.env.HOST || '127.0.0.1';
  const app = createApp();
  app.listen(PORT, HOST, () => {
    console.log(`\n=======================================================`);
    console.log(`  AtlasPazar E-Ticaret Sunucusu Calisiyor`);
    console.log(`  Magaza   : http://localhost:${PORT}`);
    console.log(`  Admin    : http://localhost:${PORT}/admin`);
    console.log(`  Demo Hesaplar:`);
    console.log(`    Admin          : admin@atlaspazar.com  / admin123`);
    console.log(`    Onayli Musteri : ayse@atlaspazar.com   / user123`);
    console.log(`    Onay Bekleyen  : zeynep@atlaspazar.com / user123`);
    console.log(`=======================================================\n`);
  });
}

module.exports = { createApp };
```

## 7. KAYNAKÇA
1. Node.js Foundation. (2026). *Node.js v24 Documentation — Built-in SQLite (node:sqlite) & Crypto (scrypt).* https://nodejs.org/api/
2. Express.js Documentation. (2026). *Fast, unopinionated, minimalist web framework for Node.js.* https://expressjs.com/
3. SQLite Consortium. (2026). *SQLite Documentation & Relational Database ACID Concepts.* https://www.sqlite.org/docs.html
4. Jones, M., Bradley, J., & Sakimura, N. (2015). *JSON Web Token (JWT) — RFC 7519. Internet Engineering Task Force (IETF).* https://datatracker.ietf.org/doc/html/rfc7519
5. OWASP Foundation. (2025). *OWASP Top Ten Web Application Security Risks.* https://owasp.org/www-project-top-ten/
6. Fielding, R. T. (2000). *Architectural Styles and the Design of Network-based Software Architectures. University of California, Irvine.* 
7. Sandhu, R. S., Coyne, E. J., Feinstein, H. L., & Youman, C. E. (1996). *Role-Based Access Control Models. IEEE Computer, 29(2), 38–47.* 
8. Sommerville, I. (2016). *Software Engineering (10th ed.). Pearson Education.* 