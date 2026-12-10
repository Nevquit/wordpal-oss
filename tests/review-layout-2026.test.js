/*
 * 复习页与默写页布局一致性单测（2026）：
 * 复习页 renderWritingQuestion 需与默写页同款结构：
 * 1) ⏮/播放/⏭/倍速 一排  2) 提示方式右上角  3) 播放键无汉字
 * 4) 初始态无提交大按钮  5) 内嵌键盘小图标
 * 运行：node tests/review-layout-2026.test.js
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
console.log('\n=== 复习页与默写页一致性单测 ===\n');

/* 从 renderWritingQuestion 函数体截取（避免匹配到默写页） */
const start = app.indexOf('function renderQuestion()');
const end = app.indexOf('function ', start + 10);
const fn = app.slice(start, end > start ? end : app.length);
ok('定位到复习页渲染函数', fn.length > 200);

/* 1. transport 一排 */
ok('复习页用播放控制条', /writing-transport|dict-transport/.test(fn));
ok('复习页上一题用⏮', /⏮[\s\S]{0,120}writing-prev|writing-prev[\s\S]{0,120}⏮/.test(fn));
ok('复习页跳过用⏭', /⏭[\s\S]{0,120}next-question|next-question[\s\S]{0,120}⏭/.test(fn));

/* 2. 提示方式右上角 */
ok('复习页提示方式移到右上角', /dict-cue-top/.test(fn) && !/class="speed-row"><span class="small muted">提示方式/.test(fn));

/* 3. 播放键无汉字 */
ok('复习页播放键无"播放"汉字', !/icon\('play'\)\s*\+\s*'\s*播放/.test(fn));

/* 4. 初始态无提交大按钮 */
ok('复习页初始态无提交答案大按钮', !/btn\('提交答案',\s*'submit-answer'/.test(fn));

/* 5. 键盘小图标：收起后的 FAB 由共享快捷键行提供（默写页/复习页共用） */
const shortcutsFn2 = app.slice(app.indexOf('function writingShortcutsHTML'), app.indexOf('function dictationView'));
ok('复习页键盘小图标由共享快捷键行提供', /kbd-fab/.test(shortcutsFn2) && (app.match(/writingShortcutsHTML\(\)/g) || []).length >= 2);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
