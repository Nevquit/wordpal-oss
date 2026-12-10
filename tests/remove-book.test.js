/*
 * 我的教材「删除已导入教材」单测（Node + vm）。
 *  - Store.removeBook 精确移除一本已导入教材，不影响教材库与其他教材
 *  - 学习进度（progress）按 itemId 存储，删除教材不清除进度
 *  - 我的教材卡片含删除按钮，点击弹确认，确认后移除并提示
 *  - 云端同步写入方法包含 removeBook（删除后同步服务端）
 * 运行：node tests/remove-book.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

const core = read('js/core.js');
const apiClient = read('js/api-client.js');
const app = read('js/app.js');

console.log('\n=== 删除已导入教材单测 ===\n');

/* 1. 源码接线 */
ok('Store 导出 removeBook', /removeBook:\s*removeBook/.test(core));
ok('removeBook 复用 pruneBooks 精确移除', /function removeBook[\s\S]{0,120}pruneBooks/.test(core));
ok('云端同步包装含 removeBook', /\[[^\]]*'removeBook'[^\]]*\]/.test(apiClient));
ok('删除后触发 imported-books 同步', /removeBook[\s\S]{0,200}scheduleImportedBooksPush/.test(apiClient));
ok('我的教材卡片含删除按钮', /remove-book/.test(app));
ok('删除处理分支存在', /case 'remove-book'/.test(app));

/* 2. vm 行为 */
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function buildContext() {
  const seed = {
    textbooks: [
      { id: 'bk_a', title: '教材A', subtitle: '', units: [{ id: 'u1', title: 'U', lessons: [{ id: 'l1', title: 'L', words: [{ id: 'w1', en: 'apple', zh: '苹果' }], phrases: [], sentences: [], texts: [] }] }] },
      { id: 'bk_b', title: '教材B', subtitle: '', units: [] }
    ],
    library: [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: { w1: { learned: true } }, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  };
  const storage = { english_learner_state_v1: JSON.stringify(seed) };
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
    location: { hash: '#/mybooks', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch: function (url) {
      if (url.indexOf('/health') >= 0) return res({ status: 'ok' });
      if (url.indexOf('/auth/me') >= 0) return res({ id: 'u_local', username: 'student', role: 'user' });
      if (url.indexOf('/textbooks/catalog') >= 0) return res([]);
      if (url.indexOf('/textbooks') >= 0) return res([]);
      if (url.indexOf('/learning/progress') >= 0 || url.indexOf('/errors') >= 0 || url.indexOf('/stats/') >= 0 || url.indexOf('/exams/') >= 0) return res({ items: [] });
      return res({ ok: true });
    },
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
    vm.runInContext(read(f), context, { filename: f });
  });
  return { context, handlers, elements };
}
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

(async function () {
  const one = buildContext();
  const Store = one.context.Store;
  ok('初始含两本教材', Store.books().length === 2);

  // Store.removeBook 精确移除
  const before = JSON.parse(one.context.localStorage.getItem('english_learner_state_v1'));
  const progressBefore = JSON.stringify(before.users[0].progress);
  ok('removeBook 返回 true', Store.removeBook('bk_a') === true);
  ok('移除后仅剩教材B', Store.books().length === 1 && Store.books()[0].id === 'bk_b');
  ok('重复移除返回 false', Store.removeBook('bk_a') === false);
  const after = JSON.parse(one.context.localStorage.getItem('english_learner_state_v1'));
  ok('删除教材保留学习进度', JSON.stringify(after.users[0].progress) === progressBefore && after.users[0].progress.w1.learned === true);

  // 我的教材页含删除按钮
  const two = buildContext();
  two.context.AppViews.hash('#/mybooks');
  await wait(30);
  const html = two.elements.app.innerHTML;
  ok('我的教材卡片含删除按钮', html.indexOf('remove-book') >= 0 && html.indexOf('删除') >= 0);

  // 点击删除 → 确认弹窗 → 执行
  fireClick(two.handlers, 'remove-book', { book: 'bk_a' });
  await wait(20);
  const modal = two.elements['modal-root'];
  const modalHTML = modal ? modal.innerHTML : '';
  ok('删除弹确认提示', /删除已导入教材/.test(modalHTML) && /学习进度/.test(modalHTML));
  // 触发 openModal 的确认按钮监听器
  const saveEl = modal && modal._q && modal._q['[data-action="modal-save"]'];
  const saveListener = saveEl && saveEl._listeners && saveEl._listeners.click && saveEl._listeners.click[0];
  ok('确认按钮已绑定', typeof saveListener === 'function');
  if (saveListener) saveListener({ target: saveEl });
  await wait(20);
  ok('确认后教材被移除', !two.context.Store.books().some(function (b) { return b.id === 'bk_a'; }));

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
