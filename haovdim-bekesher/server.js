'use strict';
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const webpush = require('web-push');
const { db, hashPassword, verifyPassword, randomPassword, kvGet, kvSet, ensureFirstAdmin } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const SECURE_COOKIE = process.env.SECURE_COOKIE === '1';
const SESSION_DAYS = 30;
const COOKIE = 'sid';
const MAX_MSG = 2000;
const ROLES = ['admin', 'publisher', 'employee'];
const EVENT_TYPES = ['event', 'meeting', 'activity', 'update'];

// ---------- Web Push (מפתחות VAPID נוצרים פעם אחת ונשמרים במסד) ----------
let vapid = kvGet('vapid') && JSON.parse(kvGet('vapid'));
if (!vapid) {
  vapid = webpush.generateVAPIDKeys();
  kvSet('vapid', JSON.stringify(vapid));
}
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.org', vapid.publicKey, vapid.privateKey);

const firstPw = ensureFirstAdmin();
if (firstPw) {
  console.log('==============================================');
  console.log(' נוצר משתמש מנהל ראשון');
  console.log(' שם משתמש: admin');
  console.log(' סיסמה זמנית: ' + firstPw);
  console.log(' (תתבקש להחליף אותה בכניסה הראשונה)');
  console.log('==============================================');
}

// ---------- עזרים ----------
const now = () => Date.now();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bool = (v) => (v ? 1 : 0);
const intOrNull = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function userFromToken(token) {
  if (!token) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).get(sha(token), now());
  return row || null;
}

const publicUser = (u) => ({ id: u.id, username: u.username, displayName: u.display_name, department: u.department, role: u.role, active: !!u.active });
const canPublish = (u) => u.role === 'admin' || u.role === 'publisher';

const nameOf = db.prepare('SELECT display_name FROM users WHERE id = ?');
const displayName = (id) => (nameOf.get(id) || {}).display_name || '';

function msgOut(m) {
  return { id: m.id, senderId: m.sender_id, senderName: m.sender_name, recipientId: m.recipient_id, body: m.body, createdAt: m.created_at };
}
function annOut(a) {
  return { id: a.id, authorId: a.author_id, authorName: a.author_name, title: a.title, body: a.body, important: !!a.important, createdAt: a.created_at, updatedAt: a.updated_at };
}
function eventOut(e) {
  return {
    id: e.id, authorId: e.author_id, authorName: e.author_name, title: e.title, description: e.description, location: e.location,
    type: e.type, startsAt: e.starts_at, endsAt: e.ends_at, allDay: !!e.all_day, important: !!e.important, remindMinutes: e.remind_minutes,
  };
}

// ---------- אפליקציה ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', extensions: ['html'] }));

// הגנה בסיסית מפני CSRF: בקשות שמשנות מידע חייבות להגיע מאותו מקור
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'app') return res.status(403).json({ error: 'בקשה לא מורשית' });
  next();
});

function auth(req, res, next) {
  const user = userFromToken(parseCookies(req.headers.cookie)[COOKIE]);
  if (!user) return res.status(401).json({ error: 'נדרשת התחברות' });
  req.user = user;
  next();
}
const publisherOnly = (req, res, next) => (canPublish(req.user) ? next() : res.status(403).json({ error: 'אין לך הרשאה לפעולה זו' }));
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'פעולה למנהל המערכת בלבד' }));

// ---------- התחברות ----------
const failures = new Map(); // הגבלת ניסיונות כניסה כושלים
function tooMany(key) {
  const f = failures.get(key);
  return f && f.count >= 8 && now() - f.first < 15 * 60 * 1000;
}
function recordFailure(key) {
  const f = failures.get(key);
  if (!f || now() - f.first > 15 * 60 * 1000) failures.set(key, { count: 1, first: now() });
  else f.count++;
}

