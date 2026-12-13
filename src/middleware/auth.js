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
      code: 'ADMIN_REQUIRED'
    });
  }
  req.user = user;
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  optionalAuth,
  requireLogin,
  requireApprovedUser,
  requireAdmin
};
