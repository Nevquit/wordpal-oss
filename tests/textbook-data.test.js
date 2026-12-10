/*
 * 教材数据一致性单元测试（Node，纯数据校验）
 * 覆盖：导入台版与提取版一致、导入台解析零警告、词/短语/句子/课文数量正确。
 * 运行：node tests/textbook-data.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const sourcePath = path.join(ROOT, 'data', '英语七上_外研版2024_提取数据.json');
const adminPath = path.join(ROOT, 'data', '英语七上_外研版2024_导入台版.json');
if (!fs.existsSync(sourcePath) || !fs.existsSync(adminPath)) {
  console.log('\n=== 教材数据一致性单元测试 ===\n  SKIP 开源仓库不含教材数据\n');
  process.exit(0);
}
const sourceText = fs.readFileSync(sourcePath, 'utf8');
const adminText = fs.readFileSync(adminPath, 'utf8');
const source = JSON.parse(sourceText);
const admin = JSON.parse(adminText);

console.log('\n=== 教材数据一致性单元测试 ===\n');

ok('导入台版与提取版内容一致', JSON.stringify(source) === JSON.stringify(admin));

/* 用真实导入台解析器验证格式，避免课文段落结构回退 */
const context = { console, Date, Math, JSON };
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'admin', 'importer.js'), 'utf8'), context, { filename: 'admin/importer.js' });
const parsed = context.window.Importer.buildFromJSON(adminText);
ok('导入台解析零警告', parsed.warnings.length === 0, parsed.warnings.join(' | '));
ok('导入台解析 1 本教材', parsed.stats.books === 1);
ok('导入台解析 7 个单元', parsed.stats.units === 7);
ok('导入台解析 7 节课', parsed.stats.lessons === 7);
ok('导入台解析 328 个单词', parsed.stats.word === 328, String(parsed.stats.word));
ok('导入台解析短语（含课文重要短语）', parsed.stats.phrase >= 120, String(parsed.stats.phrase));
ok('导入台解析 77 个句子', parsed.stats.sentence === 77, String(parsed.stats.sentence));
ok('导入台解析 12 篇课文（每单元课文1+课文2）', parsed.stats.text === 12, String(parsed.stats.text));

/* 校验音标校订已进入导入台版 */
const words = [];
admin.textbooks.forEach(function (book) {
  book.units.forEach(function (unit) {
    unit.lessons.forEach(function (lesson) {
      (lesson.words || []).forEach(function (word) { words.push(word); });
    });
  });
});
const byEn = {};
words.forEach(function (w) { byEn[w.en] = w; });
ok('ready 音标为校订值', byEn.ready && byEn.ready.phonetic === 'ˈredi', byEn.ready && byEn.ready.phonetic);
ok('textbook 音标为校订值', byEn.textbook && byEn.textbook.phonetic === 'ˈtekstbʊk', byEn.textbook && byEn.textbook.phonetic);
ok('geography 音标为校订值', byEn.geography && byEn.geography.phonetic === 'dʒiˈɒɡrəfi', byEn.geography && byEn.geography.phonetic);
ok('lab 中文去掉 OCR 注记', byEn.lab && byEn.lab.zh === '实验室', byEn.lab && byEn.lab.zh);

