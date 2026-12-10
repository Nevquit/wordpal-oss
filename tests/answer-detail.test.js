/*
 * 默写/复习正确答案详情：音标、例句、中文解释
 * 运行：node tests/answer-detail.test.js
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

const handlers = { click: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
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
const word = { id: 'w1', en: 'morning', zh: '早晨', phonetic: '/ˈmɔːnɪŋ/', example: 'Good morning, Miss Li.', type: 'word' };
const seed = {
  textbooks: [{ id: 'bk', title: '教材', units: [{ id: 'u1', title: 'U1', lessons: [{ id: 'l1', title: 'L1', words: [word] }] }] }],
  users: [{ id: 'u1', name: 'stu', password: 'pw1234', settings: { rate: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};
const store = { 'english_learner_state_v1': JSON.stringify(seed) };
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem(k) { return store[k] === undefined ? null : store[k]; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
  location: { hash: '#/practice', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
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

function hasDetail(html) {
  return html.indexOf('ˈmɔːnɪŋ') >= 0 && html.indexOf('Good morning, Miss Li.') >= 0 && html.indexOf('早晨') >= 0;
}

console.log('\n=== 正确答案详情单测 ===\n');
const R = context.ReviewEngine, D = context.DictationEngine;
ok('复习/默写引擎已挂载', !!R && !!D);
if (!R || !D) { console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n'); process.exit(1); }

const items = [word];
R.start('audio', items);
const rs = R.state();
rs.spoken = true; rs.submitted = true; rs.submittedCorrect = false; rs.locked = false; rs.input = 'mornin';
R.renderQuestion();
ok('复习答错反馈含音标/例句/中文', hasDetail(elements['question-area'].innerHTML), elements['question-area'].innerHTML);

R.start('zh', items);
R.state().showAnswer = true;
R.renderQuestion();
ok('复习显示答案含音标/例句/中文', hasDetail(elements['question-area'].innerHTML));

context.location.hash = '#/dictation';
D.start('l1');
const ds = D.state();
ds.spoken = true; ds.submitted = true; ds.submittedCorrect = false; ds.locked = false; ds.input = 'mornin';
D.renderQuestion();
ok('默写答错反馈含音标/例句/中文', hasDetail(elements['dict-area'].innerHTML));

D.start('l1');
D.state().showAnswer = true;
D.renderQuestion();
ok('默写显示答案含音标/例句/中文', hasDetail(elements['dict-area'].innerHTML));

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
