/**
 * GitHub Pages 版数据层：浏览器直连 Upstash Redis REST。
 * 2026 元旦改版：数据键统一使用 ny:* 命名空间；旧的圣诞数据（xmas:*）原样保留，不删除、不混用。
 *
 * 注意：这里必须在 fetch 被 api-shim.js 改写之前保存原生 fetch，避免递归。
 */
const nativeFetch = (globalThis.fetch || window.fetch).bind(globalThis);

const REST_URL = 'https://native-yeti-111311.upstash.io';
const REST_TOKEN = 'gQAAAAAAAbLPAAIgcDEyNzRkZjRmYzhkMTg0MjczYjdiMTg3NmFmMDI5YjRiMw';

export const KEYS = {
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
export const MAIL = {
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

export async function readCol(name) {
  return parseArray(await cmd('GET', keyOf(name)));
}
export async function writeCol(name, arr) {
  return cmd('SET', keyOf(name), JSON.stringify(Array.isArray(arr) ? arr : []));
}
export async function appendCol(name, row) {
  const arr = await readCol(name);
  arr.push(row);
  await writeCol(name, arr);
  return row;
}
export async function removeFromCol(name, fn) {
  const arr = await readCol(name);
  const kept = arr.filter(r => !fn(r));
  const removed = arr.length - kept.length;
  if (removed > 0) await writeCol(name, kept);
  return removed;
}
export async function updateInCol(name, fn, patch) {
  const arr = await readCol(name);
  let hit = false;
  for (let i = 0; i < arr.length; i++) {
    if (fn(arr[i])) { arr[i] = { ...arr[i], ...patch }; hit = true; }
  }
  if (hit) await writeCol(name, arr);
  return hit;
}
