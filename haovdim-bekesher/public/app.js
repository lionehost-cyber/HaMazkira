'use strict';
/* העובדים בקשר – צד לקוח (JavaScript רגיל, בלי ספריות) */

// ================= עזרים =================
const $app = document.getElementById('app');
const modal = document.getElementById('modal');
const modalBody = document.getElementById('modal-body');

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
    else if (k === 'html') el.innerHTML = v; // רק לאייקונים קבועים בקוד
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const ICONS = {
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  dm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  ann: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
  bellOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.7 21a2 2 0 0 1-3.4 0M18.6 13A17 17 0 0 1 18 8M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14M18 8a6 6 0 0 0-9.3-5M2 2l20 20"/></svg>',
};
const icon = (name) => h('span', { html: ICONS[name], style: 'display:contents' });

async function api(method, url, body) {
  const res = await fetch(url, {
    method, credentials: 'same-origin',
    headers: { 'X-Requested-With': 'app', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/login') { state.me = null; renderLogin(); throw new Error(data.error || 'נדרשת התחברות'); }
  if (!res.ok) throw new Error(data.error || 'אירעה שגיאה');
  return data;
}

const fmt = {
  time: new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }),
  day: new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }),
  dayShort: new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short' }),
  full: new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  month: new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }),
};
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function when(ts) {
  if (sameDay(ts, Date.now())) return fmt.time.format(ts);
  if (sameDay(ts, Date.now() - 864e5)) return 'אתמול ' + fmt.time.format(ts);
  return fmt.dayShort.format(ts) + ' ' + fmt.time.format(ts);
}
const initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
const ROLE_NAMES = { admin: 'מנהל מערכת', publisher: 'מנהל / ועד (מפרסם)', employee: 'עובד' };
const EVENT_TYPES = { event: 'אירוע', meeting: 'ישיבה', activity: 'יום פעילות', update: 'עדכון חשוב' };
const canPublish = () => state.me && (state.me.role === 'admin' || state.me.role === 'publisher');

function toast(title, body, { important = false, onclick } = {}) {
  const t = h('div', { class: 'toast' + (important ? ' imp' : ''), role: 'status' }, h('b', {}, title), body ? h('div', {}, body) : null);
  t.addEventListener('click', () => { t.remove(); onclick && onclick(); });
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), important ? 9000 : 5000);
}

function openModal(...content) {
  modalBody.replaceChildren(...content);
  if (!modal.open) modal.showModal();
}
const closeModal = () => modal.open && modal.close();
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

function confirmDialog(text, okLabel = 'מחיקה') {
  return new Promise((resolve) => {
    const done = (v) => { closeModal(); resolve(v); };
    openModal(h('h2', {}, text), h('div', { class: 'modal-actions' },
      h('button', { class: 'btn danger', onclick: () => done(true) }, okLabel),
      h('button', { class: 'btn', onclick: () => done(false) }, 'ביטול')));
    modal.addEventListener('close', () => resolve(false), { once: true });
  });
}

function autoGrow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; }
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* מצב פרטי */ } },
};

// ================= אפליקציית טלפון (אנדרואיד / אייפון) =================
const NATIVE = window.AndroidApp ? 'android' : (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.hbNative ? 'ios' : null);
const native = {
  send(msg) {
    if (NATIVE === 'ios') window.webkit.messageHandlers.hbNative.postMessage(msg);
    else if (NATIVE === 'android') {
      const a = window.AndroidApp;
      if (msg.type === 'feed') a.setFeed(msg.token, String(msg.lastId));
      else if (msg.type === 'clearFeed') a.clearFeed();
      else if (msg.type === 'changeServer') a.changeServer();
      else if (msg.type === 'requestNotifications') a.requestNotifications();
      else if (msg.type === 'openSettings') a.openNotificationSettings();
    }
  },
  prevToken() { try { return NATIVE === 'android' ? window.AndroidApp.feedToken() : (window.__hbFeedToken || ''); } catch { return ''; } },
  notificationsOn() { try { return NATIVE === 'android' ? window.AndroidApp.notificationsEnabled() : null; } catch { return null; } },
};
async function registerNative() {
  if (!NATIVE) return;
  try {
    const r = await api('POST', '/api/native/register', { platform: NATIVE, previous: native.prevToken() });
    native.send({ type: 'feed', token: r.token, lastId: r.lastId });
  } catch { /* ננסה שוב בפתיחה הבאה */ }
}
window.hbNavigate = (hash) => { location.hash = hash || ''; };

// ================= מצב =================
const state = {
  me: null, vapidKey: null, users: [], dmList: [], announcements: [], settings: null,
  socket: null, route: 'chat', routeArg: null,
  chat: [], chatHasMore: true,
  thread: null, // { peer, messages, hasMore }
  calMonth: null, calSelected: null, events: [],
};
const annSeenKey = () => 'annSeen:' + (state.me && state.me.id);

// ================= כניסה =================
function renderLogin() {
  if (state.socket) { state.socket.disconnect(); state.socket = null; }
  const err = h('div', { class: 'error' });
  const user = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', dir: 'ltr', required: true });
  const pass = h('input', { type: 'password', autocomplete: 'current-password', dir: 'ltr', required: true });
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, 'כניסה');
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true;
      try { await api('POST', '/api/login', { username: user.value, password: pass.value }); await boot(); }
      catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    },
  },
  h('label', { class: 'field' }, h('span', {}, 'שם משתמש'), user),
  h('label', { class: 'field' }, h('span', {}, 'סיסמה'), pass),
  err, btn,
  h('p', { class: 'meta', style: 'text-align:center;margin-top:16px' }, 'אין לך משתמש? פנה למנהל האפליקציה.'));
  $app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'card' },
    h('img', { src: '/icon.svg', alt: '' }), h('h1', {}, 'העובדים בקשר'), h('p', { class: 'sub' }, 'כניסה לעובדי בית החולים'), form)));
  user.focus();
}

function renderChangePassword(forced) {
  const err = h('div', { class: 'error' });
  const cur = h('input', { type: 'password', autocomplete: 'current-password', dir: 'ltr', required: true });
  const n1 = h('input', { type: 'password', autocomplete: 'new-password', dir: 'ltr', required: true, minlength: 8 });
  const n2 = h('input', { type: 'password', autocomplete: 'new-password', dir: 'ltr', required: true });
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (n1.value !== n2.value) { err.textContent = 'הסיסמאות החדשות אינן זהות'; return; }
      try {
        await api('POST', '/api/me/password', { current: cur.value, next: n1.value });
        state.me.mustChangePassword = false;
        if (forced) await boot(); else { closeModal(); toast('הסיסמה עודכנה'); }
      } catch (ex) { err.textContent = ex.message; }
    },
  },
  h('label', { class: 'field' }, h('span', {}, forced ? 'הסיסמה הזמנית שקיבלת' : 'סיסמה נוכחית'), cur),
  h('label', { class: 'field' }, h('span', {}, 'סיסמה חדשה (לפחות 8 תווים)'), n1),
  h('label', { class: 'field' }, h('span', {}, 'סיסמה חדשה שוב'), n2),
  err,
  h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'שמירה'),
    forced ? h('button', { class: 'btn', type: 'button', onclick: logout }, 'יציאה') : h('button', { class: 'btn', type: 'button', onclick: closeModal }, 'ביטול')));
  if (forced) {
    $app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'card' },
      h('h1', {}, 'בחירת סיסמה'), h('p', { class: 'sub' }, `שלום ${state.me.displayName}, לפני שמתחילים יש לבחור סיסמה אישית.`), form)));
  } else openModal(h('h2', {}, 'החלפת סיסמה'), form);
}

