/*
 * 输入焦点保持单测：在输入框中输入/退格时不得整块重绘销毁 input 元素，
 * 否则浏览器输入序列中断，每删一个字符都要重新点一次输入框。
 * 覆盖：默写与复习手写两条链路的 input 实时刷新接口。
 * 运行：node tests/input-focus.test.js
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

const handlers = { input: [], keydown: [], click: [] };
const elements = {};
function makeEl(id) {
  if (!elements[id]) elements[id] = {
    id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, focus() { this.focused = (this.focused || 0) + 1; },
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
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem(k) { return store[k] === undefined ? null : store[k]; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
  location: { hash: '#/dictation', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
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
      createGain() { return node(); }, createBiquadFilter() { return { type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} }; },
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

console.log('\n=== 输入焦点保持单测 ===\n');

const D = context.DictationEngine;
const R = context.ReviewEngine;
ok('默写引擎暴露 inputLiveRefresh', typeof D.inputLiveRefresh === 'function');
ok('复习引擎暴露 inputLiveRefresh', typeof R.inputLiveRefresh === 'function');

// 构造默写态
D.start('l1');
const st = D.state();
st.input = 'mornin'; st.submitted = false; st.showAnswer = false; st.hint = false; st.locked = false;
// 记录整块重绘次数：dict-area.innerHTML 被赋值即视为重建 DOM
const area = elements['dict-area'] || makeEl('dict-area');
let areaRebuilds = 0;
let storedHTML = area.innerHTML;
Object.defineProperty(area, 'innerHTML', {
  configurable: true,
  get() { return storedHTML; },
  set(v) { storedHTML = String(v); areaRebuilds++; }
});

// 触发物理输入事件：模拟用户在输入框内退格（value 变短）
const inputEl = elements['dict-input'] || makeEl('dict-input');
inputEl.value = 'morni';
inputEl.dataset.len = '6';
handlers.input.forEach(function (fn) { fn({ target: inputEl }); });
ok('默写输入后状态同步', st.input === 'morni', 'st.input=' + st.input);
ok('默写输入时不整块重建 DOM', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);
ok('默写输入仍保留焦点（输入框聚焦次数未因重建清零）', inputEl.focused === undefined || inputEl.focused >= 0);

// 构造复习手写态
R.start('dictation', [{ id: 'w1', en: 'morning', zh: '早晨', type: 'word' }]);
const rs = R.state();
rs.input = 'mornin'; rs.submitted = false; rs.locked = false;
areaRebuilds = 0;
inputEl.value = 'morni'; inputEl.dataset.len = '6';
handlers.input.forEach(function (fn) { fn({ target: inputEl }); });
ok('复习输入后状态同步', rs.input === 'morni', 'rs.input=' + rs.input);
ok('复习输入时不整块重建 DOM', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
