const { getDb, runTransaction, logAudit } = require('./database');
const { hashPassword } = require('../middleware/auth');

function seedDatabase({ reset = false } = {}) {
  const db = getDb();

  if (reset) {
    db.exec(`
      DELETE FROM audit_logs;
      DELETE FROM favorites;
      DELETE FROM reviews;
      DELETE FROM order_items;
      DELETE FROM orders;
      DELETE FROM cart_items;
      DELETE FROM products;
      DELETE FROM categories;
      DELETE FROM coupons;
      DELETE FROM users;
      DELETE FROM sqlite_sequence;
    `);
  }

  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (existingUsers > 0) {
    return { seeded: false, message: 'Veritabanı zaten dolu.' };
  }

  runTransaction(db, () => {
    // 1. Kullanıcılar (1 Admin, 2 Onaylı Müşteri, 1 Onay Bekleyen Müşteri)
    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, phone, address, role, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const adminId = insertUser.run(
      'Sistem Yöneticisi',
      'admin@atlaspazar.com',
      hashPassword('admin123'),
      '0532 100 00 01',
      'Levent Mah. Büyükdere Cad. No:128, Şişli / İstanbul',
      'admin',
      'approved'
    ).lastInsertRowid;

    const customer1Id = insertUser.run(
      'Ayşe Yılmaz',
      'ayse@atlaspazar.com',
      hashPassword('user123'),
      '0533 210 44 55',
      'Bağdat Cad. No:245 D:8, Kadıköy / İstanbul',
      'customer',
      'approved'
    ).lastInsertRowid;

    const customer2Id = insertUser.run(
      'Mehmet Demir',
      'mehmet@atlaspazar.com',
      hashPassword('user123'),
      '0535 390 12 78',
      'Tunalı Hilmi Cad. No:92 D:4, Çankaya / Ankara',
      'customer',
      'approved'
    ).lastInsertRowid;

    const pendingId = insertUser.run(
      'Zeynep Kaya',
      'zeynep@atlaspazar.com',
      hashPassword('user123'),
      '0541 882 33 19',
      'Atatürk Cad. No:114 D:6, Konak / İzmir',
      'customer',
      'pending'
    ).lastInsertRowid;

    // 2. Kategoriler
    const insertCat = db.prepare(`
      INSERT INTO categories (name, slug, description, icon)
      VALUES (?, ?, ?, ?)
    `);

    const catElektronik = insertCat.run(
      'Elektronik',
      'elektronik',
      'Dizüstü bilgisayarlar, ses sistemleri, giyilebilir teknoloji ve çevre birimleri',
      'cpu'
    ).lastInsertRowid;

    const catModa = insertCat.run(
      'Moda & Giyim',
      'moda-giyim',
      'Zamansız dış giyim, el işçiliği deri çantalar, ayakkabı ve aksesuarlar',
      'shirt'
    ).lastInsertRowid;

    const catEv = insertCat.run(
      'Ev & Yaşam',
      'ev-yasam',
      'Kahve ekipmanları, İskandinav aydınlatma ve el yapımı seramik tasarım ürünleri',
      'home'
    ).lastInsertRowid;

    const catKitap = insertCat.run(
      'Kitap & Kültür',
      'kitap-kultur',
      'Yazılım mühendisliği, tasarım ilkeleri ve özel baskı edebiyat koleksiyonu',
      'book'
    ).lastInsertRowid;

    // 3. Ürünler (4 Kategori x 4 Ürün = 16 Zengin Ürün)
    const insertProduct = db.prepare(`
      INSERT INTO products
        (category_id, name, slug, sku, description, price, old_price, stock, image_url, specs_json, is_active, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const products = [
      // ELEKTRONİK
      [
        catElektronik,
        'AtlasBook Pro 15" Ultrabook',
        'atlasbook-pro-15-ultrabook',
        'AP-EL-1001',
        'CNC işlenmiş alüminyum yekpare gövde, 16 GB birleşik bellek, 512 GB NVMe SSD ve 18 saate kadar pil ömrüyle yazılım geliştiriciler ve profesyoneller için üst düzey taşınabilirlik sunar.',
        42999.00,
        47999.00,
        14,
        '/images/products/el-laptop.png',
        JSON.stringify({ 'İşlemci': '12 Çekirdekli Pro ARM', 'Bellek': '16 GB LPDDR5', 'Depolama': '512 GB NVMe SSD', 'Ekran': '15.3" 2.8K IPS 120Hz', 'Ağırlık': '1.42 kg' }),
        1, 1
      ],
      [
        catElektronik,
        'AeroSound ANC Pro Kablosuz Kulaklık',
        'aerosound-anc-pro-kulaklik',
        'AP-EL-1002',
        'Hibrit aktif gürültü engelleme (45 dB), 40 mm titanyum sürücüler ve 42 saat kesintisiz çalma süresiyle stüdyo kalitesinde ses deneyimi.',
        6490.00,
        7890.00,
        28,
        '/images/products/el-headphones.png',
        JSON.stringify({ 'Bağlantı': 'Bluetooth 5.4 + USB-C', 'Gürültü Engelleme': 'Hibrit ANC 45 dB', 'Pil Ömrü': '42 Saat (ANC Kapalı)', 'Sürücü': '40 mm Titanyum' }),
        1, 1
      ],
      [
        catElektronik,
        'ChronoFit Ultra Titanyum Akıllı Saat',
        'chronofit-ultra-akilli-saat',
        'AP-EL-1003',
        'Havacılık sınıfı titanyum kasa, çift frekanslı GPS, 5 ATM su geçirmezlik ve 14 günlük pil ömrüyle spor ve günlük yaşam asistanınız.',
        8750.00,
        9900.00,
        19,
        '/images/products/el-watch.png',
        JSON.stringify({ 'Kasa': '46 mm Titanyum + Safir Cam', 'Sensörler': 'Nabız, SpO2, EKG, Uyku', 'Su Geçirmezlik': '5 ATM / 50m', 'Pil': '14 Gün' }),
        1, 0
      ],
      [
        catElektronik,
        'KeyCraft 75% Mekanik Klavye',
        'keycraft-75-mekanik-klavye',
        'AP-EL-1004',
        'Hot-swap dokunsal anahtarlar, gasket-mount ses yalıtımlı kasa, PBT tuş takımı ve kablolu/Bluetooth üçlü mod bağlantıyla yazım keyfini zirveye taşır.',
        3290.00,
        3750.00,
        35,
        '/images/products/el-keyboard.png',
        JSON.stringify({ 'Düzen': '%75 Kompakt Türkçe Q', 'Anahtar': 'Hot-Swap Tactile Brown', 'Bağlantı': 'USB-C / 2.4GHz / BT 5.1', 'Tuşlar': 'Double-Shot PBT' }),
        1, 0
      ],

      // MODA & GİYİM
      [
        catModa,
        'Nordik Saf Yün Kaban — Deve Tüyü',
        'nordik-saf-yun-kaban',
        'AP-MD-2001',
        '%80 saf merinos yünü ve %20 kaşmir karışımlı kumaş, zamansız düz kesim ve saten iç astarıyla kış mevsiminde hem şıklık hem üstün ısı yalıtımı sağlar.',
        5490.00,
        6490.00,
        12,
        '/images/products/md-coat.png',
        JSON.stringify({ 'Kumaş': '%80 Merinos Yünü, %20 Kaşmir', 'Kalıp': 'Relaxed Fit', 'Bedenler': 'S / M / L / XL', 'Bakım': 'Kuru Temizleme' }),
        1, 1
      ],
      [
        catModa,
        'UrbanStep Hakiki Deri Sneaker',
        'urbanstep-hakiki-deri-sneaker',
        'AP-MD-2002',
        'Nefes alan tam sırçalı İtalyan derisi, anatomik hafızalı iç taban ve kaymaz doğal kauçuk dış tabanla gün boyu yorulmadan adım atın.',
        3190.00,
        3690.00,
        42,
        '/images/products/md-sneaker.png',
        JSON.stringify({ 'Materyal': '%100 Hakiki Dana Derisi', 'Taban': 'Doğal Kauçuk + Memory Foam', 'Renk': 'Kırık Beyaz / Kum Beji', 'Üretim': 'El İşçiliği' }),
        1, 1
      ],
      [
        catModa,
        'Atelier Deri Laptop Sırt Çantası',
        'atelier-deri-sirt-cantasi',
        'AP-MD-2003',
        '16 inç darbe korumalı dizüstü bölmesi, su itici bitkisel tabaklanmış deri ve ergonomik omuz askılarıyla şehir ve iş seyahatleri için tasarlandı.',
        4150.00,
        null,
        16,
        '/images/products/md-bag.png',
        JSON.stringify({ 'Kapasite': '20 Litre (16" Laptop Uyumlu)', 'Malzeme': 'Bitkisel Tabaklanmış Deri', 'Fermuar': 'YKK Metal Dişli', 'Garanti': '3 Yıl' }),
        1, 0
      ],
      [
        catModa,
        'Solis Polarize Asetat Güneş Gözlüğü',
        'solis-polarize-gunes-gozlugu',
        'AP-MD-2004',
        'UV400 tam korumalı polarize camlar ve el cilalı İtalyan asetat çerçevesiyle net görüş ve sofistike bir stil sunar.',
        1890.00,
        2290.00,
        24,
        '/images/products/md-glasses.png',
        JSON.stringify({ 'Cam': 'UV400 Polarize CR-39', 'Çerçeve': 'El Yapımı Asetat', 'Ekartman': '51-20-145 mm', 'Kutu': 'Sert Deri Kılıf Dahil' }),
        1, 0
      ],

      // EV & YAŞAM
      [
        catEv,
        'BaristaOne 15 Bar Espresso Makinesi',
        'baristaone-espresso-makinesi',
        'AP-EV-3001',
        'PID dijital ısı kontrolü, profesyonel 58 mm paslanmaz çelik portafiltre ve yüksek basınçlı süt köpürtme buhar çubuğuyla evinizde kafe standardında espresso.',
        14950.00,
        16800.00,
        9,
        '/images/products/ev-espresso.png',
        JSON.stringify({ 'Basınç': '15 Bar İtalyan Pompa', 'Isıtma': 'PID Termoblok (30 sn)', 'Su Haznesi': '1.8 Litre Çıkarılabilir', 'Gövde': 'Fırçalanmış Paslanmaz Çelik' }),
        1, 1
      ],
      [
        catEv,
        'Lumina İskandinav Meşe Masa Lambası',
        'lumina-iskandinav-masa-lambasi',
        'AP-EV-3002',
        'Doğal masif meşe gövde, dokuma ham keten abajur ve 3 kademeli dokunmatik dimmer ile çalışma masanıza ve oturma odanıza sıcak atmosfer katar.',
        1950.00,
        2350.00,
        31,
        '/images/products/ev-lamp.png',
        JSON.stringify({ 'Malzeme': 'Masif Meşe + Ham Keten', 'Işık': '2700K Sıcak LED (E27)', 'Yükseklik': '42 cm', 'Kontrol': '3 Kademeli Dimmer' }),
        1, 1
      ],
      [
        catEv,
        'Terra El Yapımı Seramik Fincan Seti (4\'lü)',
        'terra-seramik-fincan-seti',
        'AP-EV-3003',
        'Yüksek ısıda fırınlanmış stoneware seramikten zanaatkârlarca şekillendirilen, mat krem ve terakota sırlı 4 kişilik kahve fincanı seti.',
        1290.00,
        null,
        22,
        '/images/products/ev-ceramic.png',
        JSON.stringify({ 'Parça Sayısı': '4 Fincan + 4 Tabak', 'Hacim': '180 ml', 'Malzeme': 'Stoneware Seramik', 'Makine': 'Bulaşık Makinesine Uygun' }),
        1, 0
      ],
      [
        catEv,
        'ZenMist Taş Seramik Aroma Difüzörü',
        'zenmist-aroma-difuzoru',
        'AP-EV-3004',
        'Fısıltı sessizliğinde ultrasonik soğuk buhar teknolojisi, doğal mat seramik kapak ve otomatik kapanma güvenliğiyle huzurlu mekanlar oluşturur.',
        1150.00,
        1390.00,
        40,
        '/images/products/ev-diffuser.png',
        JSON.stringify({ 'Kapasite': '200 ml (8 Saat Çalışma)', 'Ses Düzeyi': '< 24 dB Ultra Sessiz', 'Işık': 'Sıcak Amber Ambiyans', 'Güvenlik': 'Susuz Kalınca Oto-Kapanma' }),
        1, 0
      ],

      // KİTAP & KÜLTÜR
      [
        catKitap,
        'Modern Web Mimarisi ve JavaScript (Ciltli)',
        'modern-web-mimarisi-javascript',
        'AP-KT-4001',
        'HTTP protokolünden REST API tasarımına, asenkron programlamadan güvenli kimlik doğrulama mimarilerine kadar uçtan uca modern web geliştirme başucu eseri.',
        480.00,
        560.00,
        65,
        '/images/products/kt-webdev.png',
        JSON.stringify({ 'Sayfa': '544 Sayfa', 'Baskı': 'Ciltli Özel Baskı (2026)', 'Dil': 'Türkçe', 'ISBN': '978-625-4401-12-4' }),
        1, 1
      ],
      [
        catKitap,
        'Algoritmalar ve İlişkisel Veri Yapıları',
        'algoritmalar-veri-yapilari',
        'AP-KT-4002',
        'Graf algoritmaları, dinamik programlama, B-Tree veritabanı indeksleme ve karmaşıklık analizini gerçek mühendislik örnekleriyle açıklayan kapsamlı rehber.',
        520.00,
        null,
        48,
        '/images/products/kt-algo.png',
        JSON.stringify({ 'Sayfa': '612 Sayfa', 'Baskı': 'Karton Kapak (4. Baskı)', 'Dil': 'Türkçe', 'ISBN': '978-625-4401-28-5' }),
        1, 0
      ],
      [
        catKitap,
        'Dijital Ürün Tasarımı ve UX İlkeleri',
        'dijital-urun-tasarimi-ux',
        'AP-KT-4003',
        'Kullanıcı araştırması, bilgi mimarisi, tipografi sistemleri ve dönüşüm odaklı e-ticaret arayüz tasarımını vaka analizleriyle inceleyen tasarım kitabı.',
        395.00,
        450.00,
        54,
        '/images/products/kt-design.png',
        JSON.stringify({ 'Sayfa': '380 Sayfa (Renkli Kuşe)', 'Baskı': 'Ciltli (2026)', 'Dil': 'Türkçe', 'ISBN': '978-625-4401-39-1' }),
        1, 0
      ],
      [
        catKitap,
        'Boğaziçi Defterleri — Koleksiyon Baskısı',
        'bogazici-defterleri-koleksiyon',
        'AP-KT-4004',
        'İstanbul\'un tarihî semtlerinde geçen dokunaklı öyküler ve özgün gravür illüstrasyonlarla bezeli, bez ciltli numaralı özel edebiyat baskısı.',
        340.00,
        null,
        30,
        '/images/products/kt-novel.png',
        JSON.stringify({ 'Sayfa': '312 Sayfa', 'Cilt': 'Bez Cilt + Şömiz', 'Dil': 'Türkçe', 'ISBN': '978-625-4401-51-3' }),
        1, 0
      ]
    ];

    const productIds = products.map((p) => insertProduct.run(...p).lastInsertRowid);

    // 4. İndirim Kuponları
    const insertCoupon = db.prepare(`
      INSERT INTO coupons (code, discount_percent, min_amount, is_active)
      VALUES (?, ?, ?, ?)
    `);
    insertCoupon.run('ATLAS10', 10, 500, 1);
    insertCoupon.run('HOSGELDIN15', 15, 1500, 1);
    insertCoupon.run('KAMPUS20', 20, 3000, 1);

    // 5. Örnek Geçmiş Siparişler (Admin dashboard ve müşteri sipariş geçmişi dolu görünsün)
    const insertOrder = db.prepare(`
      INSERT INTO orders
        (order_number, user_id, status, subtotal, discount, shipping_fee, total_amount, coupon_code, shipping_address, payment_method, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, product_image, unit_price, quantity, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const order1 = insertOrder.run(
      'AP-2026-1001',
      customer1Id,
      'Teslim Edildi',
      6970.00,
      697.00,
      0,
      6273.00,
      'ATLAS10',
      'Bağdat Cad. No:245 D:8, Kadıköy / İstanbul',
      'Kredi Kartı',
      'Hafta içi 18:00 sonrası teslim edilebilir.'
    ).lastInsertRowid;

    insertOrderItem.run(order1, productIds[1], 'AeroSound ANC Pro Kablosuz Kulaklık', '/images/products/el-headphones.png', 6490.00, 1, 6490.00);
    insertOrderItem.run(order1, productIds[12], 'Modern Web Mimarisi ve JavaScript (Ciltli)', '/images/products/kt-webdev.png', 480.00, 1, 480.00);

    const order2 = insertOrder.run(
      'AP-2026-1002',
      customer2Id,
      'Kargoya Verildi',
      16900.00,
      0,
      0,
      16900.00,
      null,
      'Tunalı Hilmi Cad. No:92 D:4, Çankaya / Ankara',
      'Kredi Kartı',
      'Kırılacak eşya etiketi rica ederim.'
    ).lastInsertRowid;

    insertOrderItem.run(order2, productIds[8], 'BaristaOne 15 Bar Espresso Makinesi', '/images/products/ev-espresso.png', 14950.00, 1, 14950.00);
    insertOrderItem.run(order2, productIds[9], 'Lumina İskandinav Meşe Masa Lambası', '/images/products/ev-lamp.png', 1950.00, 1, 1950.00);

    const order3 = insertOrder.run(
      'AP-2026-1003',
      customer1Id,
      'Hazırlanıyor',
      5490.00,
      0,
      0,
      5490.00,
      null,
      'Bağdat Cad. No:245 D:8, Kadıköy / İstanbul',
      'Havale / EFT',
      ''
    ).lastInsertRowid;

    insertOrderItem.run(order3, productIds[4], 'Nordik Saf Yün Kaban — Deve Tüyü', '/images/products/md-coat.png', 5490.00, 1, 5490.00);

    // 6. Örnek Ürün Değerlendirmeleri
    const insertReview = db.prepare(`
      INSERT INTO reviews (user_id, product_id, rating, comment)
      VALUES (?, ?, ?, ?)
    `);
    insertReview.run(customer1Id, productIds[1], 5, 'Aktif gürültü engelleme özelliği metroda bile kusursuz çalışıyor. Malzeme kalitesi harika.');
    insertReview.run(customer2Id, productIds[1], 4, 'Ses dengesi çok temiz, uzun kullanımda kulak yormuyor.');
    insertReview.run(customer2Id, productIds[8], 5, 'Evde bu kadar kremalı espresso alabileceğimi düşünmezdim. PID ısı kontrolü gerçekten fark yaratıyor.');
    insertReview.run(customer1Id, productIds[12], 5, 'İnternet Programcılığı dersi için muhteşem bir başvuru kaynağı, örnekler çok açıklayıcı.');
    insertReview.run(customer1Id, productIds[0], 5, 'Çok hafif ve sessiz çalışıyor, derleme süreleri inanılmaz hızlı.');
    insertReview.run(customer2Id, productIds[5], 5, 'İlk günden itibaren çok rahat, derisi yumuşak ve şık.');

    // 7. Örnek Favoriler
    db.prepare('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)').run(customer1Id, productIds[0]);
    db.prepare('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)').run(customer1Id, productIds[9]);

    // 8. Başlangıç Denetim Kayıtları
    logAudit(db, {
      actorId: adminId,
      actorName: 'Sistem Yöneticisi',
      action: 'SISTEM_BASLATMA',
      targetType: 'system',
      details: 'Başlangıç ürün kataloğu (16 ürün, 4 kategori) ve demo hesapları oluşturuldu.'
    });
    logAudit(db, {
      actorId: adminId,
      actorName: 'Sistem Yöneticisi',
      action: 'KULLANICI_ONAY',
      targetType: 'user',
      targetId: customer1Id,
      details: 'Ayşe Yılmaz hesabı onaylandı ve alışveriş yetkisi verildi.'
    });
    logAudit(db, {
      actorId: pendingId,
      actorName: 'Zeynep Kaya',
      action: 'YENI_KAYIT',
      targetType: 'user',
      targetId: pendingId,
      details: 'Yeni üye kaydı oluşturuldu (Yönetici onayı bekliyor).'
    });
  });

  return { seeded: true, message: 'AtlasPazar veritabanı örnek verilerle başarıyla oluşturuldu.' };
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  const res = seedDatabase({ reset });
  console.log(res.message);
}

module.exports = { seedDatabase };