async function logout() {
  try { await unsubscribePush(); } catch { /* לא קריטי */ }
  if (NATIVE) { await api('POST', '/api/native/unregister', { token: native.prevToken() }).catch(() => {}); native.send({ type: 'clearFeed' }); }
  await api('POST', '/api/logout').catch(() => {});
  state.me = null; closeModal(); location.hash = ''; renderLogin();
}

// ================= אתחול =================
async function boot() {
  let me;
  try { me = await api('GET', '/api/me'); } catch { return renderLogin(); }
  state.me = me.user; state.vapidKey = me.vapidPublicKey;
  if (state.me.mustChangePassword) return renderChangePassword(true);
  const [users, dmList, anns, settings] = await Promise.all([
    api('GET', '/api/users'), api('GET', '/api/dm'), api('GET', '/api/announcements'), api('GET', '/api/me/settings')]);
  Object.assign(state, { users, dmList, announcements: anns, settings });
  connectSocket();
  renderShell();
  route();
  if (NATIVE) registerNative(); else syncPushSubscription();
}

function connectSocket() {
  if (state.socket) state.socket.disconnect();
  const s = io({ withCredentials: true });
  state.socket = s;
  s.on('connect_error', (e) => { if (e.message === 'unauthorized') { s.disconnect(); renderLogin(); } });
  s.on('disconnect', (reason) => { if (reason === 'io server disconnect') boot(); });
  s.on('chat:new', (m) => {
    if (state.chat.some((x) => x.id === m.id)) return;
    state.chat.push(m);
    if (state.route === 'chat') appendMessage(m, true);
  });
  s.on('chat:deleted', ({ id }) => {
    state.chat = state.chat.filter((m) => m.id !== id);
    document.querySelector(`.msg[data-id="${id}"]`)?.remove();
  });
  s.on('dm:new', async (m) => {
    const peerId = m.senderId === state.me.id ? m.recipientId : m.senderId;
    const inThread = state.route === 'dm' && state.thread && state.thread.peer.id === peerId;
    if (inThread) {
      if (!state.thread.messages.some((x) => x.id === m.id)) { state.thread.messages.push(m); appendMessage(m, true); }
      if (m.senderId !== state.me.id && document.visibilityState === 'visible') api('POST', `/api/dm/${peerId}/read`).catch(() => {});
    } else if (m.senderId !== state.me.id) {
      toast(`הודעה פרטית מ${m.senderName}`, m.body.slice(0, 100), { onclick: () => go(`dm/${peerId}`) });
    }
    state.dmList = await api('GET', '/api/dm');
    updateBadges();
    if (state.route === 'dm' && !state.routeArg) renderDmList();
  });
  s.on('ann:new', (a) => {
    state.announcements.unshift(a);
    if (a.authorId !== state.me.id && state.route !== 'announcements') {
      toast((a.important ? '❗ הודעה חשובה: ' : 'הודעת הנהלה: ') + a.title, a.body.slice(0, 100), { important: a.important, onclick: () => go('announcements') });
    }
    if (state.route === 'announcements') renderAnnouncements(); else updateBadges();
  });
  s.on('ann:updated', (a) => {
    state.announcements = state.announcements.map((x) => (x.id === a.id ? a : x));
    if (state.route === 'announcements') renderAnnouncements();
  });
  s.on('ann:deleted', ({ id }) => {
    state.announcements = state.announcements.filter((x) => x.id !== id);
    if (state.route === 'announcements') renderAnnouncements(); else updateBadges();
  });
  s.on('event:changed', (e) => {
    state.events = state.events.filter((x) => x.id !== e.id).concat(e).sort((a, b) => a.startsAt - b.startsAt);
    if (e.authorId !== state.me.id && e.important) toast('📅 אירוע חשוב: ' + e.title, fmt.day.format(e.startsAt), { important: true, onclick: () => go(`calendar/${e.id}`) });
    if (state.route === 'calendar') renderCalendar();
  });
  s.on('event:deleted', ({ id }) => {
    state.events = state.events.filter((x) => x.id !== id);
    if (state.route === 'calendar') renderCalendar();
  });
  s.on('event:reminder', (e) => toast('⏰ תזכורת: ' + e.title, 'האירוע מתקרב', { onclick: () => go(`calendar/${e.id}`) }));
  s.on('users:changed', async () => { state.users = await api('GET', '/api/users'); });
}

// הודעות מה-Service Worker (התראה כשהאפליקציה פתוחה / לחיצה על התראה)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'navigate' && d.url) location.hash = (d.url.split('#')[1] || '');
  });
}

// ================= מעטפת וניווט =================
const NAV = [
  ['chat', 'צ׳אט כללי', 'chat'], ['dm', 'פרטי', 'dm'], ['announcements', 'הודעות', 'ann'], ['calendar', 'לוח שנה', 'cal'], ['search', 'חיפוש', 'search'],
];
let $main, $nav, $title, $banner;

function renderShell() {
  $title = h('h1', {}, 'העובדים בקשר');
  $main = h('main');
  $banner = h('div');
  $nav = h('nav', { class: 'bottom', 'aria-label': 'ניווט ראשי' },
    NAV.map(([r, label, ic]) => h('button', { 'data-route': r, onclick: () => go(r) }, icon(ic), h('span', {}, label))));
  const header = h('header', { class: 'top' }, $title,
    state.me.role === 'admin' ? h('button', { class: 'icon-btn', title: 'ניהול משתמשים', 'aria-label': 'ניהול משתמשים', onclick: () => go('admin') }, icon('shield')) : null,
    h('button', { class: 'icon-btn', title: 'הגדרות', 'aria-label': 'הגדרות', onclick: () => go('settings') }, icon('gear')));
  $app.replaceChildren(h('div', { class: 'shell' }, header, $banner, $main, $nav));
  updateBadges();
  renderMuteBanner();
}

function go(r) { if (location.hash === '#' + r) route(); else location.hash = r; }
window.addEventListener('hashchange', () => state.me && !state.me.mustChangePassword && $main && route());

function route() {
  const [r, arg] = (location.hash.slice(1) || 'chat').split('/');
  state.route = r; state.routeArg = arg || null;
  closeModal();
  $nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.route === r));
  const views = { chat: renderChat, dm: () => (arg ? openThread(Number(arg)) : renderDmList()), announcements: renderAnnouncements,
    calendar: renderCalendar, search: renderSearch, settings: renderSettings, admin: renderAdmin };
  (views[r] || renderChat)();
}

