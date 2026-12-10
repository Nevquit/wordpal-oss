/*
 * 跟读逐词朗读单测（Node + vm）：修复 speakWords 只朗读第一个单词。
 * 根因：speak() 内部调用 stop() 递增 sequenceToken，speakWords 的 onend
 *       误判序列已被外部中止，导致后续单词不再朗读。
 * 运行：node tests/shadow-read-all.test.js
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

function buildContext() {
  const spoken = [];
  const seed = {
    textbooks: [{ id: 'bk', title: '测试教材', units: [] }],
    users: [{ id: 'u1', name: 'tester', password: '123456',
      settings: { accent: 'US', gender: 'female', rate: 1, typingSound: true, soundType: 'mechanical', volume: 0.4 },
      progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u1'
  };
  const store = { english_learner_state_v1: JSON.stringify(seed) };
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
    SpeechSynthesisUtterance: function (text) { this.text = String(text); this.onend = null; this.onerror = null; },
    speechSynthesis: {
      speaking: false,
      speak(u) { spoken.push(u.text); },
      cancel() {}, pause() {}, resume() {}, getVoices() { return []; }
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    AudioContext: function () { return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer() { return { getChannelData() { return new Float32Array(1); } }; }, createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; }, createGain() { return { gain: {}, connect() {} }; }, createBiquadFilter() { return { type: '', frequency: {}, Q: {}, connect() {} }; }, resume() {} }; },
    FileReader: function () {}, Blob: function () {},
    document: (function () {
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
      return {
        getElementById: makeEl, createElement() { return makeEl('_new_' + Math.random()); },
        addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
      };
    }()),
    addEventListener() {}
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, spoken };
}

console.log('\n=== 跟读逐词朗读测试 ===\n');

/* 1. 逐词朗读整句 */
{
  const { context, spoken } = buildContext();
  const utterances = [];
  const realSpeak = context.speechSynthesis.speak;
  context.speechSynthesis.speak = function (u) { utterances.push(u); realSpeak(u); };

  context.AudioEngine.Speech.speakWords('Hello bright world', { rate: 1 });
  ok('先朗读第一个单词', spoken.length === 1 && spoken[0] === 'Hello', JSON.stringify(spoken));
  /* 逐个触发结束事件，模拟浏览器SpeechSynthesis */
  let guard = 0;
  while (utterances.length && guard++ < 20) {
    const u = utterances.shift();
    if (u.onend) u.onend();
  }
  ok('整句所有单词依次朗读', spoken.join(' ') === 'Hello bright world', JSON.stringify(spoken));
}

/* 2. 外部 stop 应中止后续朗读 */
{
  const { context, spoken } = buildContext();
  const utterances = [];
  const realSpeak = context.speechSynthesis.speak;
  context.speechSynthesis.speak = function (u) { utterances.push(u); realSpeak(u); };

  context.AudioEngine.Speech.speakWords('One two three', { rate: 1 });
  context.AudioEngine.Speech.stop();
  const u = utterances.shift();
  if (u && u.onend) u.onend();
  ok('外部停止后不再朗读后续单词', spoken.length === 1, JSON.stringify(spoken));
}

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