function setSessionCookie(res, token, maxAgeSec) {
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE_COOKIE ? '; Secure' : ''}`);
}

app.post('/api/login', (req, res) => {
  const username = str(req.body.username, 64);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const key = `${req.ip}|${username.toLowerCase()}`;
  if (tooMany(key)) return res.status(429).json({ error: 'יותר מדי ניסיונות. נסה שוב בעוד רבע שעה.' });
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username);
  if (!user || !verifyPassword(password, user.pass_hash)) {
    recordFailure(key);
    return res.status(401).json({ error: 'שם משתמש או סיסמה שגויים' });
  }
  failures.delete(key);
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha(token), user.id, now() + SESSION_DAYS * 864e5);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
  setSessionCookie(res, token, SESSION_DAYS * 86400);
  res.json({ user: { ...publicUser(user), mustChangePassword: !!user.must_change_pw } });
});

app.post('/api/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
  setSessionCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => {
  res.json({ user: { ...publicUser(req.user), mustChangePassword: !!req.user.must_change_pw }, vapidPublicKey: vapid.publicKey });
});

app.post('/api/me/password', auth, (req, res) => {
  const current = typeof req.body.current === 'string' ? req.body.current : '';
  const next = typeof req.body.next === 'string' ? req.body.next : '';
  if (!verifyPassword(current, req.user.pass_hash)) return res.status(400).json({ error: 'הסיסמה הנוכחית שגויה' });
  if (next.length < 8) return res.status(400).json({ error: 'הסיסמה החדשה צריכה להכיל לפחות 8 תווים' });
  if (next === current) return res.status(400).json({ error: 'יש לבחור סיסמה שונה מהנוכחית' });
  db.prepare('UPDATE users SET pass_hash = ?, must_change_pw = 0 WHERE id = ?').run(hashPassword(next), req.user.id);
  // ניתוק שאר המכשירים
  const token = parseCookies(req.headers.cookie)[COOKIE];
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, sha(token));
  res.json({ ok: true });
});

// ---------- הגדרות התראות ----------
function getSettings(userId) {
  db.prepare('INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)').run(userId);
  const s = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  return {
    announcements: !!s.notify_announcements, events: !!s.notify_events, dm: !!s.notify_dm, chat: !!s.notify_chat,
    importantBypassMute: !!s.important_bypass_mute, muteUntil: s.mute_until,
  };
}
app.get('/api/me/settings', auth, (req, res) => res.json(getSettings(req.user.id)));
app.put('/api/me/settings', auth, (req, res) => {
  const cur = getSettings(req.user.id);
  const b = req.body || {};
  const pick = (k) => (k in b ? bool(b[k]) : bool(cur[k]));
  const muteUntil = 'muteUntil' in b ? Math.max(0, intOrNull(b.muteUntil) || 0) : cur.muteUntil;
  db.prepare(`UPDATE user_settings SET notify_announcements=?, notify_events=?, notify_dm=?, notify_chat=?, important_bypass_mute=?, mute_until=?
              WHERE user_id=?`).run(pick('announcements'), pick('events'), pick('dm'), pick('chat'), pick('importantBypassMute'), muteUntil, req.user.id);
  res.json(getSettings(req.user.id));
});

app.post('/api/push/subscribe', auth, (req, res) => {
  const s = req.body || {};
  const endpoint = str(s.endpoint, 1000);
  const p256dh = str(s.keys && s.keys.p256dh, 200);
  const authKey = str(s.keys && s.keys.auth, 100);
  if (!/^https:\/\//.test(endpoint) || !p256dh || !authKey) return res.status(400).json({ error: 'מינוי לא תקין' });
  db.prepare(`INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth`)
    .run(endpoint, req.user.id, p256dh, authKey, now());
  res.json({ ok: true });
});
app.post('/api/push/unsubscribe', auth, (req, res) => {
  db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').run(str(req.body.endpoint, 1000), req.user.id);
  res.json({ ok: true });
});

/**
 * שליחת התראה קופצת.
 * userIds: מערך מזהים, או null = כל העובדים הפעילים
 * category: announcements | events | dm | chat
 */
async function notify(userIds, category, payload, { important = false, exceptId = null } = {}) {
  const col = { announcements: 'notify_announcements', events: 'notify_events', dm: 'notify_dm', chat: 'notify_chat' }[category];
  // מי אמור לקבל את ההתראה, לפי ההגדרות וההשתקה של כל עובד
  const set = userIds ? new Set(userIds) : null;
  const targets = db.prepare(`
    SELECT u.id, COALESCE(s.${col}, ${category === 'chat' ? 0 : 1}) AS wants,
           COALESCE(s.mute_until, 0) AS mute_until, COALESCE(s.important_bypass_mute, 1) AS bypass
    FROM users u LEFT JOIN user_settings s ON s.user_id = u.id WHERE u.active = 1`).all()
    .filter((r) => r.id !== exceptId && (!set || set.has(r.id)) && r.wants && (r.mute_until <= now() || (important && r.bypass)))
    .map((r) => r.id);
  if (!targets.length) return;
  const targetSet = new Set(targets);

  // 1. אפליקציות טלפון: רשומה בתור ההתראות של כל עובד שמחובר מאפליקציה
  const nativeUsers = new Set(db.prepare('SELECT DISTINCT user_id FROM native_tokens').all().map((r) => r.user_id));
  const ins = db.prepare('INSERT INTO notif_feed (user_id, title, body, url, tag, important, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const id of targets) {
    if (nativeUsers.has(id)) ins.run(id, payload.title || '', payload.body || '', payload.url || '/', payload.tag || null, bool(payload.important), now());
  }

  // 2. דפדפן / אפליקציה ממסך הבית: Web Push
  const subs = db.prepare('SELECT * FROM push_subs').all().filter((r) => targetSet.has(r.user_id));
  const body = JSON.stringify(payload);
  await Promise.all(subs.map((r) =>
    webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, body, { TTL: 3600 * 12 })
      .catch((err) => {
        if (err.statusCode === 404 || err.statusCode === 410) db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(r.endpoint);
      })));
}

// ---------- אפליקציות טלפון ----------
const NATIVE_PLATFORMS = ['android', 'ios'];
app.post('/api/native/register', auth, (req, res) => {
  const platform = NATIVE_PLATFORMS.includes(req.body.platform) ? req.body.platform : null;
  if (!platform) return res.status(400).json({ error: 'פלטפורמה לא מוכרת' });
  const prev = str(req.body.previous, 200);
  if (prev) db.prepare('DELETE FROM native_tokens WHERE token_hash = ? AND user_id = ?').run(sha(prev), req.user.id);
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO native_tokens (token_hash, user_id, platform, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
    .run(sha(token), req.user.id, platform, now(), now());
  const lastId = db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM notif_feed WHERE user_id = ?').get(req.user.id).id;
  res.json({ token, lastId });
});
app.post('/api/native/unregister', (req, res) => {
  const token = str(req.body.token, 200);
  if (token) db.prepare('DELETE FROM native_tokens WHERE token_hash = ?').run(sha(token));
  res.json({ ok: true });
});
// האפליקציה בטלפון שואלת מדי פעם: "יש התראות חדשות?" (מזוהה בטוקן, לא בעוגייה)
app.get('/api/native/feed', (req, res) => {
  const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
  const row = m && db.prepare(`SELECT t.user_id FROM native_tokens t JOIN users u ON u.id = t.user_id AND u.active = 1
                               WHERE t.token_hash = ?`).get(sha(m[1]));
  if (!row) return res.status(401).json({ error: 'נדרשת התחברות' });
  db.prepare('UPDATE native_tokens SET last_seen = ? WHERE token_hash = ?').run(now(), sha(m[1]));
  const after = intOrNull(req.query.after) || 0;
  const items = db.prepare('SELECT * FROM notif_feed WHERE user_id = ? AND id > ? ORDER BY id LIMIT 30').all(row.user_id, after)
    .map((r) => ({ id: r.id, title: r.title, body: r.body, url: r.url, tag: r.tag, important: !!r.important, createdAt: r.created_at }));
  const lastId = items.length ? items[items.length - 1].id : after;
  res.json({ items, lastId });
});
// ניקוי: התראות בנות יותר מ-3 ימים, ומכשירים שלא נראו חודש
setInterval(() => {
  db.prepare('DELETE FROM notif_feed WHERE created_at < ?').run(now() - 3 * 864e5);
  db.prepare('DELETE FROM native_tokens WHERE last_seen < ?').run(now() - 30 * 864e5);
}, 3600 * 1000).unref();

const short = (s, n = 120) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// ---------- ספריית עובדים ----------
app.get('/api/users', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM users WHERE active = 1 ORDER BY display_name').all();
  res.json(rows.map(publicUser));
});

// ---------- צ׳אט כללי ----------
const MSG_SELECT = 'SELECT m.*, u.display_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id';

app.get('/api/chat', auth, (req, res) => {
  const before = intOrNull(req.query.before) || Number.MAX_SAFE_INTEGER;
  const rows = db.prepare(`${MSG_SELECT} WHERE m.recipient_id IS NULL AND m.id < ? ORDER BY m.id DESC LIMIT 50`).all(before);
  res.json(rows.reverse().map(msgOut));
});

app.post('/api/chat', auth, (req, res) => {
  const body = str(req.body.body, MAX_MSG);
  if (!body) return res.status(400).json({ error: 'הודעה ריקה' });
  const { lastInsertRowid } = db.prepare('INSERT INTO messages (sender_id, recipient_id, body, created_at) VALUES (?, NULL, ?, ?)').run(req.user.id, body, now());
  const msg = msgOut(db.prepare(`${MSG_SELECT} WHERE m.id = ?`).get(lastInsertRowid));
  io.to('all').emit('chat:new', msg);
  notify(null, 'chat', { title: `צ׳אט כללי · ${msg.senderName}`, body: short(body), url: '/#chat', tag: 'chat' }, { exceptId: req.user.id });
  res.json(msg);
});

app.delete('/api/chat/:id', auth, (req, res) => {
  const m = db.prepare('SELECT * FROM messages WHERE id = ? AND recipient_id IS NULL').get(Number(req.params.id));
  if (!m) return res.status(404).json({ error: 'ההודעה לא נמצאה' });
  if (m.sender_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'אפשר למחוק רק הודעות שלך' });
  db.prepare('DELETE FROM messages WHERE id = ?').run(m.id);
  io.to('all').emit('chat:deleted', { id: m.id });
  res.json({ ok: true });
});

// ---------- הודעות פרטיות ----------
app.get('/api/dm', auth, (req, res) => {
  const me = req.user.id;
  const rows = db.prepare(`
    WITH conv AS (
      SELECT CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS other_id, MAX(id) AS last_id
      FROM messages WHERE recipient_id IS NOT NULL AND (sender_id = ? OR recipient_id = ?)
      GROUP BY other_id)
    SELECT c.other_id, m.body, m.created_at, m.sender_id, u.display_name, u.department, u.active,
      (SELECT COUNT(*) FROM messages x WHERE x.sender_id = c.other_id AND x.recipient_id = ?
         AND x.id > COALESCE((SELECT last_read_id FROM dm_reads r WHERE r.user_id = ? AND r.other_id = c.other_id), 0)) AS unread
    FROM conv c JOIN messages m ON m.id = c.last_id JOIN users u ON u.id = c.other_id
    ORDER BY c.last_id DESC`).all(me, me, me, me, me);
  res.json(rows.map((r) => ({
    userId: r.other_id, displayName: r.display_name, department: r.department, active: !!r.active,
    lastBody: r.body, lastAt: r.created_at, lastFromMe: r.sender_id === me, unread: r.unread,
  })));
});

function dmPeer(req, res) {
  const other = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.userId));
  if (!other || other.id === req.user.id) { res.status(404).json({ error: 'העובד לא נמצא' }); return null; }
  return other;
}

app.get('/api/dm/:userId', auth, (req, res) => {
  const other = dmPeer(req, res);
  if (!other) return;
  const before = intOrNull(req.query.before) || Number.MAX_SAFE_INTEGER;
  const rows = db.prepare(`${MSG_SELECT} WHERE m.id < ? AND ((m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?))
                           ORDER BY m.id DESC LIMIT 50`).all(before, req.user.id, other.id, other.id, req.user.id);
  res.json({ peer: publicUser(other), messages: rows.reverse().map(msgOut) });
});

app.post('/api/dm/:userId', auth, (req, res) => {
  const other = dmPeer(req, res);
  if (!other) return;
  if (!other.active) return res.status(400).json({ error: 'העובד הזה כבר לא פעיל באפליקציה' });
  const body = str(req.body.body, MAX_MSG);
  if (!body) return res.status(400).json({ error: 'הודעה ריקה' });
  const { lastInsertRowid } = db.prepare('INSERT INTO messages (sender_id, recipient_id, body, created_at) VALUES (?, ?, ?, ?)').run(req.user.id, other.id, body, now());
  markRead(req.user.id, other.id, Number(lastInsertRowid));
  const msg = msgOut(db.prepare(`${MSG_SELECT} WHERE m.id = ?`).get(lastInsertRowid));
  // נשלח רק לשני המשתתפים
  io.to(`user:${other.id}`).to(`user:${req.user.id}`).emit('dm:new', msg);
  notify([other.id], 'dm', { title: `הודעה פרטית מ${req.user.display_name}`, body: short(body), url: `/#dm/${req.user.id}`, tag: `dm-${req.user.id}` });
  res.json(msg);
});

