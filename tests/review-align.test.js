/*
 * 复习模式与默写对齐单测
 * 1) 复习方式只保留听音默写(audio)/中文默写(zh)两种
 * 2) 复习手写页在提示文案、提示方式切换、自动朗读上与默写一致
 * 3) 默写页点击别处后光标自动回到输入框
 * 运行：node tests/review-align.test.js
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
    dataset: {}, addEventListener() {}, focus() { this.focused = (this.focused || 0) + 1; }, blur() {},
    remove() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
const seed = {
  textbooks: [{ id: 'bk', title: '教材', units: [{ id: 'u1', title: 'U1', lessons: [{ id: 'l1', title: 'L1', words: [
    { id: 'w1', en: 'morning', zh: '早晨', type: 'word' }
  ] }] }] }],
  users: [{ id: 'u1', name: 'stu', password: '123456', settings: { rate: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};
const store = { 'english_learner_state_v1': JSON.stringify(seed) };
const spoken = [];
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem(k) { return store[k] === undefined ? null : store[k]; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
  location: { hash: '#/review', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {},
  SpeechSynthesisUtterance: function (text) { this.text = text; },
  speechSynthesis: { speak(u) { spoken.push(u && u.text || String(u)); }, cancel() {}, getVoices() { return []; } },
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
    dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON'
  });
  // 模拟真实 DOM：closest 只对匹配自身/祖先的选择器返回元素，其余返回 null。
  // 回焦监听器用 closest('.modal, ...') 排除模态框，must return null here.
  el.closest = function (sel) {
    if (sel === '[data-action]') return el;
    return null;
  };
  handlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

console.log('\n=== 复习模式与默写对齐单测 ===\n');

const R = context.ReviewEngine;
const D = context.DictationEngine;
ok('ReviewEngine 已挂载', !!R);
if (!R) { console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n'); process.exit(1); }

const items = [{ id: 'w1', en: 'morning', zh: '早晨', type: 'word' }];

// --- 需求1：复习方式只有两种 ---
ok('复习引擎暴露复习页视图', typeof R.reviewView === 'function');
if (typeof R.reviewView === 'function') {
  const rv = R.reviewView();
  ok('复习页含听音默写/中文默写两种', rv.indexOf('听音默写') >= 0 && rv.indexOf('中文默写') >= 0);
  ok('复习页不再出现看英文抄写/中英文互译',
    rv.indexOf('看英文抄写') < 0 && rv.indexOf('中英文互译') < 0 && rv.indexOf('看中文写英文') < 0);
}

// cue 机制：audio/zh
R.start('audio', items);
ok('audio 模式建立 cue=audio', R.state().cue === 'audio', JSON.stringify({ cue: R.state().cue, method: R.state().method }));
R.start('zh', items);
ok('zh 模式建立 cue=zh', R.state().cue === 'zh', JSON.stringify({ cue: R.state().cue, method: R.state().method }));

// 旧值兼容映射
R.start('zh-en', items);
ok('旧 zh-en 映射到 cue=zh', R.state().cue === 'zh');
R.start('listen', items);
ok('旧 listen 映射到 cue=audio', R.state().cue === 'audio');

// --- 需求2：提示文案/切换/自动朗读对齐默写 ---
R.start('audio', items);
R.state().spoken = false; // startSession 内 go 已触发一次渲染并朗读，重置标志模拟"进入新题"
spoken.length = 0;
R.renderQuestion();
let revHtml = elements['question-area'].innerHTML;
ok('复习听音默写已删引导文案（静态图确认）', revHtml.indexOf('听发音，写出英文') < 0 && revHtml.indexOf('看中文，写出英文') < 0);
ok('复习听音默写显示播放/倍速按钮', revHtml.indexOf('播放') >= 0 && revHtml.indexOf('倍速') >= 0 && revHtml.indexOf('rate-picker') >= 0);
ok('复习听音默写不再显示点击播放提示', revHtml.indexOf('点击播放，可以重复听') < 0);
ok('复习听音默写自动朗读题目', spoken.length > 0, JSON.stringify(spoken));

ok('复习手写页显示提示方式切换', revHtml.indexOf('听音默写') >= 0 && revHtml.indexOf('中文默写') >= 0);

R.start('zh', items);
R.renderQuestion();
revHtml = elements['question-area'].innerHTML;
ok('复习中文默写已删引导文案但保留中文词条', revHtml.indexOf('看中文，写出英文') < 0 && revHtml.indexOf('早晨') >= 0);
ok('复习中文默写显示中文提示', revHtml.indexOf('早晨') >= 0);

// 与默写页 prompt 结构对比（都用 audio 态）
R.start('audio', items);
R.renderQuestion();
const revAudioHtml = elements['question-area'].innerHTML;
D.start('l1');
D.state().cue = 'audio'; D.state().spoken = false;
D.renderQuestion();
const dictHtml = elements['dict-area'].innerHTML;
ok('默写与复习听音态一致：均无引导文案且都保留播放控制条',
  dictHtml.indexOf('听发音，写出英文') < 0 && revAudioHtml.indexOf('听发音，写出英文') < 0 &&
  dictHtml.indexOf('dict-transport') >= 0 && revAudioHtml.indexOf('dict-transport') >= 0);

// --- 需求3：点击别处后光标回输入框 ---
context.location.hash = '#/dictation';
D.start('l1');
const inputEl = makeEl('dict-input');
const before = inputEl.focused || 0;
fireClick('dictation-play');
ok('默写页点击播放后输入框自动回焦', (inputEl.focused || 0) > before, 'focused=' + inputEl.focused);
const before2 = inputEl.focused || 0;
fireClick('dictation-cue', { cue: 'zh' });
ok('默写页点击提示方式后输入框自动回焦', (inputEl.focused || 0) > before2, 'focused=' + inputEl.focused);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