function updateBadges() {
  if (!$nav) return;
  const dmUnread = state.dmList.reduce((n, c) => n + c.unread, 0);
  const seen = store.get(annSeenKey(), 0);
  const annUnread = state.announcements.filter((a) => a.id > seen && a.authorId !== state.me.id).length;
  for (const [r, n] of [['dm', dmUnread], ['announcements', annUnread]]) {
    const b = $nav.querySelector(`[data-route="${r}"]`);
    b.querySelector('.badge')?.remove();
    if (n) b.append(h('span', { class: 'badge' }, n > 99 ? '99+' : n));
  }
  if ('setAppBadge' in navigator) (dmUnread + annUnread ? navigator.setAppBadge(dmUnread + annUnread) : navigator.clearAppBadge()).catch(() => {});
}

function renderMuteBanner() {
  if (!$banner) return;
  const until = state.settings && state.settings.muteUntil;
  if (until && until > Date.now()) {
    const txt = until > Date.now() + 365 * 864e5 ? 'ההתראות מושתקות' : 'ההתראות מושתקות עד ' + when(until);
    $banner.replaceChildren(h('div', { class: 'mute-banner' }, icon('bellOff'), txt,
      h('button', { class: 'btn small', onclick: () => saveSettings({ muteUntil: 0 }) }, 'ביטול השתקה')));
  } else $banner.replaceChildren();
}

// ================= רכיב צ׳אט משותף =================
let $messages = null;
function msgEl(m, canDelete, showName) {
  const mine = m.senderId === state.me.id;
  return h('div', { class: 'msg' + (mine ? ' mine' : ''), 'data-id': m.id, 'data-ts': m.createdAt, 'data-sender': m.senderId },
    showName && !mine ? h('div', { class: 'who' }, m.senderName) : null,
    h('div', { class: 'text' }, m.body),
    h('div', { class: 'time' },
      canDelete(m) ? h('button', { class: 'del', onclick: () => deleteChatMessage(m) }, 'מחיקה') : null,
      fmt.time.format(m.createdAt)));
}
function daySep(ts) { return h('div', { class: 'day-sep' }, sameDay(ts, Date.now()) ? 'היום' : fmt.day.format(ts)); }

function buildMessages(list, opts) {
  const out = [];
  let prev = null;
  for (const m of list) {
    if (!prev || !sameDay(prev.createdAt, m.createdAt)) out.push(daySep(m.createdAt));
    out.push(msgEl(m, opts.canDelete, opts.showName && (!prev || prev.senderId !== m.senderId || !sameDay(prev.createdAt, m.createdAt))));
    prev = m;
  }
  return out;
}

let chatOpts = null;
function appendMessage(m, scroll) {
  if (!$messages || !chatOpts || $messages.querySelector(`.msg[data-id="${m.id}"]`)) return;
  const last = [...$messages.querySelectorAll('.msg')].pop();
  const lastTs = last ? Number(last.dataset.ts) : 0;
  if (!last || !sameDay(lastTs, m.createdAt)) $messages.append(daySep(m.createdAt));
  const showName = chatOpts.showName && (!last || Number(last.dataset.sender) !== m.senderId || !sameDay(lastTs, m.createdAt));
  const nearBottom = $messages.scrollHeight - $messages.scrollTop - $messages.clientHeight < 150;
  $messages.querySelector('.empty')?.remove();
  $messages.append(msgEl(m, chatOpts.canDelete, showName));
  if (scroll && (nearBottom || m.senderId === state.me.id)) $messages.scrollTop = $messages.scrollHeight;
}

function chatView({ list, hasMore, loadMore, send, canDelete, showName, emptyText, placeholder, head }) {
  chatOpts = { canDelete, showName };
  $messages = h('div', { class: 'messages', role: 'log', 'aria-live': 'polite' });
  const fill = () => {
    const more = hasMore() ? h('button', {
      class: 'btn small load-more',
      onclick: async () => {
        const prevH = $messages.scrollHeight;
        await loadMore(); fill();
        $messages.scrollTop = $messages.scrollHeight - prevH;
      },
    }, 'הודעות קודמות') : null;
    const items = list();
    $messages.replaceChildren(...(items.length ? [more, ...buildMessages(items, chatOpts)] : [h('div', { class: 'empty' }, emptyText)]).filter(Boolean));
  };
  fill();
  const ta = h('textarea', { rows: 1, placeholder, maxlength: 2000, 'aria-label': 'כתיבת הודעה' });
  const doSend = async () => {
    const body = ta.value.trim();
    if (!body) return;
    ta.value = ''; autoGrow(ta);
    try { const m = await send(body); appendMessage(m, true); } catch (e) { ta.value = body; toast('ההודעה לא נשלחה', e.message, { important: true }); }
    ta.focus();
  };
  ta.addEventListener('input', () => autoGrow(ta));
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); doSend(); } });
  const view = h('div', { class: 'chat' }, head || null, $messages,
    h('div', { class: 'composer' }, ta, h('button', { class: 'send', 'aria-label': 'שליחה', onclick: doSend }, icon('send'))));
  $main.replaceChildren(view);
  requestAnimationFrame(() => { $messages.scrollTop = $messages.scrollHeight; });
  return { refill: fill };
}

// ================= צ׳אט כללי =================
let chatLoaded = false;
async function renderChat() {
  $title.textContent = 'צ׳אט כללי';
  if (!chatLoaded) {
    state.chat = await api('GET', '/api/chat');
    state.chatHasMore = state.chat.length === 50;
    chatLoaded = true;
  }
  if (state.route !== 'chat') return;
  chatView({
    list: () => state.chat,
    hasMore: () => state.chatHasMore,
    loadMore: async () => {
      const older = await api('GET', `/api/chat?before=${state.chat[0].id}`);
      state.chat = older.concat(state.chat); state.chatHasMore = older.length === 50;
    },
    send: async (body) => { const m = await api('POST', '/api/chat', { body }); if (!state.chat.some((x) => x.id === m.id)) state.chat.push(m); return m; },
    canDelete: (m) => m.senderId === state.me.id || state.me.role === 'admin',
    showName: true,
    emptyText: 'עוד אין הודעות. כתבו את הראשונה 👋',
    placeholder: 'הודעה לכל העובדים…',
  });
}
async function deleteChatMessage(m) {
  if (!(await confirmDialog('למחוק את ההודעה?'))) return;
  try { await api('DELETE', `/api/chat/${m.id}`); } catch (e) { toast('שגיאה', e.message, { important: true }); }
}

// ================= הודעות פרטיות =================
function renderDmList() {
  $title.textContent = 'הודעות פרטיות';
  state.thread = null; $messages = null;
  const list = state.dmList.length ? state.dmList.map((c) => h('button', { class: 'list-item', onclick: () => go(`dm/${c.userId}`) },
    h('div', { class: 'avatar' }, initials(c.displayName)),
    h('div', { class: 'grow' },
      h('div', { class: 'row' }, h('span', { class: 'title' }, c.displayName), h('span', { class: 'spacer' }), h('span', { class: 'meta' }, when(c.lastAt))),
      h('div', { class: 'sub' }, (c.lastFromMe ? 'אני: ' : '') + c.lastBody)),
    c.unread ? h('span', { class: 'count' }, c.unread) : null))
    : [h('div', { class: 'empty' }, 'אין עדיין שיחות פרטיות. ההודעות כאן גלויות רק לך ולעובד שאיתו את/ה מדבר/ת.')];
  $main.replaceChildren(h('div', { class: 'scroll' },
    h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { class: 'btn primary', onclick: pickPerson }, '+ שיחה חדשה')),
    list));
}

