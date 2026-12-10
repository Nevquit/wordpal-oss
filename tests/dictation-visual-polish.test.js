/*
 * 默写/复习页视觉精修落地单测（2026-12-04 静态图确认版）：
 * 1) 播放控制条移到卡片左上角，播放/倍速/前进后退去框，控件高度统一 34px；
 * 2) 删除「听发音/看中文，写出英文」提示文案与「提示方式：」标签，仅留两枚切换 chip；
 * 3) 工具栏与下方词条/书写线行距拉大；
 * 4) 输入下划线改「两端细、中间粗」柳叶弧线（保留逐词分线与判分功能）；
 * 5) 青玉背景改干净纯色；输入字体放大。
 * 运行：node tests/dictation-visual-polish.test.js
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
const base = read('css/base.css');
const jade = read('css/themes/jade.css');
const classic = read('css/themes/classic.css');

/* 截取两个渲染函数体，避免跨页误判 */
function fnBody(name) {
  const s = app.indexOf('function ' + name + '(');
  if (s < 0) return '';
  const open = app.indexOf('{', s);
  let depth = 0;
  for (let i = open; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') { depth--; if (depth === 0) return app.slice(s, i + 1); }
  }
  return '';
}
const dictFn = fnBody('renderDictationQuestion');
const revFn = fnBody('renderQuestion');

console.log('\n=== 默写/复习视觉精修单测 ===\n');

/* ---------- 1. 播放控制左上 + 去框 + 高度统一 ---------- */
ok('播放控制条绝对定位卡片左上角', /\.dict-transport\s*\{[^}]*position:\s*absolute[^}]*left:[^}]*top:/.test(base),
  (base.match(/\.dict-transport\s*\{[^}]*\}/) || [''])[0]);
ok('上一题/下一曲按钮去边框去底色', /\.transport-btn\s*\{[^}]*border:\s*none[^}]*background:\s*transparent/.test(base));
ok('播放键去描边（仅保留品牌底色）', /\.transport-play\s*\{[^}]*background:\s*var\(--brand/.test(base) && !/\.transport-play\s*\{[^}]*border:\s*var/.test(base));
ok('倍速键去边框去底色', /\.rate-toggle\s*\{[^}]*border:\s*none[^}]*background:\s*transparent/.test(base));
ok('控件高度统一使用 --ctrl-h:34px', /--ctrl-h:\s*34px/.test(base + jade + classic) && /\.transport-btn\s*\{[^}]*height:\s*var\(--ctrl-h\)/.test(base));
ok('提示方式 chip 与控件同高', /\.dict-cue-top\s+\.chip\s*\{[^}]*height:\s*var\(--ctrl-h\)/.test(base));
ok('默写与复习都保留播放控制条', /dict-transport/.test(dictFn) && /dict-transport/.test(revFn));

/* ---------- 2. 删除提示文案，仅留切换 chip ---------- */
ok('默写页删「听发音，写出英文」', dictFn.indexOf('听发音，写出英文') < 0);
ok('默写页删「看中文，写出英文」', dictFn.indexOf('看中文，写出英文') < 0);
ok('复习页删「听发音，写出英文」', revFn.indexOf('听发音，写出英文') < 0);
ok('复习页删「看中文，写出英文」', revFn.indexOf('看中文，写出英文') < 0);
ok('默写页删「提示方式：」标签', dictFn.indexOf('提示方式：') < 0);
ok('复习页删「提示方式：」标签', revFn.indexOf('提示方式：') < 0);
ok('默写页保留听音/中文两枚切换 chip', /dictation-cue/.test(dictFn) && /听音默写/.test(dictFn) && /中文默写/.test(dictFn));
ok('复习页保留听音/中文两枚切换 chip', /set-cue/.test(revFn) && /听音默写/.test(revFn) && /中文默写/.test(revFn));

/* ---------- 3. 行距拉大 ---------- */
ok('中文词条顶部留白给左上角工具栏', /\.dict-prompt\s*\{[^}]*margin-top:\s*(5\d|[6-9]\d)px/.test(base + jade));
ok('书写区顶部留白拉大', /html\[data-theme="jade"\]\s+\.dict-writing\s*\{[^}]*margin:\s*(6\d|[7-9]\d)px/.test(jade));

/* ---------- 4. 柳叶下划线（保留逐词分线） ---------- */
ok('下划线用柳叶 SVG mask（两端细中间粗）', /\.dict-line::after\s*\{[^}]*mask:[^}]*Q260 3 517 10 Q260 17 3 10/.test(base));
ok('下划线颜色走主题令牌 --dict-underline', /\.dict-line::after\s*\{[^}]*var\(--dict-underline/.test(base));
ok('两套主题都定义下划线色令牌', /--dict-underline:/.test(jade) && /--dict-underline:/.test(classic));
ok('仍按单词个数逐词生成书写线', /slots\.map\(function[\s\S]{0,400}dict-line/.test(app));
ok('保留逐词判分 correct/wrong 结构', /\.dict-line\.correct/.test(base) && /\.dict-line\.wrong/.test(base));
ok('聚焦高亮改到柳叶伪元素', /:focus-within\s+\.dict-line::after\s*\{[^}]*var\(--brand/.test(base));

/* ---------- 5. 青玉背景纯色 + 字体放大 ---------- */
ok('青玉背景为纯色（无渐变）', (function () {
  const m = jade.match(/--body-bg:\s*([^;]+);/);
  return !!m && !/gradient/.test(m[1]) && /#F7FAF8/i.test(m[1]);
})());
ok('青玉输入字体 >= 40px', (function () {
  const m = jade.match(/html\[data-theme="jade"\]\s+\.dict-word\s*\{[^}]*font-size:\s*(\d+)px/);
  return !!m && Number(m[1]) >= 40;
})());

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
