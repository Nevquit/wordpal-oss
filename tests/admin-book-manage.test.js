/*
 * 管理端教材管理：删除教材 + 授权全体（全员可见时禁用单学员授权）单测。
 * 运行：node tests/admin-book-manage.test.js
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

const appSrc = fs.readFileSync(path.join(ROOT, 'admin/app.js'), 'utf8');
const dashSrc = fs.readFileSync(path.join(ROOT, 'admin/dashboard.js'), 'utf8');

console.log('\n=== 管理端教材管理单测 ===\n');

/* ---------- 1. 看板按钮接线 ---------- */
ok('看板渲染删除教材按钮', /btnHTML\('删除教材',\s*'book-delete'/.test(dashSrc));
ok('看板渲染授权全体按钮', /btnHTML\('授权全体',\s*'book-public'/.test(dashSrc));
ok('全员可见时授权学员按钮禁用',
  /isPublic[\s\S]{0,300}disabled/.test(dashSrc));
ok('看板来源仍显示', /来源：/.test(dashSrc));

/* ---------- 2. app.js 点击分支 ---------- */
ok('存在删除教材分支', /case 'book-delete'/.test(appSrc));
ok('删除走 DELETE /textbooks/{id}', /method:\s*'DELETE'[\s\S]{0,120}\/textbooks\//.test(appSrc) ||
  /\/textbooks\/[^']*['"][\s\S]{0,120}method:\s*'DELETE'/.test(appSrc));
ok('删除前有确认提示', /删除后不可恢复|确认删除|确定删除/.test(appSrc));
ok('存在授权全体分支', /case 'book-public'/.test(appSrc));
ok('授权全体 PATCH visible_users=["*"]', /book-public[\s\S]{0,500}visible_users:\s*\['\*'\]/.test(appSrc));
ok('授权全体后刷新看板', /book-public[\s\S]{0,600}loadDashboard\(\)/.test(appSrc));

/* ---------- 3. DOM 交互：删除与授权全体 ---------- */
const storage = {};
const docHandlers = { click: [], change: [], input: [] };
let deleteCalls = 0, patchCalls = [];
const BOOKS = [
  { id: 'b1', title: '授权教材', subtitle: '', visible_users: ['u2'], owner_label: '官方', visible_user_names: { u2: '张三' } },
  { id: 'b2', title: '全员教材', subtitle: '', visible_users: ['*'], owner_label: 'alice', visible_user_names: { '*': '所有人' } }
];
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url, options) {
  const method = (options && options.method) || 'GET';
  if (url.endsWith('/auth/login')) return res({ access_token: 'tok', refresh_token: 'ref', role: 'admin' });
  if (url.endsWith('/auth/me')) return res({ id: 'u1', username: 'admin', name: '管理员', role: 'admin' });
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return res([
    { id: 'u1', username: 'admin', name: '管理员', role: 'admin', status: 'active' },
    { id: 'u2', username: 'demo', name: '张三', role: 'user', status: 'active' }
  ]);
  if (url.endsWith('/users/classes/list') || url.indexOf('/users/audit/logs') >= 0) return res([]);
  if (url.endsWith('/textbooks')) {
    if (method === 'PATCH') { patchCalls.push(JSON.parse(options.body)); return res({ ok: true }); }
    if (method === 'DELETE') { deleteCalls++; return res({ ok: true }); }
    return res(BOOKS);
  }
  if (url.indexOf('/textbooks/') >= 0 && method === 'DELETE') { deleteCalls++; return res({ ok: true }); }
  if (url.indexOf('/textbooks/') >= 0 && method === 'PATCH') { patchCalls.push(JSON.parse(options.body)); return res({ ok: true }); }
  if (/\/textbooks\/[^/]+\/tree$/.test(url)) return res({ id: 'x', title: 'x', units: [] });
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
    setTimeout, clearTimeout, Blob: function () {},
    fetch: mockFetch,
    localStorage: { getItem(k) { return storage[k] || null; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); },
      createElement() { return makeEl('a'); },
      body: { appendChild() {}, removeChild() {} }
    },
    window: null, location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; }, confirm() { return true; }
  };
  context.URL = { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} };
  context.window = context; context.global = context;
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
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

(async function () {
  const c = buildContext();
  c.context.document.getElementById('lg-user').value = 'admin';
  c.context.document.getElementById('lg-pass').value = '123456';
  fireClick('login');
  await wait(80);

  // 授权全体：PATCH visible_users=['*']
  fireClick('book-public', { book: 'b1' });
  await wait(30);
  ok('点击授权全体发送 PATCH', patchCalls.some(function (p) { return p.visible_users && p.visible_users.indexOf('*') >= 0; }), JSON.stringify(patchCalls));

  // 删除教材：确认后 DELETE
  fireClick('book-delete', { book: 'b1' });
  await wait(30);
  ok('点击删除发送 DELETE', deleteCalls >= 1, 'deleteCalls=' + deleteCalls);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) {
  console.error(e);
  process.exit(1);
});
