// 把 store.js + api.js 打包成浏览器可直接加载的经典脚本 api-bundle.js
// 用法：node build-bundle.mjs
import { readFile, writeFile } from 'node:fs/promises';

const dir = new URL('./', import.meta.url);

function strip(src) {
  return src
    .split('\n')
    .filter(line => !/^\s*import\s/.test(line))
    .map(line => line.replace(/^export\s+(async\s+function|function|const|let|class)\b/, '$1'))
    .filter(line => !/^\s*export\s*\{[^}]*\}\s*;?\s*$/.test(line))
    .join('\n');
}

const store = strip(await readFile(new URL('store.js', dir), 'utf8'));
const api = strip(await readFile(new URL('api.js', dir), 'utf8'));

const bundle = `/* 自动生成：node build-bundle.mjs */\n(function(){\n${store}\n${api}\nwindow.__handleApi = handleApi;\n})();\n`;
await writeFile(new URL('api-bundle.js', dir), bundle, 'utf8');
console.log('api-bundle.js written:', bundle.length, 'bytes');