function pickPerson() {
  const q = h('input', { type: 'search', placeholder: 'חיפוש לפי שם או מחלקה' });
  const results = h('div', { style: 'max-height:55dvh;overflow:auto;margin-top:12px' });
  const fill = () => {
    const t = q.value.trim();
    const people = state.users.filter((u) => u.id !== state.me.id && (!t || u.displayName.includes(t) || u.department.includes(t) || u.username.toLowerCase().includes(t.toLowerCase())));
    results.replaceChildren(...(people.length ? people.map((u) => h('button', { class: 'list-item', onclick: () => { closeModal(); go(`dm/${u.id}`); } },
      h('div', { class: 'avatar' }, initials(u.displayName)),
      h('div', { class: 'grow' }, h('div', { class: 'title' }, u.displayName), h('div', { class: 'sub' }, u.department || ROLE_NAMES[u.role]))))
      : [h('div', { class: 'empty' }, 'לא נמצאו עובדים')]));
  };
  q.addEventListener('input', fill);
  fill();
  openModal(h('h2', {}, 'עם מי לדבר?'), q, results, h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: closeModal }, 'סגירה')));
  q.focus();
}

async function openThread(peerId) {
  let data;
  try { data = await api('GET', `/api/dm/${peerId}`); } catch (e) { toast('שגיאה', e.message, { important: true }); return go('dm'); }
  if (state.route !== 'dm' || Number(state.routeArg) !== peerId) return;
  state.thread = { peer: data.peer, messages: data.messages, hasMore: data.messages.length === 50 };
  $title.textContent = data.peer.displayName;
  const head = h('div', { class: 'thread-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onclick: () => go('dm') }, icon('back')),
    h('div', { class: 'avatar' }, initials(data.peer.displayName)),
    h('div', {}, h('div', { class: 'name' }, data.peer.displayName),
      h('div', { class: 'meta' }, data.peer.active ? (data.peer.department || ROLE_NAMES[data.peer.role]) + ' · שיחה פרטית' : 'משתמש לא פעיל')));
  chatView({
    head,
    list: () => state.thread.messages,
    hasMore: () => state.thread.hasMore,
    loadMore: async () => {
      const older = (await api('GET', `/api/dm/${peerId}?before=${state.thread.messages[0].id}`)).messages;
      state.thread.messages = older.concat(state.thread.messages); state.thread.hasMore = older.length === 50;
    },
    send: async (body) => {
      const m = await api('POST', `/api/dm/${peerId}`, { body });
      if (!state.thread.messages.some((x) => x.id === m.id)) state.thread.messages.push(m);
      return m;
    },
    canDelete: () => false,
    showName: false,
    emptyText: `זו תחילת השיחה הפרטית עם ${data.peer.displayName}. רק שניכם תראו אותה.`,
    placeholder: 'הודעה פרטית…',
  });
  await api('POST', `/api/dm/${peerId}/read`).catch(() => {});
  const c = state.dmList.find((x) => x.userId === peerId);
  if (c) { c.unread = 0; updateBadges(); }
}

// ================= הודעות מנהל =================
function renderAnnouncements() {
  $title.textContent = 'הודעות הנהלה';
  if (state.announcements.length) store.set(annSeenKey(), Math.max(store.get(annSeenKey(), 0), state.announcements[0].id));
  updateBadges();
  const cards = state.announcements.map((a) => h('article', { class: 'card' + (a.important ? ' important' : '') },
    h('div', { class: 'row' }, a.important ? h('span', { class: 'pill red' }, '❗ חשוב') : null, h('span', { class: 'meta' }, `${a.authorName} · ${when(a.createdAt)}${a.updatedAt ? ' · נערך' : ''}`)),
    h('h3', { style: 'margin-top:6px' }, a.title),
    h('p', { class: 'body-text' }, a.body),
    canPublish() && (a.authorId === state.me.id || state.me.role === 'admin') ? h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn small', onclick: () => editAnnouncement(a) }, 'עריכה'),
      h('button', { class: 'btn small danger', onclick: async () => {
        if (await confirmDialog('למחוק את ההודעה?')) api('DELETE', `/api/announcements/${a.id}`).catch((e) => toast('שגיאה', e.message, { important: true }));
      } }, 'מחיקה')) : null));
  $main.replaceChildren(h('div', { class: 'scroll' },
    canPublish() ? h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { class: 'btn primary', onclick: () => editAnnouncement(null) }, '+ הודעה חדשה לכל העובדים')) : null,
    cards.length ? cards : h('div', { class: 'empty' }, 'אין הודעות הנהלה כרגע.')));
}

function editAnnouncement(a) {
  const title = h('input', { type: 'text', maxlength: 150, value: a ? a.title : '', required: true });
  const body = h('textarea', { maxlength: 5000, rows: 6, required: true });
  body.value = a ? a.body : '';
  const imp = h('input', { type: 'checkbox', checked: a ? a.important : false });
  const err = h('div', { class: 'error' });
  openModal(h('h2', {}, a ? 'עריכת הודעה' : 'הודעה חדשה לכל העובדים'), h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        const payload = { title: title.value, body: body.value, important: imp.checked };
        if (a) await api('PUT', `/api/announcements/${a.id}`, payload); else await api('POST', '/api/announcements', payload);
        closeModal(); if (!a) toast('ההודעה פורסמה', imp.checked ? 'נשלחה התראה לכל העובדים' : '');
      } catch (ex) { err.textContent = ex.message; }
    },
  },
  h('label', { class: 'field' }, h('span', {}, 'כותרת'), title),
  h('label', { class: 'field' }, h('span', {}, 'תוכן'), body),
  h('label', { class: 'check' }, imp, h('span', {}, h('b', {}, 'סימון כהודעה חשובה'), h('div', { class: 'meta' }, 'מודגשת באדום, ומגיעה כהתראה גם למי שהשתיק (אם לא ביטל זאת בהגדרות)'))),
  err,
  h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', type: 'submit' }, a ? 'שמירה' : 'פרסום'), h('button', { class: 'btn', type: 'button', onclick: closeModal }, 'ביטול'))));
  title.focus();
}

// ================= לוח שנה =================
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
let eventsRange = null;

async function loadEventsFor(month) {
  const from = new Date(month.getFullYear(), month.getMonth() - 1, 1).getTime();
  const to = new Date(month.getFullYear(), month.getMonth() + 3, 1).getTime();
  if (eventsRange && from >= eventsRange[0] && to <= eventsRange[1]) return;
  const extraFrom = Math.min(from, Date.now() - 864e5);
  state.events = await api('GET', `/api/events?from=${extraFrom}&to=${Math.max(to, Date.now() + 120 * 864e5)}`);
  eventsRange = [extraFrom, Math.max(to, Date.now() + 120 * 864e5)];
}

