/*
 * admin 站外资源管理测试：
 * 1) 源码级：tab 接入、view 模块引入、接口路径；
 * 2) 行为级：mock Auth.request，验证列表渲染、添加、删除。
 * 运行：node tests/admin-market.test.js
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

console.log('\n=== admin 站外资源管理 ===\n');
const viewSrc = read('admin/market-view.js');
const appSrc = read('admin/app.js');
const indexHtml = read('admin/index.html');

ok('admin 引入 market-view.js', indexHtml.indexOf('market-view.js') >= 0);
ok('导航含「站外资源」tab',
  /data-tab="market"/.test(appSrc) && /站外资源/.test(appSrc));
ok('renderCurrent 分支渲染 MarketView',
  /tab === 'market'/.test(appSrc) && /MarketView/.test(appSrc));
ok('tab 切换触发 MarketView.reload',
  /MarketView\.reload\(\)/.test(appSrc));
ok('数据源为 /api/v1/market',
  viewSrc.indexOf("'/market'") >= 0 && /\/api\/v1\/market/.test(viewSrc));
ok('market-view.js 带版本号 20261209e',
  /market-view\.js\?v=20261209e/.test(indexHtml));
ok('表单字段含学科/标题/网址/描述',
  /subject/.test(viewSrc) && /title/.test(viewSrc) && /url/.test(viewSrc) && /description/.test(viewSrc));

/* ---------- 行为级 ---------- */
function makeCtx(opts) {
  opts = opts || {};
  const calls = [];
  const sandbox = {
    console, Date, Math, JSON, encodeURIComponent, URL,
    setTimeout: fn => { fn(); return 1; },
    AdminAuth: {
      request: (url, options) => {
        calls.push({ url, options });
        const method = (options && options.method) || 'GET';
        if (opts.fail) return Promise.reject(new Error('offline'));
        if (method === 'GET') return Promise.resolve({
          ok: true, data: { groups: [
            { subject: '英语', items: [{ id: '1', title: '新概念', url: 'https://nce.ichochy.com/', description: '课文' }] }
          ], total: 1 }
        });
        return Promise.resolve({ ok: true, data: { id: 'new-id' } });
      }
    },
    ConsoleApp: { renderCurrent: () => {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(viewSrc, sandbox, { filename: 'admin/market-view.js' });
  return { ctx: sandbox, calls, view: sandbox.MarketView };
}

(async function () {
  const a = makeCtx();
  ok('暴露 MarketView 接口',
    !!a.view && typeof a.view.reload === 'function' && typeof a.view.renderHTML === 'function');

  await a.view.reload();
  ok('reload 请求 /api/v1/market',
    a.calls.some(c => c.url === '/market' || /\/api\/v1\/market/.test(c.url)), a.calls.map(c => c.url).join(','));
  const html = a.view.renderHTML();
  ok('渲染分组名 英语', /英语/.test(html));
  ok('渲染卡片标题 新概念', /新概念/.test(html));
  ok('渲染删除按钮', /market-delete/.test(html));
  ok('渲染添加表单', /market-add/.test(html) && /input/.test(html));

  await a.view.addLink({ subject: '历史', title: '地图', url: 'https://example.com', description: 'd' });
  ok('添加走 POST /market',
    a.calls.some(c => c.options && c.options.method === 'POST' && (c.url === '/market' || /\/api\/v1\/market$/.test(c.url))));

  await a.view.deleteLink('1');
  ok('删除走 DELETE /market/{id}',
    a.calls.some(c => c.options && c.options.method === 'DELETE' && /\/1$/.test(c.url)));

  const b = makeCtx({ fail: true });
  await b.view.reload();
  ok('加载失败不抛异常', !!b.view.renderHTML(), b.view.state && b.view.state.error);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
