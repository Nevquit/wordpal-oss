/*
 * 把「课文重要短语」合并进主数据，并回填短语/句子中文。
 * - 短语：按 unit 匹配 en 回填 zh；未出现的短语追加到对应 unit 的 lesson
 * - 句子：用「句子中文_77条.json」按 id 回填 zh
 * 运行：node scripts/merge-phrases.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const files = ['英语七上_外研版2024_提取数据.json', '英语七上_外研版2024_导入台版.json'];
const phraseSrc = JSON.parse(fs.readFileSync(path.join(DATA, '英语七上_外研版2024_课文重要短语.json'), 'utf8'));
const zhMap = JSON.parse(fs.readFileSync(path.join(DATA, '句子中文_77条.json'), 'utf8'));
const phraseExtra = JSON.parse(fs.readFileSync(path.join(DATA, '短语中文补充.json'), 'utf8'));

// 按 unitId => { 归一化en: phrase } 建索引
const phraseByUnit = {};
(phraseSrc.units || []).forEach(function (u) {
  const m = {};
  (u.phrases || []).forEach(function (p) { m[String(p.en || '').trim().toLowerCase()] = p; });
  phraseByUnit[u.unitId] = m;
});
// unitId -> unit 序号（unit_unit_1 -> 1）
function unitNo(unit) {
  const m = /unit_unit_(\d)/.exec(unit.id || '');
  if (m) return Number(m[1]);
  const t = /Unit (\d)/.exec(unit.title || '');
  return t ? Number(t[1]) : 0;
}

function mergeFile(name) {
  const file = path.join(DATA, name);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  let zhFilled = 0, phrasesAdded = 0, sentencesFilled = 0;

  data.textbooks.forEach(function (book) {
    (book.units || []).forEach(function (unit) {
      const lesson = (unit.lessons || [])[0];
      if (!lesson) return;
      const no = unitNo(unit);
      const srcMap = phraseByUnit['unit_unit_' + no] || {};
      const existing = lesson.phrases || (lesson.phrases = []);
      const existingKeys = {};
      existing.forEach(function (p) { existingKeys[String(p.en || '').trim().toLowerCase()] = true; });

      // 1) 回填已有短语中文
      existing.forEach(function (p) {
        const key = String(p.en || '').trim().toLowerCase();
        const hit = srcMap[key];
        const extra = phraseExtra[key];
        if (!p.zh && hit && hit.zh) { p.zh = hit.zh; zhFilled++; }
        else if (!p.zh && extra) { p.zh = extra; zhFilled++; }
      });

      // 2) 追加重要短语文件里主数据尚不存在的短语
      const seen = {};
      Object.keys(existingKeys).forEach(function (k) { seen[k] = true; });
      (phraseSrc.units || []).forEach(function (su) {
        if (su.unitId !== 'unit_unit_' + no) return;
        (su.phrases || []).forEach(function (sp) {
          const key = String(sp.en || '').trim().toLowerCase();
          if (!key || seen[key]) return;
          seen[key] = true;
          existing.push({
            id: sp.id || 'ph_u' + no + '_' + existing.length,
            en: sp.en, zh: sp.zh || '', example: sp.example || ''
          });
          phrasesAdded++;
        });
      });

      // 3) 回填句子中文
      (lesson.sentences || []).forEach(function (s) {
        if (!s.zh && zhMap[s.id]) { s.zh = zhMap[s.id]; sentencesFilled++; }
      });
    });
  });

  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return { name, zhFilled, phrasesAdded, sentencesFilled };
}

const results = files.map(mergeFile);
results.forEach(function (r) {
  console.log(r.name + ': 短语中文回填 ' + r.zhFilled + '，新增短语 ' + r.phrasesAdded + '，句子中文回填 ' + r.sentencesFilled);
});
