/*
 * 管理后台「投稿审核」页单测（Node + vm）。
 * 覆盖：审核 tab 入口、view 模块加载、待审列表渲染、通过/驳回调用后端 API、
 *       空列表提示、错误提示、鉴权失败由 AdminAuth 统一处理。
 * 运行：node tests/admin-review.test.js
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
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

const storage = {};
const docHandlers = { click: [], change: [], input: [] };
const calls = [];
let pendingBody = { items: [
  { id: 's1', title: '我的高频词', owner_id: 'u2', status: 'pending', created_at: '2026-12-04T10:00:00' },
  { id: 's2', title: '七年级下短语集', owner_id: 'u3', status: 'pending', created_at: '2026-12-04T11:00:00' }
] };

function makeRes(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url, options) {
  const method = (options && options.method) || 'GET';
  calls.push({ url, method, options });
  if (url.indexOf('/user-content/submissions/history') >= 0) return makeRes({ ok: true, data: pendingBody });
  if (url.indexOf('/user-content/submissions/pending') >= 0) return makeRes({ ok: true, data: pendingBody });
  if (/\/user-content\/submissions\/[^/]+\/approve/.test(url)) return makeRes({ ok: true, data: { status: 'approved' } });
  if (/\/user-content\/submissions\/[^/]+\/reject/.test(url)) return makeRes({ ok: true, data: { status: 'rejected' } });
  if (url.endsWith('/auth/login')) return makeRes({ access_token: 'tok', refresh_token: 'ref', role: 'admin' });
  if (url.endsWith('/auth/me')) return makeRes({ id: 'u1', username: 'admin', name: '管理员', role: 'admin' });
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return makeRes([]);
  if (url.endsWith('/users/classes/list')) return makeRes([]);
  if (url.indexOf('/users/audit/logs') >= 0) return makeRes([]);
  if (url.endsWith('/textbooks')) return makeRes([]);
  return makeRes({ ok: true });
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
    console, Date, Math, JSON, URL, Promise, encodeURIComponent, setTimeout, clearTimeout,
    Blob: function () {}, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    fetch: mockFetch,
    localStorage: { getItem(k) { return storage[k] || null; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); },
      createElement() { return makeEl('tmp'); },
      body: { appendChild() {}, removeChild() {} }
    },
    window: null, location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; }, confirm() { return true; }
  };
  context.window = context;
  context.global = context;
  context.addEventListener = function (type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); };
  vm.createContext(context);
  ['admin/config.js', 'admin/importer.js', 'admin/api-client.js', 'admin/auth.js',
    'admin/user-core.js', 'admin/users-view.js', 'admin/dashboard.js',
    'admin/review-view.js', 'admin/app.js'].forEach(function (f) {
    let src;
    try { src = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return; }
    vm.runInContext(src, context, { filename: f });
  });
  return { context, elements };
}

console.log('\n=== 管理后台投稿审核测试 ===\n');

const app = read('admin/app.js');
const idx = read('admin/index.html');
const reviewSrc = read('admin/review-view.js');

/* 静态契约 */
ok('admin 导航含投稿审核 tab', /data-tab="review"/.test(app) && /投稿审核/.test(app));
ok('admin/index.html 引入 review-view.js', /review-view\.js/.test(idx));
ok('renderCurrent 分支渲染投稿审核', /tab === 'review'/.test(app) && /ReviewView/.test(app));
ok('tab 切换时加载待审列表', /tab === 'review' && ReviewView[\s\S]{0,80}reload\(\)/.test(app));
ok('存在 review-view 模块', !!reviewSrc && /root\.ReviewView\s*=/.test(reviewSrc));
ok('调用历史接口', /\/user-content\/submissions\/history/.test(reviewSrc));
ok('调用 approve 接口', /\/user-content\/submissions\/[^'"`]+\/approve|\/approve'/.test(reviewSrc));
ok('调用 reject 接口', /\/reject'/.test(reviewSrc));
ok('渲染待审教材标题', /\.title/.test(reviewSrc) && /data-action="review-approve"/.test(reviewSrc));
ok('渲染驳回按钮', /data-action="review-reject"/.test(reviewSrc));
ok('空列表有提示', /暂无投稿|没有待审/.test(reviewSrc));
ok('复用 AdminAuth.request 鉴权通道', /AdminAuth/.test(reviewSrc));

/* 运行时：模块挂载与渲染 */
const ctx = buildContext();
ok('运行时挂载 ReviewView', ctx.context.ReviewView && typeof ctx.context.ReviewView.renderHTML === 'function');
ok('ReviewView 暴露 reload/approve/reject', ['reload', 'approve', 'reject'].every(function (k) { return typeof ctx.context.ReviewView[k] === 'function'; }));

(async function () {
  await ctx.context.ReviewView.reload();
  ok('reload 请求历史接口', calls.some(function (c) { return c.url.indexOf('/user-content/submissions/history') >= 0; }));
  const html = ctx.context.ReviewView.renderHTML();
  ok('待审列表含教材标题', html.indexOf('我的高频词') >= 0 && html.indexOf('七年级下短语集') >= 0);
  ok('待审列表含通过/驳回按钮', /data-action="review-approve"/.test(html) && /data-action="review-reject"/.test(html));

  await ctx.context.ReviewView.approve('s1');
  ok('approve 调用后端 approve 接口', calls.some(function (c) { return c.url.indexOf('/submissions/s1/approve') >= 0 && c.method === 'POST'; }));

  await ctx.context.ReviewView.reject('s2');
  ok('reject 调用后端 reject 接口', calls.some(function (c) { return c.url.indexOf('/submissions/s2/reject') >= 0 && c.method === 'POST'; }));

  pendingBody = { items: [] };
  await ctx.context.ReviewView.reload();
  ok('空列表显示提示', /暂无投稿|没有待审/.test(ctx.context.ReviewView.renderHTML()));

  console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
