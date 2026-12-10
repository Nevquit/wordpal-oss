/*
 * 青玉句子默写换行后下划线重叠成「毛刷」 regressions：
 * 1) .dict-lines 中 row-gap 之后不得再用 gap 简写覆盖行距；
 * 2) 柳叶下划线 ::after 高度需与 row-gap 匹配（行距 >= 线高），避免多行叠成一团；
 * 3) 仍保持 flex-wrap: wrap 支持长句换行。
 * 运行：node tests/jade-wrap-line-gap.test.js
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

console.log('\n=== 青玉换行下划线间距回归测试 ===\n');

const jade = read('css/themes/jade.css');
const base = read('css/base.css');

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
function px(css, prop) {
  const m = css.match(new RegExp(prop + '\\s*:\\s*(\\d+(?:\\.\\d+)?)px'));
  return m ? Number(m[1]) : null;
}

function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }
const lines = stripComments(block(jade, 'html[data-theme="jade"] .dict-lines'));
const after = stripComments(block(base, '.dict-line::after'));
const rowGap = px(lines, 'row-gap');
const lineH = px(after, 'height');

ok('青玉 .dict-lines 允许换行', /flex-wrap:\s*wrap/.test(lines), lines);
ok('.dict-lines 存在 row-gap 行距', rowGap !== null, lines);
ok('.dict-lines 未用 gap 简写覆盖行距', !/(^|[;\s])gap\s*:/.test(lines), lines);
ok('下划线 ::after 有明确高度', lineH !== null, after);
ok('行距不小于下划线高度（避免多行重叠成刷痕）',
  rowGap !== null && lineH !== null && rowGap >= lineH,
  'row-gap=' + rowGap + ' line-height=' + lineH);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
