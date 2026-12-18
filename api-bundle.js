/* 自动生成：node build-bundle.mjs */
(function(){
/**
 * GitHub Pages 版数据层：浏览器直连 Upstash Redis REST。
 * 不需要实名认证、不需要服务器、不需要 EdgeOne KV。
 *
 * 注意：这里必须在 fetch 被 api-shim.js 改写之前保存原生 fetch，避免递归。
 */
const nativeFetch = (globalThis.fetch || window.fetch).bind(globalThis);

const REST_URL = 'https://native-yeti-111311.upstash.io';
const REST_TOKEN = 'gQAAAAAAAbLPAAIgcDEyNzRkZjRmYzhkMTg0MjczYjdiMTg3NmFmMDI5YjRiMw';

const KEYS = {
  records: 'xmas:records',
  visits: 'xmas:visits',
  treesV1: 'xmas:trees_v1',
  trees_v1: 'xmas:trees_v1',
  trees: 'xmas:trees',
  ornaments: 'xmas:ornaments'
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

async function getCollection(_env, name) {
  return parseArray(await cmd('GET', KEYS[name]));
}
async function setCollection(_env, name, arr) {
  return cmd('SET', KEYS[name], JSON.stringify(Array.isArray(arr) ? arr : []));
}
async function appendRow(_env, name, row) {
  const key = KEYS[name];
  const arr = parseArray(await cmd('GET', key));
  arr.push(row);
  await cmd('SET', key, JSON.stringify(arr));
  return row;
}
async function deleteWhere(_env, name, fn) {
  const key = KEYS[name];
  const arr = parseArray(await cmd('GET', key));
  const kept = arr.filter(r => !fn(r));
  const removed = arr.length - kept.length;
  if (removed > 0) await cmd('SET', key, JSON.stringify(kept));
  return removed;
}
async function updateWhere(_env, name, fn, patch) {
  const key = KEYS[name];
  const arr = parseArray(await cmd('GET', key));
  let hit = false;
  for (let i = 0; i < arr.length; i++) {
    if (fn(arr[i])) { arr[i] = { ...arr[i], ...patch }; hit = true; break; }
  }
  if (hit) await cmd('SET', key, JSON.stringify(arr));
  return hit;
}

/**
 * ChristmasServer GitHub Pages 版 API 核心。
 * 由 api-shim.js 在浏览器里接管 /api/* 请求，数据存 Upstash（见 store.js）。
 */

// 后台不再保存明文口令：只保存二次口令派生的校验值，前端解锁后携带派生 key 调用接口
const ADMIN_VERIFIER = 'c396fcc82f32d63afae8db41f1c0de44f94ac63989b9e353b3e366eb16c0db16';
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
function nowStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}
function rid(n = 12) {
  const hex = '0123456789abcdef';
  let s = '';
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  for (const b of bytes) s += hex[b & 15];
  return s;
}
async function sha(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
function clientIp(_req) {
  // 浏览器没有真实 IP，用 localStorage 生成稳定的匿名访客标识，仅用于 10 分钟去重。
  try {
    let ip = localStorage.getItem('xmas_guest_id');
    if (!ip) {
      ip = 'web-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem('xmas_guest_id', ip);
    }
    return ip;
  } catch { return 'web-anon'; }
}
function timeUp(unlockAt) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(unlockAt || '');
  if (!m) return false;
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0);
  const beijingNow = Date.now() + 8 * 3600 * 1000;
  return beijingNow >= local;
}
function getTreeOpenHash(t) {
  return (t.openHash && String(t.openHash).length) ? t.openHash : t.adminHash;
}
function parseRules(t) {
  try { return typeof t.rules === 'string' ? (JSON.parse(t.rules || '{}') || {}) : (t.rules || {}); } catch { return {}; }
}
function parseTheme(t) {
  try { return typeof t.theme === 'string' ? (JSON.parse(t.theme || '{}') || {}) : (t.theme || {}); } catch { return {}; }
}

// ---------- 访问埋点 ----------
async function recordVisit(env, req, page) {
  try {
    const ip = clientIp(req);
    if (!ip) return;
    const cut = Date.now() - 10 * 60 * 1000;
    const visits = await getCollection(env, 'visits');
    for (let i = visits.length - 1; i >= 0 && i >= visits.length - 20; i--) {
      const ts = Date.parse(String(visits[i].time || '').replace(' ', 'T') + '+08:00');
      if (!isNaN(ts) && ts > cut && visits[i].ip === ip) return; // 10 分钟内同 IP 不重复记
    }
    let ua = req.headers.get('User-Agent') || '';
    if (ua.length > 120) ua = ua.slice(0, 120);
    await appendRow(env, 'visits', { time: nowStr(), ip, ua, page });
  } catch { /* 埋点失败不影响主流程 */ }
}

// ---------- API 分发 ----------
async function handleApi(req, env, url) {
  const path = url.pathname;
  const method = req.method;

  // GET /api/visit?page= —— 访问埋点（前端注入调用，无阻塞）
  if ((method === 'GET' || method === 'POST') && path === '/api/visit') {
    await recordVisit(env, req, url.searchParams.get('page') || 'home');
    return new Response(null, { status: 204 });
  }

  // GET /api/records —— 公开，祝福墙用
  if (method === 'GET' && path === '/api/records') {
    const all = await getCollection(env, 'records');
    return json({
      wishes: all.filter(r => r.type === 'wish').map(({ id, time, type, name, text }) => ({ id, time, type, name, text })),
      replies: all.filter(r => r.type === 'reply').map(({ id, time, type, name, text }) => ({ id, time, type, name, text }))
    });
  }

  // GET /api/visits?key= —— 后台
  if (method === 'GET' && path === '/api/visits') {
    if (!(await isAdminKey(url.searchParams.get('key')))) return json({ ok: false, error: 'forbidden' }, 403);
    return json({ ok: true, visits: await getCollection(env, 'visits') });
  }

  // GET /api/xmas/admin?key= —— 后台树总览（后台可见全部留言正文，不受解锁时间限制）
  if (method === 'GET' && path === '/api/xmas/admin') {
    if (!(await isAdminKey(url.searchParams.get('key')))) return json({ ok: false, error: 'forbidden' }, 403);
    const trees = await getCollection(env, 'trees');
    const tmap = {};
    for (const t of trees) tmap[String(t.id)] = t;
    const ornaments = (await getCollection(env, 'ornaments')).map(o => {
      const t = tmap[String(o.treeId)] || {};
      const unlocked = timeUp(t.unlockAt) || !!(o.unlockedAt && String(o.unlockedAt).length);
      return {
        id: o.id, treeId: o.treeId, type: o.type, name: o.name, anon: o.anon,
        x: o.x, y: o.y, createdAt: o.createdAt, unlockedAt: o.unlockedAt,
        text: String(o.text || ''), unlocked: unlocked, ip: o.ip || ''
      };
    });
    return json({ ok: true, trees, ornaments });
  }

  // POST /api/wish | /api/reply
  if (method === 'POST' && (path === '/api/wish' || path === '/api/reply')) {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const textVal = String(obj.text || '').trim();
    const name = String(obj.name || '').trim();
    if (!textVal) return json({ ok: false, error: 'empty text' }, 400);
    const type = path === '/api/wish' ? 'wish' : 'reply';
    await appendRow(env, 'records', { id: rid(), time: nowStr(), type, name, text: textVal, ip: clientIp(req) });
    return json({ ok: true });
  }

  // POST /api/delete —— 破坏性操作，需 key
  if (method === 'POST' && path === '/api/delete') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    if (!(await isAdminKey(obj.key))) return json({ ok: false, error: 'forbidden' }, 403);
    const type = String(obj.type || '');
    const id = String(obj.id || '');
    if (!id || (type !== 'wish' && type !== 'reply')) return json({ ok: false, error: 'bad request' }, 400);
    const n = await deleteWhere(env, 'records', r => String(r.id) === id && r.type === type);
    return json({ ok: n > 0 });
  }

  // POST /api/tree —— 老版树 1.0（create / enter）
  if (method === 'POST' && path === '/api/tree') {
    let obj = {};
    try { obj = await req.json(); } catch { }
    const action = String(obj.action || '');
    const name = String(obj.name || '').trim();
    const pass = String(obj.pass || '');
    const treeName = String(obj.treeName || '').trim();
    if (!name || name.length > 12) return json({ ok: false, error: '名字要 1-12 个字' }, 400);
    if (pass.length < 4 || pass.length > 24) return json({ ok: false, error: '口令要 4-24 位' }, 400);
    const hash = await sha(pass);
    const list = await getCollection(env, 'treesV1');
    if (action === 'create') {
      if (!treeName) return json({ ok: false, error: '给这棵树起个名字吧' }, 400);
      if (list.some(t => t.passHash === hash)) return json({ ok: false, error: '这个口令已经有人用了，换一个吧' }, 409);
      const id = rid();
      await appendRow(env, 'treesV1', { id, name, treeName, passHash: hash, time: nowStr() });
      return json({ ok: true, tree: { id, name, treeName } });
    }
    if (action === 'enter') {
      const hit = list.find(t => t.passHash === hash);
      if (!hit) return json({ ok: false, error: '没有找到这个口令对应的树' }, 404);
      return json({ ok: true, tree: { id: hit.id, name: hit.name, treeName: hit.treeName }, guest: name });
    }
    return json({ ok: false, error: '未知操作' }, 400);
  }

  // POST /api/xmas/* —— 口令圣诞树 2.0
  if (method === 'POST' && path.startsWith('/api/xmas/')) {
    const actionMap = {
      '/api/xmas/create': 'create', '/api/xmas/tree': 'tree', '/api/xmas/add': 'add',
      '/api/xmas/unlock': 'unlock', '/api/xmas/delete': 'delete', '/api/xmas/update': 'update',
      '/api/xmas/login': 'login', '/api/xmas/find': 'find'
    };
    let obj = {};
    try { obj = await req.json(); } catch { }
    const act = actionMap[path] || String(obj.action || '');
    return await handleTree(req, env, act, obj);
  }

  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return text('not found', 404);
}