function markRead(userId, otherId, lastId) {
  db.prepare(`INSERT INTO dm_reads (user_id, other_id, last_read_id) VALUES (?, ?, ?)
              ON CONFLICT(user_id, other_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`).run(userId, otherId, lastId);
}
app.post('/api/dm/:userId/read', auth, (req, res) => {
  const otherId = Number(req.params.userId);
  const last = db.prepare('SELECT MAX(id) AS id FROM messages WHERE sender_id = ? AND recipient_id = ?').get(otherId, req.user.id).id || 0;
  markRead(req.user.id, otherId, last);
  res.json({ ok: true });
});

// ---------- הודעות מנהל ----------
const ANN_SELECT = 'SELECT a.*, u.display_name AS author_name FROM announcements a JOIN users u ON u.id = a.author_id';

app.get('/api/announcements', auth, (req, res) => {
  res.json(db.prepare(`${ANN_SELECT} ORDER BY a.id DESC LIMIT 200`).all().map(annOut));
});

app.post('/api/announcements', auth, publisherOnly, (req, res) => {
  const title = str(req.body.title, 150);
  const body = str(req.body.body, 5000);
  if (!title || !body) return res.status(400).json({ error: 'יש למלא כותרת ותוכן' });
  const important = bool(req.body.important);
  const { lastInsertRowid } = db.prepare('INSERT INTO announcements (author_id, title, body, important, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.id, title, body, important, now());
  const ann = annOut(db.prepare(`${ANN_SELECT} WHERE a.id = ?`).get(lastInsertRowid));
  io.to('all').emit('ann:new', ann);
  notify(null, 'announcements', { title: (important ? '❗ הודעה חשובה: ' : 'הודעת הנהלה: ') + title, body: short(body), url: '/#announcements', tag: `ann-${ann.id}`, important: !!important },
    { important: !!important, exceptId: req.user.id });
  res.json(ann);
});

app.put('/api/announcements/:id', auth, publisherOnly, (req, res) => {
  const a = db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'ההודעה לא נמצאה' });
  if (a.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'אפשר לערוך רק הודעות שפרסמת' });
  const title = str(req.body.title, 150);
  const body = str(req.body.body, 5000);
  if (!title || !body) return res.status(400).json({ error: 'יש למלא כותרת ותוכן' });
  db.prepare('UPDATE announcements SET title=?, body=?, important=?, updated_at=? WHERE id=?').run(title, body, bool(req.body.important), now(), a.id);
  const ann = annOut(db.prepare(`${ANN_SELECT} WHERE a.id = ?`).get(a.id));
  io.to('all').emit('ann:updated', ann);
  res.json(ann);
});

