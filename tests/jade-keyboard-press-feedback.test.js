/*
 * 青玉主题键盘按下反馈回归测试（红灯）：
 * 1. 共享层有 :active / .vk-pressed 按下反馈（位移 + 反色）；
 * 2. 青玉主题必须提供自己的 :active / .vk-pressed 规则，覆盖其高权重的 .vk-key 常态样式；
 * 3. 青玉按下规则必须写在 :hover 之后（同权重时后定义优先），否则鼠标悬停会盖掉按下效果；
 * 4. 青玉按下规则须含 transform 位移与反色背景。
 * 运行：node tests/jade-keyboard-press-feedback.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
const base = stripComments(read('css/base.css'));
const jade = stripComments(read('css/themes/jade.css'));
const app = read('js/app.js');

ok('共享层有 :active / .vk-pressed 按下反馈',
  /\.vk-key:active,\s*\.vk-key\.vk-pressed\s*\{[^}]*transform:[^}]*background/.test(base));

// 青玉主题专属按下规则：html[data-theme="jade"] .vk-key:active / .vk-pressed
const jadePress = jade.match(/html\[data-theme="jade"\]\s*\.vk-key(?::active|\.vk-pressed)[^{]*\{[^}]*\}/g) || [];
ok('青玉主题定义专属 :active / .vk-pressed 按下规则', jadePress.length >= 1, jade.slice(0, 200));
ok('青玉按下规则含 transform 位移', jadePress.some(r => /transform:\s*translate/.test(r)),
  jadePress.join(' ').slice(0, 200));
ok('青玉按下规则含反色背景（非 white）', jadePress.some(r => /background:\s*var\(--(brand|ink)/.test(r)),
  jadePress.join(' ').slice(0, 200));

// 顺序：按下规则必须在 :hover 之后
const hoverIdx = jade.search(/html\[data-theme="jade"\]\s*\.vk-key:hover\s*\{/);
const pressIdx = jade.search(/html\[data-theme="jade"\]\s*\.vk-key(?::active|\.vk-pressed)/);
ok('青玉按下规则写在 :hover 之后（同权重后定义优先）',
  pressIdx > hoverIdx && hoverIdx >= 0, `hover@${hoverIdx} press@${pressIdx}`);

// 物理键盘触发的 .vk-pressed 逻辑仍在（按下时加 class，定时由 clearVkPress 清除，
// 且按下状态记录在 vkPressState 中跨键盘重建保留）。
ok('物理键盘按下仍给虚拟键加 vk-pressed',
  /classList\.add\('vk-pressed'\)/.test(app) &&
  /function clearVkPress[\s\S]{0,400}classList\.remove\('vk-pressed'\)/.test(app) &&
  /setTimeout\s*\(\s*clearVkPress\s*,\s*\d+\s*\)/.test(app));

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
