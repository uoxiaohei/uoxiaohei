/* 自动生成：node build-bundle.mjs */
(function(){
/**
 * GitHub Pages 版数据层：浏览器直连 Upstash Redis REST。
 * 2026 元旦改版：数据键统一使用 ny:* 命名空间；旧的圣诞数据（xmas:*）原样保留，不删除、不混用。
 *
 * 注意：这里必须在 fetch 被 api-shim.js 改写之前保存原生 fetch，避免递归。
 */
const nativeFetch = (globalThis.fetch || window.fetch).bind(globalThis);

const REST_URL = 'https://native-yeti-111311.upstash.io';
const REST_TOKEN = 'gQAAAAAAAbLPAAIgcDEyNzRkZjRmYzhkMTg0MjczYjdiMTg3NmFmMDI5YjRiMw';

const KEYS = {
  users: 'ny:users',          // 注册用户
  codes: 'ny:codes',          // 邮箱验证码（只存哈希）
  sessions: 'ny:sessions',    // 登录会话（只存 token 哈希）
  fireworks: 'ny:fireworks',  // 跨年烟花（名字 + 封存的跨年愿望）
  charges: 'ny:charges',      // 为烟花充能的祝福（跨年后才公开正文）
  letters: 'ny:letters',      // 时光信箱：给明年的自己
  visits: 'ny:visits'         // 访问记录
};

/**
 * 发信配置（发验证码的邮箱）。
 * 拿到邮箱后只需改这里，无需改其它代码：
 *  - provider: 'dev'     开发模式：不发邮件，验证码直接返回页面并自动填入（当前默认）
 *  - provider: 'emailjs' 推荐：在 https://www.emailjs.com 绑定邮箱后填 publicKey / serviceId / templateId，
 *                        模板里用变量 {{to_email}}（收件人）、{{code}}（验证码）、{{purpose}}（注册/登录）、{{minutes}}（有效分钟）
 *  - provider: 'brevo'   在 https://www.brevo.com 验证发件邮箱后填 apiKey / senderEmail
 *  - provider: 'webhook' 自建邮件中转：POST { to, code, purpose, minutes } 到该地址
 */
const MAIL = {
  provider: 'dev',
  emailjs: { publicKey: '', serviceId: '', templateId: '' },
  brevo: { apiKey: '', senderEmail: '', senderName: 'uoxiaohei 跨年小站' },
  webhook: ''
};

async function cmd(...args) {
  const res = await nativeFetch(REST_URL, {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + REST_TOKEN,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args),
    cache: 'no-store'
  });
  const txt = await res.text();
  let data = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
  if (!res.ok) {
    const msg = data && data.error ? data.error : ('HTTP ' + res.status + ' ' + String(txt).slice(0, 200));
    throw new Error('Upstash REST 请求失败: ' + msg);
  }
  if (data && typeof data === 'object' && data.error) throw new Error('Upstash REST 错误: ' + data.error);
  return data && typeof data === 'object' && 'result' in data ? data.result : data;
}

function parseArray(raw) {
  if (raw == null || raw === '') return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  }
  return [];
}

function keyOf(name) {
  return KEYS[name] || name;
}

async function readCol(name) {
  return parseArray(await cmd('GET', keyOf(name)));
}
async function writeCol(name, arr) {
  return cmd('SET', keyOf(name), JSON.stringify(Array.isArray(arr) ? arr : []));
}
async function appendCol(name, row) {
  const arr = await readCol(name);
  arr.push(row);
  await writeCol(name, arr);
  return row;
}
async function removeFromCol(name, fn) {
  const arr = await readCol(name);
  const kept = arr.filter(r => !fn(r));
  const removed = arr.length - kept.length;
  if (removed > 0) await writeCol(name, kept);
  return removed;
}
async function updateInCol(name, fn, patch) {
  const arr = await readCol(name);
  let hit = false;
  for (let i = 0; i < arr.length; i++) {
    if (fn(arr[i])) { arr[i] = { ...arr[i], ...patch }; hit = true; }
  }
  if (hit) await writeCol(name, arr);
  return hit;
}

/**
 * 跨年小站 GitHub Pages 版 API 核心（2026 元旦改版）。
 * 由 api-shim.js 在浏览器里接管 /api/* 请求，数据存 Upstash（见 store.js）。
 *
 * 包含：邮箱验证码注册/登录、跨年烟花（每人点亮自己的那朵，凭专属链接进入充能，到绽放时间才公开）、
 * 时光信箱（给明年的自己写信）、访问记录、站长后台。
 */

// 站长后台：不保存明文口令，只保存二次口令派生的校验值（与旧版一致，入口仍是口令 uoxiaohei + 二次验证）
const ADMIN_VERIFIER = 'c396fcc82f32d63afae8db41f1c0de44f94ac63989b9e353b3e366eb16c0db16';