app.delete('/api/announcements/:id', auth, publisherOnly, (req, res) => {
  const a = db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'ההודעה לא נמצאה' });
  if (a.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'אפשר למחוק רק הודעות שפרסמת' });
  db.prepare('DELETE FROM announcements WHERE id = ?').run(a.id);
  io.to('all').emit('ann:deleted', { id: a.id });
  res.json({ ok: true });
});

// ---------- לוח שנה ----------
const EV_SELECT = 'SELECT e.*, u.display_name AS author_name FROM events e JOIN users u ON u.id = e.author_id';

app.get('/api/events', auth, (req, res) => {
  const from = intOrNull(req.query.from) ?? now() - 31 * 864e5;
  const to = intOrNull(req.query.to) ?? now() + 366 * 864e5;
  const rows = db.prepare(`${EV_SELECT} WHERE COALESCE(e.ends_at, e.starts_at) >= ? AND e.starts_at <= ? ORDER BY e.starts_at`).all(from, to);
  res.json(rows.map(eventOut));
});

function readEvent(b) {
  const ev = {
    title: str(b.title, 150), description: str(b.description, 3000), location: str(b.location, 150),
    type: EVENT_TYPES.includes(b.type) ? b.type : 'event',
    startsAt: intOrNull(b.startsAt), endsAt: intOrNull(b.endsAt), allDay: bool(b.allDay), important: bool(b.important),
    remindMinutes: intOrNull(b.remindMinutes),
  };
  if (!ev.title) return { error: 'יש למלא כותרת' };
  if (!ev.startsAt) return { error: 'יש לבחור תאריך' };
  if (ev.endsAt !== null && ev.endsAt < ev.startsAt) return { error: 'שעת הסיום מוקדמת משעת ההתחלה' };
  if (ev.remindMinutes !== null && (ev.remindMinutes < 0 || ev.remindMinutes > 60 * 24 * 14)) ev.remindMinutes = null;
  return { ev };
}

