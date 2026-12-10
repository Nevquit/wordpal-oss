/*
 * 教材可见性语义 + 申请访问按钮置灰单测（Node + vm）。
 *  - 私有教材：全员在教材库可见、但不能导入
 *  - 「申请访问」按钮保留但 disabled，悬停/小字提示「私聊即将开通」
 *  - 教程页/教材库副标题说明公开可导入、私有不可导入
 * 运行：node tests/book-visibility.test.js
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

const app = read('js/app.js');
const textbookService = read('backend/app/services/textbook_service.py');

console.log('\n=== 教材可见性 + 申请访问按钮单测 ===\n');

/* ---------- 1. 源码层断言 ---------- */
ok('私有教材标注「仅作者可导入」或「不可导入」', /仅作者可导入|不可导入/.test(app));
ok('申请访问按钮可点击（无 disabled）', !/btn\('申请访问'[\s\S]{0,160}disabled/.test(app));
ok('申请访问提示发给作者', /发送给.{0,8}作者|作者.{0,8}(查看|收到)/.test(app));
ok('申请弹窗说明作者可见', /作者登录后可查看|作者会收到/.test(app));
ok('请求访问接口仍复用 requestAccess', /requestAccess\(bookId, reason\)/.test(read('js/api-client.js')));
ok('私有教材不再走「导入」按钮分支', !/私有[\s\S]{0,200}action = btn\('导入'/.test(app));
ok('教程页说明公开可导入', /公开[\s\S]{0,200}导入/.test(app));
ok('教程页说明私有不可导入', /私有[\s\S]{0,200}(不可导入|仅作者|仅自己)/.test(app));
ok('后端 catalog 仍返回全部教材', /def catalog[\s\S]{0,300}list_books/.test(textbookService));

/* ---------- 2. DOM 渲染断言 ---------- */
const catalog = [
  { id: 'bk_pub', title: '官方英语教材', owner_label: '官方', visibility: 'public', accessible: true },
  { id: 'bk_math', title: '数学思维训练', owner_label: '官方', visibility: 'public', accessible: true },
  { id: 'bk_priv', title: '用户私有笔记', owner_label: 'alice', visibility: 'private', accessible: false }
];
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function buildContext() {
  const storage = { english_learner_state_v1: JSON.stringify({
    textbooks: [], library: [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  }) };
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
    location: { hash: '#/books', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch: function (url) {
      if (url.indexOf('/health') >= 0) return res({ status: 'ok' });
      if (url.indexOf('/auth/login') >= 0 || url.indexOf('/auth/register') >= 0) return res({ access_token: 'tok', refresh_token: 'ref' });
      if (url.indexOf('/auth/me') >= 0) return res({ id: 'u_local', username: 'student', role: 'user' });
      if (url.indexOf('/textbooks/catalog') >= 0) return res(catalog);
      if (url.indexOf('/textbooks/') >= 0 && url.indexOf('/tree') >= 0) return res({ id: 'x', title: 'x', units: [] });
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

(async function () {
  const one = buildContext();
  one.context.AppViews.hash('#/books');
  await wait(80);
  const html = one.elements.app.innerHTML || '';
  ok('教材库渲染私有教材', html.indexOf('用户私有笔记') >= 0);
  ok('私有教材显示申请访问按钮', html.indexOf('申请访问') >= 0);
  ok('申请访问按钮可点击（无 disabled）', !/data-action="request-access"[^>]*disabled/.test(html));
  ok('申请按钮提示改为发给作者', !/私聊即将开通/.test(html));
  ok('私有教材显示不可导入标签', html.indexOf('仅作者可导入') >= 0 || html.indexOf('不可导入') >= 0);
  ok('教材库副标题说明申请发给作者', /申请访问|申请授权|向作者/.test(html));
  ok('公开教材显示导入按钮', html.indexOf('data-action="import-book"') >= 0);

  // 点击申请访问 → 打开弹窗
  const btnEl = { dataset: { action: 'request-access', book: 'bk_priv' }, tagName: 'BUTTON', closest() { return this; }, preventDefault() {} };
  one.handlers.click.slice().forEach(function (fn) { fn({ target: btnEl, preventDefault() {} }); });
  await wait(20);
  ok('点击申请访问打开弹窗', /申请访问教材|申请理由/.test((one.elements['modal-root'] || {}).innerHTML || ''), (one.elements['modal-root'] || {}).innerHTML);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
