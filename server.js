'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { initDatabase } = require('./src/db');
const {
  verifyPassword,
  createCsrfToken,
  verifyCsrfToken,
  generateSessionToken,
  safeCsvCell,
  readJsonBody,
  RateLimiter,
  getClientIp,
  parseCookies,
  applySecurityHeaders
} = require('./src/security');
const { validateApplication, validateContact } = require('./src/validators');

const ROOT_DIR = path.resolve(__dirname);
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const SESSION_COOKIE_NAME = 'osce_sid';

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject'
});

const PUBLIC_FILES = new Set(['/index.html', '/admin.html']);
const PUBLIC_PREFIXES = ['/assets/'];
const BLOCKED_SEGMENTS = new Set(['src', 'data', 'tests', 'node_modules', '.git', '.env']);

const db = initDatabase();
const limiter = new RateLimiter();

function sendJson(res, statusCode, payload) {
  applySecurityHeaders(res, false);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, message, extra = {}) {
  sendJson(res, statusCode, { ok: false, error: message, ...extra });
}

function requireCsrf(req, res) {
  const token = req.headers['x-csrf-token'];
  if (!verifyCsrfToken(token)) {
    sendError(res, 403, 'Güvenlik doğrulaması (CSRF) başarısız. Sayfayı yenileyip tekrar deneyin.');
    return false;
  }
  return true;
}

function requireAdmin(req, res) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    sendError(res, 401, 'Oturum açmanız gerekiyor.');
    return null;
  }
  const session = db.getSession(rawToken);
  if (!session) {
    sendError(res, 401, 'Oturum süresi dolmuş veya geçersiz.');
    return null;
  }
  return { session, rawToken };
}

