/*
 * 教材库 / 我的教材拆分单测（Node + vm，无浏览器依赖）。
 * 覆盖：
 *  - 教材页展示服务端全部教材并带导入按钮
 *  - 导入进入「我的教材」、去重、保留 id 与内容
 *  - 顶部导航含「我的教材」入口，我的教材页展示已导入教材
 *  - 「由管理端统一管理」类文案清理
 *  - 登录后教材写入教材库而非覆盖我的教材
 * 运行：node tests/library-import.test.js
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
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function tree(id, title) {
  return {
    id: id, title: title,
    units: [{
      id: 'u_' + id, title: 'Unit 1',
      lessons: [{
        id: 'l_' + id, title: 'Lesson 1',
        words: [{ id: 'w_' + id, en: 'apple', zh: '苹果' }],
        phrases: [], sentences: [],
        texts: []
      }]
    }]
  };
}
const trees = { bk_server: tree('bk_server', '服务端教材'), bk_other: tree('bk_other', '另一本教材') };

function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url) {
  if (url.endsWith('/health')) return res({ status: 'ok' });
  if (url.endsWith('/auth/login') || url.endsWith('/auth/register')) return res({ access_token: 'tok_srv', refresh_token: 'ref_srv' });
  if (url.endsWith('/auth/me')) return res({ id: 'u_srv', username: 'demo', name: 'demo', role: 'user' });
  if (url.endsWith('/textbooks')) return res([{ id: 'bk_server', title: '服务端教材' }, { id: 'bk_other', title: '另一本教材' }]);
  if (url.indexOf('/textbooks/bk_server/tree') >= 0) return res(trees.bk_server);
  if (url.indexOf('/textbooks/bk_other/tree') >= 0) return res(trees.bk_other);
  if (url.endsWith('/learning/progress')) return res({ items: [] });
  if (url.endsWith('/errors')) return res({ items: [] });
  if (url.indexOf('/stats/trend') >= 0) return res({ items: [] });
  if (url.endsWith('/exams/reports')) return res({ items: [] });
  return res({ ok: true });
}
function freshSeed() {
  return {
    textbooks: [], library: [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  };
}
function buildContext(seed) {
  const storage = { english_learner_state_v1: JSON.stringify(seed || freshSeed()) };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners, _q: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector(sel) { return this._q[sel] || (this._q[sel] = makeEl('_' + sel)); },
        querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {}, fetch: mockFetch,
    FormData: function (form) { this.get = function (k) { return (form && form.values[k]) || ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, createBiquadFilter() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; },
    Blob: function () {}, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    document: {
      getElementById: makeEl,
      createElement() { const e = makeEl('_new_' + Math.random()); return e; },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements };
}
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}
function fireSubmit(h, values) {
  const form = { id: 'auth-form', values: values };
  h.submit.slice().forEach(function (fn) { fn({ target: form, preventDefault() {} }); });
}

console.log('\n=== 教材库 / 我的教材拆分单元测试 ===\n');

(async function () {
  /* 1. 登录自动拉取写入教材库，不覆盖我的教材 */
  const one = buildContext();
  fireSubmit(one.handlers, { username: 'demo', password: '123456' });
  await wait(150);
  const Store = one.context.Store;
  ok('登录后教材库含全部服务端教材', Store.libraryBooks().length === 2, 'lib=' + Store.libraryBooks().length);
  ok('登录不自动把教材加入我的教材', Store.books().length === 0, 'books=' + Store.books().length);

  /* 2. 教材页：展示全部教材 + 导入按钮 + 无管理端字样 */
  one.context.AppViews.hash('#/books');
  const booksHtml = one.elements.app.innerHTML;
  ok('教材页展示全部教材', booksHtml.indexOf('服务端教材') >= 0 && booksHtml.indexOf('另一本教材') >= 0);
  ok('教材页带导入按钮', booksHtml.indexOf('import-book') >= 0 && booksHtml.indexOf('导入') >= 0);
  ok('教材页无刷新教材库按钮（静态图确认移除）', booksHtml.indexOf('textbook-pull') < 0);
  ok('教材页无「管理端统一」字样', booksHtml.indexOf('管理端统一') < 0 && booksHtml.indexOf('统一入库') < 0);

  /* 3. 导入进入我的教材：去重、保留 id 与内容 */
  fireClick(one.handlers, 'import-book', { book: 'bk_server' });
  ok('导入后我的教材含该书', Store.books().some(function (b) { return b.id === 'bk_server'; }));
  ok('重复导入被拒绝', Store.importBook('bk_server') === false);
  ok('导入保留教材内容与原 id', Store.book('bk_server').units[0].lessons[0].words[0].id === 'w_bk_server');
  ok('我的教材不含未导入教材', !Store.books().some(function (b) { return b.id === 'bk_other'; }));

  /* 4. 顶部导航含「我的教材」，我的教材页只显示已导入 */
  one.context.AppViews.hash('#/mybooks');
  const myHtml = one.elements.app.innerHTML;
  ok('顶部导航含我的教材入口', myHtml.indexOf('我的教材') >= 0);
  ok('我的教材页显示已导入教材', myHtml.indexOf('服务端教材') >= 0);
  ok('我的教材页不显示未导入教材', myHtml.indexOf('另一本教材') < 0);
  ok('我的教材页含进入教材按钮', myHtml.indexOf('open-book') >= 0);
  ok('我的教材页无「管理端统一」字样', myHtml.indexOf('管理端统一') < 0);

  /* 5. 教材内容查看页文案清理 */
  const manageHtml = one.context.AppViews.manage();
  ok('教材内容查看页无「统一入库」字样', manageHtml.indexOf('统一入库') < 0);
  ok('教材内容查看页无「管理后台统一导入」字样', manageHtml.indexOf('管理后台统一导入') < 0);
  ok('教材内容查看页无刷新教材库入口（静态图确认移除）', manageHtml.indexOf('textbook-pull') < 0);

  /* 6. 手动拉取入口已移除：点击不再触发拉取，教材库保持原样、不覆盖我的教材 */
  const two = buildContext();
  const libBefore = two.context.Store.libraryBooks().length;
  fireClick(two.handlers, 'textbook-pull');
  await wait(80);
  ok('移除后点击 textbook-pull 不再写入教材库', two.context.Store.libraryBooks().length === libBefore);
  ok('移除后我的教材不受影响', two.context.Store.books().length === 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
