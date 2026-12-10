/*
 * 模板下载单测：
 *  - 带 data-action 的 <a href="#">（模板下载）点击后必须 preventDefault 并触发真实下载，不得跳回主页
 *  - 真正的导航链接（href="#/xxx" 且不带 data-action）不受影响
 *  - JSON 模板按七年级上册教材的单元/课程骨架生成，内容数组留空
 * 运行：node tests/template-download.test.js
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

function buildContext() {
  const storage = { english_learner_state_v1: JSON.stringify(freshSeed()) };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  const downloads = [];
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners,
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        click() {},
        querySelector(sel) { return makeEl('_' + sel); }, querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  body.removeChild = function () {};
  const rootClassList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  const rootEl = { dataset: {}, classList: rootClassList };
  const context = {
    console, Date, Math, JSON, Promise, encodeURIComponent,
    URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} },
    URLSearchParams,
    setTimeout, clearTimeout, setInterval, clearInterval,
    innerWidth: 1440,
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
      createElement(tag) {
        const el = makeEl('_new_' + Math.random());
        el.tagName = String(tag || '').toUpperCase();
        el.click = function () { downloads.push({ download: el.download, href: el.href }); };
        return el;
      },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js',
    'admin/importer.js', 'js/user-content.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, storage, downloads };
}

console.log('\n=== 模板下载测试 ===\n');

const ctx = buildContext();

/* 1. 点击下载模板：必须拦截默认跳转并真实下载 */
const downloadLink = {
  tagName: 'A',
  dataset: { action: 'download-template', format: 'json' },
  getAttribute(k) { return k === 'href' ? '#' : null; },
  closest() { return this; }
};
let prevented = false;
ctx.handlers.click.forEach(function (fn) {
  fn({ target: downloadLink, preventDefault() { prevented = true; }, stopPropagation() {} });
});
ok('点击下载模板阻止默认跳转（不再跳主页）', prevented);
ok('点击下载模板触发真实文件下载', ctx.downloads.some(function (d) { return /\.json$/i.test(d.download || ''); }),
  'downloads=' + JSON.stringify(ctx.downloads));

/* 2. 真正导航链接不受影响 */
const navLink = { tagName: 'A', dataset: {}, getAttribute(k) { return k === 'href' ? '#/home' : null; }, closest() { return null; } };
let navPrevented = false;
ctx.handlers.click.forEach(function (fn) {
  fn({ target: navLink, preventDefault() { navPrevented = true; }, stopPropagation() {} });
});
ok('普通导航链接不被委托拦截', !navPrevented);

/* 3. JSON 模板按七上教材骨架生成、内容留空 */
const tplText = ctx.context.Importer.jsonTemplate();
let tpl;
try { tpl = JSON.parse(tplText); } catch (e) { tpl = null; }
ok('JSON 模板可解析', !!tpl);
if (tpl) {
  ok('模板标题为七年级上册', /七年级上册|七年级.*外研/.test(tpl.title || ''), tpl.title);
  ok('模板含七上 7 个单元', Array.isArray(tpl.units) && tpl.units.length === 7, 'units=' + (tpl.units || []).length);
  ok('模板单元标题来自七上教材', /Starter/.test((tpl.units[0] || {}).title || '') && /Unit 6/.test((tpl.units[6] || {}).title || ''));
  ok('模板课程标题来自七上教材', /Starter/.test(((tpl.units[0] || {}).lessons[0] || {}).title || '') && /Pigeon surprise/.test(((tpl.units[6] || {}).lessons[0] || {}).title || ''));
  ok('模板内容数组留空（空白模板）', tpl.units.every(function (u) {
    return (u.lessons || []).every(function (l) {
      return (l.words || []).length === 0 && (l.phrases || []).length === 0 &&
        (l.sentences || []).length === 0 && (l.texts || []).length === 0;
    });
  }));
}

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
