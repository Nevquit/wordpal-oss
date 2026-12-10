/*
 * 教材详情页「返回」回归测试：
 * 用户从「我的教材」点「进入教材」来到教材详情页（bookView），
 * 点「返回」应回到「我的教材」(#/mybooks)，而不是首页/教材仓库。
 * 1) 源码级：bookView 的返回按钮绑定 mybooks；
 * 2) 行为级：vm 注入真实 bookView + btn 函数，断言渲染出的返回按钮 data-action=mybooks，
 *    且 mybooks action 处理跳转到 #/mybooks。
 * 运行：node tests/book-back-to-mybooks.test.js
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

console.log('\n=== 教材详情页返回回归测试 ===\n');

const app = read('js/app.js');

/* ---------- 源码级 ---------- */
const bookBlock = (app.match(/function bookView\(bookId\)\s*\{[\s\S]{0,600}/) || [''])[0];
ok('bookView 的返回按钮绑定 mybooks',
  /btn\(\s*'返回'\s*,\s*'mybooks'/.test(bookBlock),
  (bookBlock.match(/btn\('返回'[^)]*\)/) || [''])[0]);
ok('bookView 返回按钮不再指向 home/books',
  !/btn\(\s*'返回'\s*,\s*'(home|books)'/.test(bookBlock));
ok('mybooks action 跳转到 #/mybooks',
  /case 'mybooks':[\s\S]{0,80}go\('#\/mybooks'\)/.test(app));

/* ---------- 行为级：vm 注入真实 bookView + btn ---------- */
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
  throw new Error('unbalanced function ' + name);
}
try {
  const code = [
    extractFunction(app, 'btn'),
    extractFunction(app, 'bookView'),
    'globalThis.__render = function(){ return bookView("b1"); };'
  ].join('\n');
  const ctx = {
    Store: {
      book: () => ({
        id: 'b1', title: '英语 八年级上册（外研版2024）', description: '',
        units: [{ id: 'u1', title: 'Unit 1: This is me', lessons: [{ id: 'l1', title: 'A red, red rose', words: [], phrases: [], sentences: [], texts: [] }] }]
      }),
      lessonProgress: () => ({ learnedPct: 0, learned: 0, total: 1, mastered: 0 })
    },
    emptyView: msg => '<div>' + msg + '</div>',
    esc: s => String(s == null ? '' : s),
    console: console
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const html = ctx.__render();
  const backBtn = html.match(/<button[^>]*class="btn[^"]*"[^>]*data-action="([^"]*)"[^>]*>返回<\/button>/);
  ok('渲染出的「返回」按钮 data-action=mybooks', !!backBtn && backBtn[1] === 'mybooks',
    backBtn ? backBtn[1] : 'no back button found');
} catch (e) {
  ok('行为级测试可执行', false, String(e && e.message || e));
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
