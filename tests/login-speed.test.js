/*
 * 登录提速单测（Node + vm）：
 * 1) afterAuth 的上传与 hydrate 共用同一份 fetchSnapshot（原本拉两遍 5+N 请求）；
 * 2) background:true 时 login()/register() 认证完成即 resolve，不等待后台同步；
 * 3) 后台同步通过 hook 通知前端状态条（syncing → synced / error）；
 * 4) 默认（非 background）保持原契约：await login() 会等 afterAuth 完成。
 * 运行：node tests/login-speed.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

console.log('\n=== 登录提速单元测试 ===\n');

/* ---- 静态：源码结构断言 ---- */
const apiJS = read('js/api-client.js');
const appJS = read('js/app.js');
ok('afterAuth 只拉一次快照并传给上传与 hydrate',
  /fetchSnapshot\(\).*\.then\(function \(snapshot\)/.test(apiJS) &&
  /uploadLocalSnapshot\(snapshot\)/.test(apiJS) && /hydrate\(snapshot\)/.test(apiJS));
ok('login/register 支持 background 选项',
  /opts && opts\.background/.test(apiJS) && /finishAuth\(me, false,/.test(apiJS));
ok('前端登录走 background 模式', /\{ background: true \}/.test(appJS));
ok('导出同步进度钩子', /setSyncProgressHook/.test(apiJS));

/* ---- 行为测试 ---- */
const calls = [];
const events = [];
function makeCtx() {
  const storage = {};
  function res(body) { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) }); }
  function fetchStub(url, opts) {
    calls.push({ url: url, opts: opts || {} });
    if (String(url).endsWith('/auth/login') || String(url).endsWith('/auth/register')) return res({ access_token: 'tok', refresh_token: 'ref' });
    if (String(url).endsWith('/auth/me')) return res({ id: 'u1', username: 'stu', name: '学生', role: 'user' });
    if (String(url).endsWith('/health')) return res({ status: 'ok' });
    if (String(url).endsWith('/textbooks')) return res([{ id: 'b1', title: '教材' }]);
    if (String(url).includes('/textbooks/b1/tree')) return res({ id: 'b1', title: '教材', units: [] });
    if (String(url).endsWith('/me/imported-books')) {
      return res((opts && opts.method) === 'PUT' ? { ok: true } : { data: { book_ids: [] } });
    }
    if (String(url).endsWith('/learning/progress')) return res({ items: [] });
    if (String(url).endsWith('/errors')) return res({ items: [] });
    if (String(url).includes('/stats/trend')) return res([]);
    if (String(url).endsWith('/exams/reports')) return res([]);
    if (String(url).endsWith('/migration/local')) return res({ ok: true });
    return res({});
  }
  const ctx = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval, fetch: fetchStub,
    localStorage: {
      getItem(k) { return storage[k] === undefined ? null : storage[k]; },
      setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; }
    },
    location: { hostname: 'localhost' },
    document: { addEventListener() {}, getElementById() { return null; } }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  /* Store 桩：记录 hydrate 写入 */
  ctx.Store = {
    currentUser() { return ctx.__user || null; },
    upsertRemoteUser(me) { ctx.__user = me; },
    books() { return []; },
    replaceLibrary() {}, applyRemoteSnapshot() {}, replaceBooks() {},
    installWriteThrough() {}, flattenItems() { return []; }
  };
  vm.runInContext(read('js/api-client.js'), ctx, { filename: 'js/api-client.js' });
  return ctx;
}

(async function () {
  /* 1. 默认模式：await login 等后台同步完成，快照只拉一次 */
  calls.length = 0;
  const a = makeCtx();
  await a.ApiClient.connect('/api/v1');
  await a.ApiClient.login('stu', 'pw');
  const textbookLists = calls.filter(function (c) { return c.url.endsWith('/textbooks') && (!c.opts.method || c.opts.method === 'GET'); });
  ok('默认模式登录后完成同步（契约不变）', !!a.Store.currentUser());
  ok('快照只拉一次（/textbooks 只请求一次）', textbookLists.length === 1, 'textbooks=' + textbookLists.length);
  ok('上传与 hydrate 都执行了',
    calls.some(function (c) { return c.url.endsWith('/migration/local'); }) &&
    calls.some(function (c) { return c.url.endsWith('/learning/progress'); }));

  /* 2. background 模式：认证完成即返回，不等待同步 */
  calls.length = 0;
  const b = makeCtx();
  await b.ApiClient.connect('/api/v1');
  const seen = [];
  b.ApiClient.setSyncProgressHook(function (s) { seen.push(s); events.push(s); });
  const t0 = Date.now();
  const me = await b.ApiClient.login('stu', 'pw', { background: true });
  const elapsed = Date.now() - t0;
  ok('background 登录返回用户信息且极快', !!me && me.id === 'u1' && elapsed < 200, 'elapsed=' + elapsed + 'ms');
  ok('background 登录已保存 token', !!b.ApiClient.config().token);
  ok('background 登录认证请求已完成',
    calls.some(function (c) { return c.url.endsWith('/auth/login'); }) &&
    calls.some(function (c) { return c.url.endsWith('/auth/me'); }));
  /* 后台同步在 resolve 时尚未完成 */
  ok('background 登录不阻塞后续同步请求', seen.indexOf('syncing') >= 0);
  await wait(120);
  ok('后台同步完成并通知 synced', seen.indexOf('synced') >= 0, seen.join(','));

  /* 3. 错误场景：hook 收到 error */
  const c = makeCtx();
  await c.ApiClient.connect('/api/v1');
  const seen2 = [];
  c.ApiClient.setSyncProgressHook(function (s) { seen2.push(s); });
  const origFetch = c.fetch;
  c.fetch = function (url, opts) {
    /* 快照关键接口失败（progress 拉取）：教材恢复仍继续，但状态条应如实报 error */
    if (String(url).endsWith('/learning/progress')) return Promise.reject(new Error('offline'));
    return origFetch(url, opts);
  };
  c.ApiClient.login('stu', 'pw', { background: true }).catch(function () {});
  await wait(120);
  ok('后台同步失败通知 error', seen2.indexOf('error') >= 0, seen2.join(','));

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