// ---------- 通用工具 ----------
function json(obj, code = 200) {
  return new Response(JSON.stringify(obj), {
    status: code,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
function text(s, code = 200) {
  return new Response(s, { status: code, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
async function sha256Full(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function isAdminKey(k) {
  if (!k) return false;
  const got = await sha256Full('verify|v2|' + String(k));
  if (got.length !== ADMIN_VERIFIER.length) return false;
  let d = 0;
  for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ ADMIN_VERIFIER.charCodeAt(i);
  return d === 0;
}
function bjNowStr(ms) {
  const d = new Date((ms == null ? Date.now() : ms) + 8 * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}
function nowStr() {
  return bjNowStr(Date.now());
}
function rid(n = 12) {
  const hex = '0123456789abcdef';
  let s = '';
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  for (const b of bytes) s += hex[b & 15];
  return s;
}
function randInt(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
/** 把 'YYYY-MM-DDTHH:mm' / 'YYYY-MM-DD HH:mm:ss' 按北京时间解析为毫秒时间戳 */
function parseBeijingMs(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s == null ? '' : s).trim());
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - 8 * 3600 * 1000;
}
function timeUp(s) {
  const t = parseBeijingMs(s);
  return !isNaN(t) && Date.now() >= t;
}
function normEmail(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}
function emailOk(email) {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email) && email.length <= 80;
}
function clientId() {
  // 浏览器没有真实 IP：用 localStorage 生成稳定的匿名访客标识，仅用于访问去重与展示
  try {
    let id = localStorage.getItem('ny_guest_id');
    if (!id) {
      id = 'web-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem('ny_guest_id', id);
    }
    return id;
  } catch { return 'web-anon'; }
}

// ---------- 邮箱验证码 ----------
const CODE_TTL = 10 * 60 * 1000;      // 验证码 10 分钟有效
const CODE_RESEND = 60 * 1000;        // 60 秒内不能重发
const CODE_HOUR_MAX = 6;              // 每个邮箱每小时最多 6 次
const CODE_TRY_MAX = 5;               // 每个验证码最多试 5 次
const CODE_SALT = 'ny.mail.code|2027';

function genCode() {
  return String(100000 + randInt(900000));
}
async function hashCode(purpose, email, code) {
  return sha256Full('ny-code|' + CODE_SALT + '|' + purpose + '|' + email + '|' + String(code).trim());
}

async function sendMailCode(email, code, purpose) {
  const provider = (MAIL && MAIL.provider) || 'dev';
  if (provider === 'dev') return { dev: true };
  const isReg = purpose === 'register';
  const minutes = Math.round(CODE_TTL / 60000);
  const subject = '【跨年小站】' + (isReg ? '注册' : '登录') + '验证码 ' + code;

  if (provider === 'emailjs') {
    const cfg = MAIL.emailjs || {};
    if (!cfg.publicKey || !cfg.serviceId || !cfg.templateId) throw new Error('发信邮箱未配置完整（EmailJS）');
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: cfg.serviceId,
        template_id: cfg.templateId,
        user_id: cfg.publicKey,
        template_params: {
          to_email: email,
          code,
          purpose: isReg ? '注册' : '登录',
          minutes,
          app_name: 'uoxiaohei 跨年小站',
          subject
        }
      })
    });
    if (!res.ok) throw new Error('邮件发送失败（EmailJS ' + res.status + '）');
    return { dev: false };
  }

  if (provider === 'brevo') {
    const cfg = MAIL.brevo || {};
    if (!cfg.apiKey || !cfg.senderEmail) throw new Error('发信邮箱未配置完整（Brevo）');
    const html = '<div style="font-family:-apple-system,Segoe UI,Microsoft YaHei,sans-serif;padding:8px 4px;color:#1c2434">' +
      '<p style="margin:0 0 14px;font-size:14px;color:#5b667a">你正在 uoxiaohei 跨年小站进行' + (isReg ? '注册' : '登录') + '，验证码是：</p>' +
      '<p style="margin:0 0 14px;font-size:30px;font-weight:700;letter-spacing:8px;color:#0f2e26">' + code + '</p>' +
      '<p style="margin:0;font-size:12px;color:#8792a6">' + minutes + ' 分钟内有效。如果这不是你本人操作，忽略这封邮件即可。</p></div>';
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': cfg.apiKey },
      body: JSON.stringify({
        sender: { email: cfg.senderEmail, name: cfg.senderName || 'uoxiaohei 跨年小站' },
        to: [{ email }],
        subject,
        htmlContent: html
      })
    });
    if (!res.ok) throw new Error('邮件发送失败（Brevo ' + res.status + '）');
    return { dev: false };
  }

  if (provider === 'webhook') {
    if (!MAIL.webhook) throw new Error('邮件中转地址未配置');
    const res = await fetch(MAIL.webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: email, code, purpose, minutes, subject })
    });
    if (!res.ok) throw new Error('邮件中转失败（' + res.status + '）');
    return { dev: false };
  }
  throw new Error('未知的发信方式：' + provider);
}

// ---------- 会话 ----------
const SESSION_TTL = 30 * 24 * 3600 * 1000; // 30 天

function pubUser(u) {
  if (!u) return null;
  return { id: u.id, email: u.email, nickname: u.nickname, createdAt: u.createdAt };
}
async function issueSession(userId) {
  const token = rid(48);
  const tokenHash = await sha256Full('ny-session|' + token);
  const now = Date.now();
  const list = (await readCol('sessions')).filter(s => s && s.exp > now);
  list.push({ tokenHash, userId, exp: now + SESSION_TTL, createdAt: nowStr() });
  await writeCol('sessions', list);
  return token;
}
async function currentUser(token) {
  if (!token) return null;
  const tokenHash = await sha256Full('ny-session|' + String(token));
  const list = await readCol('sessions');
  const s = list.find(x => x && x.tokenHash === tokenHash && Number(x.exp) > Date.now());
  if (!s) return null;
  const users = await readCol('users');
  return users.find(u => String(u.id) === String(s.userId)) || null;
}
async function revokeSession(token) {
  if (!token) return 0;
  const tokenHash = await sha256Full('ny-session|' + String(token));
  return removeFromCol('sessions', s => s && s.tokenHash === tokenHash);
}