function eventsOnDay(d) {
  const s = startOfDay(d).getTime(), e = s + 864e5;
  return state.events.filter((ev) => ev.startsAt < e && (ev.endsAt || ev.startsAt) >= s);
}

function eventTimeText(ev) {
  if (ev.allDay) return ev.endsAt && !sameDay(ev.startsAt, ev.endsAt) ? `כל היום · עד ${fmt.dayShort.format(ev.endsAt)}` : 'כל היום';
  let t = fmt.time.format(ev.startsAt);
  if (ev.endsAt) t += '–' + (sameDay(ev.startsAt, ev.endsAt) ? fmt.time.format(ev.endsAt) : fmt.dayShort.format(ev.endsAt) + ' ' + fmt.time.format(ev.endsAt));
  return t;
}

function eventCard(ev, withDate) {
  return h('article', { class: 'card' + (ev.important ? ' important' : ''), id: `ev-${ev.id}` },
    h('div', { class: 'row' },
      h('span', { class: 'pill green' }, EVENT_TYPES[ev.type] || 'אירוע'),
      ev.important ? h('span', { class: 'pill red' }, '❗ חשוב') : null,
      h('span', { class: 'event-time' }, (withDate ? fmt.day.format(ev.startsAt) + ' · ' : '') + eventTimeText(ev))),
    h('h3', { style: 'margin-top:6px' }, ev.title),
    ev.location ? h('div', { class: 'meta' }, '📍 ' + ev.location) : null,
    ev.description ? h('p', { class: 'body-text' }, ev.description) : null,
    canPublish() ? h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn small', onclick: () => editEvent(ev) }, 'עריכה'),
      h('button', { class: 'btn small danger', onclick: async () => {
        if (await confirmDialog(`למחוק את "${ev.title}"?`)) api('DELETE', `/api/events/${ev.id}`).catch((e) => toast('שגיאה', e.message, { important: true }));
      } }, 'מחיקה')) : null);
}

async function renderCalendar() {
  $title.textContent = 'לוח שנה';
  if (!state.calMonth) { const n = new Date(); state.calMonth = new Date(n.getFullYear(), n.getMonth(), 1); state.calSelected = startOfDay(n); }
  // קישור ישיר לאירוע (#calendar/12)
  if (state.routeArg) {
    await loadEventsFor(state.calMonth);
    let ev = state.events.find((x) => x.id === Number(state.routeArg));
    if (!ev) { eventsRange = null; await loadEventsFor(state.calMonth); ev = state.events.find((x) => x.id === Number(state.routeArg)); }
    if (ev) { const d = new Date(ev.startsAt); state.calMonth = new Date(d.getFullYear(), d.getMonth(), 1); state.calSelected = startOfDay(d); }
  }
  await loadEventsFor(state.calMonth);
  if (state.route !== 'calendar') return;
  const m = state.calMonth;
  const first = new Date(m.getFullYear(), m.getMonth(), 1);
  const gridStart = new Date(first); gridStart.setDate(1 - first.getDay()); // שבוע מתחיל ביום ראשון
  const byDay = new Map();
  for (const ev of state.events) {
    const d = startOfDay(new Date(ev.startsAt));
    const end = startOfDay(new Date(ev.endsAt || ev.startsAt));
    for (let i = 0; d <= end && i < 60; i++, d.setDate(d.getDate() + 1)) {
      const k = dayKey(d); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(ev);
    }
  }
  const today = dayKey(new Date());
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart); d.setDate(gridStart.getDate() + i);
    const evs = byDay.get(dayKey(d)) || [];
    cells.push(h('button', {
      class: 'cal-day' + (d.getMonth() !== m.getMonth() ? ' other' : '') + (dayKey(d) === today ? ' today' : '') + (state.calSelected && dayKey(d) === dayKey(state.calSelected) ? ' selected' : ''),
      'aria-label': fmt.day.format(d) + (evs.length ? ` · ${evs.length} אירועים` : ''),
      onclick: () => { state.calSelected = d; if (d.getMonth() !== m.getMonth()) state.calMonth = new Date(d.getFullYear(), d.getMonth(), 1); renderCalendar(); },
    }, String(d.getDate()), evs.length ? h('span', { class: 'dots' }, evs.slice(0, 3).map((e) => h('span', { class: 'dot' + (e.important ? ' imp' : '') }))) : null));
  }
  const shift = (n) => { state.calMonth = new Date(m.getFullYear(), m.getMonth() + n, 1); renderCalendar(); };
  const sel = state.calSelected;
  const dayEvents = sel ? eventsOnDay(sel) : [];
  const upcoming = state.events.filter((e) => (e.endsAt || e.startsAt) >= Date.now()).slice(0, 8);
  const scroll = h('div', { class: 'scroll' },
    canPublish() ? h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { class: 'btn primary', onclick: () => editEvent(null, sel) }, '+ אירוע חדש')) : null,
    h('div', { class: 'card' },
      h('div', { class: 'cal-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'חודש קודם', onclick: () => shift(-1) }, icon('prev')),
        h('h2', {}, fmt.month.format(m)),
        h('button', { class: 'icon-btn', 'aria-label': 'חודש הבא', onclick: () => shift(1) }, icon('next'))),
      h('div', { class: 'cal-grid' }, ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'].map((d) => h('div', { class: 'dow' }, d)), cells),
      h('div', { class: 'row', style: 'justify-content:center;margin-top:8px' }, h('button', { class: 'btn small', onclick: () => { state.calMonth = null; renderCalendar(); } }, 'היום'))),
    sel ? h('div', { class: 'section-title' }, fmt.day.format(sel)) : null,
    sel ? (dayEvents.length ? dayEvents.map((e) => eventCard(e, false)) : h('div', { class: 'meta', style: 'margin-bottom:12px' }, 'אין אירועים ביום זה.')) : null,
    h('div', { class: 'section-title' }, 'אירועים קרובים'),
    upcoming.length ? upcoming.map((e) => eventCard(e, true)) : h('div', { class: 'meta' }, 'אין אירועים קרובים.'));
  $main.replaceChildren(scroll);
  if (state.routeArg) document.getElementById(`ev-${state.routeArg}`)?.scrollIntoView({ block: 'center' });
}

const pad = (n) => String(n).padStart(2, '0');
const toDateInput = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const toTimeInput = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromInputs = (date, time) => { if (!date) return null; const [y, mo, d] = date.split('-').map(Number); const [hh, mm] = (time || '00:00').split(':').map(Number); return new Date(y, mo - 1, d, hh, mm).getTime(); };

