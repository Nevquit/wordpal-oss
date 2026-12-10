/*
 * 左侧栏改版单测：桌面侧栏分组、设置齿轮、联系方式独立入口、头像主页、
 * 移动端底栏保留、教材库/我的教材语义。
 * 运行：node tests/sidebar-layout.test.js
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
function sideOf(html) {
  const start = html.indexOf('<aside class="sidebar">');
  if (start < 0) return '';
  const end = html.indexOf('</aside>', start);
  return html.slice(start, end < 0 ? html.length : end + 8);
}
function footOf(html) {
  const start = html.indexOf('class="side-foot"');
  if (start < 0) return '';
  return html.slice(start, html.indexOf('</aside>', start));
}

console.log('\n=== 左侧栏改版测试 ===\n');

const app = read('js/app.js');
const css = read('styles.css');
const desktop = buildContext(1440);
const html = desktop.elements.app.innerHTML;
const side = sideOf(html);

ok('桌面渲染左侧栏', side.indexOf('<aside class="sidebar">') >= 0);
ok('桌面不再渲染顶部导航', html.indexOf('<header class="topbar">') < 0);
ok('侧栏含首页/教材库/我的教材/错题本/复习/测试/统计',
  ['#/home', '#/books', '#/mybooks', '#/errors', '#/review', '#/exam', '#/stats'].every(function (h) { return side.indexOf('href="' + h + '"') >= 0; }));
ok('侧栏含创作自己的教材与我的发布',
  side.indexOf('href="#/upload"') >= 0 && side.indexOf('href="#/mycontent"') >= 0);
ok('侧栏两组之间只有视觉分隔、无「板块」文字',
  side.indexOf('side-sep') >= 0 && !/板块[一二]/.test(side));
ok('侧栏不显示序号数字', !/class="nav-num"/.test(side) && !/>1<\/span>/.test(side));

const foot = footOf(html);
ok('底部设置入口带齿轮图标', foot.indexOf('data-nav="settings"') >= 0 && /<svg[\s\S]{0,400}M19\.4 15/.test(foot));
ok('联系方式是侧栏外层独立入口', foot.indexOf('href="#/contact"') >= 0 || foot.indexOf('data-nav="contact"') >= 0);
ok('联系方式不在设置页内', read('js/app.js').slice(read('js/app.js').indexOf('function settingsView'), read('js/app.js').indexOf('function settingsView') + 1400).indexOf('416449541') < 0);
ok('头像入口指向个人主页', side.indexOf('href="#/me"') >= 0 || side.indexOf('data-nav="me"') >= 0);

ok('CSS 定义侧栏固定定位', /\.sidebar[\s\S]{0,200}position:\s*sticky/.test(css));
ok('窄屏隐藏侧栏', /@media[\s\S]{0,120}max-width:[\s\S]{0,80}\.sidebar[\s\S]{0,80}display:\s*none/.test(css));

/* 路由：个人主页（面板，不含发布列表）与联系方式页 */
const me = buildContext(1440);
me.context.location.hash = '#/me';
me.context.AppViews.hash('#/me');
const meHtml = me.elements.app.innerHTML;
ok('个人主页含面板分区', /统计/.test(meHtml) && /账户与偏好|我的账户/.test(meHtml) && /帮助与反馈|用户协议/.test(meHtml));
ok('个人主页不重复发布列表', meHtml.indexOf('我发布的教材') < 0);
ok('个人主页含退出登录', /退出登录/.test(meHtml));

const contact = buildContext(1440);
contact.context.AppViews.hash('#/contact');
ok('联系方式页展示 QQ', contact.elements.app.innerHTML.indexOf('416449541') >= 0);

ok('我的发布页含发布列表', /function myContentHome[\s\S]{0,400}我的发布/.test(read('js/user-content.js')));
ok('我的发布页含公开/私有切换', /设为公开|设为私有/.test(read('js/user-content.js')));

/* 语义：教材库 = 官方 + shared，我的教材可改属性 */
ok('教材库标注官方与分享', /教材库[\s\S]{0,400}官方/.test(app) && /分享/.test(app));
ok('我的教材仍支持导入与学习', app.indexOf('function myBooksView') >= 0 && app.indexOf('function booksView') >= 0);
ok('考试入口文案改为测试', app.indexOf("label: '测试'") >= 0 || app.indexOf('测试</h1>') >= 0);

/* 移动端沿用底栏 */
const phone = buildContext(390);
const phoneHtml = phone.elements.app.innerHTML;
ok('手机仍渲染底部导航', phoneHtml.indexOf('<nav class="bottom-nav">') >= 0);
ok('手机底栏含我的教材', phoneHtml.indexOf('#/mybooks') >= 0);
ok('手机不渲染左侧栏', phoneHtml.indexOf('<aside class="sidebar">') < 0);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
