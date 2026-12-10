/*
 * 邮箱提示单测：
 * 1. 找回密码页不再提示「未配置邮件时验证码直接显示」；
 * 2. 未绑定邮箱时顶栏「设置」入口显示小红点，点进去有「邮箱未注册」提示；已绑定则不显示。
 * 运行：node tests/email-hint.test.js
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

function buildContext(email) {
  const seed = {
    textbooks: [], library: [],
    users: [{ id: 'u1', name: 'student', password: '', settings: { volume: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null, email: email || '' }],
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
  return { context, handlers, elements, storage };
}

function settingsButtonOf(html) {
  const start = html.indexOf('data-nav="settings"');
  if (start < 0) return '';
  const open = html.lastIndexOf('<a ', start);
  const close = html.indexOf('</a>', start);
  return html.slice(open, close < 0 ? start + 200 : close + 4);
}

console.log('\n=== 邮箱提示测试 ===\n');

const appJS = read('js/app.js');
const coreJS = read('js/core.js');
const css = read('styles.css');

/* 1. 找回密码页去掉旧提示 */
ok('找回密码页无「未配置邮件验证码直接显示」提示', appJS.indexOf('服务端未配置邮件时') < 0);

/* 2. 邮箱字段从服务端同步到本地用户（判断依据） */
ok('登录信息同步 email 字段', /info\.email/.test(coreJS));

const apiJS = read('js/api-client.js');
const restoreFn = apiJS.slice(apiJS.indexOf('function restoreSession'), apiJS.indexOf('function scheduleImportedBooksPush'));
ok('启动恢复时刷新 auth/me（红点状态可靠）', /auth\/me/.test(restoreFn) && /upsertRemoteUser/.test(restoreFn));

/* 3. 顶栏设置入口红点：未绑定显示、已绑定隐藏 */
const noEmail = buildContext('');
const noEmailHtml = noEmail.elements['app'].innerHTML;
const btnNo = settingsButtonOf(noEmailHtml);
ok('未绑定邮箱时设置入口有红点标记', /email-dot/.test(btnNo), btnNo.slice(0, 160));
ok('未绑定邮箱时设置入口提示邮箱未注册', /邮箱未注册/.test(btnNo));

const hasEmail = buildContext('student@qq.com');
const hasEmailHtml = hasEmail.elements['app'].innerHTML;
const btnYes = settingsButtonOf(hasEmailHtml);
ok('已绑定邮箱时设置入口无红点', !/email-dot/.test(btnYes), btnYes.slice(0, 160));

/* 4. 设置页邮箱卡片明确提示未注册 */
const settingsHtml = hasEmail.context.AppViews.settings();
const boundHtml = noEmail.context.AppViews.settings();
ok('设置页已绑定时显示邮箱', settingsHtml.indexOf('student@qq.com') >= 0);
ok('设置页未绑定时提示邮箱未注册', boundHtml.indexOf('邮箱未注册') >= 0);

/* 5. 红点样式存在 */
ok('存在小红点样式', /\.email-dot[\s\S]{0,140}background/.test(css));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
