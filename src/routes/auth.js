const express = require('express');
const { getDb, logAudit } = require('../db/database');
const { hashPassword, verifyPassword, signToken, requireLogin } = require('../middleware/auth');

const router = express.Router();

// Yeni Kullanıcı Kaydı (Admin onayı gerektiren 'pending' durumunda oluşturulur)
router.post('/register', (req, res) => {
  try {
    const { full_name, email, password, phone = '', address = '' } = req.body || {};

    if (!full_name || String(full_name).trim().length < 2) {
      return res.status(400).json({ error: 'Lütfen geçerli bir ad soyad giriniz.' });
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Lütfen geçerli bir e-posta adresi giriniz.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
    }

    const db = getDb();
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (exists) {
      return res.status(409).json({ error: 'Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.' });
    }

    const passwordHash = hashPassword(String(password));
    const result = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, phone, address, role, status)
      VALUES (?, ?, ?, ?, ?, 'customer', 'pending')
    `).run(String(full_name).trim(), cleanEmail, passwordHash, String(phone).trim(), String(address).trim());

    const user = db.prepare(`
      SELECT id, full_name, email, phone, address, role, status, created_at
      FROM users WHERE id = ?
    `).get(result.lastInsertRowid);

    logAudit(db, {
      actorId: user.id,
      actorName: user.full_name,
      action: 'YENI_KAYIT',
      targetType: 'user',
      targetId: user.id,
      details: `${user.email} adresiyle yeni kayıt oluşturuldu (Yönetici onayı bekleniyor).`
    });

    const token = signToken(user);
    return res.status(201).json({
      message: 'Kaydınız alındı! Yönetici hesabınızı onayladığında alışveriş yapabilirsiniz. O zamana kadar ürünleri inceleyebilirsiniz.',
      token,
      user
    });
  } catch (err) {
    return res.status(500).json({ error: 'Kayıt işlemi sırasında bir hata oluştu.' });
  }
});

// Giriş Yapma
router.post('/login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !password) {
      return res.status(400).json({ error: 'E-posta ve şifre zorunludur.' });
    }

    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);

    if (!userRow || !verifyPassword(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: 'E-posta adresi veya şifre hatalı.' });
    }

    if (userRow.status === 'suspended') {
      return res.status(403).json({
        error: 'Hesabınız yönetici tarafından askıya alınmıştır.',
        code: 'ACCOUNT_SUSPENDED'
      });
    }

    const user = {
      id: userRow.id,
      full_name: userRow.full_name,
      email: userRow.email,
      phone: userRow.phone,
      address: userRow.address,
      role: userRow.role,
      status: userRow.status,
      created_at: userRow.created_at
    };

    const token = signToken(user);
    const message =
      user.status === 'pending'
        ? 'Giriş yapıldı ancak hesabınız henüz yönetici onayında. Onaylanana kadar sadece sitede gezinebilirsiniz.'
        : `Hoş geldiniz, ${user.full_name}!`;

    return res.json({ message, token, user });
  } catch (err) {
    return res.status(500).json({ error: 'Giriş işlemi sırasında bir hata oluştu.' });
  }
});

// Mevcut Oturum Bilgisi
router.get('/me', requireLogin, (req, res) => {
  res.json({ user: req.user });
});

// Profil Bilgilerini Güncelleme
router.put('/profile', requireLogin, (req, res) => {
  try {
    const { full_name, phone, address, new_password } = req.body || {};
    const db = getDb();

    const updatedName = full_name && String(full_name).trim().length >= 2
      ? String(full_name).trim()
      : req.user.full_name;
    const updatedPhone = phone !== undefined ? String(phone).trim() : req.user.phone;
    const updatedAddress = address !== undefined ? String(address).trim() : req.user.address;

    if (new_password && String(new_password).trim().length > 0) {
      if (String(new_password).length < 6) {
        return res.status(400).json({ error: 'Yeni şifre en az 6 karakter olmalıdır.' });
      }
      const newHash = hashPassword(String(new_password));
      db.prepare(`
        UPDATE users
        SET full_name = ?, phone = ?, address = ?, password_hash = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(updatedName, updatedPhone, updatedAddress, newHash, req.user.id);
    } else {
      db.prepare(`
        UPDATE users
        SET full_name = ?, phone = ?, address = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(updatedName, updatedPhone, updatedAddress, req.user.id);
    }

    const updated = db.prepare(`
      SELECT id, full_name, email, phone, address, role, status, created_at, updated_at
      FROM users WHERE id = ?
    `).get(req.user.id);

    return res.json({ message: 'Profil bilgileriniz güncellendi.', user: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Profil güncellenirken bir hata oluştu.' });
  }
});

module.exports = router;
