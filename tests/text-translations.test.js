/*
 * 课文中英对照单测：源数据必须有中文译文，缺译文时界面给出兜底提示。
 * 运行：node tests/text-translations.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function readJSON(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); }
const required = ['data/课文中文译文.json', 'data/英语七上_外研版2024_导入台版.json', 'data/英语七上_外研版2024_提取数据.json'];
if (!required.every(function (f) { return fs.existsSync(path.join(ROOT, f)); })) {
  console.log('\n=== 课文中英对照测试 ===\n  SKIP 开源仓库不含教材数据\n');
  process.exit(0);
}
function walkTexts(node, out) {
  if (Array.isArray(node)) { node.forEach(function (n) { walkTexts(n, out); }); return; }
  if (node && typeof node === 'object') {
    if (Array.isArray(node.paragraphs) && node.title) out.push(node);
    Object.keys(node).forEach(function (k) { walkTexts(node[k], out); });
  }
}

console.log('\n=== 课文中英对照测试 ===\n');

const map = readJSON('data/课文中文译文.json');
const titles = Object.keys(map);
ok('译文覆盖 12 篇课文', titles.length === 12, 'count=' + titles.length);

['data/英语七上_外研版2024_导入台版.json', 'data/英语七上_外研版2024_提取数据.json'].forEach(function (file) {
  const texts = [];
  walkTexts(readJSON(file), texts);
  const missing = [];
  let paragraphs = 0;
  texts.forEach(function (t) {
    const lines = map[t.title] || [];
    if (lines.length !== (t.paragraphs || []).length) missing.push(t.title + '(段落数不符)');
    (t.paragraphs || []).forEach(function (p, i) {
      paragraphs++;
      if (!String(p.zh || '').trim()) missing.push(t.title + '#' + i);
      else if (lines[i] && p.zh !== lines[i]) missing.push(t.title + '#' + i + '(译文不一致)');
    });
  });
  ok(file.split('/').pop() + ' 全部课文段落有中文', texts.length === 12 && missing.length === 0,
    'texts=' + texts.length + ' paras=' + paragraphs + ' missing=' + missing.slice(0, 5).join(','));
});

/* review 修订：语义偏差与漏译的 6 处精确措辞（译名待用户确认，暂不改）。 */
[
  ["What's your cup of tea?", 2, '这是我们沟通情感的方式。'],
  ["Emma's notebook", 5, '里面有好几页不同的人新写的内容！'],
  ['As dead as a dodo', 3, '世界充满了奇妙的动物。'],
  ['As dead as a dodo', 3, '让它们快快乐乐地活着，而不是像渡渡鸟一样走向灭绝。'],
  ['Rock music meets the erhu', 5, '我也回以微笑。'],
  ["What's your cup of tea?", 1, '它不只是一种饮品。']
].forEach(function (item) {
  const line = (map[item[0]] || [])[item[1]] || '';
  ok('修订 ' + item[0] + '#' + item[1], line.indexOf(item[2]) >= 0, JSON.stringify(line));
});
ok('译名待确认保持现状', ((map['As dead as a dodo'] || [])[0] || '').indexOf('爱丽丝梦游仙境') >= 0);

const js = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
ok('缺译文时界面有兜底提示', /暂无中文译文/.test(js));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
