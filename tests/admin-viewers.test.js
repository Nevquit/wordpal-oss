/*
 * 管理端看板·可见学员明细交互单测（Node + vm）。
 * 覆盖：来源/人数展示、点击人数展开学员姓名明细、导出 CSV 触发下载、关闭弹窗。
 * 运行：node tests/admin-viewers.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const storage = {};
const docHandlers = { click: [], change: [], input: [] };
const downloaded = [];
const BOOKS = [
  { id: 'b1', title: '官方英语', subtitle: '', visible_users: ['u2', 'u3'],
    owner_label: '官方', visible_user_names: { u2: '体验用户', u3: '张三' } },
  { id: 'b2', title: '用户投稿', subtitle: '', visible_users: ['*'],
    owner_label: 'alice', visible_user_names: { '*': '所有人' } }
];
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url, options) {
  const method = (options && options.method) || 'GET';
  if (url.endsWith('/auth/login')) return res({ access_token: 'tok', refresh_token: 'ref', role: 'admin' });
  if (url.endsWith('/auth/me')) return res({ id: 'u1', username: 'admin', name: '管理员', role: 'admin' });
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return res([
    { id: 'u1', username: 'admin', name: '管理员', role: 'admin', status: 'active', created_at: '2026-12-02T00:00:00' },
    { id: 'u2', username: 'demo', name: '体验用户', role: 'user', status: 'active', created_at: '2026-12-02T00:00:00' }
  ]);
  if (url.endsWith('/users/classes/list')) return res([]);
  if (url.indexOf('/users/audit/logs') >= 0) return res([]);
  if (url.endsWith('/textbooks')) return res(BOOKS);
  if (url.endsWith('/textbooks/b1/tree') || url.endsWith('/textbooks/b2/tree')) return res({
    id: 'x', title: 'x', units: []
  });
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
    localStorage: {
      getItem(k) { return storage[k] || null; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); },
      createElement() {
        const el = makeEl('a');
        el.click = function () { downloaded.push({ name: el.download, content: el._content }); };
        return el;
      },
      body: { appendChild(el) { if (el.tag === 'a') downloaded.push({ name: el.download }); }, removeChild() {} }
    },
    window: null,
    location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; },
    confirm() { return true; }
  };
  // 捕获 download() 里 blob 内容：改写 URL.createObjectURL 记录
  context.URL = {
    createObjectURL(blob) { context.__lastBlob = blob; return 'blob:x'; },
    revokeObjectURL() {}
  };
  context.window = context;
  context.global = context;
  context.addEventListener = function (type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); };
  vm.createContext(context);
  ['admin/config.js', 'admin/importer.js', 'admin/api-client.js', 'admin/auth.js',
    'admin/user-core.js', 'admin/users-view.js', 'admin/dashboard.js', 'admin/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, elements };
}
function fireClick(action, extra) {
  const el = Object.assign(makeEl('x'), { dataset: Object.assign({ action: action }, extra || {}) });
  el.closest = function () { return el; };
  docHandlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

(async function () {
  Object.keys(storage).forEach(function (k) { delete storage[k]; });
  const { context, elements } = buildContext();

  // 登录
  context.document.getElementById('lg-user').value = 'admin';
  context.document.getElementById('lg-pass').value = '123456';
  fireClick('login');
  await new Promise(function (r) { setTimeout(r, 80); });

  const tb = elements.app.innerHTML;
  ok('看板显示教材来源-官方', tb.indexOf('来源：官方') >= 0);
  ok('看板显示教材来源-用户', tb.indexOf('来源：alice') >= 0);
  ok('看板默认只显示可见人数', tb.indexOf('可见 2 人') >= 0 && tb.indexOf('体验用户') < 0);
  ok('全员教材显示所有人可见', tb.indexOf('所有人可见') >= 0);
  ok('可见人数有点击入口', /data-action="book-viewers" data-book="b1"/.test(tb));

  // 点击可见人数 → 展开学员明细
  elements['modal-root'].innerHTML = '';
  fireClick('book-viewers', { book: 'b1' });
  await new Promise(function (r) { setTimeout(r, 20); });
  const vh = elements['modal-root'].innerHTML;
  ok('点击后展开学员明细弹窗', vh.indexOf('可见学员') >= 0);
  ok('明细显示真实姓名', vh.indexOf('体验用户') >= 0 && vh.indexOf('张三') >= 0);
  ok('明细不显示用户ID', vh.indexOf('u2') < 0);
  ok('弹窗含导出 CSV 按钮', vh.indexOf('viewers-csv') >= 0);

  // 导出 CSV
  downloaded.length = 0;
  fireClick('viewers-csv');
  await new Promise(function (r) { setTimeout(r, 20); });
  ok('导出触发下载', downloaded.length >= 1 && /\.csv$/.test(downloaded[downloaded.length - 1].name || ''));
  ok('导出提示成功', /CSV/.test(elements.toast.textContent));

  // 关闭
  fireClick('viewers-close');
  await new Promise(function (r) { setTimeout(r, 20); });
  ok('关闭后弹窗清空', elements['modal-root'].innerHTML === '');

  // 全员可见教材的明细
  context.ConsoleApp.openViewers('b2');
  ok('全员教材明细显示所有人', elements['modal-root'].innerHTML.indexOf('所有人') >= 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