app.post('/api/events', auth, publisherOnly, (req, res) => {
  const { ev, error } = readEvent(req.body || {});
  if (error) return res.status(400).json({ error });
  const { lastInsertRowid } = db.prepare(`INSERT INTO events (author_id, title, description, location, type, starts_at, ends_at, all_day, important, remind_minutes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(req.user.id, ev.title, ev.description, ev.location, ev.type, ev.startsAt, ev.endsAt, ev.allDay, ev.important, ev.remindMinutes, now());
  const out = eventOut(db.prepare(`${EV_SELECT} WHERE e.id = ?`).get(lastInsertRowid));
  io.to('all').emit('event:changed', out);
  if (ev.important) {
    notify(null, 'events', { title: '📅 אירוע חשוב נוסף ללוח: ' + ev.title, body: short(ev.description || ev.location || ''), url: `/#calendar/${out.id}`, tag: `ev-${out.id}`, important: true },
      { important: true, exceptId: req.user.id });
  }
  res.json(out);
});

app.put('/api/events/:id', auth, publisherOnly, (req, res) => {
  const e = db.prepare('SELECT * FROM events WHERE id = ?').get(Number(req.params.id));
  if (!e) return res.status(404).json({ error: 'האירוע לא נמצא' });
  const { ev, error } = readEvent(req.body || {});
  if (error) return res.status(400).json({ error });
  // אם הזמן או התזכורת השתנו – התזכורת תישלח מחדש
  const reset = ev.startsAt !== e.starts_at || ev.remindMinutes !== e.remind_minutes ? 0 : e.reminded;
  db.prepare(`UPDATE events SET title=?, description=?, location=?, type=?, starts_at=?, ends_at=?, all_day=?, important=?, remind_minutes=?, reminded=? WHERE id=?`)
    .run(ev.title, ev.description, ev.location, ev.type, ev.startsAt, ev.endsAt, ev.allDay, ev.important, ev.remindMinutes, reset, e.id);
  const out = eventOut(db.prepare(`${EV_SELECT} WHERE e.id = ?`).get(e.id));
  io.to('all').emit('event:changed', out);
  res.json(out);
});

