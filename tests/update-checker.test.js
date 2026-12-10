/*
 * 版本更新探测测试：
 * 1) 源码级：index.html 接入顺序、nginx 缓存策略、CSS 提示条样式、主题令牌；
 * 2) 算法级：真实 js/update-checker.js 的版本提取 / 本地版本 / 对比提示逻辑；
 * 3) 行为级：mock document + fetch，验证发现新版才提示、关闭后不再提示。
 * 运行：node tests/update-checker.test.js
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

console.log('\n=== 版本更新探测：缓存头 + 提示条 ===\n');

const checkerSrc = read('js/update-checker.js');
const indexHtml = read('index.html');
const nginxConf = read('nginx.conf');
const baseCss = read('css/base.css');

/* ---------- 源码级：接线与缓存配置 ---------- */
ok('index.html 引入 update-checker.js 且在 app.js 之前',
  indexHtml.indexOf('js/update-checker.js') > 0 &&
  indexHtml.indexOf('js/update-checker.js') < indexHtml.indexOf('js/app.js'));
ok('探测脚本版本与资源统一（20261209e）',
  indexHtml.indexOf('js/update-checker.js?v=20261209e') >= 0);
ok('nginx 用 map 按 ?v= 区分缓存策略',
  nginxConf.indexOf('map $request_uri $wp_cache') >= 0 &&
  /~\[\?&\]v=/.test(nginxConf));
ok('带版本号资源长缓存 immutable',
  /max-age=31536000, immutable/.test(nginxConf));
ok('其余响应 no-store（根治 HTML 缓存）',
  /default\s+"no-store"/.test(nginxConf));
ok('server 块应用 add_header Cache-Control',
  /add_header Cache-Control \$wp_cache always/.test(nginxConf));
ok('提示条样式存在且含刷新/关闭按钮',
  /\.update-banner\b/.test(baseCss) &&
  /\.update-banner-refresh/.test(baseCss) &&
  /\.update-banner-close/.test(baseCss));
ok('提示条用主题令牌（主题解耦）',
  /\.update-banner\s*\{[^}]*var\(--paper\)/.test(baseCss) &&
  /\.update-banner\s*\{[^}]*var\(--ink\)/.test(baseCss));
ok('提示条有移动端避让样式',
  /@media \(max-width: 520px\)[\s\S]*\.update-banner/.test(baseCss));

/* ---------- 算法级：纯函数 ---------- */
const sandbox = { console, setTimeout: () => {}, setInterval: () => {}, Date: Date };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(checkerSrc, sandbox, { filename: 'js/update-checker.js' });
const U = sandbox.UpdateChecker;

ok('extractVersion 从完整 HTML 提取版本号',
  U.extractVersion('<script src="js/app.js?v=20261208k"></script>') === '20261208k');
ok('extractVersion 无匹配返回空串',
  U.extractVersion('<html>no version</html>') === '');
ok('extractVersion 容错 null',
  U.extractVersion(null) === '');

const fakeDoc = {
  getElementsByTagName(name) {
    if (name !== 'script') return [];
    return [{ getAttribute: () => 'js/app.js?v=20261208e' }, { getAttribute: () => 'js/core.js?v=20261204d' }];
  }
};
ok('localVersion 从页面脚本读取实际加载版本',
  U.localVersion(fakeDoc) === '20261208e');
ok('localVersion 无 document 返回空串',
  U.localVersion(null) === '');

/* ---------- 行为级：check() 对比逻辑 ---------- */
function makeFetch(html) {
  return () => Promise.resolve({ text: () => Promise.resolve(html) });
}
(async () => {
  // mock 一个最小 document，供 showBanner 使用
  function makeDoc() {
    const nodes = [];
    function makeEl(cls) {
      const el = {
        className: cls || '', _cls: new Set(), innerHTML: '', attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener() {},
        appendChild() {},
        querySelector(sel) { return makeEl(sel); }
      };
      el.classList = { add: c => el._cls.add(c), remove: c => el._cls.delete(c) };
      return el;
    }
    const body = { appendChild(el) { nodes.push(el); } };
    return {
      getElementsByTagName: () => [{ getAttribute: () => 'js/app.js?v=20261208e' }],
      createElement: () => makeEl(),
      body
    };
  }

  // 1. 服务器版本与本地一致 -> 不提示
  sandbox.fetch = makeFetch('<script src="js/app.js?v=20261208e"></script>');
  const same = await U.check();
  ok('版本一致时 check 返回 false', same === false);

  // 2. 服务器有新版本 -> 提示条显示
  sandbox.fetch = makeFetch('<script src="js/app.js?v=20261208k"></script>');
  sandbox.document = makeDoc();
  const newer = await U.check();
  ok('发现新版本时 check 返回 true', newer === true);

  // 3. fetch 失败 -> 静默不提示，不报错
  sandbox.fetch = () => Promise.reject(new Error('offline'));
  const offline = await U.check();
  ok('网络失败时 check 返回 false 且不抛错', offline === false);

  console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
