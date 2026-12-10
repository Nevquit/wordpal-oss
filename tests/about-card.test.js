/*
 * 设置页「版本信息 / 联系方式」单测：
 * 1. app.js 定义 APP_VERSION，且与 index.html 静态资源版本号一致；
 * 2. 设置页渲染版本信息与联系方式 QQ:416449541；
 * 3. 原有「保存设置」入口不受影响。
 * 运行：node tests/about-card.test.js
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

function buildContext() {
  const seed = {
    textbooks: [], library: [],
    users: [{ id: 'u1', name: 'student', password: '', settings: { volume: 1 }, progress: {}, errors: [], stats: [], exams: [], draft: null }],
    currentUserId: 'u1'
  };
  const storage = { english_learner_state_v1: JSON.stringify(seed) };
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
        querySelector(sel) { return makeEl('_' + sel); }, querySelectorAll() { return []; },
        setAttribute() {}, getAttribute() { return null; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    innerWidth: 1440,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
    FormData: function (form) { this.get = function (k) { return (form && form.values[k]) || ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; }, Blob: function () {},
    document: {
      getElementById: makeEl,
      createElement() { return makeEl('_new_' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; }, body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return context;
}

console.log('\n=== 设置页版本与联系方式测试 ===\n');

const appJS = read('js/app.js');
const indexHtml = read('index.html');
const ver = (indexHtml.match(/v=(2026\d{4}[a-z0-9]+)/) || [])[1] || '';

ok('index.html 定义了静态资源版本号', !!ver, ver);
ok('app.js 定义了 APP_VERSION 常量且与资源版本一致',
  new RegExp("APP_VERSION\\s*=\\s*['\"]" + ver + "['\"]").test(appJS), ver);

const ctx = buildContext();
const html = ctx.AppViews.settings();

ok('设置页含「版本信息」区块', html.indexOf('版本信息') >= 0);
ok('设置页展示当前版本号', !!ver && html.indexOf(ver) >= 0, ver);
ok('设置页指向侧栏联系方式入口', html.indexOf('联系方式') >= 0 && html.indexOf('侧栏') >= 0);
ok('联系方式已摘到独立页并保留 QQ', /QQ[:：]\s*416449541/.test(read('js/app.js')) && read('js/app.js').indexOf("case 'contact'") >= 0);
ok('保存设置入口仍然存在', html.indexOf('data-action="save-settings"') >= 0);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
