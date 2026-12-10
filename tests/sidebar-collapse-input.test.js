/*
 * 侧栏折叠 + 青玉主题参考稿式还原 单测。
 * 契约：
 *  1) 侧栏可折叠/展开，状态本地持久化；切换只改 root class，不重绘整页、不改路由；
 *     移动端侧栏本就不渲染，折叠按钮不进底栏。
 *  2) 青玉令牌按 katong/wordpal_redesign.html 校正（--brand #4FB89E / --brand-deep #3A9C85）；
 *     整体背景三层渐变；默写输入区大字号居中 + 渐变下划线聚焦展开；
 *     保留逐词判分结构（dict-line.correct/.wrong），只换视觉不删功能。
 * 运行：node tests/sidebar-collapse-input.test.js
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
function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch (e) { return ''; }
}
function freshSeed() {
  return {
    textbooks: [], library: [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  };
}
function buildContext(width, seed) {
  const storage = { english_learner_state_v1: JSON.stringify(freshSeed()) };
  if (seed && seed.collapsed !== undefined) storage.wordpal_sidebar_collapsed_v1 = seed.collapsed ? '1' : '0';
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners, style: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector() { return null; }, querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const rootEl = { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval, innerWidth: width,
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
    FileReader: function () { this.readAsText = function () {}; }, Blob: function () {},
    document: {
      documentElement: rootEl,
      getElementById: makeEl,
      createElement() { return makeEl('_new_' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: makeEl('body')
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/user-content.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, storage, rootEl };
}
function sliceBranch(app, marker) {
  const start = app.indexOf(marker);
  if (start < 0) return '';
  const next = app.indexOf("case '", start + marker.length);
  return next < 0 ? app.slice(start, start + 900) : app.slice(start, next);
}

console.log('\n=== 侧栏折叠 + 参考稿输入风格测试 ===\n');

const app = read('js/app.js');
const base = read('css/base.css');
const jade = read('css/themes/jade.css');

/* ---------- 一、侧栏折叠 ---------- */
ok('侧栏折叠状态键独立持久化', /wordpal_sidebar_collapsed_v1/.test(app));
ok('侧栏 DOM 含折叠按钮 data-action="toggle-sidebar"', /data-action="toggle-sidebar"/.test(app));
ok('存在 toggle-sidebar 动作分支', /case 'toggle-sidebar'/.test(app));
const toggleBranch = sliceBranch(app, "case 'toggle-sidebar'");
ok('折叠切换不触发路由跳转', toggleBranch.indexOf('go(') < 0 && toggleBranch.indexOf('location.hash') < 0, toggleBranch.slice(0, 120));
ok('折叠切换不重绘整页', toggleBranch.indexOf('render()') < 0);
ok('折叠状态写入 localStorage', /const SIDEBAR_KEY\s*=\s*'wordpal_sidebar_collapsed_v1'/.test(app) && /setItem\(SIDEBAR_KEY/.test(app));
ok('折叠状态套用到 root class', /classList\.toggle\('sidebar-collapsed'/.test(app) || /SIDEBAR_KEY/.test(app) && /sidebar-collapsed/.test(app));
ok('启动时套用已保存折叠状态', /Sidebar\.apply\(\)/.test(app));
ok('首屏引导脚本提前套用折叠状态（不闪动）', (function () {
  const idx = read('index.html');
  return idx.indexOf('wordpal_sidebar_collapsed_v1') >= 0 && idx.indexOf("classList.add('sidebar-collapsed')") >= 0;
})());

const desktop = buildContext(1440);
ok('桌面端渲染侧栏折叠按钮', desktop.elements.app.innerHTML.indexOf('data-action="toggle-sidebar"') >= 0);
const phone = buildContext(390);
ok('移动端不渲染侧栏折叠按钮', phone.elements.app.innerHTML.indexOf('data-action="toggle-sidebar"') < 0);
ok('移动端仍保留六项底栏', ['#/home', '#/mybooks', '#/review', '#/errors', '#/exam', '#/stats'].every(function (h) { return phone.elements.app.innerHTML.indexOf('href="' + h + '"') >= 0; }));

/* 实际点击折叠：模拟事件委托 */
const before = desktop.context.location.hash;
const fakeEl = { dataset: { action: 'toggle-sidebar' }, tagName: 'BUTTON', closest() { return this; } };
desktop.handlers.click.forEach(function (fn) { fn({ target: fakeEl, preventDefault() {} }); });
ok('点击折叠后写入折叠偏好', desktop.storage.wordpal_sidebar_collapsed_v1 === '1', String(desktop.storage.wordpal_sidebar_collapsed_v1));
ok('点击折叠后页面未跳转', desktop.context.location.hash === before);
ok('再点一次可展开', (function () {
  desktop.handlers.click.forEach(function (fn) { fn({ target: fakeEl, preventDefault() {} }); });
  return desktop.storage.wordpal_sidebar_collapsed_v1 === '0';
})());

ok('base.css 含折叠态侧栏收窄样式', /html\.sidebar-collapsed\s+\.sidebar/.test(base));
ok('base.css 折叠态隐藏侧栏文字标签', /sidebar-collapsed[\s\S]{0,600}\.side-link span/.test(base) || /sidebar-collapsed[\s\S]{0,900}display:\s*none/.test(base));
ok('base.css 保留折叠按钮样式', /\.side-collapse-btn/.test(base));

/* ---------- 二、青玉主题按参考稿还原 ---------- */
ok('青玉令牌 --brand 对齐参考稿 #4FB89E', /--brand:\s*#4FB89E/i.test(jade));
ok('青玉令牌 --brand-deep 对齐参考稿 #3A9C85', /--brand-deep:\s*#3A9C85/i.test(jade));
ok('青玉令牌 --brand-soft 对齐参考稿 #E8F5F0', /--brand-soft:\s*#E8F5F0/i.test(jade));
ok('青玉令牌 --muted 为灰绿 #9AA8A3（非零透明）', /--muted:\s*#9AA8A3/i.test(jade));
const bodyBg = (jade.match(/--body-bg:\s*([^;]+);/) || [])[1] || '';
ok('整体背景为干净纯色（静态图确认，无渐变纹理）', !/gradient/.test(bodyBg) && /#F7FAF8/i.test(bodyBg), bodyBg);
ok('每个词槽独立下划线（逐词结构保留，柳叶共享层绘制）', /\.dict-line::after\s*\{[^}]*Q260 3 517 10/.test(base) && /slots\.map\(function[\s\S]{0,400}dict-line/.test(app));
ok('输入区聚焦高亮用 :focus-within', /:focus-within/.test(base + jade));
ok('聚焦时柳叶下划线高亮为 brand 色', /:focus-within\s+\.dict-line::after\s*\{[^}]*var\(--brand/.test(base));
ok('青玉输入词为大字号（>=40px）', (function () {
  const m = jade.match(/html\[data-theme="jade"\]\s+\.dict-word\s*\{[^}]*font-size:\s*(\d+)px/);
  return !!m && Number(m[1]) >= 40;
})());
ok('青玉下输入行居中', /html\[data-theme="jade"\]\s+\.dict-writing[\s\S]{0,200}justify-content:\s*center/.test(jade));
ok('青玉播放键为圆形 play-btn 54px', /html\[data-theme="jade"\]\s+\.tool-row\s+\.btn-primary[\s\S]{0,260}border-radius:\s*50%/.test(jade) || /\.dict-card[\s\S]{0,400}border-radius:\s*50%/.test(jade));

/* 功能保留：逐词判分结构不删 */
ok('保留逐词判分 correct 结构', /\.dict-line\.correct/.test(base));
ok('保留逐词判分 wrong 结构', /\.dict-line\.wrong/.test(base));
ok('青玉主题保留 dict-writing 输入容器', /html\[data-theme="jade"\][\s\S]{0,600}\.dict-writing/.test(jade));
ok('保留虚拟键盘渲染逻辑', /renderVirtualKeyboard\(\)/.test(app));

/* 默写页去白框：青玉主题下答题卡与键盘透明融入背景，保留功能结构 */
ok('青玉下默写卡去白底无边框', /html\[data-theme="jade"\][\s\S]{0,900}\.dict-card[\s\S]{0,300}background:\s*transparent/.test(jade) &&
  /html\[data-theme="jade"\][\s\S]{0,900}\.dict-card[\s\S]{0,300}border:\s*none/.test(jade));
ok('青玉下虚拟键盘去白框', /html\[data-theme="jade"\][\s\S]{0,1200}\.virtual-keyboard[\s\S]{0,300}background:\s*transparent/.test(jade) &&
  /html\[data-theme="jade"\][\s\S]{0,1200}\.virtual-keyboard[\s\S]{0,300}box-shadow:\s*none/.test(jade));
ok('青玉下默写卡与键盘去阴影', /html\[data-theme="jade"\][\s\S]{0,1400}box-shadow:\s*none/.test(jade));
ok('去白框仍保留 dict-card 与 virtual-keyboard 结构', /dict-card/.test(app) && /virtual-keyboard/.test(app));

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
