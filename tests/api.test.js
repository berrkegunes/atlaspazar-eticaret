const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

const TEST_DB_PATH = path.join(__dirname, '..', 'data', 'test-atlaspazar.db');
process.env.DB_PATH = TEST_DB_PATH;

const { createApp } = require('../src/server');
const { closeDb } = require('../src/db/database');

let server;
let baseUrl;

async function req(method, urlPath, { token = '', body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${TEST_DB_PATH}${suffix}`;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

test('1. Yetkisiz kullanıcı (Misafir) sadece sitede gezebilir, sepet/satın alma/admin engellenir', async () => {
  const cats = await req('GET', '/api/categories');
  assert.equal(cats.status, 200);
  assert.equal(cats.data.categories.length, 4);

  const prods = await req('GET', '/api/products');
  assert.equal(prods.status, 200);
  assert.equal(prods.data.products.length, 16);

  const addCart = await req('POST', '/api/cart', { body: { product_id: 1, quantity: 1 } });
  assert.equal(addCart.status, 401);
  assert.equal(addCart.data.code, 'GUEST_RESTRICTED');

  const checkout = await req('POST', '/api/orders', { body: { shipping_address: 'Deneme Adres 123456' } });
  assert.equal(checkout.status, 401);

  const adminStats = await req('GET', '/api/admin/stats');
  assert.equal(adminStats.status, 401);
});

test('2. Yeni kayıt -> Onay bekliyor kısıtı -> Admin onaylama & yetkilendirme -> Alışveriş & Stok düşümü', async () => {
  // Yeni üye kaydı
  const reg = await req('POST', '/api/auth/register', {
    body: {
      full_name: 'Test Öğrenci',
      email: 'ogrenci@atlaspazar.com',
      password: 'password123',
      phone: '0555 111 22 33',
      address: 'Üniversite Kampüsü Teknokent Cad. No:12, İstanbul'
    }
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.status, 'pending');
  const userToken = reg.data.token;
  const userId = reg.data.user.id;

  // Onay bekleyen kullanıcı sepete ekleyemez (403)
  const blockedCart = await req('POST', '/api/cart', {
    token: userToken,
    body: { product_id: 2, quantity: 1 }
  });
  assert.equal(blockedCart.status, 403);
  assert.equal(blockedCart.data.code, 'APPROVAL_PENDING');

  // Admin girişi
  const adminLogin = await req('POST', '/api/auth/login', {
    body: { email: 'admin@atlaspazar.com', password: 'admin123' }
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  // Admin kullanıcıyı onaylar
  const approve = await req('PATCH', `/api/admin/users/${userId}/status`, {
    token: adminToken,
    body: { status: 'approved' }
  });
  assert.equal(approve.status, 200);

  // Onaylanan kullanıcı artık ürün seçip miktar belirleyip sepete ekleyebilir
  const prodBefore = await req('GET', '/api/products/2');
  const initialStock = prodBefore.data.product.stock;

  const added = await req('POST', '/api/cart', {
    token: userToken,
    body: { product_id: 2, quantity: 2 }
  });
  assert.equal(added.status, 201);
  assert.equal(added.data.summary.itemCount, 2);

  // Kupon doğrulama (ATLAS10)
  const coupon = await req('POST', '/api/cart/validate-coupon', {
    token: userToken,
    body: { code: 'ATLAS10' }
  });
  assert.equal(coupon.status, 200);
  assert.equal(coupon.data.coupon.discount_percent, 10);

  // Satın alma (ACID Transaction)
  const order = await req('POST', '/api/orders', {
    token: userToken,
    body: {
      shipping_address: 'Üniversite Kampüsü Teknokent Cad. No:12, İstanbul',
      payment_method: 'Kredi Kartı',
      coupon_code: 'ATLAS10'
    }
  });
  assert.equal(order.status, 201);
  assert.ok(order.data.order.order_number.startsWith('AP-2026-'));
  assert.ok(order.data.order.discount > 0);

  // Stok 2 adet azalmış olmalı
  const prodAfter = await req('GET', '/api/products/2');
  assert.equal(prodAfter.data.product.stock, initialStock - 2);

  // Sepet boşalmış olmalı
  const cartAfter = await req('GET', '/api/cart', { token: userToken });
  assert.equal(cartAfter.data.items.length, 0);

  // Normal müşteri admin paneline erişemez (403)
  const forbiddenAdmin = await req('GET', '/api/admin/stats', { token: userToken });
  assert.equal(forbiddenAdmin.status, 403);
  assert.equal(forbiddenAdmin.data.code, 'ADMIN_REQUIRED');
});

test('3. Admin ürün ekle, fiyat güncelle, satıştan kaldır, tekrar aç ve çıkar (sil) akışı', async () => {
  const adminLogin = await req('POST', '/api/auth/login', {
    body: { email: 'admin@atlaspazar.com', password: 'admin123' }
  });
  const adminToken = adminLogin.data.token;

  // Ürün ekle
  const created = await req('POST', '/api/admin/products', {
    token: adminToken,
    body: {
      category_id: 1,
      name: 'Test USB-C Hub 8-in-1',
      sku: 'AP-TEST-9001',
      description: 'Yüksek hızlı alüminyum çoklayıcı.',
      price: 1250,
      stock: 20
    }
  });
  assert.equal(created.status, 201);
  const pid = created.data.product.id;

  // Fiyat güncelle
  const priceUpd = await req('PATCH', `/api/admin/products/${pid}/price`, {
    token: adminToken,
    body: { price: 990 }
  });
  assert.equal(priceUpd.status, 200);
  assert.equal(priceUpd.data.product.price, 990);
  assert.equal(priceUpd.data.product.old_price, 1250);

  // Satıştan kaldır (is_active = 0)
  const deactivate = await req('PATCH', `/api/admin/products/${pid}/status`, {
    token: adminToken,
    body: { is_active: 0 }
  });
  assert.equal(deactivate.status, 200);

  // Misafir artık satıştan kaldırılan ürünü göremez
  const publicFetch = await req('GET', `/api/products/${pid}`);
  assert.equal(publicFetch.status, 404);

  // Ürünü kalıcı çıkar (sil)
  const del = await req('DELETE', `/api/admin/products/${pid}`, { token: adminToken });
  assert.equal(del.status, 200);
});

test('4. Admin kullanıcı tanımlama ve yetkilendirme (Admin <-> Müşteri)', async () => {
  const adminLogin = await req('POST', '/api/auth/login', {
    body: { email: 'admin@atlaspazar.com', password: 'admin123' }
  });
  const adminToken = adminLogin.data.token;

  const created = await req('POST', '/api/admin/users', {
    token: adminToken,
    body: {
      full_name: 'Yeni Editör',
      email: 'editor@atlaspazar.com',
      password: 'password123',
      role: 'customer',
      status: 'approved'
    }
  });
  assert.equal(created.status, 201);
  const uid = created.data.user.id;

  // Admin yetkisi ver
  const promote = await req('PATCH', `/api/admin/users/${uid}/role`, {
    token: adminToken,
    body: { role: 'admin' }
  });
  assert.equal(promote.status, 200);
  assert.equal(promote.data.role, 'admin');

  // Yeni admin giriş yapıp admin/stats görebilir
  const edLogin = await req('POST', '/api/auth/login', {
    body: { email: 'editor@atlaspazar.com', password: 'password123' }
  });
  const edStats = await req('GET', '/api/admin/stats', { token: edLogin.data.token });
  assert.equal(edStats.status, 200);
});
