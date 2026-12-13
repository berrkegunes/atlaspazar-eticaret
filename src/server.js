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
