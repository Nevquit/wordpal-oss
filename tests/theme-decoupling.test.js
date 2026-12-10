/*
 * 主题解耦单测：共享层 base.css 只放中性令牌化结构，
 * 主题专属的令牌与视觉规则一律在 themes/<id>.css 里各自完整定义。
 * 目标：改一套主题不碰另一套；base.css 引用的令牌在两套主题下都有效。
 * 运行：node tests/theme-decoupling.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const base = read('css/base.css');
const classic = read('css/themes/classic.css');
const jade = read('css/themes/jade.css');
const html = read('index.html');

console.log('\n=== 主题解耦单测 ===\n');

/* ---------- 1. 共享层不含主题专属选择器 ---------- */
ok('base.css 不含 html[data-theme=] 前缀规则', !/html\[data-theme=/.test(base));
ok('base.css 不含主题专属 mascot 显隐规则', !/\.mascot-svg-(classic|jade)/.test(base));

/* ---------- 2. 主题令牌完整：base.css 引用的品牌令牌两套都要有 ---------- */
/* base.css 里 .kbd-toggle:hover / .rate-opt.on / .msg-item.unread 用了 --brand 系列 */
const brandTokens = ['--brand:', '--brand-deep:', '--brand-soft:'];
brandTokens.forEach(function (t) {
  ok('classic 定义品牌令牌 ' + t, classic.indexOf(t) >= 0);
  ok('jade 定义品牌令牌 ' + t, jade.indexOf(t) >= 0);
});

/* ---------- 3. 两套主题各自的 mascot 显隐完整（不依赖共享层兜底） ---------- */
ok('jade 下隐藏经典 mascot', /html\[data-theme="jade"\]\s+\.mascot-svg-classic\s*\{[^}]*display:\s*none/.test(jade));
ok('jade 下显示青玉 mascot', /html\[data-theme="jade"\]\s+\.mascot-svg-jade\s*\{[^}]*display:\s*block/.test(jade));
ok('classic 下隐藏青玉 mascot', /html\[data-theme="classic"\]\s+\.mascot-svg-jade\s*\{[^}]*display:\s*none/.test(jade) ||
  /html\[data-theme="classic"\]\s+\.mascot-svg-jade\s*\{[^}]*display:\s*none/.test(classic));

/* ---------- 4. 三份样式同时加载，切换主题不重绘 DOM ---------- */
['css/base.css', 'css/themes/classic.css', 'css/themes/jade.css'].forEach(function (p) {
  ok('index.html 加载 ' + p, html.indexOf(p) >= 0);
});

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
