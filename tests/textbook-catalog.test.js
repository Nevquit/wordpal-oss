/*
 * 教材目录单测（Node + vm）：教材库展示全部教材，标注 owner/公私，私有未授权提供申请访问。
 * 运行：node tests/textbook-catalog.test.js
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

const catalog = [
  { id: 'bk_pub', title: '官方英语教材', owner_label: '官方', visibility: 'public', accessible: true },
  { id: 'bk_priv', title: '用户私有教材', owner_label: 'alice', visibility: 'private', accessible: false },
  { id: 'bk_mine', title: '我的投稿教材', owner_label: 'bob', visibility: 'private', accessible: true }
];
const calls = [];
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url, options) {
  calls.push({ url: url, method: (options && options.method) || 'GET', body: options && options.body });
  if (url.endsWith('/health')) return res({ status: 'ok' });
  if (url.indexOf('/auth/login') >= 0 || url.indexOf('/auth/register') >= 0) return res({ access_token: 'tok_c', refresh_token: 'ref_c' });
  if (url.indexOf('/auth/me') >= 0) return res({ id: 'u_bob', username: 'bob', name: 'bob', role: 'user' });
  if (url.indexOf('/textbooks/catalog') >= 0) return res(catalog);
  if (url.indexOf('/access-request') >= 0) return res({ id: 'req_1', status: 'pending' }, 201);
  if (url.indexOf('/textbooks/') >= 0 && url.indexOf('/tree') >= 0) return res({ id: 'x', title: 'x', units: [] });
  if (url.indexOf('/textbooks') >= 0) return res([{ id: 'bk_pub', title: '官方英语教材' }, { id: 'bk_mine', title: '我的投稿教材' }]);
  if (url.indexOf('/learning/progress') >= 0) return res({ items: [] });
  if (url.indexOf('/errors') >= 0) return res({ items: [] });
  if (url.indexOf('/stats/') >= 0) return res({ items: [] });
  if (url.indexOf('/exams/') >= 0) return res({ items: [] });
  return res({ ok: true });
}
function freshSeed() {
  return {
    textbooks: [], library: [], users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  };
}
function buildContext() {
  const storage = { english_learner_state_v1: JSON.stringify(freshSeed()) };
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

console.log('\n=== 教材目录单测 ===\n');

(async function () {
  const one = buildContext();
  const ApiClient = one.context.ApiClient;

  ok('ApiClient 提供目录接口', typeof ApiClient.catalogBooks === 'function');
  ok('ApiClient 提供访问申请接口', typeof ApiClient.requestAccess === 'function');

  const rows = await ApiClient.catalogBooks();
  ok('目录接口返回全部教材', Array.isArray(rows) && rows.length === 3);

  await ApiClient.requestAccess('bk_priv', '课程需要');
  const reqCall = calls.filter(function (c) { return c.url.indexOf('/access-request') >= 0 && c.method === 'POST'; }).pop();
  ok('申请访问调用 POST 接口', !!reqCall && reqCall.url.indexOf('bk_priv') >= 0);

  one.context.AppViews.hash('#/books');
  await wait(80);
  const html = one.elements.app.innerHTML || '';
  ok('教材库展示全部教材（含未授权的私有教材）', html.indexOf('官方英语教材') >= 0 && html.indexOf('用户私有教材') >= 0);
  ok('教材库标注 owner（官方 / 具体用户）', html.indexOf('官方') >= 0 && html.indexOf('alice') >= 0);
  ok('教材库标注公开/私有', html.indexOf('公开') >= 0 && html.indexOf('私有') >= 0);
  ok('未授权私有教材显示申请访问按钮', html.indexOf('request-access') >= 0 && html.indexOf('bk_priv') >= 0);
  ok('已授权教材显示导入或已导入按钮', html.indexOf('import-book') >= 0 || html.indexOf('已导入') >= 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
