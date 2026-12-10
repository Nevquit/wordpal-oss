/*
 * 侧栏状态栏消息入口单测（红灯）：
 * 1. side-foot 内新增消息入口，指向 #/messages，未读时显红色数字红点；
 * 2. 红点常驻渲染 + hidden 控制显隐，轮询同步更新所有红点（状态栏 + 我的页）；
 * 3. 折叠侧栏时红点仍可见（绝对定位到图标右上）。
 * 运行：node tests/sidebar-message-entry.test.js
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
function freshSeed() {
  return {
    textbooks: [], library: [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  };
}
function buildContext(width) {
  const storage = { english_learner_state_v1: JSON.stringify(freshSeed()) };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners,
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector(sel) { return makeEl('_' + sel); }, querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    innerWidth: width,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {}, alert() {},
    fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
    FormData: function (form) { this.get = function (k) { return (form && form.values[k]) || ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, createBiquadFilter() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; },
    Blob: function () {},
    document: {
      getElementById: makeEl,
      createElement() { return makeEl('_new_' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/user-content.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements };
}
function footOf(html) {
  const start = html.indexOf('class="side-foot"');
  if (start < 0) return '';
  const end = html.indexOf('</aside>', start);
  return html.slice(start, end < 0 ? html.length : end);
}

console.log('\n=== 侧栏状态栏消息入口测试 ===\n');

const app = read('js/app.js');
const base = read('css/base.css');

/* ---------- 1. 源码结构 ---------- */
ok('side-foot 内含消息入口指向消息页', /side-foot[\s\S]{0,600}href="#\/messages"/.test(app) || /side-foot[\s\S]{0,800}data-nav="messages"/.test(app));
ok('消息入口带 data-msg-badge 红点', /data-msg-badge/.test(app));
ok('红点常驻渲染并用 hidden 控制显隐', /msg-badge' \+ [^;]*hidden/.test(app));
ok('轮询用 querySelectorAll 同步所有红点', /querySelectorAll\('\[data-msg-badge\]'\)/.test(app));
ok('CSS 定义 msg-badge.hidden 隐藏', /\.msg-badge\.hidden\s*\{[^}]*display:\s*none/.test(base));
ok('折叠侧栏时消息红点绝对定位可见', /sidebar-collapsed[\s\S]{0,300}side-msg-link[\s\S]{0,200}msg-badge/.test(base));
ok('侧栏消息入口有相对定位容器', /\.side-msg-link\s*\{[^}]*position:\s*relative/.test(base));

/* ---------- 2. DOM 渲染 ---------- */
const ctx = buildContext(1440);
const html = ctx.elements.app.innerHTML;
const foot = footOf(html);
ok('状态栏渲染消息入口链接', foot.indexOf('href="#/messages"') >= 0, foot.slice(0, 200));
ok('消息入口在状态栏（主题/设置/联系方式同块）', foot.indexOf('data-nav="messages"') >= 0 || foot.indexOf('href="#/messages"') >= 0);
ok('未读为 0 时红点带 hidden class', /class="msg-badge hidden"\s+data-msg-badge/.test(foot), foot.slice(0, 260));
ok('消息入口文案为「消息」', /<span>消息<\/span>/.test(foot));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
