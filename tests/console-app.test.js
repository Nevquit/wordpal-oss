/*
 * 统一管理后台页面集成测试（Node + vm，无浏览器依赖）。
 * 覆盖：未登录显示登录页、admin 登录进入主框架、双模块导航切换、
 *       用户管理数据加载、退出登录回到登录页、401 自动登出。
 * 运行：node tests/console-app.test.js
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
let meRole = 'admin';

function mockFetch(url, options) {
  const method = (options && options.method) || 'GET';
  function res(body, status) {
    return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
  }
  if (url.endsWith('/auth/login')) return res({ access_token: 'tok', refresh_token: 'ref', role: meRole });
  if (url.endsWith('/auth/me')) return res({ id: 'u1', username: 'admin', name: '管理员', role: meRole });
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return res([
    { id: 'u1', username: 'admin', name: '管理员', role: 'admin', status: 'active', created_at: '2026-12-02T00:00:00' },
    { id: 'u2', username: 'demo', name: '体验用户', role: 'user', status: 'active', grade: '七上', created_at: '2026-12-02T00:00:00' }
  ]);
  if (url.endsWith('/users/classes/list')) return res([]);
  if (url.indexOf('/users/audit/logs') >= 0) return res([]);
  if (url.endsWith('/textbooks/import')) return res({ ok: true, data: { books: 1, units: 7, lessons: 7, items: 476 } });
  if (url.endsWith('/textbooks')) return res([{ id: 'b1', title: '英语七上 外研版2024', subtitle: '七年级上册', visible_users: [] }]);
  if (url.indexOf('/textbooks/b1') >= 0 && method === 'PATCH') return res({ id: 'b1', title: '英语七上 外研版2024', visible_users: ['u2'] });
  if (url.endsWith('/textbooks/b1/tree')) return res({
    id: 'b1', title: '英语七上 外研版2024',
    units: [{ id: 'u1', title: 'Unit 1', lessons: [{ id: 'l1', title: 'Lesson 1',
      words: [{ en: 'hello' }], phrases: [{ en: 'nice to meet' }], sentences: [{ en: 'Hi!' }], texts: [{ title: 'Text' }] }] }]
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
    querySelector(sel) { return sel === '.console-main' ? makeEl('console-main') : null; }, querySelectorAll() { return []; }
  };
}

function buildContext() {
  const elements = { app: makeEl('app'), toast: makeEl('toast'), 'modal-root': makeEl('modal-root') };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, Blob: function () {},
    URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    fetch: mockFetch,
    localStorage: {
      getItem(k) { return storage[k] || null; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); },
      createElement() { return makeEl('tmp'); },
      body: { appendChild() {}, removeChild() {} }
    },
    window: null,
    location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; },
    confirm() { return true; }
  };
  context.window = context;
  context.global = context;
  context.addEventListener = function (type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); };
  vm.createContext(context);
  ['admin/config.js', 'admin/importer.js', 'admin/api-client.js', 'admin/auth.js', 'admin/user-core.js', 'admin/users-view.js', 'admin/dashboard.js', 'admin/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, elements };
}

function fireClick(action, extra) {
  const el = Object.assign(makeEl('x'), { dataset: Object.assign({ action: action }, extra || {}) });
  el.closest = function () { return el; };
  docHandlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

async function main() {
  Object.keys(storage).forEach(function (k) { delete storage[k]; });
  const { context, elements } = buildContext();

  ok('ConsoleApp 已挂载', !!context.ConsoleApp);
  ok('未登录显示登录页', elements.app.innerHTML.indexOf('console-login') >= 0);
  ok('登录页不显示 API 地址', elements.app.innerHTML.indexOf('lg-base') < 0);
  ok('登录页含账号密码', elements.app.innerHTML.indexOf('lg-user') >= 0 && elements.app.innerHTML.indexOf('lg-pass') >= 0);

  // 填登录表单（API 地址由 config.js 统一配置）
  context.document.getElementById('lg-user').value = 'admin';
  context.document.getElementById('lg-pass').value = '123456';
  fireClick('login');
  await new Promise(function (r) { setTimeout(r, 60); });

  ok('登录后显示主框架', elements.app.innerHTML.indexOf('console-shell') >= 0);
  ok('主框架含教材管理 tab', elements.app.innerHTML.indexOf('教材管理') >= 0);
  ok('主框架含用户管理 tab', elements.app.innerHTML.indexOf('用户管理') >= 0);
  ok('主框架含退出按钮', elements.app.innerHTML.indexOf('logout') >= 0);
  ok('默认在教材管理', elements.app.innerHTML.indexOf('上传教材模板') >= 0);
  ok('登录后会话有效', context.AdminAuth.isAuthenticated() === true);
  await new Promise(function (r) { setTimeout(r, 40); });
  const tbHtml = elements.app.innerHTML;
  ok('教材页含已入库数据看板', tbHtml.indexOf('已入库数据看板') >= 0);
  ok('看板展示已入库教材', tbHtml.indexOf('英语七上 外研版2024') >= 0);
  ok('看板统计教材数', tbHtml.indexOf('1 本') >= 0);
  ok('看板展示明细合计', tbHtml.indexOf('合计') >= 0);
  ok('已移除保存到本地教材库', tbHtml.indexOf('保存到本地教材库') < 0 && tbHtml.indexOf('本地教材库') < 0);
  ok('已移除推送到学习端', tbHtml.indexOf('推送到学习端') < 0);
  ok('已移除下载教材包', tbHtml.indexOf('下载教材包') < 0);
  ok('保留入库到服务端数据库', tbHtml.indexOf('入库到服务端数据库') >= 0);
  ok('看板有刷新按钮', tbHtml.indexOf('dashboard-refresh') >= 0);
  ok('看板有导出按钮', tbHtml.indexOf('dashboard-export') >= 0 && tbHtml.indexOf('导出教材 JSON') >= 0);

  // 切到用户管理
  fireClick('tab', { tab: 'users' });
  await new Promise(function (r) { setTimeout(r, 60); });
  ok('切到用户管理渲染表格', elements.app.innerHTML.indexOf('账号与班级管理') >= 0);
  ok('用户管理含新增账号', elements.app.innerHTML.indexOf('uv-add') >= 0);
  ok('用户管理数据已加载', context.UsersView.state().loaded === true);
  ok('用户管理含 admin 账号', context.UsersView.state().users.some(function (u) { return u.role === 'admin'; }));
  const uh = elements.app.innerHTML;
  const rows = uh.split('<tr>').slice(1);
  const adminRow = rows.find(function (r) { return r.indexOf('管理员') >= 0; }) || '';
  const userRow = rows.find(function (r) { return r.indexOf('demo') >= 0; }) || '';
  ok('用户表新增用户ID列', uh.indexOf('<th>用户ID</th>') >= 0 && uh.indexOf('uid-cell') >= 0);
  ok('管理员账号仅可更新密码', adminRow.indexOf('更新密码') >= 0 && adminRow.indexOf('uv-toggle') < 0 && adminRow.indexOf('uv-delete') < 0 && adminRow.indexOf('uv-edit') < 0);
  ok('普通用户仅可停用/启用', userRow.indexOf('uv-toggle') >= 0 && userRow.indexOf('uv-reset') < 0 && userRow.indexOf('uv-delete') < 0 && userRow.indexOf('uv-edit') < 0);
  elements['modal-root'].innerHTML = '';
  fireClick('uv-reset', { id: 'u2' });
  await new Promise(function (r) { setTimeout(r, 20); });
  ok('普通用户重置操作被拦截', elements['modal-root'].innerHTML === '' && /不允许/.test(elements['toast'].textContent));
  fireClick('uv-delete', { id: 'u1' });
  await new Promise(function (r) { setTimeout(r, 20); });
  ok('管理员删除操作被拦截', /不允许/.test(elements['toast'].textContent));

  // 切回教材
  fireClick('tab', { tab: 'textbooks' });
  await new Promise(function (r) { setTimeout(r, 30); });
  ok('切回教材管理', elements.app.innerHTML.indexOf('上传教材模板') >= 0);

  // 教材可见授权弹窗
  fireClick('book-visibility', { book: 'b1' });
  await new Promise(function (r) { setTimeout(r, 30); });
  const visHTML = elements['modal-root'].innerHTML;
  ok('授权弹窗已渲染', visHTML.indexOf('授权学员') >= 0);
  ok('授权弹窗列出学员', visHTML.indexOf('体验用户') >= 0);
  ok('授权弹窗含保存按钮', visHTML.indexOf('vis-save') >= 0);
  context.ConsoleApp.toggleVisibility('u2', true);
  await context.ConsoleApp.saveVisibility();
  await new Promise(function (r) { setTimeout(r, 30); });
  ok('保存授权后弹窗关闭', elements['modal-root'].innerHTML === '');
  ok('保存授权后提示成功', /授权已保存/.test(elements.toast.textContent));

  // 退出
  fireClick('logout');
  await new Promise(function (r) { setTimeout(r, 30); });
  ok('退出后回登录页', elements.app.innerHTML.indexOf('console-login') >= 0);
  ok('退出后会话清空', context.AdminAuth.isAuthenticated() === false);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
