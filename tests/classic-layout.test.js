/*
 * 经典主题借鉴优化稿布局单测（仅视觉布局，不换输入逻辑）。
 * 参考 E:/en/youhua/wordpal_dictation.css：大按键 56px、键帽圆角 14px、键盘卡片宽松内边距。
 * 输入仍为每个单词一条线，不引入字母分格。
 * 运行：node tests/classic-layout.test.js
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

const classic = read('css/themes/classic.css');
const base = read('css/base.css');
const jade = read('css/themes/jade.css');
const app = read('js/app.js');

console.log('\n=== 经典主题布局借鉴单测 ===\n');

/* ---------- 1. 大按键 + 大圆角（借鉴优化稿） ---------- */
const classicKey = (classic.match(/html\[data-theme="classic"\] \.vk-key\s*\{[^}]*\}/) || [''])[0];
ok('经典主题字母键 56px 见方', /height:\s*56px/.test(classicKey) && /min-width:\s*56px/.test(classicKey), classicKey);
ok('经典主题键帽圆角 14px', /border-radius:\s*14px/.test(classicKey), classicKey);
ok('经典主题键盘卡片内边距更宽松', /html\[data-theme="classic"\] \.virtual-keyboard\s*\{[^}]*padding:\s*20px/.test(classic));
ok('经典主题功能键宽度统一加宽', /html\[data-theme="classic"\] \.vk-wide\s*\{[^}]*min-width:\s*78px/.test(classic));

/* ---------- 2. 键盘行不换行、整齐排布 ---------- */
ok('经典主题键盘行不换行', /html\[data-theme="classic"\] \.vk-row\s*\{[^}]*flex-wrap:\s*nowrap/.test(classic));
ok('经典主题空格键弹性填充', /html\[data-theme="classic"\] \.vk-space\s*\{[^}]*flex:/.test(classic));

/* ---------- 3. 保留按词分线输入逻辑（不引入字母分格） ---------- */
ok('分槽仍按单词数生成', /function dictationSlots[\s\S]{0,200}split/.test(app));
ok('基础层无字母分格 class', !/\.letter\s*\{[^}]*width:\s*48px/.test(base + classic + jade));
ok('每词一条输入线仍在', /slots\.map\(function \(s, i\)[\s\S]{0,500}dict-line/.test(app));

/* ---------- 4. 通用布局：倍速右展开、键盘开关居中没有被经典覆盖回旧值 ---------- */
ok('倍速仍向右展开', /\.rate-fan\s*\{[^}]*left:\s*calc\(100%/.test(base));
ok('键盘开关仍居中', /\.kbd-toggle\s*\{[^}]*left:\s*50%/.test(base));
ok('经典主题键盘开关不覆盖居中定位', !/html\[data-theme="classic"\] \.kbd-toggle\s*\{[^}]*left:\s*(?!50%)/.test(classic));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
