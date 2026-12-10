/*
 * 默写答案音标按读音分色回归测试：
 * 1) 源码级：answerDetailHTML 调用分色音标 helper；
 * 2) 行为级：彩色音标带按音节分块、保留重音、斜杠只在首尾、字母连续无空格。
 * 运行：node tests/answer-ipa-colors.test.js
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

console.log('\n=== 答案音标分色测试 ===\n');

const app = read('js/app.js');
const recite = read('js/recite.js');

ok('存在 coloredIpaHTML helper', /function coloredIpaHTML\(/.test(app));
ok('answerDetailHTML 调用分色音标 helper', /function answerDetailHTML[\s\S]{0,400}coloredIpaHTML\(/.test(app));

/* 行为级 */
const code = [
  extractFunction(app, 'coloredIpaHTML'),
  'globalThis.__render = coloredIpaHTML;'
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
vm.runInContext(code, ctx, { filename: 'app.js#ipa' });

const ipaHTML = ctx.__render({ type: 'word', en: 'textbook', phonetic: 'ˈtekstbʊk' });
ok('音标按音节分两块并着色', (ipaHTML.match(/syl-ipa/g) || []).length === 2, ipaHTML);
ok('音标整条只有首尾一对斜杠',
  ipaHTML.indexOf('>/ˈtekst</span>') >= 0 && ipaHTML.indexOf('>bʊk/</span>') >= 0 &&
  ipaHTML.indexOf('>/bʊk/') < 0 && ipaHTML.indexOf('tekst/') < 0, ipaHTML);
ok('音标保留重音符号', ipaHTML.indexOf('ˈtekst') >= 0, ipaHTML);
ok('音标块连续无空格', ipaHTML.indexOf('</span><span class="recite-tone syl-ipa"') >= 0, ipaHTML);

const sentenceIPA = ctx.__render({ type: 'sentence', en: 'I like apples', phonetic: 'aɪ laɪk ˈæplz' });
ok('句子无音节切分时保持原音标文本', sentenceIPA.indexOf('aɪ') >= 0, sentenceIPA);

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
