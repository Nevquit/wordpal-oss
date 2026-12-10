/*
 * 双主题切换单测：经典奶油主题 + 青玉成熟主题，入口在左侧栏，
 * 切换只改外观不改功能/路由，偏好本地持久化并在启动时套用。
 * 运行：node tests/theme-switch.test.js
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
function freshSeed() {
  return {
    textbooks: [], library: [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  };
}
function buildContext(width, seedTheme) {
  const storage = { english_learner_state_v1: JSON.stringify(freshSeed()) };
  if (seedTheme) storage.wordpal_theme_v1 = seedTheme;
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
  const rootClassList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  const rootEl = { dataset: {}, classList: rootClassList };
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
      documentElement: rootEl,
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
  return { context, handlers, elements, storage, rootClassList, rootEl };
}

console.log('\n=== 双主题切换测试 ===\n');

const app = read('js/app.js');
const css = read('styles.css');
const index = read('index.html');
const desktop = buildContext(1440);
const html = desktop.elements.app.innerHTML;
const sideStart = html.indexOf('<aside class="sidebar">');
const side = html.slice(sideStart, html.indexOf('</aside>', sideStart));

/* 入口在左侧栏 */
ok('侧栏含主题切换入口', /data-action="open-themes"/.test(side));
ok('主题入口显示当前主题名', /经典|青玉/.test(side));
ok('主题入口带图标', /data-action="open-themes"[\s\S]{0,300}<svg|open-themes[\s\S]{0,200}icon\(/.test(app));
/* 手机端主题入口在完整导航抽屉内（与桌面侧栏内容一致），不塞进底栏 */
const phone = buildContext(390);
const phoneHTML = phone.elements.app.innerHTML;
ok('手机端主题入口在完整导航抽屉内', phoneHTML.indexOf('id="mobile-nav"') >= 0 && phoneHTML.indexOf('data-action="open-themes"') > phoneHTML.indexOf('id="mobile-nav"'));
ok('手机底栏保留高频快捷项与全部入口', ['#/home', '#/mybooks', '#/review', '#/exam', '#/stats'].every(function (h) { return phoneHTML.indexOf('href="' + h + '"') >= 0; }) && /data-action="toggle-mobile-nav"/.test(phoneHTML));

/* 切换行为 */
ok('存在 open-themes 与 select-theme 动作分支', /case 'open-themes'/.test(app) && /case 'select-theme'/.test(app));
ok('主题偏好用 localStorage 键持久化', /wordpal_theme_v1/.test(app));
ok('选择主题只改外观、不触发路由跳转', /case 'select-theme'[\s\S]{0,500}(?!go\(#)/.test(app));
ok('启动时套用已保存主题', /Theme\.apply\(\)/.test(app) && /wordpal_theme_v1/.test(app));

/* 样式：两套主题共存 */
ok('默认主题变量保留（奶油底 + 粗描边）', /:root\s*\{[^}]*--cream:\s*#fff9ef[^}]*--shadow:\s*6px 6px 0/s.test(css));
ok('青玉主题覆盖变量', /theme-jade[^{]*\{[^}]*--cream:\s*#FAF9F6/i.test(css));
ok('青玉主题覆盖主色为青玉绿', /theme-jade[\s\S]{0,400}--jade:\s*#3E9C86/i.test(css));
ok('青玉主题去掉粗描边（1px 细边）', /theme-jade[\s\S]{0,1800}border-width:\s*1px/i.test(css));
ok('青玉主题使用柔和阴影', /theme-jade[\s\S]{0,1800}box-shadow:\s*0\s+\d+px\s+\d+px\s+rgba/i.test(css));
ok('青玉主题去掉波点背景', /theme-jade[\s\S]{0,1800}\.theme-jade\s+body::before[\s\S]{0,120}display:\s*none/i.test(css) || /theme-jade[\s\S]{0,2600}body::before[\s\S]{0,120}display:\s*none/i.test(css));

/* 首屏引导：在样式加载前套用主题 */
ok('index 在样式加载前套用主题', index.indexOf('wordpal_theme_v1') >= 0 && index.indexOf('wordpal_theme_v1') < index.indexOf('css/base.css'));

/* 实际切换：先打开面板，再点选主题 */
const before = desktop.context.location.hash;
const clickHandlers = desktop.handlers.click;
const openEl = { dataset: { action: 'open-themes' }, tagName: 'BUTTON', closest() { return this; } };
clickHandlers.forEach(function (fn) { fn({ target: openEl, preventDefault() {} }); });
ok('点击主题入口打开选择面板', Object.keys(desktop.elements).some(function (k) {
  return /data-select-theme/.test(desktop.elements[k].innerHTML || '');
}));
/* 真实 DOM 面板选项必须带 data-action，否则全局点击委托匹配不到、点了没反应 */
ok('主题面板选项带 data-action=select-theme（点击委托可命中）', (function () {
  const panels = Object.keys(desktop.elements).map(function (k) { return desktop.elements[k].innerHTML || ''; })
    .filter(function (h) { return /data-select-theme/.test(h); });
  return panels.length > 0 && panels.some(function (h) {
    return /data-action="select-theme"[^>]*data-theme=/.test(h) ||
      /data-theme="[^"]+"[^>]*data-action="select-theme"/.test(h);
  });
})());
const pickJade = { dataset: { action: 'select-theme', theme: 'jade' }, tagName: 'DIV', closest() { return this; } };
clickHandlers.forEach(function (fn) { fn({ target: pickJade, preventDefault() {}, stopPropagation() {} }); });
ok('点选青玉后写入偏好', desktop.storage.wordpal_theme_v1 === 'jade');
ok('点选主题后页面未跳转', desktop.context.location.hash === before);
ok('可再切回经典', (function () {
  const pickClassic = { dataset: { action: 'select-theme', theme: 'classic' }, tagName: 'DIV', closest() { return this; } };
  clickHandlers.forEach(function (fn) { fn({ target: pickClassic, preventDefault() {}, stopPropagation() {} }); });
  return desktop.storage.wordpal_theme_v1 === 'classic';
})());

/* 保存的主题在启动时生效 */
const seeded = buildContext(1440, 'jade');
ok('已保存 jade 时启动时给 html 设 data-theme', seeded.rootEl.dataset.theme === 'jade');

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
