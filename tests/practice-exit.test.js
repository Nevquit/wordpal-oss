/*
 * 练习页关闭返回来源页单测
 * 场景：从每日复习进入练习模式，点击左上角关闭应回到复习页，而不是教材页。
 *       从课程页进入的练习仍应回到原课程页。
 * 运行：node tests/practice-exit.test.js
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

const handlers = { click: [], input: [], keydown: [], change: [], submit: [], hashchange: [], message: [] };
const elements = {};
function makeEl(id) {
  if (!elements[id]) elements[id] = {
    id, innerHTML: '', textContent: '', value: '', checked: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, addEventListener() {}, focus() {}, blur() {}, remove() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
const seed = {
  textbooks: [{ id: 'bk', title: '教材', units: [{ id: 'u1', title: 'U1', lessons: [{ id: 'l1', title: 'L1', words: [
    { id: 'w1', en: 'morning', zh: '早晨', type: 'word' }
  ] }] }] }],
  users: [{ id: 'u1', name: 'stu', password: '123456', settings: { rate: 1 }, progress: {}, errors: [{ id: 'e1', itemId: 'w1', mastered: false }], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};
const store = { 'english_learner_state_v1': JSON.stringify(seed) };
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem(k) { return store[k] === undefined ? null : store[k]; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
  location: { hash: '#/review', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {},
  SpeechSynthesisUtterance: function (text) { this.text = text; },
  speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
  AudioContext: function () {
    function node() {
      return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', buffer: null,
        connect() {}, start() {}, stop() {} };
    }
    return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {},
      createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; },
      createBufferSource() { return node(); }, createOscillator() { return node(); },
      createGain() { return node(); }, createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { setValueAtTime() {} }, connect() {} }; },
      resume() {}, close() {} };
  },
  document: {
    getElementById: makeEl,
    createElement(tag) { const e = makeEl('_' + tag + Math.random()); e.tagName = tag.toUpperCase(); return e; },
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

function fireClick(action, extra) {
  const el = Object.assign(makeEl('_action_' + action + Math.random()), {
    dataset: Object.assign({ action: action }, extra || {})
  });
  el.closest = function () { return el; };
  handlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

console.log('\n=== 练习页关闭返回来源页单测 ===\n');

const R = context.ReviewEngine;
ok('ReviewEngine 已挂载', !!R);
if (!R) { console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n'); process.exit(1); }

// --- 1. 从复习页进入练习，关闭应回到复习页 ---
context.location.hash = '#/review';
R.start('zh-en', [{ id: 'w1', en: 'morning', zh: '早晨', type: 'word' }]);
ok('从复习页进入练习模式', context.location.hash === '#/practice', 'hash=' + context.location.hash);
fireClick('practice-exit');
ok('关闭练习回到复习页', context.location.hash === '#/review', 'hash=' + context.location.hash);

// --- 2. 从课程页进入的练习，关闭应回到课程页 ---
context.location.hash = '#/lesson/bk/u1/l1';
fireClick('practice-lesson', { mode: 'dictation', type: 'word', lesson: 'l1' });
ok('从课程页进入练习模式', context.location.hash === '#/practice', 'hash=' + context.location.hash);
fireClick('practice-exit');
ok('关闭练习回到原课程页', context.location.hash === '#/lesson/bk/u1/l1', 'hash=' + context.location.hash);

// --- 3. 从错题页进入的练习，关闭应回到错题页 ---
context.location.hash = '#/errors';
fireClick('practice-errors');
ok('从错题页进入练习模式', context.location.hash === '#/practice', 'hash=' + context.location.hash);
fireClick('practice-exit');
ok('关闭练习回到错题页', context.location.hash === '#/errors', 'hash=' + context.location.hash);

// --- 4. 重练（practice-again）不应污染来源页 ---
context.location.hash = '#/review';
R.start('zh-en', [{ id: 'w1', en: 'morning', zh: '早晨', type: 'word' }]);
fireClick('practice-again');
ok('重练仍在练习页', context.location.hash === '#/practice', 'hash=' + context.location.hash);
fireClick('practice-exit');
ok('重练后关闭仍回到复习页', context.location.hash === '#/review', 'hash=' + context.location.hash);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
