/*
 * 站外学习市场页面测试：
 * 1) 源码级：导航入口（访客可见）、独立页接线、nginx/admin 挂载；
 * 2) 算法级：分组渲染、风险确认弹窗、外链安全校验；
 * 3) 行为级：mock fetch，验证渲染卡片与点击确认后才打开新标签。
 * 运行：node tests/market-page.test.js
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

console.log('\n=== 站外学习市场页面 ===\n');
const appSrc = read('js/app.js');
const pageSrc = read('market/index.html');
const indexHtml = read('index.html');
const compose = read('docker-compose.yml');
const nginxLoc = read('nginx-locations.conf');

ok('主导航含「站外市场」入口（真实 path）',
  /key: 'market'[\s\S]{0,120}hash: '\/market\/'/.test(appSrc));
ok('市场不在访客锁定名单（所有人可见）',
  !/GUEST_LOCKED[^\]]*'market'/.test(appSrc));
ok('market 目录挂载到 nginx',
  /\.\/market:\/srv\/wordpal\/market/.test(compose));
ok('nginx 有 /market/ 独立静态路由（不回落主站 SPA）',
  /location\s+\^~\s+\/market\//.test(nginxLoc) && /alias\s+\/srv\/wordpal\/market\//.test(nginxLoc));
ok('市场页从 /market 接口拉数据（API_BASE + /market）',
  /API_BASE\s*\+\s*'\/market'/.test(pageSrc));
ok('风险提示含第三方网站与责任声明',
  /第三方/.test(pageSrc) && /风险/.test(pageSrc));
ok('确认后才用新标签打开',
  /target=["']_blank["']|window\.open/.test(pageSrc));
ok('市场页带统一版本号 20261209e',
  /20261209e/.test(pageSrc) && /20261209e/.test(indexHtml));

/* ---------- 行为级：在 vm 里加载页面内联脚本 ---------- */
function makeCtx(opts) {
  opts = opts || {};
  const calls = [];
  const opened = [];
  const handlers = [];
  const elements = {};
  function makeEl(id) {
    return {
      id,
      innerHTML: '',
      style: {},
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(type, fn) { (this._h = this._h || {})[type] = fn; },
      querySelectorAll(sel) { return elements[sel] || []; },
      querySelector(sel) { return (elements[sel] || [])[0] || null; },
      setAttribute() {},
      focus() {}
    };
  }
  const doc = {
    getElementById(id) { if (!elements[id]) elements[id] = makeEl(id); return elements[id]; },
    querySelector(sel) { if (!elements[sel]) elements[sel] = [makeEl(sel)]; return elements[sel][0]; },
    querySelectorAll(sel) { if (!elements[sel]) elements[sel] = []; return elements[sel]; },
    createElement(tag) { const e = makeEl(tag); e.tagName = tag; return e; },
    body: makeEl('body'),
    addEventListener(type, fn) { handlers.push({ type, fn }); }
  };
  const sandbox = {
    console, Date, Math, JSON, encodeURIComponent, URL,
    setTimeout: fn => { fn(); return 1; },
    clearTimeout: () => {},
    fetch: (url, options) => {
      calls.push({ url, options });
      return opts.fail
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({ ok: true, json: () => Promise.resolve(opts.data || {
            ok: true, data: { groups: [
              { subject: '英语', items: [{ id: '1', title: '新概念', url: 'https://nce.ichochy.com/', description: '课文' }] },
              { subject: '历史', items: [{ id: '2', title: '疆域地图', url: 'https://deanchen.me/map', description: '地图' }] }
            ] }
          }) });
    },
    document: doc,
    location: { hostname: 'wordpal.cloud', href: 'https://wordpal.cloud/market/', origin: 'https://wordpal.cloud' },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    window: {
      open: (url, target) => { opened.push({ url, target }); return {}; },
      location: { hostname: 'wordpal.cloud', href: 'https://wordpal.cloud/market/' }
    },
    confirm: () => opts.confirm !== false,
    alert: () => {}
  };
  sandbox.window.document = doc;
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.fetch = sandbox.fetch;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  // 抽出 <script> 内联代码（跳过带 src 的外部脚本）
  const inline = (pageSrc.match(/<script>([\s\S]*?)<\/script>/g) || [])
    .map(s => s.replace(/^<script>/, '').replace(/<\/script>$/, '')).join('\n');
  vm.runInContext(inline, sandbox, { filename: 'market/index.html' });
  return { ctx: sandbox, calls, opened, elements, api: sandbox.window.MarketPage };
}

(async function () {
  const a = makeCtx();
  ok('暴露 MarketPage 接口', !!a.api && typeof a.api.load === 'function');

  await a.api.load();
  ok('拉取 /api/v1/market', a.calls.some(c => /\/api\/v1\/market$/.test(c.url)), a.calls.map(c => c.url).join(','));
  const html = a.elements['link-grid'] && a.elements['link-grid'].innerHTML;
  ok('渲染英语分组', /英语/.test(html || ''), html && html.slice(0, 200));
  ok('渲染历史分组', /历史/.test(html || ''));
  ok('渲染卡片标题', /新概念/.test(html || ''));
  ok('卡片带 data-url 便于确认后跳转', /data-url=/.test(html || ''));

  // 确认流程：先不真正跳转，弹确认后由用户点确认按钮
  ok('存在确认弹窗元素', !!a.elements['risk-modal']);
  a.api.openLink('https://example.com', '示例');
  ok('点击外链不直接跳转', a.opened.length === 0);
  a.api.confirmOpen();
  ok('确认后才新标签打开', a.opened.length === 1 && a.opened[0].target === '_blank', JSON.stringify(a.opened));

  const b = makeCtx({ fail: true });
  await b.api.load();
  ok('加载失败显示错误提示', /失败|错误|重试/.test(b.elements['link-grid'] && b.elements['link-grid'].innerHTML || ''));

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
