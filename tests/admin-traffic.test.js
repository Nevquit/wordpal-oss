/*
 * admin 流量看板测试：
 * 1) 源码级：tab 接入、view 模块引入、接口路径一致；
 * 2) 算法级：真实 traffic-view.js 的渲染/聚合；
 * 3) 行为级：mock Auth.request，验证拉取 /stats/admin/traffic 并渲染概览与趋势。
 * 运行：node tests/admin-traffic.test.js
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

console.log('\n=== admin 流量看板 ===\n');
const viewSrc = read('admin/traffic-view.js');
const appSrc = read('admin/app.js');
const indexHtml = read('admin/index.html');

ok('admin 引入 traffic-view.js',
  indexHtml.indexOf('traffic-view.js') >= 0);
ok('导航含「流量看板」tab',
  /data-tab="traffic"/.test(appSrc) && /流量看板/.test(appSrc));
ok('renderCurrent 分支渲染 TrafficView',
  /tab === 'traffic'/.test(appSrc) && /TrafficView/.test(appSrc));
ok('tab 切换触发 TrafficView.reload',
  /TrafficView\.reload\(\)/.test(appSrc));
ok('数据源为 /stats/admin/traffic',
  viewSrc.indexOf('/stats/admin/traffic') >= 0);
ok('渲染今日概览四项（访问/访客/登录/新用户）',
  /访问/.test(viewSrc) && /访客/.test(viewSrc) && /登录/.test(viewSrc) && /新用户/.test(viewSrc));
ok('渲染按日趋势',
  /trend/.test(viewSrc) && /日期|label/.test(viewSrc));
ok('traffic-view.js 带版本号',
  /traffic-view\.js\?v=20261209e/.test(indexHtml));
ok('app.js 缓存版本升级，避免旧后台缺少流量看板 tab',
  /app\.js\?v=20261209e/.test(indexHtml));

/* ---------- 行为级 ---------- */
function makeCtx(opts) {
  opts = opts || {};
  const calls = [];
  let rendered = 0;
  const sandbox = {
    console, Date, Math, JSON,
    setTimeout: () => 1,
    AdminAuth: {
      request: url => {
        calls.push(url);
        if (opts.fail) return Promise.reject(new Error('offline'));
        return Promise.resolve({
          today: { views: 12, visitors: 8, logins: 5, registers: 3 },
          total: { views: 100, visitors: 60, logins: 40, registers: 20 },
          trend: [
            { date: '2026-12-08', label: '12/08', views: 4, visitors: 3, logins: 2, registers: 1 },
            { date: '2026-12-09', label: '12/09', views: 12, visitors: 8, logins: 5, registers: 3 }
          ],
          days: 7
        });
      }
    },
    ConsoleApp: { renderCurrent: () => { rendered++; } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(viewSrc, sandbox, { filename: 'admin/traffic-view.js' });
  return { ctx: sandbox, calls, view: sandbox.TrafficView, rendered: () => rendered };
}

(async function () {
  const a = makeCtx();
  ok('暴露 TrafficView 接口',
    !!a.view && typeof a.view.reload === 'function' && typeof a.view.renderHTML === 'function');

  await a.view.reload();
  ok('reload 请求 /stats/admin/traffic',
    a.calls.some(u => String(u).indexOf('/stats/admin/traffic') === 0), a.calls.join(','));
  const html = a.view.renderHTML();
  ok('渲染今日访问数 12', /12/.test(html));
  ok('渲染独立访客 8', /8/.test(html));
  ok('渲染新用户 3', /3/.test(html));
  ok('渲染趋势日期 12/09', /12\/09/.test(html));

  a.view.setDays(30);
  await Promise.resolve();
  ok('切换天数后重新拉取', a.calls.some(u => String(u).indexOf('days=30') >= 0));

  const b = makeCtx({ fail: true });
  await b.view.reload();
  ok('加载失败不抛异常', !!b.view.renderHTML(), b.view.state && b.view.state.error);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