app.delete('/api/events/:id', auth, publisherOnly, (req, res) => {
  const r = db.prepare('DELETE FROM events WHERE id = ?').run(Number(req.params.id));
  if (!r.changes) return res.status(404).json({ error: 'האירוע לא נמצא' });
  io.to('all').emit('event:deleted', { id: Number(req.params.id) });
  res.json({ ok: true });
});

// תזכורות לאירועים קרובים – נבדק כל חצי דקה
const fmtTime = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: process.env.TZ || 'Asia/Jerusalem' });
const fmtDay = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: process.env.TZ || 'Asia/Jerusalem' });
function runReminders() {
  const due = db.prepare(`SELECT * FROM events WHERE reminded = 0 AND remind_minutes IS NOT NULL
                          AND starts_at - remind_minutes * 60000 <= ? AND starts_at > ? - 3600000`).all(now(), now());
  for (const e of due) {
    db.prepare('UPDATE events SET reminded = 1 WHERE id = ?').run(e.id);
    const when = e.all_day ? fmtDay.format(e.starts_at) : fmtTime.format(e.starts_at);
    notify(null, 'events', { title: '⏰ תזכורת: ' + e.title, body: when + (e.location ? ' · ' + e.location : ''), url: `/#calendar/${e.id}`, tag: `ev-${e.id}`, important: !!e.important },
      { important: !!e.important });
    io.to('all').emit('event:reminder', { id: e.id, title: e.title });
  }
}
setInterval(runReminders, 30 * 1000).unref();