function editEvent(ev, day) {
  const base = ev ? ev.startsAt : (day ? new Date(day).setHours(9, 0, 0, 0) : Date.now());
  const title = h('input', { type: 'text', maxlength: 150, value: ev ? ev.title : '', required: true });
  const type = h('select', {}, Object.entries(EVENT_TYPES).map(([k, v]) => h('option', { value: k, selected: ev ? ev.type === k : k === 'event' }, v)));
  const date = h('input', { type: 'date', value: toDateInput(base), required: true });
  const allDay = h('input', { type: 'checkbox', checked: ev ? ev.allDay : false });
  const start = h('input', { type: 'time', value: toTimeInput(base) });
  const end = h('input', { type: 'time', value: ev && ev.endsAt ? toTimeInput(ev.endsAt) : '' });
  const endDate = h('input', { type: 'date', value: ev && ev.endsAt ? toDateInput(ev.endsAt) : '' });
  const location = h('input', { type: 'text', maxlength: 150, value: ev ? ev.location : '' });
  const desc = h('textarea', { maxlength: 3000, rows: 3 }); desc.value = ev ? ev.description : '';
  const imp = h('input', { type: 'checkbox', checked: ev ? ev.important : false });
  const remind = h('select', {}, [['', 'בלי תזכורת'], ['0', 'בזמן האירוע'], ['15', '15 דקות לפני'], ['60', 'שעה לפני'], ['180', '3 שעות לפני'], ['1440', 'יום לפני'], ['2880', 'יומיים לפני'], ['10080', 'שבוע לפני']]
    .map(([v, l]) => h('option', { value: v, selected: ev ? String(ev.remindMinutes ?? '') === v : v === '60' }, l)));
  const timeRow = h('div', { class: 'row', style: 'flex-wrap:nowrap' },
    h('label', { class: 'field', style: 'flex:1' }, h('span', {}, 'שעת התחלה'), start),
    h('label', { class: 'field', style: 'flex:1' }, h('span', {}, 'שעת סיום (רשות)'), end));
  const endDateRow = h('label', { class: 'field' }, h('span', {}, 'עד תאריך (לאירוע של כמה ימים, רשות)'), endDate);
  const sync = () => { timeRow.style.display = allDay.checked ? 'none' : ''; endDateRow.style.display = allDay.checked ? '' : 'none'; };
  allDay.addEventListener('change', sync); sync();
  const err = h('div', { class: 'error' });
  openModal(h('h2', {}, ev ? 'עריכת אירוע' : 'אירוע חדש'), h('form', {
    onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      let startsAt, endsAt = null;
      if (allDay.checked) {
        startsAt = fromInputs(date.value, '00:00');
        if (endDate.value) endsAt = fromInputs(endDate.value, '23:59');
      } else {
        startsAt = fromInputs(date.value, start.value || '09:00');
        if (end.value) { endsAt = fromInputs(date.value, end.value); if (endsAt < startsAt) endsAt += 864e5; }
      }
      const payload = { title: title.value, type: type.value, startsAt, endsAt, allDay: allDay.checked, location: location.value,
        description: desc.value, important: imp.checked, remindMinutes: remind.value === '' ? null : Number(remind.value) };
      try {
        if (ev) await api('PUT', `/api/events/${ev.id}`, payload); else await api('POST', '/api/events', payload);
        closeModal(); state.calSelected = startOfDay(new Date(startsAt)); state.calMonth = new Date(new Date(startsAt).getFullYear(), new Date(startsAt).getMonth(), 1);
        renderCalendar();
      } catch (ex) { err.textContent = ex.message; }
    },
  },
  h('label', { class: 'field' }, h('span', {}, 'כותרת'), title),
  h('label', { class: 'field' }, h('span', {}, 'סוג'), type),
  h('label', { class: 'field' }, h('span', {}, 'תאריך'), date),
  h('label', { class: 'check' }, allDay, 'כל היום'),
  timeRow, endDateRow,
  h('label', { class: 'field' }, h('span', {}, 'מקום (רשות)'), location),
  h('label', { class: 'field' }, h('span', {}, 'פרטים (רשות)'), desc),
  h('label', { class: 'field' }, h('span', {}, 'תזכורת לעובדים'), remind),
  h('label', { class: 'check' }, imp, h('span', {}, h('b', {}, 'אירוע חשוב'), h('div', { class: 'meta' }, 'כל העובדים יקבלו התראה מיד עם הפרסום'))),
  err,
  h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'שמירה'), h('button', { class: 'btn', type: 'button', onclick: closeModal }, 'ביטול'))));
}

// ================= חיפוש =================
let lastQuery = '';
function renderSearch() {
  $title.textContent = 'חיפוש';
  const input = h('input', { type: 'search', placeholder: 'חיפוש בהודעות, בהודעות הנהלה ובאירועים', value: lastQuery, 'aria-label': 'חיפוש' });
  const results = h('div', { style: 'margin-top:12px' });
  let timer;
  const highlight = (text, q) => {
    const out = []; const lower = text.toLowerCase(); const ql = q.toLowerCase(); let i = 0, j;
    while ((j = lower.indexOf(ql, i)) !== -1 && out.length < 40) { out.push(text.slice(i, j), h('mark', { class: 'mark' }, text.slice(j, j + q.length))); i = j + q.length; }
    out.push(text.slice(i)); return out;
  };
  const snippet = (t) => (t.length > 220 ? t.slice(0, 220) + '…' : t);
  const run = async () => {
    const q = input.value.trim(); lastQuery = q;
    if (q.length < 2) { results.replaceChildren(h('div', { class: 'empty' }, 'הקלידו לפחות 2 תווים')); return; }
    const r = await api('GET', '/api/search?q=' + encodeURIComponent(q));
    if (input.value.trim() !== q) return;
    const sec = (title, items) => (items.length ? [h('div', { class: 'section-title' }, `${title} (${items.length})`), ...items] : []);
    const all = [
      ...sec('הודעות הנהלה', r.announcements.map((a) => h('button', { class: 'list-item', onclick: () => go('announcements') },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, highlight(a.title, q)), h('div', { class: 'sub', style: 'white-space:normal' }, highlight(snippet(a.body), q)), h('div', { class: 'meta' }, when(a.createdAt)))))),
      ...sec('אירועים', r.events.map((e) => h('button', { class: 'list-item', onclick: () => go(`calendar/${e.id}`) },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, highlight(e.title, q)), h('div', { class: 'meta' }, fmt.day.format(e.startsAt) + ' · ' + eventTimeText(e)),
          e.description ? h('div', { class: 'sub' }, highlight(snippet(e.description), q)) : null)))),
      ...sec('צ׳אט כללי', r.chat.map((m) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('div', { class: 'meta' }, `${m.senderName} · ${when(m.createdAt)}`), h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, highlight(snippet(m.body), q)))))),
      ...sec('הודעות פרטיות שלי', r.dm.map((m) => h('button', { class: 'list-item', onclick: () => go(`dm/${m.peerId}`) },
        h('div', { class: 'grow' }, h('div', { class: 'meta' }, `שיחה עם ${m.peerName} · ${m.senderId === state.me.id ? 'אני' : m.senderName} · ${when(m.createdAt)}`),
          h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, highlight(snippet(m.body), q)))))),
    ];
    results.replaceChildren(...(all.length ? all : [h('div', { class: 'empty' }, 'לא נמצאו תוצאות')]));
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run().catch(() => {}), 250); });
  $main.replaceChildren(h('div', { class: 'scroll' }, input, results));
  run().catch(() => {});
  input.focus();
}

