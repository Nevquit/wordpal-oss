/*
 * 青玉句子默写换行 + 隐藏键盘小图标移到快捷键行（红灯）：
 * 1. 青玉 .dict-lines 由 nowrap 改 wrap，句子多词槽可换行，且多行有行距；
 * 2. 键盘收起后的小图标 FAB 从 .dict-writing 移到快捷键行 .dict-shortcuts，
 *    作为行内元素，切题不重建。
 * 运行：node tests/jade-sentence-wrap-and-fab-row.test.js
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

console.log('\n=== 青玉句子换行 + 键盘图标进快捷键行测试 ===\n');

const app = read('js/app.js');
const base = read('css/base.css');
const jade = read('css/themes/jade.css');

function block(css, query) {
  const start = css.indexOf(query);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(open + 1, i); }
  }
  return '';
}

/* ---------- 1. 青玉句子换行 ---------- */
const jadeLines = block(jade, 'html[data-theme="jade"] .dict-lines');
ok('青玉 .dict-lines 允许换行（flex-wrap: wrap）', /flex-wrap:\s*wrap/.test(jadeLines), jadeLines);
ok('青玉 .dict-lines 不再 nowrap', !/flex-wrap:\s*nowrap/.test(jadeLines));
ok('青玉多行词槽有行距（row-gap 或 margin-bottom）', /row-gap|margin-bottom/.test(jadeLines), jadeLines);

/* ---------- 2. FAB 移到快捷键行 ---------- */
const shortcutsFn = app.slice(app.indexOf('function writingShortcutsHTML'), app.indexOf('function dictationView'));
ok('快捷键行内含 kbd-fab', /kbd-fab/.test(shortcutsFn), shortcutsFn.slice(0, 300));
ok('kbd-fab 用 hidden class 常驻控制', /class="kbd-fab'\s*\+\s*\(keyboardVisible\s*\?/.test(shortcutsFn));
ok('FAB 渲染处只有一处（在快捷键行，不再逐题区）',
  (app.match(/class="kbd-fab'/g) || []).length === 1,
  '渲染处数量=' + (app.match(/class="kbd-fab'/g) || []).length);

/* dict-writing 区内不再直接拼 FAB（两处） */
const fabInWriting = /dict-writing[\s\S]{0,700}?kbd-fab/.test(app);
ok('dict-writing 内不再渲染 FAB', !fabInWriting);

/* ---------- 3. 行内样式 ---------- */
const fabCss = block(base, '.kbd-fab {');
ok('FAB 改为行内元素（display:inline-grid，无 absolute 定位）',
  /display:\s*inline-grid/.test(fabCss) && !/position:\s*absolute/.test(fabCss), fabCss);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
