/*
 * 默写页布局 2026 单测（静态图确认后的落地）：
 * 1) logo 去绿底只留头像  2) 提示方式右上角  3) ⏮/播放/⏭ 一排
 * 4) 播放键删汉字  5) 删提交答案大按钮  6) 键盘皮肤默认收起可展开
 * 7) "打字键盘"→"隐藏键盘"开关  8) 隐藏后默写框左下角小图标展开
 * 9) 去黑框+间距拉开+键盘靠下  10) 小图标无黑框
 * 运行：node tests/dictation-layout-2026.test.js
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

console.log('\n=== 默写页布局 2026 单测 ===\n');

/* ---------- 1. logo 去绿底 ---------- */
ok('品牌标志不再用实心底色块', !/\.brand-mark\s*\{[^}]*background:\s*var\(--(sun|mint|brand)/.test(base));

/* ---------- 2. 提示方式右上角 ---------- */
ok('默写卡片提示方式用绝对定位右上角', /dict-card[\s\S]{0,600}dict-cue-top|dict-cue-top\s*\{[^}]*position:\s*absolute[^}]*right:/.test(app + jade));

/* ---------- 3. ⏮/播放/⏭ 一排 ---------- */
ok('存在播放控制条容器', /dict-transport|transport-row/.test(app));
ok('上一题用上一曲图标', /data-action="dictation-prev"[\s\S]{0,60}⏮|⏮[\s\S]{0,60}dictation-prev/.test(app));
ok('跳过用下一曲图标', /data-action="dictation-skip"[\s\S]{0,60}⏭|⏭[\s\S]{0,60}dictation-skip/.test(app));

/* ---------- 4. 播放键删汉字 ---------- */
ok('默写播放键去掉"播放"汉字（只留图标）', /transport-play[\s\S]{0,120}data-action="dictation-play"[\s\S]{0,120}icon\('play'\)/.test(app) && !/data-action="dictation-play"[^>]*>\s*播放/.test(app));

/* ---------- 5. 删提交答案大按钮 ---------- */
ok('默写控制区不再有提交答案大按钮', !/btn\('提交答案',\s*'dictation-submit'/.test(app));

/* ---------- 6. 键盘皮肤默认收起可展开 ---------- */
ok('键盘皮肤默认收起（隐藏面板存在）', /vk-skin-panel|skin-panel/.test(app));

/* ---------- 7. "打字键盘"→"隐藏键盘"开关 ---------- */
ok('键盘标题改为隐藏键盘开关', /隐藏键盘/.test(app) && !/<b>打字键盘<\/b>/.test(app));

/* ---------- 8. 隐藏后默写框左下角小图标 ---------- */
ok('默写框内键盘小图标存在', /kbd-fab/.test(app));
ok('小图标点击展开键盘', /data-action="kbd-toggle"[\s\S]{0,120}kbd-fab|kbd-fab[\s\S]{0,120}data-action="kbd-toggle"/.test(app));

/* ---------- 9/10. CSS 去黑框、间距、小图标无边框 ---------- */
ok('键盘小图标无黑框', /\.kbd-fab[^{]*\{[^}]*border:\s*(none|0)/.test(base + jade));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
