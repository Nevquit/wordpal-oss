/*
 * 访客课程页回归（Node + vm + 静态检查）：
 * 1) 线上事故复盘：core.js 内容加了 getProgress 空用户保护，但 index.html 里
 *    core.js 的 ?v= 没升级，nginx immutable 缓存让线上一直跑旧文件，
 *    访客进课程页报 Cannot read properties of null (reading 'progress')。
 *    本测试校验所有带内容改动的脚本版本号一致且已升级。
 * 2) 访客进课程页用旧版 getProgress（不接受 null）也不崩：app.js 侧传只读临时对象。
 * 3) 访客刷新（token 残留）不启动消息轮询/云端同步，避免 CORS 报错。
 * 运行：node tests/guest-lesson-cache.test.js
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
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function res(body) {
  return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(JSON.stringify(body)); } });
}
const tree = {
  id: 'bk_demo', title: '演示教材',
  units: [{ id: 'u1', title: 'Unit 1', position: 1, lessons: [
    { id: 'l1', title: 'Lesson 1', position: 1, words: [{ id: 'w1', en: 'apple', zh: '苹果', phonetic: '/ˈæpl/' }],
      phrases: [], sentences: [], texts: [] }
  ] }]
};
const inboxCalls = [];
function mockFetch(url) {
  if (String(url).indexOf('/messages/inbox') >= 0) { inboxCalls.push(url); return res({ items: [], unread: 0 }); }
  if (String(url).endsWith('/health')) return res({ status: 'ok' });
  if (String(url).endsWith('/textbooks/catalog')) return res([
    { id: 'bk_demo', title: '演示教材', subtitle: '', visibility: 'public', accessible: true, owner_label: '官方' }
  ]);
  if (String(url).includes('/textbooks/bk_demo/tree')) return res(tree);
  return res({});
}

/* ---- 静态：版本号一致性 ---- */
console.log('\n=== 访客课程页与缓存版本回归 ===\n');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const coreV = (html.match(/js\/core\.js\?v=([0-9a-z]+)/) || [])[1];
const appV = (html.match(/js\/app\.js\?v=([0-9a-z]+)/) || [])[1];
ok('core.js 已升版本且不再停留在旧 20261204d', !!coreV && coreV !== '20261204d', coreV);
ok('core.js 与 app.js 版本一致（防immutable缓存错配）', coreV === appV, coreV + ' vs ' + appV);
const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
ok('core.js 源码含 getProgress 空用户保护', coreSrc.indexOf('if (!user) return') >= 0);

/* ---- 行为：用「旧版」getProgress（不接受 null）模拟线上缓存 ---- */
function buildContext() {
  const storage = {
    english_learner_state_v1: JSON.stringify({ textbooks: [], users: [], currentUserId: null }),
    /* 登出残留 token：触发旧代码里的消息轮询/同步 */
    wordpal_api_config_v1: JSON.stringify({ enabled: true, baseUrl: 'https://wordpal.cloud/api/v1', token: 'stale-token' })
  };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', disabled: false, tagName: 'DIV', dataset: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener() {}, focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector() { return null; }, querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: {
      getItem(k) { return storage[k] === undefined ? null : storage[k]; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {}, fetch: mockFetch,
    FormData: function () { this.get = function () { return ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, createBiquadFilter() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; }, Blob: function () {},
    URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    document: {
      getElementById: makeEl,
      createElement() { return makeEl('_new_' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  /* 先用真实 core.js 建立 Store，再把 getProgress 换成「旧版」实现（不接受 null） */
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'), context, { filename: 'js/core.js' });
  const oldGetProgress = function (user, key) {
    if (!user.progress[key]) user.progress[key] = { level: 0, seen: 0, correct: 0, wrong: 0, mastered: false, lastAt: null };
    return user.progress[key];
  };
  const realStore = context.Store;
  context.Store = Object.create(realStore);
  Object.defineProperty(context.Store, 'state', { get: function () { return realStore.state; } });
  context.Store.getProgress = oldGetProgress;
  ['js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements };
}
function fireClick(h, action, extra) {
  const el = Object.assign({ dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } }, extra);
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}
function navigate(h, hash) {
  h.context.location.hash = hash;
  h.handlers.hashchange.slice().forEach(function (fn) { fn(); });
}

(async function () {
  const g = buildContext();
  const htmlOf = function () { return String(g.elements.app.innerHTML || ''); };
  await wait(60);
  ok('访客残留 token 不触发消息轮询（无 CORS 报错来源）', inboxCalls.length === 0, 'inbox calls=' + inboxCalls.length);

  fireClick(g.handlers, 'guest-book', { book: 'bk_demo' });
  navigate(g, '#/book/bk_demo');
  await wait(40);
  fireClick(g.handlers, 'guest-import', { book: 'bk_demo' });
  await wait(60);
  navigate(g, '#/lesson/bk_demo/u1/l1');
  await wait(40);
  ok('访客课程页正常渲染（旧版 getProgress 也不崩）',
    htmlOf().indexOf('apple') >= 0 && htmlOf().indexOf('单词学习') >= 0);
  ok('访客课程页无 null progress 报错', htmlOf().indexOf('Cannot read') < 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exitCode = fail ? 1 : 0;
})();
