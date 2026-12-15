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

export async function getCollection(_env, name) {
  return parseArray(await cmd('GET', KEYS[name]));
}
export async function setCollection(_env, name, arr) {
  return cmd('SET', KEYS[name], JSON.stringify(Array.isArray(arr) ? arr : []));
}
export async function appendRow(_env, name, row) {
  const key = KEYS[name];
  const arr = parseArray(await cmd('GET', key));
  arr.push(row);
  await cmd('SET', key, JSON.stringify(arr));
  return row;
}
export async function deleteWhere(_env, name, fn) {
  const key = KEYS[name];
  const arr = parseArray(await cmd('GET', key));
  const kept = arr.filter(r => !fn(r));
  const removed = arr.length - kept.length;
  if (removed > 0) await cmd('SET', key, JSON.stringify(kept));
  return removed;
}
export async function updateWhere(_env, name, fn, patch) {
  const key = KEYS[name];
  const arr = parseArray(await cmd('GET', key));
  let hit = false;
  for (let i = 0; i < arr.length; i++) {
    if (fn(arr[i])) { arr[i] = { ...arr[i], ...patch }; hit = true; break; }
  }
  if (hit) await cmd('SET', key, JSON.stringify(arr));
  return hit;
}
