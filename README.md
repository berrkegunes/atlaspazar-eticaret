# AtlasPazar — Çok Kategorili Modern E-Ticaret Web Uygulaması

**İnternet Programcılığı Dönem Projesi (2026)**  
Node.js (Express.js) + SQLite (`node:sqlite`, 3NF 10 Tablo) + Modern HTML/CSS/JS

---

## Kurulum ve Çalıştırma

Bilgisayarınızda **Node.js v22+** kurulu olması yeterlidir (harici veritabanı kurulumu gerekmez — SQLite veritabanı otomatik oluşturulur ve 16 ürünle doldurulur).

```bash
cd atlaspazar-eticaret
npm install
npm start
```

Sunucu açıldığında:
- **Mağaza (Müşteri & Misafir):** http://localhost:4000
- **Yönetici (Admin) Paneli:** http://localhost:4000/admin

### Veritabanını İlk Haline Sıfırlama (Demo Öncesi Temiz Başlangıç)
```bash
npm run seed
```

### Otomatik Testleri Çalıştırma
```bash
npm test
```

---

## Sunum İçin Hazır Demo Hesapları

| Rol | E-posta | Şifre | Açıklama |
| :--- | :--- | :--- | :--- |
| **Yönetici (Admin)** | `admin@atlaspazar.com` | `admin123` | Tüm ürün, fiyat, kullanıcı onay/yetki ve sipariş kontrolü |
| **Onaylı Müşteri 1** | `ayse@atlaspazar.com` | `user123` | Sepet, kupon, satın alma, yorum ve favoriler aktif |
| **Onaylı Müşteri 2** | `mehmet@atlaspazar.com` | `user123` | Geçmiş sipariş ve yorum sahibi onaylı müşteri |
| **Onay Bekleyen Üye** | `zeynep@atlaspazar.com` | `user123` | Admin onayı bekliyor — onaylanana kadar yalnızca gezebilir |

### Aktif İndirim Kuponları
- `ATLAS10` — %10 indirim (500 ₺ ve üzeri)
- `HOSGELDIN15` — %15 indirim (1.500 ₺ ve üzeri)
- `KAMPUS20` — %20 indirim (3.000 ₺ ve üzeri)

---

## Proje Dosya Yapısı

```text
atlaspazar-eticaret/
├── src/
│   ├── server.js               # Express ana sunucu
│   ├── db/
│   │   ├── database.js         # SQLite 3NF şema (10 tablo) + ACID transaction
│   │   └── seed.js             # 4 kategori, 16 ürün, 4 demo hesap
│   ├── middleware/
│   │   └── auth.js             # scrypt şifre hashleme, JWT ve RBAC yetki kontrolü
│   └── routes/
│       ├── auth.js             # Kayıt (pending), giriş, profil
│       ├── products.js         # Arama, filtreleme, sıralama, detay, yorumlar
│       ├── cart.js             # Stok kontrollü sepet ve kupon doğrulama
│       ├── orders.js           # ACID atomik satın alma ve sipariş geçmişi
│       ├── favorites.js        # Favori yönetimi
│       └── admin.js            # Admin ürün/fiyat/satıştan kaldır & kullanıcı onay/yetki
├── public/
│   ├── index.html              # Mağaza arayüzü
│   ├── admin.html              # Yönetici paneli
│   ├── css/                    # styles.css & admin.css
│   ├── js/                     # api.js, store.js, admin.js
│   └── images/products/        # 16 yerel yüksek çözünürlüklü ürün görseli
├── tests/
│   └── api.test.js             # 4/4 uçtan uca entegrasyon testi
└── docs/
    ├── AtlasPazar_Proje_Dokumantasyonu.docx
    ├── AtlasPazar_Proje_Dokumantasyonu.pdf
    ├── AtlasPazar_Proje_Dokumantasyonu.html
    ├── AtlasPazar_Proje_Dokumantasyonu.md
    ├── SUNUM_REHBERI.md
    ├── diagrams/               # E-R Diyagramı + 3 Akış Diyagramı (PNG & SVG)
    └── screenshots/            # Canlı uygulama ekran görüntüleri
```
