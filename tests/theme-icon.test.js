/*
 * 主题入口图标单测：侧栏与「我的」页的主题行都要有可见图标。
 * 根因：ICONS 表缺 sun 键 → icon('sun') 渲染为空 <svg>，图标看不见。
 * 运行：node tests/theme-icon.test.js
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

const app = read('js/app.js');

console.log('\n=== 主题入口图标单测 ===\n');

/* ---------- 1. ICONS 表含 sun 且非空 ---------- */
const sunDef = (app.match(/\bsun:\s*'([^']*)'/) || ['', ''])[1];
ok('ICONS 表定义 sun 图标', !!sunDef);
ok('sun 图标有真实 SVG 路径（非空）', sunDef.length > 20 && /<path|<circle|<rect/.test(sunDef), sunDef);
ok('sun 图标是太阳造型（含圆形+射线）', /<circle/.test(sunDef) && /<path/.test(sunDef), sunDef);

/* ---------- 2. 两处入口都用 sun 图标 ---------- */
ok('侧栏主题按钮用 sun 图标', /class="side-link theme-toggle"[\s\S]{0,80}icon\('sun'\)/.test(app));
ok('我的页主题行用 sun 图标', /row\('sun',\s*'主题'/.test(app));

/* ---------- 3. icon() 对缺失图标的兜底不会误伤 sun ---------- */
ok('icon() 走 ICONS 查表渲染', /ICONS\[name\]\s*\|\|\s*''/.test(app));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
