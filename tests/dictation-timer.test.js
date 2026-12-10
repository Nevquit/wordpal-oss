/*
 * 默写类型单选 + 可配置倒计时单测。
 * 覆盖：
 *  1) 课程页可按单词/短语/句子分别发起默写（data-type），三阶段仍可用；
 *  2) 设置含倒计时配置（启用、超时秒数、适用默写方式）；
 *  3) 默写页显示倒计时；按当前阶段类型命中配置才启动；
 *  4) 超时自动判错并记录错题；关闭/不适用类型不启动；退出清理定时器。
 * 运行：node tests/dictation-timer.test.js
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

const book = {
  id: 'bk1', title: '测试教材', units: [{
    id: 'u1', title: 'Unit 1', lessons: [{
      id: 'l1', title: 'Lesson 1',
      words: [{ id: 'w1', en: 'morning', zh: '早晨' }, { id: 'w2', en: 'hello', zh: '你好' }],
      phrases: [{ id: 'p1', en: 'good morning', zh: '早上好' }],
      sentences: [{ id: 's1', en: 'I get up at six.', zh: '我六点起床。' }],
      texts: [{ id: 't1', title: 'My Day', paragraphs: [{ en: 'I get up at six.' }] }]
    }]
  }]
};
function seed(settings) {
  return {
    textbooks: [book], library: [],
    users: [{ id: 'u1', name: 'student', password: '123456', settings: settings || { rate: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u1'
  };
}
function buildContext(settings) {
  const storage = { english_learner_state_v1: JSON.stringify(seed(settings)) };
  const handlers = { click: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', dataset: {}, tagName: 'DIV',
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) {}, focus() {}, remove() {}, querySelector() { return null; },
        querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
      };
    }
    return elements[id];
  }
  const context = {
    console, Date, Math, JSON, Promise, encodeURIComponent, URL, URLSearchParams,
    setTimeout: function () { return 1; }, clearTimeout() {}, setInterval: function () { return 2; }, clearInterval() {},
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
    FileReader: function () { this.readAsText = function () {}; }, Blob: function () {},
    document: {
      documentElement: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } },
      getElementById: makeEl, createElement() { return makeEl('_n' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/user-content.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, storage };
}

console.log('\n=== 默写类型选择 + 倒计时测试 ===\n');

const app = read('js/app.js');
const core = read('js/core.js');

/* ---------- 类型单选 ---------- */
ok('课程页含单词/短语/句子分类型默写入口',
  /data-action="dictation-lesson"[^>]*data-type="word"/.test(app) &&
  /data-action="dictation-lesson"[^>]*data-type="phrase"/.test(app) &&
  /data-action="dictation-lesson"[^>]*data-type="sentence"/.test(app));
ok('保留三阶段默写入口', /data-type="all"/.test(app) || /三阶段/.test(app));
ok('阶段构造函数支持按类型筛选', /function buildDictationPhases\(lessonId(,\s*types)?\)/.test(app));
ok('发起默写接收类型参数', /function startLessonDictation\(lessonId,\s*bookId,\s*unitId(,\s*types)?\)/.test(app));
ok('dictation-lesson 分支读取 data-type', /case 'dictation-lesson'[\s\S]{0,160}d\.type/.test(app));

/* ---------- 设置配置 ---------- */
ok('默认设置含默写倒计时配置', /dictTimer\s*:/.test(core));
ok('倒计时配置含启用开关', /dictTimer[\s\S]{0,180}enabled/.test(core));
ok('倒计时配置含超时秒数', /dictTimer[\s\S]{0,180}seconds/.test(core));
ok('倒计时配置含适用方式', /dictTimer[\s\S]{0,220}types/.test(core));
ok('设置页含倒计时配置区块', /默写倒计时/.test(app));
ok('设置页含超时时长输入', /data-setting="dictTimerSeconds"/.test(app));
ok('设置页含适用方式多选', /data-setting="dictTimerTypes"/.test(app));
ok('保存设置解析倒计时配置', /dictTimer/.test(app.slice(app.indexOf("case 'save-settings'"), app.indexOf("case 'save-settings'") + 1600)));

/* ---------- 倒计时行为 ---------- */
ok('默写状态含倒计时字段', /deadline/.test(app) && /timerOn/.test(app));
ok('默写页渲染倒计时元素', /dict-timer/.test(app));
ok('存在默写倒计时 tick 函数', /function tickDictation/.test(app));
ok('超时自动判错', /function dictSubmitTimedOut/.test(app) && /tickDictation[\s\S]{0,700}dictSubmitTimedOut\(\)/.test(app));
ok('超时写入错题', /function dictSubmitTimedOut[\s\S]{0,600}Store\.recordAnswer\(item, false/.test(app));
ok('退出默写清理倒计时定时器', /function dictationExit[\s\S]{0,120}clearDictTimer\(\)/.test(app) && /function clearDictTimer[\s\S]{0,120}clearInterval/.test(app));
ok('渲染新题时重置倒计时', /renderDictationQuestion[\s\S]{0,900}(deadline|resetDictTimer)/.test(app));

/* 运行时：类型筛选（导出为 window.DictationEngine） */
const ctx = buildContext({ rate: 1 });
const Engine = ctx.context.DictationEngine;
ok('运行时可构造单词单类型阶段', (function () {
  if (!Engine || !Engine.buildPhases) return false;
  const phases = Engine.buildPhases('l1', ['word']);
  return phases.length === 1 && phases[0].type === 'word' && phases[0].items.length === 2;
})());
ok('运行时可构造短语单类型阶段', (function () {
  if (!Engine || !Engine.buildPhases) return false;
  const phases = Engine.buildPhases('l1', ['phrase']);
  return phases.length === 1 && phases[0].type === 'phrase';
})());
ok('运行时构造三阶段（不传类型）', (function () {
  if (!Engine || !Engine.buildPhases) return false;
  return Engine.buildPhases('l1').length === 3;
})());

/* 运行时行为：按类型命中倒计时配置 + 超时判错写入错题 */
const cfgCtx = buildContext({ rate: 1, dictTimer: { enabled: true, seconds: 10, types: ['word'] } });
const CfgEngine = cfgCtx.context.DictationEngine;
ok('启用倒计时且类型为单词时返回超时秒数', (function () {
  CfgEngine.start('l1', 'bk1', 'u1', ['word']);
  return CfgEngine.timerSeconds() === 10;
})());
ok('不命中适用类型时倒计时关闭', (function () {
  CfgEngine.start('l1', 'bk1', 'u1', ['phrase']);
  return CfgEngine.timerSeconds() === 0;
})());
ok('超时判错计入错题本', (function () {
  CfgEngine.start('l1', 'bk1', 'u1', ['word']);
  const before = JSON.parse(cfgCtx.storage.english_learner_state_v1).users[0].errors.length;
  CfgEngine.timedOut();
  const st = CfgEngine.state();
  const after = JSON.parse(cfgCtx.storage.english_learner_state_v1).users[0].errors.length;
  return st.submitted === true && st.submittedCorrect === false && st.wrong === 1 && after > before;
})());

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
