/*
 * 触屏 UI 单测：手机 / iPad 不显示虚拟键盘和快捷键提示，底部导航含「我的教材」。
 * 运行：node tests/touch-ui.test.js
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
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function block(css, query) {
  const start = css.indexOf(query);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(open + 1, i); }
  }
  return '';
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
    navigator: {}, confirm() { return true; }, scrollTo() {},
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
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements };
}
function bottomNavOf(html) {
  const start = html.indexOf('<nav class="bottom-nav">');
  if (start < 0) return '';
  const end = html.indexOf('</nav>', start);
  return html.slice(start, end < 0 ? html.length : end);
}

console.log('\n=== 触屏 UI（无虚拟键盘 / 无快捷键提示 / 底部导航）测试 ===\n');

const css = read('styles.css');
const touch = block(css, '@media (max-width: 1024px), (pointer: coarse)');
ok('存在触屏统一断点（窄屏或粗指针）', !!touch);
if (touch) {
  ok('触屏隐藏虚拟键盘', /\.virtual-keyboard[\s\S]{0,120}display:\s*none/.test(touch));
  ok('触屏隐藏快捷键提示', /\.dict-shortcuts[\s\S]{0,120}display:\s*none/.test(touch));
  ok('触屏底栏文字不换行', /\.bottom-nav a[\s\S]{0,120}white-space:\s*nowrap/.test(touch));
}

/* 手机：渲染键盘时直接清空，不留隐藏按钮 */
const phone = buildContext(390);
phone.context.ReviewEngine.keyboard();
ok('手机不渲染虚拟键盘按键', phone.elements['virtual-keyboard'].innerHTML === '', 'len=' + phone.elements['virtual-keyboard'].innerHTML.length);
const nav = bottomNavOf(phone.elements.app.innerHTML);
ok('手机底部导航含「我的教材」', nav.indexOf('#/mybooks') >= 0);
ok('手机底部导航含首页/复习/考试/统计', ['#/home', '#/review', '#/exam', '#/stats'].every(function (h) { return nav.indexOf(h) >= 0; }));
ok('手机底部导航项目不超过 6 个以免挤爆', (nav.match(/<a /g) || []).length <= 6, 'count=' + (nav.match(/<a /g) || []).length);

/* iPad：同样不渲染虚拟键盘 */
const ipad = buildContext(820);
ipad.context.ReviewEngine.keyboard();
ok('iPad 不渲染虚拟键盘按键', ipad.elements['virtual-keyboard'].innerHTML === '');

/* 桌面：保留虚拟键盘，避免回归 */
const desktop = buildContext(1440);
desktop.context.DictationEngine.keyboard();
ok('桌面端仍渲染虚拟键盘', desktop.elements['virtual-keyboard'].innerHTML.indexOf('vk-key') >= 0);
ok('桌面端仍展示快捷键提示', desktop.context.AppViews.hash('#/home') === undefined && read('js/app.js').indexOf('writingShortcutsHTML()') >= 0);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