// ---------- 口令圣诞树 2.0 逻辑 ----------
async function getTree(env, token) {
  if (!token) return null;
  const list = await getCollection(env, 'trees');
  return list.find(t => String(t.token) === String(token)) || null;
}
async function isAdmin(t, pass) {
  if (!t || !pass) return false;
  return (await sha(String(pass))) === t.adminHash;
}
async function isOpen(t, pass) {
  if (!t || !pass) return false;
  return (await sha(String(pass))) === getTreeOpenHash(t);
}

async function handleTree(req, env, act, obj) {
  const trees = await getCollection(env, 'trees');

  // create
  if (act === 'create') {
    const owner = String(obj.owner || '').trim();
    const tname = String(obj.treeName || '').trim();
    const openPass = String(obj.openPass || '');
    let pass = String(obj.adminPass || '');
    if (!pass) pass = openPass;
    let unlockAt = String(obj.unlockAt || '') || '2026-12-25T00:00';
    if (!owner || owner.length > 12) return json({ ok: false, error: '树主名字要 1-12 个字' }, 400);
    if (!tname || tname.length > 16) return json({ ok: false, error: '树名要 1-16 个字' }, 400);
    if (openPass.length < 4 || openPass.length > 24) return json({ ok: false, error: '进入口令要 4-24 位' }, 400);
    if (pass.length < 4 || pass.length > 24) return json({ ok: false, error: '管理口令要 4-24 位' }, 400);
    const openHash = await sha(openPass);
    if (trees.some(t => t.openHash === openHash || t.adminHash === openHash)) return json({ ok: false, error: '这个口令已经有人用了，换一个吧' }, 400);
    const token = rid(16), id = rid(12);
    await appendRow(env, 'trees', {
      id, token, openHash, adminHash: await sha(pass), owner, treeName: tname, unlockAt,
      theme: typeof obj.theme === 'string' ? obj.theme : JSON.stringify(obj.theme || {}),
      rules: typeof obj.rules === 'string' ? obj.rules : JSON.stringify(obj.rules || {}),
      createdAt: nowStr()
    });
    return json({ ok: true, tree: { id, token, treeName: tname, owner } });
  }

  // find
  if (act === 'find') {
    const p = String(obj.pass || '');
    if (p.length < 4) return json({ ok: false, error: '没有找到这个口令对应的树' }, 404);
    const h = await sha(p);
    const found = trees.find(t => t.openHash === h || t.adminHash === h);
    if (!found) return json({ ok: false, error: '没有找到这个口令对应的树' }, 404);
    return json({ ok: true, tree: { token: found.token, treeName: found.treeName, owner: String(found.owner || '') } });
  }

  // tree —— 读取树和挂件
  if (act === 'tree') {
    const t = await getTree(env, obj.token);
    const pass = String(obj.pass || '');
    const admin = await isAdmin(t, pass);
    if (!t) return json({ ok: false, error: '这棵树不存在' }, 404);
    if (!(admin || await isOpen(t, pass))) return json({ ok: false, error: '口令不对，打不开这棵树' }, 403);

    const up = timeUp(t.unlockAt);
    const rules = parseRules(t);
    const lockMode = rules.lockMode || 'name';
    const visibility = rules.visibility || 'owner';
    const allOrn = await getCollection(env, 'ornaments');
    const mine = allOrn.filter(o => String(o.treeId) === String(t.id));
    const list = [];
    for (const o of mine) {
      const ou = up || !!(o.unlockedAt && String(o.unlockedAt).length);
      let nm = String(o.name || '');
      if (o.anon) nm = '匿名';
      else if (!ou && lockMode === 'all') nm = '＊＊＊';
      let tx = '', locked = true;
      if (ou && (visibility === 'public' || admin)) { tx = String(o.text || ''); locked = false; }
      list.push({
        id: o.id, type: o.type, x: o.x, y: o.y, name: nm, anon: !!o.anon,
        text: tx, textLocked: locked, unlocked: ou, createdAt: o.createdAt
      });
    }
    const treeOut = {
      token: t.token, treeName: t.treeName, owner: t.owner, unlockAt: t.unlockAt,
      theme: parseTheme(t), rules: rules, unlocked: up, total: list.length,
      lockedCount: list.filter(x => !x.unlocked).length, serverNow: nowStr()
    };
    return json({ ok: true, tree: treeOut, ornaments: list, isAdmin: admin });
  }

  // add —— 挂祝福
  if (act === 'add') {
    const t = await getTree(env, obj.token);
    if (!t) return json({ ok: false, error: '这棵树不存在' }, 404);
    let type = String(obj.type || '');
    if (!['envelope', 'gift', 'ball', 'bell', 'stocking'].includes(type)) type = 'ball';
    const tx = String(obj.text || '').trim();
    const nm = String(obj.name || '').trim();
    const anon = !!obj.anon;
    if (!tx) return json({ ok: false, error: '写点内容再挂上去吧' }, 400);
    if (tx.length > 200) return json({ ok: false, error: '留言最多 200 个字' }, 400);
    if (!anon && !nm) return json({ ok: false, error: '填写昵称，或选择匿名' }, 400);
    let x = Number(obj.x), y = Number(obj.y);
    if (isNaN(x)) x = 50; if (isNaN(y)) y = 40;
    x = Math.max(8, Math.min(92, Math.round(x * 100) / 100));
    y = Math.max(12, Math.min(80, Math.round(y * 100) / 100));
    const oid = rid(), created = nowStr();
    await appendRow(env, 'ornaments', {
      id: oid, treeId: t.id, type, name: nm, anon: anon ? 1 : 0, text: tx,
      x, y, createdAt: created, unlockedAt: '', ip: clientIp(req)
    });
    return json({ ok: true, ornament: { id: oid, type, x, y, createdAt: created } });
  }

  // unlock —— 拒绝提前解锁
  if (act === 'unlock') return json({ ok: false, error: '不能提前解锁，等解锁时间到再一起打开' }, 403);

  // delete —— 删挂件（树主管理员或全站后台均可随时删除，不受解锁时间限制）
  if (act === 'delete') {
    const t = await getTree(env, obj.token);
    const pass = String(obj.pass || '');
    const oid = String(obj.id || '');
    const adm = (await isAdmin(t, pass)) || (await isAdminKey(obj.key));
    if (!adm) return json({ ok: false, error: '管理口令不对' }, 403);
    if (!oid) return json({ ok: false, error: '缺少留言 id' }, 400);
    if (!t) return json({ ok: false, error: '这棵树不存在' }, 404);
    await deleteWhere(env, 'ornaments', o => String(o.treeId) === String(t.id) && String(o.id) === oid);
    return json({ ok: true });
  }

  // update —— 改解锁时间/主题/规则/树名
  if (act === 'update') {
    const t = await getTree(env, obj.token);
    if (!((await isAdmin(t, String(obj.pass || ''))) || (await isAdminKey(obj.key)))) return json({ ok: false, error: '管理口令不对' }, 403);
    const patch = {};
    if (obj.unlockAt) patch.unlockAt = String(obj.unlockAt);
    if (obj.theme) patch.theme = obj.theme;
    if (obj.rules) patch.rules = obj.rules;
    if (obj.treeName) patch.treeName = String(obj.treeName);
    await updateWhere(env, 'trees', x => String(x.token) === String(t.token), patch);
    return json({ ok: true });
  }

  // login —— 校验管理口令
  if (act === 'login') {
    const t = await getTree(env, obj.token);
    if (await isAdmin(t, String(obj.pass || ''))) return json({ ok: true });
    return json({ ok: false, error: '管理口令不对' }, 403);
  }

  return json({ ok: false, error: '未知操作' }, 400);
}

// 暴露给 api-shim.js 在浏览器里接管 /api/* 请求

window.__handleApi = handleApi;
})();
