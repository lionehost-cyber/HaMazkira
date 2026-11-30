'use strict';
// בדיקת עשן: מפעיל שרת על מסד זמני ובודק הרשאות ופרטיות
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-test-'));
process.env.ADMIN_PASSWORD = 'admin-temp-pass';
process.env.PORT = '0';
const { server, runReminders } = require('../server');
const { db } = require('../db');

function client(base) {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const admin = client(base), dana = client(base), yossi = client(base), rina = client(base), anon = client(base);

  assert.strictEqual((await anon('GET', '/api/chat')).status, 401, 'אורח לא רואה צ׳אט');
  assert.strictEqual((await admin('POST', '/api/login', { username: 'admin', password: 'wrong' })).status, 401);
  let r = await admin('POST', '/api/login', { username: 'admin', password: 'admin-temp-pass' });
  assert.strictEqual(r.data.user.mustChangePassword, true);
  assert.strictEqual((await admin('POST', '/api/me/password', { current: 'admin-temp-pass', next: 'short' })).status, 400);
  assert.strictEqual((await admin('POST', '/api/me/password', { current: 'admin-temp-pass', next: 'new-admin-pass' })).status, 200);

  // צירוף עובדים
  const mk = async (username, displayName, role) => (await admin('POST', '/api/admin/users', { username, displayName, role, department: 'פנימית' })).data;
  const d = await mk('dana', 'דנה כהן', 'publisher');
  const y = await mk('yossi', 'יוסי לוי', 'employee');
  const n = await mk('rina', 'רינה', 'employee');
  assert.strictEqual((await admin('POST', '/api/admin/users', { username: 'dana', displayName: 'x' })).status, 400, 'שם משתמש תפוס');
  await dana('POST', '/api/login', { username: 'dana', password: d.tempPassword });
  await yossi('POST', '/api/login', { username: 'yossi', password: y.tempPassword });
  await rina('POST', '/api/login', { username: 'rina', password: n.tempPassword });

  // CSRF: בלי הכותרת – נחסם
  const raw = await fetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"body":"x"}' });
  assert.strictEqual(raw.status, 403);

  // צ׳אט כללי
  assert.strictEqual((await yossi('POST', '/api/chat', { body: 'בוקר טוב לכולם' })).status, 200);
  const chat = (await rina('GET', '/api/chat')).data;
  assert.strictEqual(chat.length, 1);
  assert.strictEqual((await rina('DELETE', `/api/chat/${chat[0].id}`)).status, 403, 'לא מוחקים הודעה של אחר');

  // אפליקציית טלפון: רישום ותור התראות
  r = await yossi('POST', '/api/native/register', { platform: 'android' });
  assert.ok(r.data.token);
  const feedToken = r.data.token;
  const feed = async (after) => (await (await fetch(`${base}/api/native/feed?after=${after}`, { headers: { Authorization: 'Bearer ' + feedToken } })).json());
  assert.strictEqual((await fetch(`${base}/api/native/feed?after=0`, { headers: { Authorization: 'Bearer nope' } })).status, 401);

  // הודעה פרטית – רק למשתתפים
  r = await dana('POST', `/api/dm/${y.user.id}`, { body: 'סוד בין שנינו' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await yossi('GET', `/api/dm/${d.user.id}`)).data.messages.length, 1);
  assert.strictEqual((await yossi('GET', '/api/dm')).data[0].unread, 1);
  let f = await feed(0);
  assert.strictEqual(f.items.length, 1, 'הודעה פרטית הגיעה לתור של יוסי');
  assert.ok(f.items[0].title.includes('דנה כהן'));
  assert.strictEqual((await feed(f.lastId)).items.length, 0);
  assert.strictEqual((await rina('GET', `/api/dm/${d.user.id}`)).data.messages.length, 0, 'רינה לא רואה את השיחה של דנה ויוסי');
  assert.strictEqual((await rina('GET', '/api/dm')).data.length, 0);
  assert.strictEqual((await rina('GET', '/api/search?q=סוד')).data.dm.length, 0, 'חיפוש לא חושף הודעות פרטיות של אחרים');
  assert.strictEqual((await yossi('GET', '/api/search?q=סוד')).data.dm.length, 1);
  await yossi('POST', `/api/dm/${d.user.id}/read`);
  assert.strictEqual((await yossi('GET', '/api/dm')).data[0].unread, 0);

  // הודעות מנהל – רק מפרסמים
  assert.strictEqual((await yossi('POST', '/api/announcements', { title: 'x', body: 'y' })).status, 403);
  r = await dana('POST', '/api/announcements', { title: 'ישיבת צוות', body: 'מחר ב-10', important: true });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await rina('GET', '/api/announcements')).data[0].important, true);

  // לוח שנה + תזכורת
  assert.strictEqual((await yossi('POST', '/api/events', { title: 'x', startsAt: Date.now() })).status, 403);
  r = await dana('POST', '/api/events', { title: 'יום גיבוש', type: 'activity', startsAt: Date.now() + 30 * 60e3, remindMinutes: 60, location: 'אולם' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await rina('GET', '/api/events')).data.length, 1);
  runReminders();
  assert.strictEqual(db.prepare('SELECT reminded FROM events WHERE id = ?').get(r.data.id).reminded, 1, 'תזכורת סומנה כנשלחה');
  assert.strictEqual((await rina('GET', '/api/search?q=גיבוש')).data.events.length, 1);

  // הגדרות התראות
  r = await rina('PUT', '/api/me/settings', { chat: true, muteUntil: Date.now() + 3600e3 });
  assert.strictEqual(r.data.chat, true);
  assert.ok(r.data.muteUntil > Date.now());

  // ניהול: רק מנהל; הסרת עובד מנתקת אותו
  assert.strictEqual((await dana('GET', '/api/admin/users')).status, 403);
  assert.strictEqual((await admin('PUT', `/api/admin/users/${n.user.id}`, { active: false })).status, 200);
  assert.strictEqual((await rina('GET', '/api/chat')).status, 401, 'עובד שהוסר מנותק');
  assert.strictEqual((await rina('POST', '/api/login', { username: 'rina', password: n.tempPassword })).status, 401);
  const me = (await admin('GET', '/api/me')).data.user;
  assert.strictEqual((await admin('PUT', `/api/admin/users/${me.id}`, { role: 'employee' })).status, 400, 'חייב להישאר מנהל');
  assert.strictEqual((await fetch(`${base}/api/native/feed?after=0`, { headers: { Authorization: 'Bearer ' + feedToken } })).status, 200);
  r = await admin('POST', `/api/admin/users/${y.user.id}/reset-password`);
  assert.ok(r.data.tempPassword);
  assert.strictEqual((await yossi('GET', '/api/chat')).status, 401, 'איפוס סיסמה מנתק');
  assert.strictEqual((await fetch(`${base}/api/native/feed?after=0`, { headers: { Authorization: 'Bearer ' + feedToken } })).status, 401, 'גם האפליקציה בטלפון מנותקת');

  console.log('✔ כל הבדיקות עברו');
  server.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
