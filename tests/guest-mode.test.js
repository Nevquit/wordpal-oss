/*
 * 访客模式单测（Node + vm）：未注册可逛首页/教材库/教材结构，
 * 错题本、复习等个人功能入口置灰，点击后引导注册；写操作仍要求登录。
 * 运行：node tests/guest-mode.test.js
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
    { id: 'l1', title: 'Lesson 1', position: 1, words: [{ id: 'w1', en: 'apple', zh: '苹果' }],
      phrases: [], sentences: [], texts: [] }
  ] }]
};
function mockFetch(url) {
  if (String(url).endsWith('/health')) return res({ status: 'ok' });
  if (String(url).endsWith('/textbooks/catalog')) return res([
    { id: 'bk_demo', title: '演示教材', subtitle: '', visibility: 'public', accessible: true, owner_label: '官方' },
    { id: 'bk_private', title: '私有教材', subtitle: '', visibility: 'private', accessible: false, owner_label: '小明' }
  ]);
  if (String(url).includes('/textbooks/bk_demo/tree')) return res(tree);
  return res({});
}

function buildContext() {
  const storage = {
    english_learner_state_v1: JSON.stringify({ textbooks: [], users: [], currentUserId: null })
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
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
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

console.log('\n=== 访客模式单元测试 ===\n');

(async function () {
  const g = buildContext();
  const html = function () { return String(g.elements.app.innerHTML || ''); };

  ok('未注册也能拿到当前用户空值', g.context.Store.currentUser() === null);
  ok('访客打开显示首页而非登录页', html().indexOf('guest-hero') >= 0 && html().indexOf('auth-form') < 0);
  ok('访客首页说明无需注册', html().indexOf('无需注册') >= 0);
  ok('错题本入口需注册且不可直接跳转', /data-action="require-auth"[^>]*data-label="错题本"/.test(html()) && html().indexOf('href="#/errors"') < 0);
  ok('复习入口需注册且不可直接跳转', /data-action="require-auth"[^>]*data-label="复习"/.test(html()) && html().indexOf('href="#/review"') < 0);
  ok('侧栏不再显示锁图标', html().indexOf('lock-mark') < 0 && html().indexOf('guest-gate') < 0);
  ok('我的教材入口对访客引导注册、背诵入口开放',
    /data-action="require-auth"[^>]*data-label="我的教材"/.test(html()) && html().indexOf('href="#/recite"') >= 0);
  ok('语文/历史栏目对访客开放', html().indexOf('href="/chinese/"') >= 0 && html().indexOf('href="/history/"') >= 0);

  fireClick(g.handlers, 'require-auth', { label: '错题本' });
  ok('点击受限入口直达注册表单', html().indexOf('auth-form') >= 0 && html().indexOf('name="password2"') >= 0);
  ok('注册页不再显示大锁拦截卡', html().indexOf('guest-gate') < 0 && html().indexOf('需要注册账号') < 0);

  const direct = buildContext();
  direct.context.AppViews.hash('#/errors');
  ok('直接输入错题本 hash 也被注册表单拦截',
    String(direct.elements.app.innerHTML).indexOf('auth-form') >= 0 &&
    String(direct.elements.app.innerHTML).indexOf('guest-gate') < 0);

  navigate(g, '#/books');
  await wait(60);
  ok('访客教材库展示全部教材', html().indexOf('演示教材') >= 0 && html().indexOf('私有教材') >= 0);
  ok('私有教材对访客可见但需申请', html().indexOf('data-label="申请访问"') >= 0);
  ok('公开教材提供免注册导入入口', html().indexOf('data-action="guest-import"') >= 0);
  ok('教材卡片提供详情入口', html().indexOf('data-action="guest-book"') >= 0);

  fireClick(g.handlers, 'guest-book', { book: 'bk_demo' });
  navigate(g, '#/book/bk_demo');
  await wait(60);
  ok('点击详情进入访客教材页', g.context.location.hash === '#/book/bk_demo' && html().indexOf('guest-notice') >= 0);
  ok('访客可看单元与课程结构', html().indexOf('Unit 1') >= 0 && html().indexOf('Lesson 1') >= 0);
  ok('公开教材详情提供导入学习入口', html().indexOf('data-action="guest-import"') >= 0);
  ok('公开教材详情不再强制注册', html().indexOf('注册后开始学习') < 0);

  // 公开教材导入：走公开 tree，写入本地教材库后即可进入课程学习。
  fireClick(g.handlers, 'guest-import', { book: 'bk_demo' });
  await wait(80);
  ok('访客可导入公开教材', g.context.Store.isImported('bk_demo') === true);
  navigate(g, '#/book/bk_demo');
  await wait(40);
  ok('导入后进入可学习的教材详情页', html().indexOf('data-action="open-lesson"') >= 0 && html().indexOf('guest-notice') < 0);
  navigate(g, '#/lesson/bk_demo/u1/l1');
  await wait(40);
  ok('访客可进入课程查看词条与听发音', html().indexOf('单词学习') >= 0 && html().indexOf('data-action="speech-play"') >= 0);
  ok('访客课程页可进入默写练习', html().indexOf('data-action="dictation-lesson"') >= 0);

  // 关键回归：访客进入默写/练习页必须真正渲染题目区，不能被 render() 的访客分支提前 return 卡住
  fireClick(g.handlers, 'dictation-lesson', { lesson: 'l1', book: 'bk_demo', unit: 'u1', type: 'word' });
  navigate(g, '#/dictation');
  await wait(40);
  ok('访客进入默写页能看到题目区而非空白', g.context.location.hash === '#/dictation' && html().indexOf('id="dict-area"') >= 0);
  const dictArea = g.elements['dict-area'];
  ok('访客默写题目已被渲染', !!dictArea && dictArea.innerHTML.indexOf('dict-card') >= 0 &&
    dictArea.innerHTML.indexOf('dict-input') >= 0,
    dictArea ? dictArea.innerHTML.slice(0, 120) : 'no dict-area element');

  fireClick(g.handlers, 'require-auth', { label: '申请访问' });
  ok('访客申请私有教材仍被要求注册', html().indexOf('auth-form') >= 0 && html().indexOf('guest-gate') < 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exitCode = fail ? 1 : 0;
})();