// ---------- 访问埋点 ----------
async function recordVisit(req, page) {
  try {
    const id = clientId();
    if (!id) return;
    const cut = Date.now() - 10 * 60 * 1000;
    const visits = await readCol('visits');
    for (let i = visits.length - 1; i >= 0 && i >= visits.length - 25; i--) {
      const ts = parseBeijingMs(visits[i].time);
      if (!isNaN(ts) && ts > cut && visits[i].ip === id) return;
    }
    let ua = (req && req.headers && req.headers.get('User-Agent')) || '';
    if (ua.length > 120) ua = ua.slice(0, 120);
    await appendCol('visits', { id: rid(), time: nowStr(), ip: id, ua, page: String(page || 'home').slice(0, 24) });
  } catch { /* 埋点失败不影响主流程 */ }
}

const COLOR_COUNT = 7;
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function maskLetter(l) {
  const opened = timeUp(l.openAt);
  return {
    id: l.id, text: opened ? String(l.text || '') : '',
    openAt: l.openAt, createdAt: l.createdAt, opened
  };
}

// ---------- 跨年烟花（无需登录、无需口令，凭专属链接进入，和旧版圣诞树一个玩法） ----------
// 点亮一朵烟花 = 你的名字 + 烟花的名字 + 封在里面的愿望 + 绽放时间 + 规则；
// 朋友拿到专属链接（fireworks?fw=<id>）打开，就能为这朵烟花充能 = 写名字 + 一条祝福（封存）。
// 到绽放时间后，愿望与祝福正文一起公开（规则可选仅点火者可见）；之前谁也看不到正文。
const NEW_YEAR_MS = Date.UTC(2027, 0, 1) - 8 * 3600 * 1000;
const DEFAULT_UNLOCK_AT = '2027-01-01T00:00';
const NAME_MAX = 12, FW_NAME_MAX = 16, WISH_MAX = 200, CHARGE_MAX = 200;
const FW_PER_GUEST = 8, FW_TOTAL_MAX = 400, CHARGE_PER_FW_MAX = 80, CHARGE_PER_GUEST_FW = 5;
const CHARGE_TYPES = ['star', 'ember', 'ring', 'heart', 'trail', 'snow', 'flower', 'bolt', 'crown'];
const TONE_COUNT = 3;
const FW_SHAPES = ['mixed', 'ring', 'chrys', 'willow', 'heart', 'star', 'palm', 'crackle'];
const STYLE_DEF = { shape: 'mixed', scale: 1, density: 1, sparkle: true, pace: 4.2, tint: '', tint2: '', accent: '' };
const POST_GAP_MS = 3000;
const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function unlockedNow() { return Date.now() >= NEW_YEAR_MS; }
function msOf(s) { const t = parseBeijingMs(s); return isNaN(t) ? 0 : t; }
function cleanLine(v) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}
function cleanText(v) {
  return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
}
function nameOk(n) { return n.length >= 1 && n.length <= NAME_MAX; }
function wishOf(f) { return String(f && f.wish != null ? f.wish : (f && f.text != null ? f.text : '')); }

/** 统一烟花规则：允许匿名充能 / 绽放后谁可看祝福（public 所有人，owner 仅点火者）/ 绽放前隐藏充能者名字 */
function normRules(r) {
  r = (r && typeof r === 'object') ? r : {};
  return {
    anon: r.anon !== false,
    visibility: r.visibility === 'owner' ? 'owner' : 'public',
    hideNames: !!r.hideNames
  };
}
function fireworkUnlocked(f) {
  const t = parseBeijingMs(f && f.unlockAt);
  return !isNaN(t) && Date.now() >= t;
}

/** 烟花外观自定义：配色（主色/辅色）、爆开形状、大小、密度、闪烁余烬、重放间隔、火花颜色；越界自动夹到合法范围 */
function normHex(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(s) ? s : '';
}
function boundedNum(v, lo, hi, def) {
  if (v == null || v === '') return def;
  const n = Number(v);
  if (!isFinite(n)) return def;
  return Math.round(clamp(n, lo, hi) * 100) / 100;
}
function normStyle(o, base) {
  const b = base || STYLE_DEF;
  const s = (o && typeof o === 'object') ? o : {};
  return {
    shape: FW_SHAPES.indexOf(s.shape) >= 0 ? s.shape : b.shape,
    scale: s.scale != null ? boundedNum(s.scale, 0.6, 1.6, b.scale) : b.scale,
    density: s.density != null ? boundedNum(s.density, 0.6, 1.8, b.density) : b.density,
    sparkle: s.sparkle != null ? !!s.sparkle : b.sparkle,
    pace: s.pace != null ? boundedNum(s.pace, 2.5, 10, b.pace) : b.pace,
    tint: s.tint != null ? normHex(s.tint) : b.tint,
    tint2: s.tint2 != null ? normHex(s.tint2) : b.tint2,
    accent: s.accent != null ? normHex(s.accent) : b.accent
  };
}
function styleOf(f) {
  f = f || {};
  return normStyle({
    shape: f.shape, scale: f.scale, density: f.density, sparkle: f.sparkle,
    pace: f.pace, tint: f.tint, tint2: f.tint2, accent: f.accent
  }, STYLE_DEF);
}