// ================= התראות (Web Push) =================
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function urlB64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function swReg() { return navigator.serviceWorker.register('/sw.js'); }

async function subscribePush() {
  if (!pushSupported()) throw new Error('הדפדפן הזה לא תומך בהתראות. באייפון: יש להוסיף את האפליקציה למסך הבית ולפתוח משם.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('ההתראות חסומות. אפשר לאשר אותן בהגדרות הדפדפן/הטלפון.');
  const reg = await swReg();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(state.vapidKey) });
  await api('POST', '/api/push/subscribe', sub.toJSON());
  store.set('pushOn', true);
}
async function unsubscribePush() {
  store.set('pushOn', false);
  if (NATIVE || !pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) { await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
}
async function pushActive() {
  if (NATIVE || !pushSupported() || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(reg && (await reg.pushManager.getSubscription()));
}
// בכל פתיחה: רושמים את ה-Service Worker ומחדשים את המינוי אם המשתמש הפעיל התראות
async function syncPushSubscription() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await swReg();
    if (store.get('pushOn', false) && Notification.permission === 'granted') await subscribePush();
  } catch { /* לא קריטי */ }
}

async function saveSettings(patch) {
  try { state.settings = await api('PUT', '/api/me/settings', patch); renderMuteBanner(); if (state.route === 'settings') renderSettings(); }
  catch (e) { toast('שגיאה', e.message, { important: true }); }
}

// ================= הגדרות =================
async function renderSettings() {
  $title.textContent = 'הגדרות';
  $nav.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
  const s = state.settings;
  const on = await pushActive();
  if (state.route !== 'settings') return;
  const pushBtn = h('button', {
    class: 'btn ' + (on ? '' : 'primary'),
    onclick: async () => {
      pushBtn.disabled = true;
      try { if (on) await unsubscribePush(); else { await subscribePush(); toast('ההתראות הופעלו במכשיר הזה'); } }
      catch (e) { toast('לא ניתן להפעיל התראות', e.message, { important: true }); }
      renderSettings();
    },
  }, on ? 'כיבוי התראות במכשיר הזה' : 'הפעלת התראות במכשיר הזה');
  const toggle = (key, label, sub) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: s[key], onchange: (e) => saveSettings({ [key]: e.target.checked }) }),
    h('span', {}, label, sub ? h('div', { class: 'meta' }, sub) : null));
  const muted = s.muteUntil > Date.now();
  const muteFor = (ms) => saveSettings({ muteUntil: ms === Infinity ? 8.64e15 : Date.now() + ms });
  const tomorrow7 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(7, 0, 0, 0); return d.getTime() - Date.now(); };
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  $main.replaceChildren(h('div', { class: 'scroll' },
    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('div', { class: 'avatar' }, initials(state.me.displayName)),
        h('div', {}, h('b', {}, state.me.displayName), h('div', { class: 'meta' }, `${state.me.username} · ${ROLE_NAMES[state.me.role]}${state.me.department ? ' · ' + state.me.department : ''}`)))),
    h('div', { class: 'section-title' }, 'התראות קופצות'),
    NATIVE ? h('div', { class: 'card' },
      h('p', { class: 'meta', style: 'margin-top:0' }, native.notificationsOn() === false
        ? '⚠️ ההתראות של האפליקציה כבויות בהגדרות הטלפון.'
        : 'ההתראות מגיעות לאפליקציה בטלפון. אם הן לא מגיעות, בדקו שהן מאושרות בהגדרות הטלפון.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => native.send({ type: 'requestNotifications' }) }, 'אישור התראות'),
        h('button', { class: 'btn', onclick: () => native.send({ type: 'openSettings' }) }, 'הגדרות התראות בטלפון')),
      h('div', { style: 'margin-top:12px' },
        toggle('announcements', 'הודעות הנהלה'),
        toggle('events', 'אירועים חשובים ותזכורות מלוח השנה'),
        toggle('dm', 'הודעות פרטיות אליי'),
        toggle('chat', 'כל הודעה בצ׳אט הכללי', 'עלול להיות רועש'),
        toggle('importantBypassMute', 'הודעות חשובות יגיעו גם בזמן השתקה'))) : h('div', { class: 'card' },
      h('p', { class: 'meta', style: 'margin-top:0' }, on ? '✅ ההתראות פעילות במכשיר הזה.' : 'ההתראות כבויות במכשיר הזה. יש להפעיל אותן בכל מכשיר בנפרד.'),
      isIos && !standalone ? h('p', { class: 'meta' }, 'באייפון: לחצו על כפתור השיתוף ⬆️ ובחרו "הוספה למסך הבית", פתחו את האפליקציה משם ואז הפעילו התראות.') : null,
      pushBtn,
      h('div', { style: 'margin-top:12px' },
        toggle('announcements', 'הודעות הנהלה'),
        toggle('events', 'אירועים חשובים ותזכורות מלוח השנה'),
        toggle('dm', 'הודעות פרטיות אליי'),
        toggle('chat', 'כל הודעה בצ׳אט הכללי', 'עלול להיות רועש'),
        toggle('importantBypassMute', 'הודעות חשובות יגיעו גם בזמן השתקה'))),
    h('div', { class: 'section-title' }, 'השתקה'),
    h('div', { class: 'card' },
      h('p', { class: 'meta', style: 'margin-top:0' }, muted ? (s.muteUntil > Date.now() + 365 * 864e5 ? 'ההתראות מושתקות עד שתבטלו.' : 'ההתראות מושתקות עד ' + when(s.muteUntil) + '.') : 'ההתראות לא מושתקות.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn small', onclick: () => muteFor(3600e3) }, 'שעה'),
        h('button', { class: 'btn small', onclick: () => muteFor(8 * 3600e3) }, '8 שעות'),
        h('button', { class: 'btn small', onclick: () => muteFor(tomorrow7()) }, 'עד מחר ב-7:00'),
        h('button', { class: 'btn small', onclick: () => muteFor(Infinity) }, 'עד שאבטל'),
        muted ? h('button', { class: 'btn small primary', onclick: () => saveSettings({ muteUntil: 0 }) }, 'ביטול השתקה') : null)),
    h('div', { class: 'section-title' }, 'חשבון'),
    h('div', { class: 'card row' },
      h('button', { class: 'btn', onclick: () => renderChangePassword(false) }, 'החלפת סיסמה'),
      h('button', { class: 'btn danger', onclick: logout }, 'יציאה'),
      NATIVE ? h('button', { class: 'btn', onclick: () => native.send({ type: 'changeServer' }) }, 'שינוי כתובת השרת') : null),
    h('div', { class: 'section-title' }, 'פרטיות וכללי שימוש'),
    h('div', { class: 'card meta' },
      h('p', { style: 'margin-top:0' }, '• הודעות פרטיות גלויות רק לשני המשתתפים בשיחה.'),
      h('p', {}, '• הצ׳אט הכללי, הודעות ההנהלה ולוח השנה גלויים לכל העובדים שצורפו לאפליקציה.'),
      h('p', {}, '• רק מנהלים וחברי ועד שהוגדרו כ"מפרסמים" יכולים לפרסם הודעות הנהלה ולערוך את לוח השנה.'),
      h('p', { style: 'margin-bottom:0' }, '• אין לשתף באפליקציה מידע רפואי מזהה על מטופלים.'))));
}

