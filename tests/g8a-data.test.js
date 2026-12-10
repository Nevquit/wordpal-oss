/*
 * 八年级上册提取数据校验：
 * 1. 结构与七年级导入台版一致（6 单元、每单元 2 篇课文）；
 * 2. 单词/短语/句子/课文数量与字段完整；
 * 3. 课文 76 段均有中英对照，无空译文；
 * 4. 单词/短语/句子/课文 ID 全书唯一，句子引号成对且有中文译文；
 * 5. Olympics / guess 音标已修正。
 * 运行：node tests/g8a-data.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
if (!fs.existsSync(path.join(DATA_DIR, '英语八上_外研版2024_导入台版.json')) ||
    !fs.existsSync(path.join(DATA_DIR, '英语七上_外研版2024_导入台版.json'))) {
  console.log('\n=== 八年级上册提取数据校验 ===\n  SKIP 开源仓库不含教材数据\n');
  process.exit(0);
}

let pass = 0, fail = 0;
function ok(label, cond) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label); }
}

const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/英语八上_外研版2024_导入台版.json'), 'utf8'));
const b = d.textbooks[0];
const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/英语七上_外研版2024_导入台版.json'), 'utf8')).textbooks[0];

console.log('\n=== 八年级上册提取数据校验 ===\n');

ok('教材 id 正确', b.id === 'bk_fltrp_g8a_2024');
ok('教材字段与七年级一致', JSON.stringify(Object.keys(b).sort()) === JSON.stringify(Object.keys(g).sort()));
ok('六个单元', b.units.length === 6);
ok('每单元两篇课文', b.units.every(function (u) { return u.lessons[0].texts.length === 2; }));
ok('课文 76 段均有中英对照',
  b.units.reduce(function (n, u) { return n + u.lessons[0].texts.reduce(function (m, t) { return m + t.paragraphs.length; }, 0); }, 0) === 76 &&
  b.units.every(function (u) { return u.lessons[0].texts.every(function (t) { return t.paragraphs.every(function (p) { return !!p.en && !!p.zh; }); }); }));
ok('单词总数 345', b.units.reduce(function (n, u) { return n + u.lessons[0].words.length; }, 0) === 345);
ok('短语超 100 条', b.units.reduce(function (n, u) { return n + u.lessons[0].phrases.length; }, 0) > 100);
ok('每单元句子不少于 40', b.units.every(function (u) { return u.lessons[0].sentences.length >= 40; }));

// 全局唯一 ID：进度/错题以 type:id 为键，跨单元重复会互相覆盖
['words', 'phrases', 'sentences', 'texts'].forEach(function (kind) {
  var ids = [];
  b.units.forEach(function (u) {
    u.lessons[0][kind].forEach(function (item) { ids.push(item.id); });
  });
  ok(kind + ' ID 全书唯一', new Set(ids).size === ids.length);
});

var sentences = [];
b.units.forEach(function (u) { sentences = sentences.concat(u.lessons[0].sentences); });
ok('全部句子有中文译文', sentences.every(function (s) { return !!s.zh.trim(); }));
ok('全部句子英文引号成对', sentences.every(function (s) {
  return (s.en.match(/"/g) || []).length % 2 === 0;
}));

var olympics = b.units[0].lessons[0].words.find(function (w) { return w.en === 'Olympics'; });
var guess = b.units[1].lessons[0].words.find(function (w) { return w.en === 'guess'; });
ok('Olympics 音标已修正', !!olympics && olympics.phonetic === 'əˈlɪmpɪks');
ok('guess 音标使用 IPA ɡ', !!guess && guess.phonetic === 'ɡes');

const bl = b.units[0].lessons[0], gl = g.units[1].lessons[0];
['words', 'phrases', 'sentences', 'texts'].forEach(function (k) {
  ok(k + ' 字段与七年级一致',
    JSON.stringify(Object.keys(bl[k][0]).sort()) === JSON.stringify(Object.keys(gl[k][0]).sort()));
});

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