// ---------- חיפוש ----------
app.get('/api/search', auth, (req, res) => {
  const q = str(req.query.q, 100);
  if (q.length < 2) return res.json({ chat: [], dm: [], announcements: [], events: [] });
  const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const me = req.user.id;
  const chat = db.prepare(`${MSG_SELECT} WHERE m.recipient_id IS NULL AND m.body LIKE ? ESCAPE '\\' ORDER BY m.id DESC LIMIT 30`).all(like).map(msgOut);
  const dm = db.prepare(`SELECT m.*, u.display_name AS sender_name, r.display_name AS recipient_name FROM messages m
                         JOIN users u ON u.id = m.sender_id JOIN users r ON r.id = m.recipient_id
                         WHERE m.recipient_id IS NOT NULL AND (m.sender_id = ? OR m.recipient_id = ?) AND m.body LIKE ? ESCAPE '\\'
                         ORDER BY m.id DESC LIMIT 30`).all(me, me, like)
    .map((m) => ({ ...msgOut(m), peerId: m.sender_id === me ? m.recipient_id : m.sender_id, peerName: m.sender_id === me ? m.recipient_name : m.sender_name }));
  const announcements = db.prepare(`${ANN_SELECT} WHERE a.title LIKE ? ESCAPE '\\' OR a.body LIKE ? ESCAPE '\\' ORDER BY a.id DESC LIMIT 30`).all(like, like).map(annOut);
  const events = db.prepare(`${EV_SELECT} WHERE e.title LIKE ? ESCAPE '\\' OR e.description LIKE ? ESCAPE '\\' OR e.location LIKE ? ESCAPE '\\'
                             ORDER BY e.starts_at DESC LIMIT 30`).all(like, like, like).map(eventOut);
  res.json({ chat, dm, announcements, events });
});