/** 单条充能祝福（对外结构）：未到绽放时间不返回正文；绽放后按规则决定正文与署名是否可见 */
function pubCharge(c, f, unlocked, ownerView) {
  const rules = normRules(f && f.rules);
  const mine = !!c.guestId && c.guestId === clientId();
  const canRead = unlocked && (rules.visibility !== 'owner' || ownerView);
  const hideName = rules.hideNames && !unlocked && !ownerView;
  const toneN = Number(c.tone);
  const out = {
    id: c.id,
    type: CHARGE_TYPES.indexOf(c.type) >= 0 ? c.type : 'star',
    tone: (toneN >= 0 && toneN < TONE_COUNT) ? Math.floor(toneN) : 0,
    x: Number(c.x) || 50,
    y: Number(c.y) || 42,
    createdAt: c.createdAt || '',
    unlocked: canRead,
    textLocked: unlocked && !canRead,
    mine: mine,
    anon: c.anon ? 1 : 0
  };
  if (hideName) { out.name = ''; out.nameHidden = true; }
  else out.name = c.anon ? '匿名' : String(c.name || '匿名');
  if (canRead) out.text = String(c.text || '');
  return out;
}

/** 对外烟花结构：按访客设备判断是否点火者本人（mine），未到绽放时间不返回愿望与祝福正文 */
function pubFirework(f, charges, ownerView) {
  const unlocked = fireworkUnlocked(f);
  const mine = !!f.guestId && f.guestId === clientId();
  const view = ownerView == null ? mine : ownerView;
  const all = charges.filter(c => String(c.fireworkId) === String(f.id))
    .sort((a, b) => msOf(a.createdAt) - msOf(b.createdAt));
  const cs = all.map(c => pubCharge(c, f, unlocked, view));
  const out = {
    id: f.id,
    owner: String(f.owner || ''),
    name: String(f.name || ''),
    color: Number(f.color) || 0,
    createdAt: f.createdAt || '',
    unlockAt: f.unlockAt || DEFAULT_UNLOCK_AT,
    unlocked,
    sealed: !unlocked,
    rules: normRules(f.rules),
    style: styleOf(f),
    total: cs.length,
    lockedCount: cs.filter(c => !c.unlocked).length,
    mine,
    charges: cs
  };
  if (unlocked || mine) out.wish = wishOf(f);
  return out;
}
function tooFast(rows) {
  const now = Date.now();
  for (let i = rows.length - 1; i >= 0 && i >= rows.length - 30; i--) {
    const ts = msOf(rows[i].createdAt);
    if (ts && now - ts < POST_GAP_MS) return true;
  }
  return false;
}

// ---------- API 分发 ----------
async function handleApi(req, env, url) {
  const path = url.pathname;
  const method = req.method;
  try {
    return await route(req, url, path, method);
  } catch (e) {
    return json({ ok: false, error: '服务暂时不可用：' + (e && e.message ? e.message : String(e)) }, 500);
  }
}

