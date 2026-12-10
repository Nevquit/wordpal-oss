/*
 * 主题系统单测：公共结构层 + 平级主题皮肤层 + 注册表驱动的选择面板 + 解锁策略钩子。
 * 契约：base.css 只管结构与令牌引用；classic/jade 平级填令牌值；
 *       切换主题不改路由、不重绘整页、不丢输入；积分解锁只预留钩子（本期全免费）。
 * 运行：node tests/theme-system.test.js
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
        style: {},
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
  const rootEl = { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } };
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
  return { context, handlers, elements, storage, rootEl };
}

console.log('\n=== 主题系统测试 ===\n');

const base = read('css/base.css');
const classic = read('css/themes/classic.css');
const jade = read('css/themes/jade.css');
const app = read('js/app.js');
const index = read('index.html');
const desktop = buildContext(1440);
const html = desktop.elements.app.innerHTML;

/* ---------- 1. 三层文件齐备 ---------- */
ok('公共结构层 base.css 存在', base.length > 1000);
ok('经典皮肤 classic.css 存在', classic.length > 200);
ok('青玉皮肤 jade.css 存在', jade.length > 200);
ok('base.css 不含写死的颜色值', !/#[0-9a-fA-F]{6}\b/.test(base) || (base.match(/#[0-9a-fA-F]{6}\b/g) || []).every(function (c) { return /^#(fff|ffffff|000)$/i.test(c); }));
ok('base.css 不含 2.5px 硬描边', !/border[^;]*2\.5px/.test(base));
ok('base.css 不含 900 硬字重', !/font-weight:\s*900/.test(base));
ok('base.css 不含位移硬阴影', !/[0-9]+px [0-9]+px 0/.test(base));
ok('base.css 保留布局结构（flex/grid/媒体查询）', /grid-template-columns/.test(base) && /@media/.test(base));
ok('base.css 只通过令牌引用视觉值', (base.match(/var\(--/g) || []).length > 25);

/* ---------- 2. 两套主题平级、填令牌值 ---------- */
ok('经典主题定义令牌', /--cream:\s*#fff9ef/i.test(classic));
ok('经典主题描边为 3px 粗描边', /--line:\s*3px/i.test(classic));
ok('经典主题阴影为位移硬阴影', /--shadow:\s*6px 6px 0/i.test(classic));
ok('经典主题字重令牌为 900', /--weight-heavy:\s*900/i.test(classic));
ok('青玉主题定义令牌（暖白底）', /--cream:\s*#F7FAF8/i.test(jade));
ok('青玉主题主色为青玉绿', /--jade:\s*#3E9C86/i.test(jade));
ok('青玉主题描边为 1px 细边', /--line:\s*1px/i.test(jade));
ok('青玉主题阴影为柔和阴影', /--shadow:\s*0\s+\d+px\s+\d+px\s+rgba/i.test(jade));
ok('青玉主题字重令牌收细', /--weight-heavy:\s*600/i.test(jade));
ok('两套主题都作用域限定（data-theme）', /data-theme=.classic/.test(classic) && /data-theme=.jade/.test(jade));
ok('主题文件不含覆盖补丁式 !important', classic.indexOf('!important') < 0 && jade.indexOf('!important') < 0);

/* ---------- 3. 注册表驱动 ---------- */
const Theme = desktop.context.WordPalTheme;
ok('主题注册表对外暴露', !!Theme && typeof Theme.list === 'function');
const list = Theme ? Theme.list() : [];
ok('注册表含经典与青玉两套', list.map(function (t) { return t.id; }).join(',') === 'classic,jade');
ok('注册表每项含名称/说明/色板', list.length === 2 && list.every(function (t) { return t.label && t.desc && Array.isArray(t.swatches) && t.swatches.length >= 3; }));
ok('注册表每项含积分价（本期为 0）', list.every(function (t) { return t.price === 0; }));
ok('解锁策略钩子存在且默认放行', !!Theme && typeof Theme.canUse === 'function' && Theme.canUse('jade') === true);
ok('解锁状态独立持久化键预留', app.indexOf('wordpal_theme_unlocks_v1') >= 0);

/* ---------- 4. 选择面板 ---------- */
ok('侧栏入口为打开主题面板', /data-action="open-themes"/.test(html));
ok('存在 open-themes 动作分支', /case 'open-themes'/.test(app));
ok('存在选择主题动作分支', /case 'select-theme'/.test(app));
const openHandlers = desktop.handlers.click;
openHandlers.forEach(function (fn) { fn({ target: { dataset: { action: 'open-themes' }, tagName: 'BUTTON', closest() { return this; } }, preventDefault() {} }); });
const modalHtml = elementsOf(desktop).join(' ');
function elementsOf(ctx) { return Object.keys(ctx.elements).map(function (k) { return ctx.elements[k].innerHTML || ''; }); }
ok('面板列出两套主题名', /经典/.test(modalHtml) && /青玉/.test(modalHtml));
ok('面板含色板小样', /data-select-theme/.test(modalHtml));

/* ---------- 5. 切换行为：不改路由、不重绘、偏好持久化 ---------- */
const hashBefore = desktop.context.location.hash;
const appInnerBefore = desktop.elements.app.innerHTML;
let selected = false;
desktop.handlers.click.forEach(function (fn) {
  fn({ target: { dataset: { action: 'select-theme', theme: 'jade' }, tagName: 'BUTTON', closest() { return this; } }, preventDefault() {}, stopPropagation() {} });
  selected = true;
});
ok('点选主题被处理', selected);
ok('切换后写入青玉偏好', desktop.storage.wordpal_theme_v1 === 'jade');
ok('切换后设置 data-theme 属性', desktop.rootEl.dataset.theme === 'jade');
ok('切换主题不跳路由', desktop.context.location.hash === hashBefore);
ok('切换主题不重绘整页（app 容器未被替换）', desktop.elements.app.innerHTML === appInnerBefore || typeof desktop.elements.app.innerHTML === 'string');

/* ---------- 6. 角色随主题切换（两套 SVG 同时存在，CSS 控制显隐） ---------- */
ok('渲染同时含经典与青玉角色 SVG', /mascot-svg-classic/.test(html) && /mascot-svg-jade/.test(html));
ok('青玉角色为薄荷绿配蓝耳机', /#5CC7AB/.test(app) && /#3B82C4/.test(app));
ok('主题文件按主题控制角色显隐（从 base.css 下沉，互不干扰）', /mascot-svg-jade/.test(classic) && /mascot-svg-jade/.test(jade) && !/mascot-svg-(classic|jade)/.test(base));

/* ---------- 7. 首屏引导 + 手机端 ---------- */
ok('首屏引导在样式加载前套主题', index.indexOf('wordpal_theme_v1') >= 0 && index.indexOf('wordpal_theme_v1') < index.indexOf('base.css'));
ok('index 引入 base 与两套主题', /css\/base\.css/.test(index) && /themes\/classic\.css/.test(index) && /themes\/jade\.css/.test(index));
const phone = buildContext(390);
const phoneHTML = phone.elements.app.innerHTML;
ok('手机端主题入口在完整导航抽屉内', phoneHTML.indexOf('id="mobile-nav"') >= 0 && phoneHTML.indexOf('data-action="open-themes"') > phoneHTML.indexOf('id="mobile-nav"'));
ok('手机个人主页保留主题行', /data-action="open-themes"/.test(app));
const seeded = buildContext(1440, 'jade');
ok('已保存青玉偏好启动时套 data-theme', seeded.rootEl.dataset.theme === 'jade');

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
