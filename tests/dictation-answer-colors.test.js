/*
 * 默写答案按读音分色回归测试：
 * 1) 源码级：存在 coloredAnswerHTML，且答对/显示答案/正确答案三处都调用它；
 * 2) 行为级：注入真实函数，单词答案按音节着色且字母无空格；句子答案保持纯文本。
 * 运行：node tests/dictation-answer-colors.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing function ' + name);
  let i = src.indexOf('{', start), depth = 0, str = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (str) { if (c === '\\') { i++; continue; } if (c === str) str = null; continue; }
    if (c === '"' || c === "'" || c === '`') { str = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unclosed ' + name);
}

console.log('\n=== 默写答案分色测试 ===\n');

const app = read('js/app.js');
const recite = read('js/recite.js');

ok('存在 coloredAnswerHTML helper', /function coloredAnswerHTML\(/.test(app));
ok('答对时答案行调用分色 helper', /submittedCorrect\s*\?\s*coloredAnswerHTML\(item\)/.test(app));
ok('显示答案时调用分色 helper', /<div class="answer-line">' \+ coloredAnswerHTML\(item\)/.test(app));
ok('正确答案提示调用分色 helper', /正确答案：<b>' \+ coloredAnswerHTML\(item\)/.test(app));

/* 行为级 */
const code = [
  extractFunction(app, 'coloredAnswerHTML'),
  'globalThis.__render = coloredAnswerHTML;'
].join('\n');
const ctx = {
  console,
  window: {},
  esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  Syllables: (function () {
    const c = { window: {} }; c.window = c;
    vm.createContext(c);
    vm.runInContext(recite, c, { filename: 'recite.js' });
    return c.window.Syllables;
  })()
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx, { filename: 'app.js#answer' });

const wordHTML = ctx.__render({ type: 'word', en: 'textbook', phonetic: 'ˈtekstbʊk' });
ok('单词答案按音节分两块', (wordHTML.match(/syl-part/g) || []).length === 2, wordHTML);
ok('字母连续无空格', wordHTML.indexOf('>text</span><span class="recite-tone syl-part" data-tone="2">book<') >= 0, wordHTML);
ok('音标保留重音且连续', wordHTML.indexOf('>text</span>') >= 0 && wordHTML.indexOf('>book<') >= 0);
const sentenceHTML = ctx.__render({ type: 'sentence', en: 'I like apples', phonetic: '' });
ok('句子答案保持纯文本，不按音节切', sentenceHTML.indexOf('I like apples') >= 0 && sentenceHTML.indexOf('syl-part') < 0, sentenceHTML);
const noPhonetic = ctx.__render({ type: 'word', en: 'apple', phonetic: '' });
ok('无音标单词保持纯文本', noPhonetic.indexOf('apple') >= 0 && noPhonetic.indexOf('syl-part') < 0, noPhonetic);

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