async function route(req, url, path, method) {
  // ---- 访问埋点 ----
  if ((method === 'GET' || method === 'POST') && path === '/api/visit') {
    await recordVisit(req, url.searchParams.get('page') || 'home');
    return new Response(null, { status: 204 });
  }

  // ---- 首页统计 ----
  if (method === 'GET' && path === '/api/stats') {
    const [users, fireworks, charges, letters] = await Promise.all([
      readCol('users'), readCol('fireworks'), readCol('charges'), readCol('letters')
    ]);
    return json({
      ok: true,
      users: users.length,
      fireworks: fireworks.length,
      charges: charges.length,
      letters: letters.length,
      unlocked: unlockedNow(),
      newYearAt: NEW_YEAR_MS
    });
  }

  // ---- 发送邮箱验证码 ----
  if (method === 'POST' && path === '/api/auth/send-code') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const email = normEmail(obj.email);
    const purpose = obj.purpose === 'register' ? 'register' : 'login';
    if (!emailOk(email)) return json({ ok: false, error: '邮箱格式不对，请检查一下' }, 400);

    const users = await readCol('users');
    const exists = users.some(u => u.email === email);
    if (purpose === 'register' && exists) return json({ ok: false, error: '该邮箱已注册，直接登录即可' }, 409);
    if (purpose === 'login' && !exists) return json({ ok: false, error: '该邮箱还没有注册，请先注册' }, 404);

    const now = Date.now();
    const allCodes = await readCol('codes');
    const fresh = allCodes.filter(c => c && c.sentAt > now - 24 * 3600 * 1000);
    const same = fresh.filter(c => c.email === email).sort((a, b) => b.sentAt - a.sentAt);
    if (same.length && now - same[0].sentAt < CODE_RESEND) {
      const wait = Math.ceil((CODE_RESEND - (now - same[0].sentAt)) / 1000);
      return json({ ok: false, error: '发送太频繁，请 ' + wait + ' 秒后再试' }, 429);
    }
    const hourCount = same.filter(c => c.sentAt > now - 3600 * 1000).length;
    if (hourCount >= CODE_HOUR_MAX) return json({ ok: false, error: '这个邮箱今天获取验证码的次数太多了，请一小时后再试' }, 429);

    const code = genCode();
    const codeHash = await hashCode(purpose, email, code);
    let sent;
    try {
      sent = await sendMailCode(email, code, purpose);
    } catch (e) {
      return json({ ok: false, error: (e && e.message) || '验证码发送失败，请稍后再试' }, 502);
    }
    fresh.push({ email, purpose, codeHash, exp: now + CODE_TTL, sentAt: now, tries: 0 });
    await writeCol('codes', fresh);

    const out = { ok: true, dev: !!sent.dev, expiresIn: Math.round(CODE_TTL / 1000), resendIn: Math.round(CODE_RESEND / 1000) };
    if (sent.dev) {
      out.devCode = code;
      out.notice = '当前为开发模式：还没有配置发信邮箱，验证码直接显示在这里';
    }
    return json(out);
  }

  // ---- 注册 ----
  if (method === 'POST' && path === '/api/auth/register') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const email = normEmail(obj.email);
    const code = String(obj.code == null ? '' : obj.code).trim();
    let nickname = String(obj.nickname == null ? '' : obj.nickname).trim();
    if (!emailOk(email)) return json({ ok: false, error: '邮箱格式不对，请检查一下' }, 400);
    if (!/^\d{6}$/.test(code)) return json({ ok: false, error: '请输入 6 位数字验证码' }, 400);
    const users = await readCol('users');
    if (users.some(u => u.email === email)) return json({ ok: false, error: '该邮箱已注册，直接登录即可' }, 409);

    const check = await verifyCode(email, 'register', code);
    if (!check.ok) return json({ ok: false, error: check.error }, check.status);

    if (!nickname) nickname = email.split('@')[0].slice(0, 12);
    if (nickname.length > 16) return json({ ok: false, error: '昵称最多 16 个字' }, 400);

    const user = { id: rid(16), email, nickname, createdAt: nowStr(), lastLoginAt: nowStr() };
    users.push(user);
    await writeCol('users', users);
    await removeFromCol('codes', c => c && c.email === email);
    const token = await issueSession(user.id);
    return json({ ok: true, token, user: pubUser(user) });
  }

  // ---- 登录（邮箱验证码） ----
  if (method === 'POST' && path === '/api/auth/login') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const email = normEmail(obj.email);
    const code = String(obj.code == null ? '' : obj.code).trim();
    if (!emailOk(email)) return json({ ok: false, error: '邮箱格式不对，请检查一下' }, 400);
    if (!/^\d{6}$/.test(code)) return json({ ok: false, error: '请输入 6 位数字验证码' }, 400);
    const users = await readCol('users');
    const user = users.find(u => u.email === email);
    if (!user) return json({ ok: false, error: '该邮箱还没有注册，请先注册' }, 404);

    const check = await verifyCode(email, 'login', code);
    if (!check.ok) return json({ ok: false, error: check.error }, check.status);

    user.lastLoginAt = nowStr();
    await writeCol('users', users);
    await removeFromCol('codes', c => c && c.email === email);
    const token = await issueSession(user.id);
    return json({ ok: true, token, user: pubUser(user) });
  }

  // ---- 退出 ----
  if (method === 'POST' && path === '/api/auth/logout') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    await revokeSession(obj.token);
    return json({ ok: true });
  }

  // ---- 当前用户 ----
  if (method === 'GET' && path === '/api/auth/me') {
    const user = await currentUser(url.searchParams.get('token'));
    if (!user) return json({ ok: false, error: '登录已过期，请重新登录' }, 401);
    return json({ ok: true, user: pubUser(user) });
  }

  // ---- 修改昵称 ----
  if (method === 'POST' && path === '/api/auth/profile') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const user = await currentUser(obj.token);
    if (!user) return json({ ok: false, error: '请先登录' }, 401);
    const nickname = String(obj.nickname == null ? '' : obj.nickname).trim();
    if (!nickname || nickname.length > 16) return json({ ok: false, error: '昵称要 1-16 个字' }, 400);
    await updateInCol('users', u => u.id === user.id, { nickname });
    user.nickname = nickname;
    return json({ ok: true, user: pubUser(user) });
  }

  // ---- 跨年烟花：凭专属链接读取单朵烟花（无链接不列公开列表，跨年前不含正文） ----
  if (method === 'GET' && path === '/api/fireworks') {
    const id = String(url.searchParams.get('id') || url.searchParams.get('fw') || '').trim();
    if (!id) return json({ ok: false, error: '需要这朵烟花的专属链接' }, 400);
    const [list, charges] = await Promise.all([readCol('fireworks'), readCol('charges')]);
    const hit = list.find(f => String(f.id) === id);
    if (!hit) return json({ ok: false, error: '没有找到这朵烟花，可能已经被收起了' }, 404);
    return json({ ok: true, now: nowStr(), firework: pubFirework(hit, charges) });
  }

  // ---- 跨年烟花：点亮一朵（无需登录/口令） ----
  if (method === 'POST' && path === '/api/fireworks') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const owner = cleanLine(obj.owner);
    const fname = cleanLine(obj.name);
    const wish = cleanText(obj.wish != null ? obj.wish : obj.text);
    if (!nameOk(owner)) return json({ ok: false, error: '先写下你的名字吧（1-' + NAME_MAX + ' 个字）' }, 400);
    if (!fname) return json({ ok: false, error: '给这朵烟花起个名字吧' }, 400);
    if (fname.length > FW_NAME_MAX) return json({ ok: false, error: '烟花名字最多 ' + FW_NAME_MAX + ' 个字' }, 400);
    if (!wish) return json({ ok: false, error: '写一句愿望，封进烟花里吧' }, 400);
    if (wish.length > WISH_MAX) return json({ ok: false, error: '愿望最多 ' + WISH_MAX + ' 个字' }, 400);
    let color = Number(obj.color);
    if (!(color >= 0 && color < COLOR_COUNT)) color = randInt(COLOR_COUNT);
    color = Math.floor(color);
    const unlockAt = String(obj.unlockAt || DEFAULT_UNLOCK_AT).trim();
    if (!TIME_RE.test(unlockAt) || isNaN(parseBeijingMs(unlockAt))) {
      return json({ ok: false, error: '绽放时间格式不对' }, 400);
    }
    const rules = normRules(obj.rules);
    const style = normStyle(obj.style, STYLE_DEF);

    const guest = clientId();
    const list = await readCol('fireworks');
    if (list.length >= FW_TOTAL_MAX) return json({ ok: false, error: '今夜的烟花已经很多了，先去给别人的烟花充能吧' }, 429);
    const mine = list.filter(w => w.guestId === guest);
    if (mine.length >= FW_PER_GUEST) return json({ ok: false, error: '你已经点亮了 ' + FW_PER_GUEST + ' 朵烟花，留一点夜空给别人吧' }, 429);
    if (tooFast(mine)) return json({ ok: false, error: '慢一点，让上一朵烟花先落稳' }, 429);

    const row = {
      id: rid(),
      owner,
      name: fname,
      wish,
      color,
      unlockAt,
      rules,
      createdAt: nowStr(),
      guestId: guest,
      shape: style.shape,
      scale: style.scale,
      density: style.density,
      sparkle: style.sparkle,
      pace: style.pace,
      tint: style.tint,
      tint2: style.tint2,
      accent: style.accent
    };
    list.push(row);
    await writeCol('fireworks', list);
    return json({ ok: true, firework: pubFirework(row, []) });
  }

  // ---- 跨年烟花：点火者修改（愿望 / 名字 / 规则），仅限点亮它的设备或站长；绽放时间锁定不可改 ----
  if (method === 'POST' && path === '/api/fireworks/update') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const id = String(obj.id || '');
    if (!id) return json({ ok: false, error: '缺少 id' }, 400);
    const adm = await isAdminKey(obj.key);
    const list = await readCol('fireworks');
    const hit = list.find(w => String(w.id) === id);
    if (!hit) return json({ ok: false, error: '没有找到这朵烟花' }, 404);
    const ownerView = !!(hit.guestId && hit.guestId === clientId());
    if (!adm && !ownerView) return json({ ok: false, error: '只有在点亮这朵烟花的设备上才能修改它' }, 403);
    if (obj.unlockAt != null) {
      return json({ ok: false, error: '绽放时间一经设定就不能修改' }, 403);
    }
    if (obj.wish != null) {
      const w = cleanText(obj.wish);
      if (!w) return json({ ok: false, error: '愿望不能是空的' }, 400);
      if (w.length > WISH_MAX) return json({ ok: false, error: '愿望最多 ' + WISH_MAX + ' 个字' }, 400);
      hit.wish = w;
    }
    if (obj.name != null) {
      const n = cleanLine(obj.name);
      if (!n) return json({ ok: false, error: '烟花名字不能是空的' }, 400);
      if (n.length > FW_NAME_MAX) return json({ ok: false, error: '烟花名字最多 ' + FW_NAME_MAX + ' 个字' }, 400);
      hit.name = n;
    }
    if (obj.rules != null) hit.rules = normRules(Object.assign({}, normRules(hit.rules), obj.rules));
    if (obj.style != null) Object.assign(hit, normStyle(obj.style, styleOf(hit)));
    await writeCol('fireworks', list);
    const charges = await readCol('charges');
    return json({ ok: true, firework: pubFirework(hit, charges) });
  }

  // ---- 跨年烟花：充能 = 往这朵烟花里写一条祝福（无需登录/口令） ----
  if (method === 'POST' && path === '/api/fireworks/charge') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const fid = String(obj.id || obj.fireworkId || '');
    const anon = !!obj.anon;
    const msg = cleanText(obj.text);
    if (!fid) return json({ ok: false, error: '缺少要充能的烟花 id' }, 400);

    const guest = clientId();
    const [list, charges] = await Promise.all([readCol('fireworks'), readCol('charges')]);
    const target = list.find(w => String(w.id) === fid);
    if (!target) return json({ ok: false, error: '这朵烟花已经不在夜空里了' }, 404);
    const rules = normRules(target.rules);
    if (anon && !rules.anon) return json({ ok: false, error: '这朵烟花不允许匿名充能，写上名字吧' }, 400);
    const name = anon ? '匿名' : cleanLine(obj.name);
    if (!anon && !nameOk(name)) return json({ ok: false, error: '写上你的名字吧（1-' + NAME_MAX + ' 个字）' }, 400);
    if (!msg) return json({ ok: false, error: '写一句祝福，为这朵烟花充能' }, 400);
    if (msg.length > CHARGE_MAX) return json({ ok: false, error: '祝福最多 ' + CHARGE_MAX + ' 个字' }, 400);

    const ofFw = charges.filter(c => String(c.fireworkId) === fid);
    if (ofFw.length >= CHARGE_PER_FW_MAX) return json({ ok: false, error: '这朵烟花已经充满能量啦，去点亮自己的烟花吧' }, 429);
    if (ofFw.filter(c => c.guestId === guest).length >= CHARGE_PER_GUEST_FW) {
      return json({ ok: false, error: '你已经为它充能 ' + CHARGE_PER_GUEST_FW + ' 次啦，把机会留给别人吧' }, 429);
    }
    if (tooFast(charges.filter(c => c.guestId === guest).concat(list.filter(w => w.guestId === guest)))) {
      return json({ ok: false, error: '慢一点，让祝福先飞过去' }, 429);
    }

    // 火花落点：像旧版圣诞树挂件一样围着主体随机分布（落在中上部）
    const yy = 16 + Math.random() * 54;
    const tt = (yy - 16) / 54;
    const half = 5 + tt * 31;
    const xx = 50 + (Math.random() * 2 - 1) * half;
    const type = CHARGE_TYPES.indexOf(obj.type) >= 0 ? obj.type : 'star';
    const toneN = Number(obj.tone);
    const tone = (toneN >= 0 && toneN < TONE_COUNT) ? Math.floor(toneN) : 0;
    const row = {
      id: rid(), fireworkId: fid, type, tone, name, anon: anon ? 1 : 0, text: msg,
      x: Math.round(xx * 10) / 10, y: Math.round(yy * 10) / 10,
      createdAt: nowStr(), guestId: guest
    };
    charges.push(row);
    await writeCol('charges', charges);
    return json({ ok: true, chargeCount: ofFw.length + 1, firework: pubFirework(target, charges) });
  }

  // ---- 跨年烟花：点火者删除一条祝福（或站长） ----
  if (method === 'POST' && path === '/api/fireworks/charge/delete') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const id = String(obj.id || '');
    if (!id) return json({ ok: false, error: '缺少 id' }, 400);
    const adm = await isAdminKey(obj.key);
    const charges = await readCol('charges');
    const hit = charges.find(c => String(c.id) === id);
    if (!hit) return json({ ok: false, error: '这条祝福已经不见了' }, 404);
    const list = await readCol('fireworks');
    const fw = list.find(w => String(w.id) === String(hit.fireworkId));
    if (!adm && !(fw && fw.guestId && fw.guestId === clientId())) {
      return json({ ok: false, error: '只有点亮这朵烟花的人可以删除里面的祝福' }, 403);
    }
    const keep = charges.filter(c => String(c.id) !== id);
    await writeCol('charges', keep);
    return json({ ok: true, chargeCount: keep.filter(c => String(c.fireworkId) === String(hit.fireworkId)).length, firework: fw ? pubFirework(fw, keep) : null });
  }

  // ---- 跨年烟花：收起（点亮它的设备或站长） ----
  if (method === 'POST' && path === '/api/fireworks/delete') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const id = String(obj.id || '');
    if (!id) return json({ ok: false, error: '缺少 id' }, 400);
    const adm = await isAdminKey(obj.key);
    const list = await readCol('fireworks');
    const hit = list.find(w => String(w.id) === id);
    if (!hit) return json({ ok: false, error: '这朵烟花已经不见了' }, 404);
    if (!adm && !(hit.guestId && hit.guestId === clientId())) return json({ ok: false, error: '只能收起自己点亮的烟花' }, 403);
    await writeCol('fireworks', list.filter(w => String(w.id) !== id));
    await removeFromCol('charges', c => String(c.fireworkId) === id);
    return json({ ok: true });
  }

  // ---- 时光信箱：我的信 ----
  if (method === 'GET' && path === '/api/letters') {
    const user = await currentUser(url.searchParams.get('token'));
    if (!user) return json({ ok: false, error: '登录后查看你的时光信箱' }, 401);
    const all = await readCol('letters');
    const mine = all.filter(l => String(l.userId) === String(user.id))
      .sort((a, b) => (parseBeijingMs(b.createdAt) || 0) - (parseBeijingMs(a.createdAt) || 0))
      .map(maskLetter);
    return json({ ok: true, letters: mine, now: nowStr() });
  }

  // ---- 时光信箱：写一封 ----
  if (method === 'POST' && path === '/api/letters') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const user = await currentUser(obj.token);
    if (!user) return json({ ok: false, error: '请先登录再写信' }, 401);
    const textVal = String(obj.text == null ? '' : obj.text).trim();
    const openAt = String(obj.openAt || '').trim();
    if (!textVal) return json({ ok: false, error: '还没写内容呢' }, 400);
    if (textVal.length > 500) return json({ ok: false, error: '一封信最多 500 个字' }, 400);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(openAt) || isNaN(parseBeijingMs(openAt))) {
      return json({ ok: false, error: '开启时间格式不对' }, 400);
    }
    const openMs = parseBeijingMs(openAt);
    const y = Number(openAt.slice(0, 4));
    if (y < 2020 || y > 2100) return json({ ok: false, error: '开启年份要在 2020-2100 之间' }, 400);
    const all = await readCol('letters');
    const mine = all.filter(l => String(l.userId) === String(user.id));
    if (mine.length >= 30) return json({ ok: false, error: '你的信箱已经存了 30 封信了' }, 429);
    const row = {
      id: rid(), userId: user.id, email: user.email, nickname: user.nickname,
      text: textVal, openAt, createdAt: nowStr()
    };
    all.push(row);
    await writeCol('letters', all);
    return json({ ok: true, letter: maskLetter(row), opensAtMs: openMs });
  }

  // ---- 时光信箱：删除自己的信（或站长） ----
  if (method === 'POST' && path === '/api/letters/delete') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const id = String(obj.id || '');
    if (!id) return json({ ok: false, error: '缺少 id' }, 400);
    const adm = await isAdminKey(obj.key);
    const user = adm ? null : await currentUser(obj.token);
    if (!adm && !user) return json({ ok: false, error: '请先登录' }, 401);
    const all = await readCol('letters');
    const hit = all.find(l => String(l.id) === id);
    if (!hit) return json({ ok: false, error: '这封信已经不见了' }, 404);
    if (!adm && String(hit.userId) !== String(user.id)) return json({ ok: false, error: '只能删除自己的信' }, 403);
    await writeCol('letters', all.filter(l => String(l.id) !== id));
    return json({ ok: true });
  }

  // ---- 站长后台：总览 ----
  if (method === 'GET' && path === '/api/admin/overview') {
    if (!(await isAdminKey(url.searchParams.get('key')))) return json({ ok: false, error: 'forbidden' }, 403);
    const [users, fireworks, charges, letters, visits] = await Promise.all([
      readCol('users'), readCol('fireworks'), readCol('charges'), readCol('letters'), readCol('visits')
    ]);
    const umap = {};
    for (const u of users) umap[String(u.id)] = u;
    const unlocked = unlockedNow();
    return json({
      ok: true,
      unlocked,
      newYearAt: NEW_YEAR_MS,
      mailProvider: (MAIL && MAIL.provider) || 'dev',
      stats: {
        users: users.length,
        fireworks: fireworks.length,
        charges: charges.length,
        letters: letters.length,
        sealedLetters: letters.filter(l => !timeUp(l.openAt)).length,
        visits: visits.length,
        uniqueVisitors: new Set(visits.map(v => v.ip).filter(Boolean)).size
      },
      users: users.map(u => ({ id: u.id, email: u.email, nickname: u.nickname, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || '' })),
      fireworks: fireworks.map(f => ({
        id: f.id, owner: String(f.owner || ''), name: String(f.name || ''), wish: wishOf(f),
        color: Number(f.color) || 0, unlockAt: f.unlockAt || DEFAULT_UNLOCK_AT,
        unlocked: fireworkUnlocked(f), rules: normRules(f.rules), style: styleOf(f),
        createdAt: f.createdAt,
        charges: charges.filter(c => String(c.fireworkId) === String(f.id))
          .sort((a, b) => msOf(a.createdAt) - msOf(b.createdAt))
          .map(c => ({ id: c.id, type: c.type || 'star', tone: Number(c.tone) || 0, name: c.anon ? '匿名' : String(c.name || ''), anon: c.anon ? 1 : 0, text: c.text, createdAt: c.createdAt }))
      })),
      letters: letters.map(l => ({
        id: l.id, text: l.text, openAt: l.openAt, createdAt: l.createdAt,
        userId: l.userId, email: umap[String(l.userId)] ? umap[String(l.userId)].email : (l.email || ''),
        nickname: l.nickname || (umap[String(l.userId)] ? umap[String(l.userId)].nickname : ''),
        opened: timeUp(l.openAt)
      })),
      visits: visits.slice(-300)
    });
  }

  // ---- 站长后台：删除任意内容 ----
  if (method === 'POST' && path === '/api/admin/delete') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    if (!(await isAdminKey(obj.key))) return json({ ok: false, error: 'forbidden' }, 403);
    const kind = String(obj.kind || '');
    const id = String(obj.id || '');
    if (!id) return json({ ok: false, error: '缺少 id' }, 400);
    let removed = 0;
    if (kind === 'firework') {
      removed = await removeFromCol('fireworks', w => String(w.id) === id);
      await removeFromCol('charges', c => String(c.fireworkId) === id);
    }
    else if (kind === 'charge') removed = await removeFromCol('charges', c => String(c.id) === id);
    else if (kind === 'letter') removed = await removeFromCol('letters', l => String(l.id) === id);
    else if (kind === 'visit') removed = await removeFromCol('visits', v => String(v.id) === id);
    else if (kind === 'user') {
      removed = await removeFromCol('users', u => String(u.id) === id);
      await removeFromCol('sessions', s => String(s.userId) === id);
    } else return json({ ok: false, error: '未知类型' }, 400);
    return json({ ok: removed > 0, removed });
  }

  // ---- 兼容旧后台的访客接口 ----
  if (method === 'GET' && path === '/api/visits') {
    if (!(await isAdminKey(url.searchParams.get('key')))) return json({ ok: false, error: 'forbidden' }, 403);
    return json({ ok: true, visits: await readCol('visits') });
  }

  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return text('not found', 404);
}

