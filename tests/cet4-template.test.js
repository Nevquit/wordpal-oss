/*
 * CET4 教材模板单测：
 * 1) 开源仓库自带一份可直接导入的 CET4 词汇教材模板；
 * 2) 用真实导入台解析器验证结构，确保无警告；
 * 3) A-Z 共 26 课，总词数 3323。
 * 运行：node tests/cet4-template.test.js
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

console.log('\n=== CET4 教材模板 ===\n');

const templatePath = path.join(ROOT, 'templates', 'cet4-vocabulary-template.json');
ok('CET4 模板文件存在', fs.existsSync(templatePath));

const raw = fs.readFileSync(templatePath, 'utf8');
const data = JSON.parse(raw);
const book = data.textbooks && data.textbooks[0];
ok('模板含一本教材', !!book && data.textbooks.length === 1);
ok('教材标题为 CET4 词汇', !!book && /CET4/.test(book.title));

const context = { console, Date, Math, JSON };
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'admin', 'importer.js'), 'utf8'), context, { filename: 'admin/importer.js' });
const parsed = context.window.Importer.buildFromJSON(raw);
ok('导入台解析零警告', parsed.warnings.length === 0, parsed.warnings.join(' | '));
ok('解析 1 本教材', parsed.stats.books === 1);
ok('解析 1 个单元', parsed.stats.units === 1);
ok('解析 A-Z 共 26 课', parsed.stats.lessons === 26, String(parsed.stats.lessons));
ok('解析 3323 个单词', parsed.stats.word === 3323, String(parsed.stats.word));

const lessons = book.units[0].lessons;
ok('课标题覆盖 A-Z', lessons.map(function (l) { return l.title; }).join('') === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
ok('首词为 abandon', !!lessons[0].words[0] && lessons[0].words[0].en === 'abandon');

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