// ---------- ניהול משתמשים (מנהל מערכת) ----------
app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  res.json(db.prepare('SELECT * FROM users ORDER BY active DESC, display_name').all().map(publicUser));
});

app.post('/api/admin/users', auth, adminOnly, (req, res) => {
  const username = str(req.body.username, 64);
  const displayName = str(req.body.displayName, 80);
  const department = str(req.body.department, 80);
  const role = ROLES.includes(req.body.role) ? req.body.role : 'employee';
  if (!/^[A-Za-z0-9._-]{3,64}$/.test(username)) return res.status(400).json({ error: 'שם משתמש: לפחות 3 תווים, אותיות באנגלית, ספרות, נקודה או מקף' });
  if (!displayName) return res.status(400).json({ error: 'יש למלא שם מלא' });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return res.status(400).json({ error: 'שם המשתמש תפוס' });
  const tempPassword = randomPassword();
  const { lastInsertRowid } = db.prepare(`INSERT INTO users (username, display_name, department, role, pass_hash, must_change_pw, created_at)
                                          VALUES (?, ?, ?, ?, ?, 1, ?)`).run(username, displayName, department, role, hashPassword(tempPassword), now());
  io.to('all').emit('users:changed');
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid)), tempPassword });
});

function adminCount() {
  return db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;
}
function kickUser(id) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM push_subs WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM native_tokens WHERE user_id = ?').run(id);
  io.in(`user:${id}`).disconnectSockets(true);
}

app.put('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'המשתמש לא נמצא' });
  const displayName = 'displayName' in req.body ? str(req.body.displayName, 80) : u.display_name;
  const department = 'department' in req.body ? str(req.body.department, 80) : u.department;
  const role = ROLES.includes(req.body.role) ? req.body.role : u.role;
  const active = 'active' in req.body ? bool(req.body.active) : u.active;
  if (!displayName) return res.status(400).json({ error: 'יש למלא שם מלא' });
  const losesAdmin = u.role === 'admin' && u.active && (role !== 'admin' || !active);
  if (losesAdmin && adminCount() <= 1) return res.status(400).json({ error: 'חייב להישאר לפחות מנהל מערכת פעיל אחד' });
  db.prepare('UPDATE users SET display_name=?, department=?, role=?, active=? WHERE id=?').run(displayName, department, role, active, u.id);
  if (!active && u.active) kickUser(u.id);
  io.to('all').emit('users:changed');
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)));
});

app.post('/api/admin/users/:id/reset-password', auth, adminOnly, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'המשתמש לא נמצא' });
  const tempPassword = randomPassword();
  db.prepare('UPDATE users SET pass_hash = ?, must_change_pw = 1 WHERE id = ?').run(hashPassword(tempPassword), u.id);
  if (u.id !== req.user.id) kickUser(u.id);
  res.json({ tempPassword });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'לא נמצא' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'שגיאת שרת' });
});

// ---------- זמן אמת (Socket.IO) ----------
const server = http.createServer(app);
const io = new Server(server, { serveClient: true });
io.use((socket, next) => {
  const user = userFromToken(parseCookies(socket.handshake.headers.cookie)[COOKIE]);
  if (!user) return next(new Error('unauthorized'));
  socket.data.userId = user.id;
  next();
});
io.on('connection', (socket) => {
  socket.join('all');
  socket.join(`user:${socket.data.userId}`);
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`העובדים בקשר פועל על http://localhost:${PORT}`));
}
module.exports = { server, runReminders };
