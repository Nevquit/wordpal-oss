/*
 * 移动端导航内容对齐桌面：手机/iPad 用「底栏快捷项 + 完整导航抽屉」，
 * 抽屉复用桌面侧栏的全部入口（学习 / 创作 / 消息 / 主题 / 设置 / 联系 / 我的主页）。
 * 运行：node tests/mobile-nav-parity.test.js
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
        setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; },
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
      body: body,
      documentElement: { classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, dataset: {} }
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

// 桌面侧栏的全部入口（与 NAV_LEARN + NAV_CREATE + side-foot 对齐）
const DESKTOP_HREFS = [
  '#/home', '#/books', '#/mybooks', '#/errors', '#/review', '#/exam', '#/stats',
  '/chinese/', '#/upload', '#/mycontent',
  '#/messages', '#/settings', '#/contact', '#/me'
];
function drawerOf(html) {
  const start = html.indexOf('id="mobile-nav"');
  if (start < 0) return '';
  const end = html.indexOf('</div></div>', start);
  return html.slice(start, end < 0 ? html.length : end + 12);
}

console.log('\n=== 移动端导航内容对齐桌面测试 ===\n');

const app = read('js/app.js');
const base = read('css/base.css');

/* 源码级：抽屉存在且复用桌面侧栏 */
ok('底栏含打开完整导航的「全部」入口', /function bottomNav[\s\S]{0,1600}toggle-mobile-nav/.test(app));
ok('渲染时生成移动端导航抽屉', /mobileNavHTML|id="mobile-nav"/.test(app));
ok('抽屉复用桌面侧栏内容（sidebar）', /function mobileNavHTML[\s\S]{0,700}sidebar\(/.test(app));
ok('存在开关抽屉的事件处理', /case 'toggle-mobile-nav'/.test(app) && /case 'close-mobile-nav'/.test(app));
ok('抽屉内点击导航后自动收起', /mobile-nav[\s\S]{0,400}close-mobile-nav|closeMobileNav[\s\S]{0,200}href/.test(app));

/* CSS：抽屉布局与触屏显示 */
ok('CSS 定义抽屉面板样式', /\.mobile-nav-panel\s*\{/.test(base));
ok('触屏断点显示抽屉', /@media \(max-width: 1024px\), \(pointer: coarse\)[\s\S]{0,900}\.mobile-nav\s*\{[\s\S]{0,200}display:\s*(flex|block)/.test(base));
ok('抽屉面板默认隐藏（避免桌面残留）', /\.mobile-nav\s*\{[^}]*visibility:\s*hidden|\.mobile-nav\s*\{[^}]*display:\s*none/.test(base));

/* 行为级：手机 390px */
const phone = buildContext(390);
phone.context.AppViews.hash('#/home');
const phoneHTML = phone.elements.app.innerHTML;
ok('手机渲染完整导航抽屉', phoneHTML.indexOf('id="mobile-nav"') >= 0);
const phoneDrawer = drawerOf(phoneHTML);
DESKTOP_HREFS.forEach(function (h) {
  ok('手机抽屉含桌面入口 ' + h, phoneDrawer.indexOf('href="' + h + '"') >= 0);
});
ok('手机抽屉含主题切换', phoneDrawer.indexOf('open-themes') >= 0);
ok('手机抽屉含消息未读角标位', phoneDrawer.indexOf('data-msg-badge') >= 0);

/* 行为级：iPad 820px */
const ipad = buildContext(820);
ipad.context.AppViews.hash('#/home');
const ipadHTML = ipad.elements.app.innerHTML;
ok('iPad 渲染完整导航抽屉', ipadHTML.indexOf('id="mobile-nav"') >= 0);
const ipadDrawer = drawerOf(ipadHTML);
ok('iPad 抽屉含语文独立路径', ipadDrawer.indexOf('href="/chinese/"') >= 0);
ok('iPad 抽屉含创作入口', ipadDrawer.indexOf('#/upload') >= 0 && ipadDrawer.indexOf('#/mycontent') >= 0);

/* 行为级：桌面 1440px 不受影响 */
const desktop = buildContext(1440);
desktop.context.AppViews.hash('#/home');
const desktopHTML = desktop.elements.app.innerHTML;
ok('桌面不渲染移动抽屉', desktopHTML.indexOf('id="mobile-nav"') < 0);
ok('桌面保留原侧栏', desktopHTML.indexOf('class="sidebar"') >= 0);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
