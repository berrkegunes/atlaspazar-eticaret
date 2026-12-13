# AtlasPazar — 5 Dakikalık Canlı Sunum & Demo Rehberi (Erkan Hoca)

Sunum öncesinde temiz başlangıç için terminalde şu iki komutu çalıştırmanız yeterlidir:
```bash
npm run seed
npm start
```

---

## Adım Adım Canlı Demo Akışı (5 Dakika)

### 1. Yetkisiz Kullanıcı (Misafir) Gösterimi — ~45 sn (Talimat 2c)
1. Tarayıcıda `http://localhost:4000` adresini açın.
2. Üstteki **Misafir Modu** şeridini gösterin.
3. Kategoriler arasında (Elektronik, Moda & Giyim, Ev & Yaşam, Kitap & Kültür) gezinin, arama yapın, bir ürünün detay modalını açın (teknik özellikler + yorumlar görünür).
4. **"Giriş Gerekli"** butonuna basın -> Sistemin misafir kullanıcıyı sepete ekleme işleminden engellediğini ve giriş modalını açtığını gösterin.

### 2. Onay Bekleyen Kullanıcı ve Admin Onaylama/Yetkilendirme — ~1.5 dk (Talimat 2a)
1. Giriş modalında **"Onay Bekleyen (Zeynep Kaya)"** demo butonuna basın (veya Yeni Kayıt Ol sekmesinden sıfırdan kayıt oluşturun).
2. Sarı uyarı şeridini gösterin: *"Hesabınız yönetici tarafından onaylanana kadar yalnızca sitede gezinebilirsiniz."* Sepete eklemeye çalışın -> **403 Engeli** görünür.
3. Yeni sekmede `http://localhost:4000/admin` adresini açın ve Yönetici (`admin@atlaspazar.com` / `admin123`) ile girin.
4. **Kullanıcılar & Yetkiler** sekmesine tıklayın:
   - Zeynep Kaya'nın sarı vurgulu **"Onay Bekliyor"** satırındaki yeşil **"✓ Onayla"** butonuna basın.
   - İsterseniz **"Admin Yap / Müşteri Yap"** ile yetkilendirmeyi veya **"+ Yeni Kullanıcı Tanımla"** butonunu canlı gösterin.
5. Diğer sekmeye dönüp **"Durumu Yenile"** butonuna tıklayın -> Zeynep Kaya'nın anında onaylı üyeye dönüştüğünü ve sepet butonunun açıldığını gösterin!

### 3. Onaylı Müşteri Alışveriş ve Atomik Stok Düşümü — ~1.5 dk (Talimat 2b)
1. Bir ürünün miktarını `+` ile **2 adet** yapıp **"Sepete Ekle"** butonuna tıklayın (sağdan sepet çekmecesi açılır).
2. Kupon alanına **`ATLAS10`** yazıp **"Uygula"** deyin (%10 indirim anında hesaplanır).
3. **"Satın Almaya Geç"** -> Adres ve ödeme yöntemini onaylayıp **"Siparişi Onayla ve Satın Al"** butonuna basın.
4. Sipariş numarası (`AP-2026-1004`) ile **Siparişlerim** sekmesinin açıldığını ve ürün stoğunun otomatik olarak 2 adet azaldığını gösterin.

### 4. Admin Ürün Yönetimi (Ekle, Fiyat Güncelle, Satıştan Kaldır, Çıkar) — ~1 dk (Talimat 2a)
1. Admin panelinde **Ürün Yönetimi** sekmesine geçin.
2. Herhangi bir ürünün fiyat kutusundaki rakamı değiştirip **"Güncelle"** butonuna basın (satır içi hızlı fiyat güncelleme).
3. Bir üründe **"Satıştan Kaldır"** butonuna basın -> Mağaza sayfasını yenileyince o ürünün müşterilere kapandığını gösterin; sonra tekrar **"Satışa Al"** diyebilirsiniz.
4. **"+ Yeni Ürün Ekle"** ile anında yeni ürün ekleyin ve **"Çıkar"** ile silin.
5. Son olarak **Denetim Kayıtları (Audit Logs)** sekmesini açarak yapılan tüm işlemlerin tarih/saat ve kullanıcı bilgisiyle veritabanına kaydedildiğini gösterin.

### 5. Otomatik Test Gösterimi (Bonus Etki!) — ~15 sn
Terminalde `npm test` komutunu çalıştırıp **4/4 yeşil PASS** çıktısını hocanıza gösterin!

---

## Olası Hoca Soruları ve Kısa Teknik Cevaplar

- **Soru: Şifreler veritabanında nasıl tutuluyor?**  
  *Cevap:* Düz metin veya güvensiz MD5 yerine, her kullanıcı için rastgele 16 byte salt ile Node.js yerleşik `scrypt` kriptografik özet fonksiyonu (`src/middleware/auth.js`) kullanılıyor.
- **Soru: Yetkisiz kullanıcı sadece arayüzde mi engelleniyor?**  
  *Cevap:* Hayır. Arayüz butonlarına ek olarak sunucu tarafında `requireApprovedUser` ve `requireAdmin` JWT ara katmanları her korumalı API isteğini doğrulayıp `401/403` döndürür.
- **Soru: Aynı anda iki kişi son 1 ürünü almaya çalışırsa ne olur?**  
  *Cevap:* `src/routes/orders.js` içinde SQLite `BEGIN IMMEDIATE ... COMMIT` atomik (ACID) işlemi kullanılır; stok yetersizse `ROLLBACK` ile işlem geri alınır, negatif stok oluşmaz.
- **Soru: Ürün fiyatı değişirse geçmiş sipariş faturaları bozulur mu?**  
  *Cevap:* Hayır. `order_items` tablosu sipariş anındaki `unit_price` ve `product_name` bilgisini anlık kopya (snapshot) olarak saklar.
