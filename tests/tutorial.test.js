/*
 * 教程页单测：
 *  - 教程视图含下载模板 → 填写 → 导入的完整步骤
 *  - 含「把模板和教材丢给 AI，它会帮你完成，生成的文件最后用两个 AI 校验」说明
 *  - 路由 #/tutorial 可进入；个人主页「帮助与反馈」与上传页都有教程入口
 * 运行：node tests/tutorial.test.js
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
function buildContext(hash) {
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
        focus() {}, remove() {}, appendChild() {}, removeChild() {}, closest() { return this; },
        click() {}, querySelector(sel) { return makeEl('_' + sel); }, querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  const rootClassList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  const context = {
    console, Date, Math, JSON, Promise, encodeURIComponent,
    URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} }, URLSearchParams,
    setTimeout, clearTimeout, setInterval, clearInterval,
    innerWidth: 1440,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: hash || '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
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
      documentElement: { dataset: {}, classList: rootClassList },
      getElementById: makeEl,
      createElement() { return makeEl('_new_' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; }, body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js',
    'admin/importer.js', 'js/user-content.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, storage };
}

console.log('\n=== 教程页测试 ===\n');

const app = read('js/app.js');
const tutorial = buildContext('#/tutorial');
const html = tutorial.elements.app.innerHTML || '';
const upHtml = buildContext('#/upload').elements.app.innerHTML || '';

/* 路由可进入 */
ok('存在 tutorial 路由分支', /case 'tutorial'/.test(app));
ok('教程页渲染而非首页', html.indexOf('教程') >= 0 && html.indexOf('使用教程') >= 0, html.slice(0, 240));

/* 步骤完整 */
ok('教程含下载模板步骤', html.indexOf('下载') >= 0 && /模板/.test(html));
ok('教程含填写/编辑教材步骤', /填写|编辑/.test(html));
ok('教程含导入或上传步骤', /导入|上传/.test(html));
ok('教程引导去上传页（模板下载入口在上传页）', /#\/upload/.test(html));
ok('上传页含 JSON 模板下载入口', upHtml.indexOf('download-template') >= 0 && upHtml.indexOf('data-format="json"') >= 0);

/* AI 辅助与双 AI 校验 */
ok('教程含 AI 辅助说明', /丢给\s*AI|交给\s*AI|AI\s*帮你/.test(html), html.slice(0, 400));
ok('教程含两个 AI 校验说明', /两个\s*AI|2\s*个\s*AI|双\s*AI|AI\s*校验/.test(html));

/* 入口：个人主页帮助与反馈 + 上传页 */
const meHtml = buildContext('#/me').elements.app.innerHTML || '';
ok('个人主页帮助分组含教程入口', /帮助与反馈[\s\S]{0,400}#\/tutorial/.test(meHtml));
ok('上传页含教程入口', upHtml.indexOf('#/tutorial') >= 0);

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
