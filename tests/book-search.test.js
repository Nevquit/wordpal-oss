/*
 * 教材库 / 我的教材搜索单测（Node + vm）。
 *  - 教材库与我的教材顶栏含搜索框，按标题/副标题实时过滤
 *  - 空关键词显示全部；命中大小写/部分匹配
 *  - 暴露测试钩子 setBookQuery / setMyBookQuery 供断言过滤结果
 * 运行：node tests/book-search.test.js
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
console.log('\n=== 教材搜索单测 ===\n');

/* 1. 源码层 */
ok('教材库含搜索框 markup', /book-search/.test(app));
ok('我的教材含搜索框 markup', /mybook-search/.test(app));
ok('存在书籍搜索状态', /bookQuery|bookSearchQuery|BookSearch/.test(app));
ok('存在我的教材搜索状态', /myBookQuery|mybookQuery|MyBookSearch/.test(app));
ok('搜索输入事件接线', /data-action="' \+ id \+ '-input"/.test(app) && /t\.id === 'book-search'/.test(app));
ok('导出 setBookQuery 测试钩子', /setBookQuery/.test(app));
ok('导出 setMyBookQuery 测试钩子', /setMyBookQuery/.test(app));

/* 2. DOM 行为 */
const catalog = [
  { id: 'bk_pub', title: '官方英语教材', subtitle: '七年级上册', owner_label: '官方', visibility: 'public', accessible: true },
  { id: 'bk_math', title: '数学思维训练', subtitle: '八年级', owner_label: '官方', visibility: 'public', accessible: true },
  { id: 'bk_priv', title: '用户私有笔记', subtitle: '读书笔记', owner_label: 'alice', visibility: 'private', accessible: false }
];
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function buildContext() {
  const storage = { english_learner_state_v1: JSON.stringify({
    textbooks: [
      { id: 'bk_pub', title: '官方英语教材', subtitle: '七年级上册', units: [] },
      { id: 'bk_math', title: '数学思维训练', subtitle: '八年级', units: [] },
      { id: 'bk_priv', title: '用户私有笔记', subtitle: '读书笔记', units: [] }
    ], library: [],
    users: [{ id: 'u_local', name: 'student', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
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
  let html = one.elements.app.innerHTML || '';
  ok('教材库含搜索输入框', html.indexOf('book-search') >= 0);
  ok('初始显示全部教材', html.indexOf('官方英语教材') >= 0 && html.indexOf('数学思维训练') >= 0 && html.indexOf('用户私有笔记') >= 0);

  if (one.context.AppViews.setBookQuery) {
    one.context.AppViews.setBookQuery('数学');
    html = one.elements.app.innerHTML || '';
    ok('搜索“数学”命中对应教材', html.indexOf('数学思维训练') >= 0);
    ok('搜索“数学”隐藏未命中教材', html.indexOf('官方英语教材') < 0 && html.indexOf('用户私有笔记') < 0);
    one.context.AppViews.setBookQuery('不存在的教材');
    html = one.elements.app.innerHTML || '';
    ok('无命中时显示空提示', html.indexOf('没有找到') >= 0 || html.indexOf('未找到') >= 0 || html.indexOf('empty') >= 0);
    one.context.AppViews.setBookQuery('');
  } else ok('导出 setBookQuery', false);

  // 我的教材搜索
  one.context.AppViews.hash('#/mybooks');
  await wait(40);
  html = one.elements.app.innerHTML || '';
  ok('我的教材含搜索输入框', html.indexOf('mybook-search') >= 0);
  if (one.context.AppViews.setMyBookQuery) {
    one.context.AppViews.setMyBookQuery('数学');
    html = one.elements.app.innerHTML || '';
    ok('我的教材搜索命中', html.indexOf('数学思维训练') >= 0 && html.indexOf('官方英语教材') < 0);
    one.context.AppViews.setMyBookQuery('');
  } else ok('导出 setMyBookQuery', false);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
