/*
 * 跟读整句朗读单测（Node + vm）：播放跟读应整句一次朗读，而非逐词蹦读。
 * 运行：node tests/shadow-natural.test.js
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
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

function buildContext() {
  const spoken = [];
  const utterances = [];
  const handlers = { click: [], input: [], keydown: [], change: [], submit: [], hashchange: [], message: [] };
  const seed = {
    textbooks: [{ id: 'bk', title: '测试教材', units: [{ id: 'u1', title: 'U1', lessons: [{
      id: 'l1', title: 'L1',
      words: [{ id: 'w1', en: 'Hello bright world', zh: '你好，明亮的世界', phonetic: '', example: '' }],
      phrases: [], sentences: [], texts: []
    }] }] }],
    library: [], users: [{ id: 'u1', name: 'tester', password: '123456',
      settings: { accent: 'US', gender: 'female', rate: 1, typingSound: true, soundType: 'mechanical', volume: 0.4 },
      progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u1'
  };
  const store = { english_learner_state_v1: JSON.stringify(seed) };
  const els = {};
  function makeEl(id) {
    if (!els[id]) els[id] = {
      id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
      style: {}, dataset: {}, tagName: 'DIV',
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener() {}, focus() {}, remove() {}, appendChild() {}, closest() { return this; },
      querySelector() { return null; }, querySelectorAll() { return []; }
    };
    return els[id];
  }
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise,
    setTimeout: function (fn) { fn(); return 0; }, clearTimeout() {}, setInterval() {}, clearInterval() {},
    localStorage: {
      getItem(k) { return store[k] === undefined ? null : store[k]; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    SpeechSynthesisUtterance: function (text) { this.text = String(text); this.onend = null; this.onboundary = null; this.onerror = null; },
    speechSynthesis: {
      speaking: false,
      speak(u) { utterances.push(u); spoken.push(u.text); },
      cancel() {}, pause() {}, resume() {}, getVoices() { return []; }
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    AudioContext: function () { return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer() { return { getChannelData() { return new Float32Array(1); } }; }, createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; }, createGain() { return { gain: {}, connect() {} }; }, createBiquadFilter() { return { type: '', frequency: {}, Q: {}, connect() {} }; }, resume() {} }; },
    FileReader: function () {}, Blob: function () {},
    document: {
      getElementById: makeEl, createElement() { return makeEl('_new_' + Math.random()); },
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
  return { context, handlers, spoken, utterances, els };
}

console.log('\n=== 跟读整句朗读测试 ===\n');

/* 1. 进入跟读后点播放：整句一次朗读 */
{
  const { handlers, spoken, utterances } = buildContext();
  fireClick(handlers, 'shadow', { type: 'word', lesson: 'l1' });
  fireClick(handlers, 'shadow-play');
  ok('整句一次朗读（不是逐词多次）', spoken.length === 1, JSON.stringify(spoken));
  ok('朗读内容是完整句子', spoken[0] === 'Hello bright world', JSON.stringify(spoken));
  ok('整句朗读保留逐词高亮回调', utterances.length === 1 && typeof utterances[0].onboundary === 'function');
}

/* 2. 慢速按钮：整句慢速朗读 */
{
  const { handlers, spoken, utterances } = buildContext();
  fireClick(handlers, 'shadow', { type: 'word', lesson: 'l1' });
  fireClick(handlers, 'shadow-slow');
  ok('慢速仍整句朗读', spoken.length === 1 && spoken[0] === 'Hello bright world', JSON.stringify(spoken));
  ok('慢速语速生效', utterances.length === 1 && utterances[0].rate === 0.65, 'rate=' + (utterances[0] && utterances[0].rate));
}

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