// ================= ניהול משתמשים =================
async function renderAdmin() {
  if (state.me.role !== 'admin') return go('chat');
  $title.textContent = 'ניהול משתמשים';
  $nav.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
  const users = await api('GET', '/api/admin/users');
  if (state.route !== 'admin') return;
  const q = h('input', { type: 'search', placeholder: 'חיפוש עובד' });
  const list = h('div');
  const fill = () => {
    const t = q.value.trim().toLowerCase();
    const shown = users.filter((u) => !t || u.displayName.toLowerCase().includes(t) || u.username.toLowerCase().includes(t) || u.department.toLowerCase().includes(t));
    list.replaceChildren(...shown.map((u) => h('button', { class: 'list-item', style: u.active ? '' : 'opacity:.55', onclick: () => editUser(u) },
      h('div', { class: 'avatar' }, initials(u.displayName)),
      h('div', { class: 'grow' }, h('div', { class: 'title' }, u.displayName, u.id === state.me.id ? ' (אני)' : ''),
        h('div', { class: 'sub' }, [u.username, u.department, ROLE_NAMES[u.role]].filter(Boolean).join(' · '))),
      !u.active ? h('span', { class: 'pill red' }, 'הוסר') : u.role !== 'employee' ? h('span', { class: 'pill green' }, u.role === 'admin' ? 'מנהל' : 'מפרסם') : null)));
  };
  q.addEventListener('input', fill); fill();
  const active = users.filter((u) => u.active).length;
  $main.replaceChildren(h('div', { class: 'scroll' },
    h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { class: 'btn primary', onclick: () => editUser(null) }, '+ צירוף עובד'), h('span', { class: 'spacer' }), h('span', { class: 'meta' }, `${active} עובדים פעילים`)),
    q, h('div', { style: 'margin-top:12px' }, list)));
}

function showTempPassword(u, pw) {
  const text = `שלום ${u.displayName},\nצורפת לאפליקציה "העובדים בקשר".\nכתובת: ${location.origin}\nשם משתמש: ${u.username}\nסיסמה זמנית: ${pw}\nבכניסה הראשונה תתבקש/י לבחור סיסמה חדשה.`;
  openModal(h('h2', {}, 'פרטי כניסה עבור ' + u.displayName),
    h('p', {}, 'שם משתמש: ', h('b', { dir: 'ltr' }, u.username)),
    h('p', { style: 'margin-bottom:4px' }, 'סיסמה זמנית:'), h('div', { class: 'temp-pw' }, pw),
    h('p', { class: 'meta' }, 'הסיסמה מוצגת פעם אחת בלבד. מסרו אותה לעובד באופן אישי. בכניסה הראשונה הוא יבחר סיסמה משלו.'),
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn primary', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('הפרטים הועתקו'); } catch { toast('לא ניתן להעתיק'); } } }, 'העתקת הודעה לעובד'),
      h('button', { class: 'btn', onclick: () => { closeModal(); renderAdmin(); } }, 'סיום')));
}

function editUser(u) {
  const username = h('input', { type: 'text', dir: 'ltr', autocapitalize: 'none', value: u ? u.username : '', disabled: !!u, placeholder: 'למשל: dana.cohen' });
  const name = h('input', { type: 'text', maxlength: 80, value: u ? u.displayName : '', required: true });
  const dept = h('input', { type: 'text', maxlength: 80, value: u ? u.department : '', placeholder: 'למשל: פנימית ב׳' });
  const role = h('select', {}, Object.entries(ROLE_NAMES).map(([k, v]) => h('option', { value: k, selected: u ? u.role === k : k === 'employee' }, v)));
  const err = h('div', { class: 'error' });
  const actions = h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', type: 'submit' }, u ? 'שמירה' : 'צירוף'), h('button', { class: 'btn', type: 'button', onclick: closeModal }, 'ביטול'));
  const extra = u ? h('div', { style: 'border-top:1px solid var(--border);margin-top:16px;padding-top:12px' }, h('div', { class: 'row' },
    h('button', { class: 'btn small', type: 'button', onclick: async () => {
      if (!(await confirmDialog(`לאפס את הסיסמה של ${u.displayName}?`, 'איפוס'))) return;
      try { const r = await api('POST', `/api/admin/users/${u.id}/reset-password`); showTempPassword(u, r.tempPassword); } catch (e) { toast('שגיאה', e.message, { important: true }); }
    } }, 'איפוס סיסמה'),
    u.active
      ? h('button', { class: 'btn small danger', type: 'button', onclick: async () => {
        if (!(await confirmDialog(`להסיר את ${u.displayName} מהאפליקציה? הוא ינותק מיד ולא יוכל להיכנס.`, 'הסרה'))) return;
        try { await api('PUT', `/api/admin/users/${u.id}`, { active: false }); toast('המשתמש הוסר'); renderAdmin(); } catch (e) { toast('שגיאה', e.message, { important: true }); }
      } }, 'הסרת משתמש')
      : h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { await api('PUT', `/api/admin/users/${u.id}`, { active: true }); closeModal(); toast('המשתמש הוחזר'); renderAdmin(); } catch (e) { toast('שגיאה', e.message, { important: true }); }
      } }, 'החזרת משתמש'))) : null;
  openModal(h('h2', {}, u ? 'עריכת עובד' : 'צירוף עובד חדש'), h('form', {
    onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try {
        if (u) {
          await api('PUT', `/api/admin/users/${u.id}`, { displayName: name.value, department: dept.value, role: role.value });
          closeModal(); renderAdmin();
          if (u.id === state.me.id) boot();
        } else {
          const r = await api('POST', '/api/admin/users', { username: username.value, displayName: name.value, department: dept.value, role: role.value });
          showTempPassword(r.user, r.tempPassword);
        }
      } catch (ex) { err.textContent = ex.message; }
    },
  },
  h('label', { class: 'field' }, h('span', {}, 'שם מלא'), name),
  h('label', { class: 'field' }, h('span', {}, 'שם משתמש לכניסה (באנגלית)'), username),
  h('label', { class: 'field' }, h('span', {}, 'מחלקה / תפקיד'), dept),
  h('label', { class: 'field' }, h('span', {}, 'הרשאה'), role),
  h('p', { class: 'meta' }, 'עובד: צ׳אט, הודעות פרטיות וצפייה. מפרסם (מנהל/ועד): גם פרסום הודעות הנהלה ועריכת לוח השנה. מנהל מערכת: גם ניהול משתמשים.'),
  err, actions, extra));
  (u ? name : username).focus();
}

// ================= התחלה =================
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.me || state.me.mustChangePassword || !$main) return;
  try { state.dmList = await api('GET', '/api/dm'); updateBadges(); } catch { /* */ }
});
boot();