/* 校验单独整理的 Developing ideas 课文源文件 */
const devPath = path.join(ROOT, 'data', '课文_Developing_ideas_六篇.json');
const devTexts = JSON.parse(fs.readFileSync(devPath, 'utf8'));
ok('Developing ideas 独立文件含 6 篇', devTexts.length === 6, String(devTexts.length));
ok('六篇均标注课文2与 Developing ideas', devTexts.every(function (t) {
  return t.section === 'Developing ideas' && t.slot === '课文2';
}));
const devParas = devTexts.reduce(function (n, t) { return n + (t.paragraphs || []).length; }, 0);
ok('六篇均有标题与非空原文段落', devTexts.every(function (t) {
  return !!t.title && Array.isArray(t.paragraphs) && t.paragraphs.length > 0 &&
    t.paragraphs.every(function (p) { return p && typeof p.en === 'string' && !!p.en.trim() && typeof p.zh === 'string'; });
}));
ok('共整理 35 个段落', devParas === 35, String(devParas));
ok('段落无课本数字序号', devTexts.every(function (t) {
  return t.paragraphs.every(function (p) { return !/^\d+\s/.test(p.en); });
}));
ok('对话使用英文直引号', devTexts.every(function (t) {
  return t.paragraphs.every(function (p) { return !/[“”]/.test(p.en); });
}));
ok('六单元齐全且顺序正确', devTexts.map(function (t) { return t.unit; }).join(',') ===
  'Unit 1,Unit 2,Unit 3,Unit 4,Unit 5,Unit 6');
ok('Developing ideas 标题齐全', devTexts.map(function (t) { return t.title; }).join('|') ===
  "Before your journey starts|Emma's notebook|Racing together|When duty shines|What's your cup of tea?|As dead as a dodo");

/* 六篇课文已合并进两份主数据的课文2 */
const mergedUnits = source.textbooks[0].units.filter(function (u) { return /^Unit [1-6]/.test(u.title); });
ok('主数据含六个正课单元', mergedUnits.length === 6, String(mergedUnits.length));
ok('每课均含两篇课文', mergedUnits.every(function (u) {
  return u.lessons.length === 1 && u.lessons[0].texts.length === 2;
}));
ok('课文1 标注 Understanding ideas', mergedUnits.every(function (u) {
  const t = u.lessons[0].texts[0];
  return t.section === 'Understanding ideas' && t.slot === '课文1';
}));
/* 独立源文件只提供英文；中文译文由 data/课文中文译文.json 回填，因此只比对英文逐句一致。 */
ok('课文2 英文与独立源文件逐篇一致', mergedUnits.every(function (u, i) {
  const t = u.lessons[0].texts[1], s = devTexts[i];
  return t.id === s.id && t.title === s.title && t.section === 'Developing ideas' &&
    t.slot === '课文2' &&
    JSON.stringify(t.paragraphs.map(function (p) { return p.en; })) ===
    JSON.stringify(s.paragraphs.map(function (p) { return p.en; }));
}));
ok('导入台版同步含课文2', admin.textbooks[0].units.every(function (u) {
  const m = /^Unit (\d)/.exec(u.title);
  if (!m) return true;
  const texts = u.lessons[0].texts;
  return texts.length === 2 && texts[1].title === devTexts[Number(m[1]) - 1].title;
}));

/* 短语中文回填与课文重要短语合并 */
const allPhrases = [], allSentences = [];
source.textbooks.forEach(function (b) {
  b.units.forEach(function (u) {
    u.lessons.forEach(function (l) {
      (l.phrases || []).forEach(function (p) { allPhrases.push(p); });
      (l.sentences || []).forEach(function (s) { allSentences.push(s); });
    });
  });
});
ok('所有短语均有中文', allPhrases.length > 0 && allPhrases.every(function (p) { return !!String(p.zh || '').trim(); }),
  allPhrases.filter(function (p) { return !p.zh; }).map(function (p) { return p.en; }).join(', '));
ok('所有句子均有中文', allSentences.length === 77 && allSentences.every(function (s) { return !!String(s.zh || '').trim(); }),
  allSentences.filter(function (s) { return !s.zh; }).map(function (s) { return s.id; }).join(', '));
ok('短语总数达到 120+', allPhrases.length >= 120, String(allPhrases.length));
ok('point out 中文为指出，指明', allPhrases.some(function (p) { return p.en === 'point out' && p.zh.indexOf('指出') >= 0; }));
ok('导入台版与提取版合并后仍一致', JSON.stringify(source) === JSON.stringify(admin));

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