function serveStaticFile(req, res, pathname) {
  let targetPath = pathname === '/' ? '/index.html' : pathname;

  // Decode safely
  try {
    targetPath = decodeURIComponent(targetPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  // Block null bytes, backslashes, dotfiles, and non-public paths
  if (targetPath.includes('\0') || targetPath.includes('\\')) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const segments = targetPath.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg.startsWith('.') || seg === '..' || BLOCKED_SEGMENTS.has(seg.toLowerCase())) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
  }

  const isAllowedRootFile = PUBLIC_FILES.has(targetPath);
  const isAllowedPrefix = PUBLIC_PREFIXES.some((prefix) => targetPath.startsWith(prefix));
  if (!isAllowedRootFile && !isAllowedPrefix) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const resolved = path.resolve(ROOT_DIR, '.' + targetPath);
  if (!resolved.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_TYPES[ext];
  if (!mime) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const isHtml = ext === '.html';
    applySecurityHeaders(res, isHtml);
    if (!isHtml) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

async function handleApi(req, res, pathname, urlObj) {
  const ip = getClientIp(req);

  // Global API rate limit: 120 req / min per IP
  const globalLimit = limiter.check(`api:${ip}`, 120, 60 * 1000);
  if (!globalLimit.allowed) {
    res.setHeader('Retry-After', String(globalLimit.retryAfterSec));
    return sendError(res, 429, 'Çok fazla istek gönderdiniz. Lütfen bekleyin.');
  }

  // GET /api/health
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, status: 'healthy', timestamp: new Date().toISOString() });
  }

  // GET /api/csrf-token
  if (req.method === 'GET' && pathname === '/api/csrf-token') {
    return sendJson(res, 200, { ok: true, csrfToken: createCsrfToken() });
  }

  // GET /api/stats
  if (req.method === 'GET' && pathname === '/api/stats') {
    return sendJson(res, 200, { ok: true, stats: db.getPublicStats() });
  }

  // POST /api/applications
  if (req.method === 'POST' && pathname === '/api/applications') {
    if (!requireCsrf(req, res)) return;

    const formLimit = limiter.check(`apply:${ip}`, 5, 15 * 60 * 1000);
    if (!formLimit.allowed) {
      db.logAudit('RATE_LIMIT', 'public', ip, 'Application rate limit exceeded');
      res.setHeader('Retry-After', String(formLimit.retryAfterSec));
      return sendError(res, 429, 'Çok fazla başvuru denemesi yaptınız. Lütfen 15 dakika sonra tekrar deneyin.');
    }

    let body;
    try {
      body = await readJsonBody(req, 16384);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    const result = validateApplication(body);
    if (!result.ok) {
      if (result.botDetected) {
        db.logAudit('BOT_HONEYPOT', 'public', ip, 'Honeypot triggered on application');
      }
      return sendError(res, 400, result.errors[0], { errors: result.errors });
    }

    const existing = db.getApplicationByEmail(result.data.email);
    if (existing) {
      return sendError(
        res,
        409,
        `Bu e-posta adresi ile zaten bir başvuru alınmıştır (Başvuru Kodu: ${existing.reference_code}).`
      );
    }

    const created = db.createApplication(result.data, ip);
    db.logAudit('APPLICATION_CREATED', result.data.email, ip, `Ref: ${created.reference_code}`);
    return sendJson(res, 201, {
      ok: true,
      message: 'Başvurunuz başarıyla kaydedildi.',
      reference_code: created.reference_code,
      created_at: created.created_at
    });
  }

  // POST /api/contact
  if (req.method === 'POST' && pathname === '/api/contact') {
    if (!requireCsrf(req, res)) return;

    const contactLimit = limiter.check(`contact:${ip}`, 5, 15 * 60 * 1000);
    if (!contactLimit.allowed) {
      res.setHeader('Retry-After', String(contactLimit.retryAfterSec));
      return sendError(res, 429, 'Çok fazla mesaj gönderdiniz. Lütfen daha sonra tekrar deneyin.');
    }

    let body;
    try {
      body = await readJsonBody(req, 16384);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    const result = validateContact(body);
    if (!result.ok) {
      if (result.botDetected) {
        db.logAudit('BOT_HONEYPOT', 'public', ip, 'Honeypot triggered on contact');
      }
      return sendError(res, 400, result.errors[0], { errors: result.errors });
    }

    const created = db.createContactMessage(result.data, ip);
    db.logAudit('CONTACT_CREATED', result.data.email, ip, `Msg ID: ${created.id}`);
    return sendJson(res, 201, {
      ok: true,
      message: 'Mesajınız düzenleme kuruluna iletilmiştir. En kısa sürede dönüş yapılacaktır.'
    });
  }

  // POST /api/admin/login
  if (req.method === 'POST' && pathname === '/api/admin/login') {
    if (!requireCsrf(req, res)) return;

    const loginLimit = limiter.check(`login:${ip}`, 5, 15 * 60 * 1000);
    if (!loginLimit.allowed) {
      db.logAudit('LOGIN_LOCKOUT', 'unknown', ip, 'Too many failed login attempts');
      res.setHeader('Retry-After', String(loginLimit.retryAfterSec));
      return sendError(res, 429, 'Çok fazla başarısız giriş denemesi. 15 dakika kilitlendi.');
    }

    let body;
    try {
      body = await readJsonBody(req, 4096);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      return sendError(res, 400, 'Kullanıcı adı ve şifre gereklidir.');
    }

    const admin = db.getAdminByUsername(username);
    if (!admin || !verifyPassword(password, admin.password_hash)) {
      db.logAudit('LOGIN_FAILED', username || 'unknown', ip, 'Invalid credentials');
      return sendError(res, 401, 'Kullanıcı adı veya şifre hatalı.');
    }

    const rawToken = generateSessionToken();
    const userAgent = req.headers['user-agent'] || '';
    db.createSession(rawToken, admin.id, ip, userAgent, SESSION_TTL_MS);
    db.logAudit('LOGIN_SUCCESS', admin.username, ip, 'Admin session started');

    applySecurityHeaders(res, false);
    const cookieFlags = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
      'HttpOnly',
      'SameSite=Strict',
      'Path=/',
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    ];
    if (process.env.NODE_ENV === 'production') {
      cookieFlags.push('Secure');
    }
    res.setHeader('Set-Cookie', cookieFlags.join('; '));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, username: admin.username }));
    return;
  }

  // POST /api/admin/logout
  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    if (!requireCsrf(req, res)) return;
    const cookies = parseCookies(req);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (rawToken) {
      db.deleteSession(rawToken);
    }
    applySecurityHeaders(res, false);
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`
    );
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // GET /api/admin/me
  if (req.method === 'GET' && pathname === '/api/admin/me') {
    const auth = requireAdmin(req, res);
    if (!auth) return;
    return sendJson(res, 200, { ok: true, username: auth.session.username });
  }

  // GET /api/admin/applications
  if (req.method === 'GET' && pathname === '/api/admin/applications') {
    const auth = requireAdmin(req, res);
    if (!auth) return;
    const status = urlObj.searchParams.get('status') || '';
    const rows = db.listApplications(status);
    return sendJson(res, 200, { ok: true, applications: rows, stats: db.getPublicStats() });
  }

  // PATCH /api/admin/applications/:id
  const patchMatch = pathname.match(/^\/api\/admin\/applications\/(\d+)$/);
  if (req.method === 'PATCH' && patchMatch) {
    const auth = requireAdmin(req, res);
    if (!auth) return;
    if (!requireCsrf(req, res)) return;

    const appId = Number.parseInt(patchMatch[1], 10);
    let body;
    try {
      body = await readJsonBody(req, 2048);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    const status = String(body.status || '').trim();
    if (!['beklemede', 'asil', 'yedek', 'reddedildi'].includes(status)) {
      return sendError(res, 400, 'Geçersiz durum değeri.');
    }

    const updated = db.updateApplicationStatus(appId, status);
    if (!updated) {
      return sendError(res, 404, 'Başvuru bulunamadı.');
    }

    db.logAudit('APPLICATION_STATUS_UPDATED', auth.session.username, ip, `ID ${appId} -> ${status}`);
    return sendJson(res, 200, { ok: true, id: appId, status });
  }

  // GET /api/admin/messages
  if (req.method === 'GET' && pathname === '/api/admin/messages') {
    const auth = requireAdmin(req, res);
    if (!auth) return;
    return sendJson(res, 200, { ok: true, messages: db.listContactMessages() });
  }

  // GET /api/admin/audit-logs
  if (req.method === 'GET' && pathname === '/api/admin/audit-logs') {
    const auth = requireAdmin(req, res);
    if (!auth) return;
    return sendJson(res, 200, { ok: true, logs: db.listAuditLogs() });
  }

  // GET /api/admin/export.csv
  if (req.method === 'GET' && pathname === '/api/admin/export.csv') {
    const auth = requireAdmin(req, res);
    if (!auth) return;

    const rows = db.listApplications('');
    const header = [
      'Basvuru Kodu',
      'Ad Soyad',
      'E-posta',
      'Telefon',
      'Universite / MYO',
      'Donem',
      'GANO',
      'ARBIS Kayit',
      '2209-A/B',
      'Onceki 2237-A Sayisi',
      'Durum',
      'Tarih'
    ].map(safeCsvCell).join(',');

    const lines = rows.map((r) =>
      [
        r.reference_code,
        r.full_name,
        r.email,
        r.phone,
        r.university,
        r.semester + '. Dönem',
        r.gano,
        r.arbis_registered ? 'Evet' : 'Hayır',
        r.tubitak_2209 ? 'Evet' : 'Hayır',
        r.previous_2237a_count,
        r.status,
        r.created_at
      ]
        .map(safeCsvCell)
        .join(',')
    );

    const csvContent = '\uFEFF' + [header, ...lines].join('\r\n');
    applySecurityHeaders(res, false);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="osce-2026-basvurular.csv"'
    });
    res.end(csvContent);
    db.logAudit('CSV_EXPORT', auth.session.username, ip, `Exported ${rows.length} rows`);
    return;
  }

  return sendError(res, 404, 'API uç noktası bulunamadı.');
}

function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;

      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname, urlObj);
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        applySecurityHeaders(res, false);
        res.writeHead(405, { Allow: 'GET, HEAD' });
        res.end('Method Not Allowed');
        return;
      }

      serveStaticFile(req, res, pathname);
    } catch (err) {
      // Never leak internal stack traces to clients
      console.error('[OSCE-ERR]', err.message);
      if (!res.headersSent) {
        sendError(res, 500, 'Sunucu hatası oluştu.');
      } else {
        res.end();
      }
    }
  });
}

if (require.main === module) {
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`[OSCE-SERVER] Listening securely on http://${HOST}:${PORT}`);
  });
}

module.exports = { createAppServer };
