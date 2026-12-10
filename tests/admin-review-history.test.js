/*
 * 投稿审核：保留投稿历史 + 下载投稿教材原文 单测（Node + vm）。
 * 运行：node tests/admin-review-history.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const reviewSrc = read('admin/review-view.js');
const appSrc = read('admin/app.js');
console.log('\n=== 投稿审核历史与下载单测 ===\n');

/* ---------- 1. 源码接线 ---------- */
ok('审核页加载历史接口', /\/user-content\/submissions\/history/.test(reviewSrc));
ok('审核页不再只显示待审', /pending[\s\S]{0,120}history|history[\s\S]{0,120}pending/.test(reviewSrc) || !/submissions\/pending/.test(reviewSrc));
ok('渲染状态标记', /status/.test(reviewSrc) && /(approved|已通过)/.test(reviewSrc));
ok('渲染下载按钮', /data-action="review-download"/.test(reviewSrc));
ok('下载走 payload 接口', /\/user-content\/submissions\/[^'"]+\/payload/.test(reviewSrc));

/* ---------- 2. DOM 交互 ---------- */
const storage = {};
const docHandlers = { click: [], change: [], input: [] };
const downloaded = [];
const HISTORY = [
  { id: 's1', title: '待审教材', owner_id: 'u2', status: 'pending', created_at: '2026-12-04T10:00:00' },
  { id: 's2', title: '已发布教材', owner_id: 'u3', status: 'approved', created_at: '2026-12-03T10:00:00' },
  { id: 's3', title: '被驳回教材', owner_id: 'u4', status: 'rejected', created_at: '2026-12-02T10:00:00' }
];
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url, options) {
  if (url.indexOf('/user-content/submissions/history') >= 0) return res({ ok: true, data: { items: HISTORY } });
  if (/\/user-content\/submissions\/[^/]+\/payload/.test(url)) return res({ ok: true, data: { title: '待审教材', filename: '待审教材.json', payload: { units: [] } } });
  if (/\/user-content\/submissions\/[^/]+\/approve/.test(url)) return res({ ok: true, data: { status: 'approved' } });
  if (/\/user-content\/submissions\/[^/]+\/reject/.test(url)) return res({ ok: true, data: { status: 'rejected' } });
  if (url.endsWith('/auth/login')) return res({ access_token: 'tok', refresh_token: 'ref', role: 'admin' });
  if (url.endsWith('/auth/me')) return res({ id: 'u1', username: 'admin', name: '管理员', role: 'admin' });
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return res([]);
  if (url.endsWith('/users/classes/list') || url.indexOf('/users/audit/logs') >= 0) return res([]);
  if (url.endsWith('/textbooks')) return res([]);
  return res({ ok: true });
}
function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, files: [], style: {},
    addEventListener() {}, focus() {}, setSelectionRange() {}, remove() {},
    appendChild() {}, click() {}, closest() { return this; },
    querySelector(sel) { return sel === '.console-main' ? makeEl('console-main') : null; },
    querySelectorAll() { return []; }
  };
}
function buildContext() {
  const elements = { app: makeEl('app'), toast: makeEl('toast'), 'modal-root': makeEl('modal-root') };
  const context = {
    console, Date, Math, JSON, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout,
    Blob: function (parts, opts) { this.parts = parts; this.opts = opts; },
    fetch: mockFetch,
    localStorage: { getItem(k) { return storage[k] || null; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); },
      createElement() {
        const el = makeEl('a');
        el.click = function () { downloaded.push({ name: el.download }); };
        return el;
      },
      body: { appendChild() {}, removeChild() {} }
    },
    window: null, location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; }, confirm() { return true; }
  };
  context.URL = { createObjectURL(blob) { context.__lastBlob = blob; return 'blob:x'; }, revokeObjectURL() {} };
  context.window = context; context.global = context;
  context.addEventListener = function (type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); };
  vm.createContext(context);
  ['admin/config.js', 'admin/importer.js', 'admin/api-client.js', 'admin/auth.js',
    'admin/user-core.js', 'admin/users-view.js', 'admin/review-view.js', 'admin/dashboard.js', 'admin/app.js'].forEach(function (f) {
    vm.runInContext(read(f), context, { filename: f });
  });
  return { context, elements };
}
function fireClick(action, extra) {
  const el = Object.assign(makeEl('x'), { dataset: Object.assign({ action: action }, extra || {}) });
  el.closest = function () { return el; };
  docHandlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

(async function () {
  const c = buildContext();
  c.context.document.getElementById('lg-user').value = 'admin';
  c.context.document.getElementById('lg-pass').value = '123456';
  fireClick('login');
  await wait(80);

  // 加载历史
  await c.context.ReviewView.reload();
  const html = c.context.ReviewView.renderHTML();
  ok('历史列表显示待审/通过/驳回三种状态', /待审/.test(html) && /已通过|通过/.test(html) && /已驳回|驳回/.test(html), html.slice(0, 200));
  ok('历史条目含下载按钮', /data-action="review-download"/.test(html));

  // 下载投稿原文
  downloaded.length = 0;
  fireClick('review-download', { id: 's1' });
  await wait(30);
  ok('下载投稿原文触发 .json 下载', downloaded.some(function (d) { return /\.json$/.test(d.name || ''); }), JSON.stringify(downloaded));
  ok('下载后给出提示', /下载|导出/.test(c.elements.toast.textContent));

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
