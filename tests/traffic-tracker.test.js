/*
 * 流量埋点前端测试：
 * 1) 源码级：index.html 接线、版本号统一；
 * 2) 算法级：匿名访客 ID 生成/持久化、按天去重；
 * 3) 行为级：mock localStorage + fetch，验证上报一次、失败静默、不阻塞页面。
 * 运行：node tests/traffic-tracker.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 流量埋点（前端） ===\n');
const trackerSrc = read('js/tracker.js');
const indexHtml = read('index.html');

ok('index.html 在 app.js 之前引入 tracker.js',
  indexHtml.indexOf('js/tracker.js') > 0 &&
  indexHtml.indexOf('js/tracker.js') < indexHtml.indexOf('js/app.js'));
ok('tracker.js 带统一版本号 20261209e',
  indexHtml.indexOf('js/tracker.js?v=20261209e') >= 0);
ok('源码含 /track 上报路径与 page_view 事件',
  /\/track/.test(trackerSrc) && /page_view/.test(trackerSrc));
ok('匿名访客 ID 存 localStorage',
  /wordpal_visitor_id/.test(trackerSrc));
ok('按天去重（同一天只上报一次）',
  /wordpal_track_day/.test(trackerSrc));

/* ---------- 行为级 ---------- */
function makeCtx(opts) {
  opts = opts || {};
  const store = {};
  const calls = [];
  const sandbox = {
    console,
    Date,
    Math: Object.assign({}, Math, { random: () => opts.random || 0.123456789 }),
    JSON,
    encodeURIComponent,
    setTimeout: fn => { fn(); return 1; },
    fetch: (url, options) => {
      calls.push({ url, options });
      return opts.fetchFail ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: true });
    },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    location: { hostname: 'wordpal.cloud', pathname: '/' },
    navigator: { sendBeacon: null }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(trackerSrc, sandbox, { filename: 'js/tracker.js' });
  return { ctx: sandbox, store, calls, api: sandbox.WordPalTracker };
}

(async function () {
  const a = makeCtx();
  ok('暴露 WordPalTracker 接口', !!a.api && typeof a.api.trackPageView === 'function');

  await a.api.trackPageView();
  ok('上报一次 page_view', a.calls.length === 1, JSON.stringify(a.calls));
  ok('请求地址为 /api/v1/track', /\/api\/v1\/track$/.test(a.calls[0] && a.calls[0].url), a.calls[0] && a.calls[0].url);
  const body = JSON.parse(a.calls[0].options.body);
  ok('事件类型为 page_view', body.event === 'page_view');
  ok('带匿名访客 ID', !!body.visitor_id && body.visitor_id.length > 4);
  ok('记录当天日期', !!a.store.wordpal_track_day);

  const visitorId = a.store.wordpal_visitor_id;
  await a.api.trackPageView();
  ok('同一天重复调用不再上报', a.calls.length === 1);
  ok('访客 ID 保持不变', a.store.wordpal_visitor_id === visitorId);

  // 模拟第二天
  a.store.wordpal_track_day = '2000-01-01';
  await a.api.trackPageView();
  ok('换天后重新上报', a.calls.length === 2);
  ok('换天后访客 ID 仍稳定', a.store.wordpal_visitor_id === visitorId);

  // 失败静默
  const b = makeCtx({ fetchFail: true });
  let threw = false;
  try { await b.api.trackPageView(); } catch (e) { threw = true; }
  ok('网络失败时静默（不抛异常）', !threw);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