/** 校验验证码：成功 true；失败返回错误信息与状态码，并累计错误次数 */
async function verifyCode(email, purpose, code) {
  const now = Date.now();
  const all = await readCol('codes');
  const fresh = all.filter(c => c && c.sentAt > now - 24 * 3600 * 1000);
  const list = fresh.filter(c => c.email === email && c.purpose === purpose).sort((a, b) => b.sentAt - a.sentAt);
  if (!list.length) return { ok: false, error: '请先获取验证码', status: 400 };
  const rec = list[0];
  if (rec.exp < now) return { ok: false, error: '验证码已过期，请重新获取', status: 400 };
  if ((rec.tries || 0) >= CODE_TRY_MAX) return { ok: false, error: '验证码错误次数过多，请重新获取', status: 400 };
  const got = await hashCode(purpose, email, code);
  let diff = got.length ^ rec.codeHash.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ (rec.codeHash.charCodeAt(i) || 0);
  if (diff !== 0) {
    rec.tries = (rec.tries || 0) + 1;
    await writeCol('codes', fresh);
    const left = CODE_TRY_MAX - rec.tries;
    return { ok: false, error: left > 0 ? ('验证码不对，还可以再试 ' + left + ' 次') : '验证码错误次数过多，请重新获取', status: 400 };
  }
  return { ok: true };
}

// 暴露给 api-shim.js 在浏览器里接管 /api/* 请求

window.__handleApi = handleApi;
})();
