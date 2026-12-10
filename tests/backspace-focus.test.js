/*
 * 答错后删除键可用性单测
 * 场景：提交错误答案后出现红框，此时物理退格 / 虚拟键盘「删除」必须逐字删除、
 *       不销毁输入框（不整块重绘）、并自动回焦，不能要求用户先点输入框。
 * 运行：node tests/backspace-focus.test.js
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
    focused: false, focusCount: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    focus() { this.focused = true; this.focusCount += 1; },
    blur() { this.focused = false; },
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
    querySelector(sel) {
      if (sel === '[data-action="dictation-submit"]') return makeEl('_btn_dictation-submit');
      if (sel === '[data-action="submit-answer"]') return makeEl('_btn_submit-answer');
      if (sel === '.vk-submit') return makeEl('_vk-submit');
      return null;
    }, querySelectorAll() { return []; }, body: makeEl('body')
  },
  addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
};
context.window = context;
vm.createContext(context);
['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
});

console.log('\n=== 答错后删除键可用性单测 ===\n');

const D = context.DictationEngine;
const R = context.ReviewEngine;
const inputEl = makeEl('dict-input');
const area = makeEl('dict-area');
let areaRebuilds = 0;
let storedHTML = area.innerHTML;
// 模拟真实 DOM：area.innerHTML 被赋值时其子节点（输入框）被销毁，焦点丢失
Object.defineProperty(area, 'innerHTML', {
  configurable: true,
  get() { return storedHTML; },
  set(v) { storedHTML = String(v); areaRebuilds++; inputEl.focused = false; }
});

function resetDictWrong(text) {
  D.start('l1');
  const st = D.state();
  st.input = text; st.submitted = true; st.submittedCorrect = false;
  st.retyping = true; st.locked = false; st.showAnswer = false; st.hint = false;
  inputEl.value = text; inputEl.dataset.len = String(text.length);
  inputEl.focused = true; inputEl.focusCount = 0;
  areaRebuilds = 0;
  return st;
}

// --- 1. 虚拟键盘「删除」 ---
let st = resetDictWrong('uuu');
D.backspace();
ok('答错后虚拟键盘删除逐字生效', st.input === 'uu', 'input=' + st.input);
ok('答错后虚拟键盘删除不重建输入框', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);
ok('答错后虚拟键盘删除自动回焦', inputEl.focused === true);

// 连续删两次
D.backspace(); D.backspace();
ok('答错后虚拟键盘可连续删除', st.input === '', 'input=' + st.input);
ok('连续删除全程不重建输入框', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);

// --- 2. 物理退格：焦点在输入框内 ---
st = resetDictWrong('uuu');
handlers.keydown.forEach(function (fn) {
  fn({ key: 'Backspace', target: inputEl, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
});
ok('答错后物理退格（焦点在输入框）逐字生效', st.input === 'uu', 'input=' + st.input);
ok('答错后物理退格（焦点在输入框）不重建输入框', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);
ok('答错后物理退格（焦点在输入框）保持焦点', inputEl.focused === true);

// --- 3. 物理退格：焦点不在输入框（提交后焦点丢失的场景） ---
st = resetDictWrong('uuu');
inputEl.focused = false;
handlers.keydown.forEach(function (fn) {
  fn({ key: 'Backspace', target: makeEl('body'), ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
});
ok('答错后物理退格（焦点不在输入框）逐字生效', st.input === 'uu', 'input=' + st.input);
ok('答错后物理退格（焦点不在输入框）不重建输入框', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);
ok('答错后物理退格（焦点不在输入框）自动回焦', inputEl.focused === true, 'focused=' + inputEl.focused);

// --- 4. 复习手写链路 ---
R.start('dictation', [{ id: 'w1', en: 'morning', zh: '早晨', type: 'word' }]);
const rs = R.state();
rs.input = 'uuu'; rs.submitted = true; rs.submittedCorrect = false; rs.retyping = true; rs.locked = false;
inputEl.value = 'uuu'; inputEl.dataset.len = '3'; inputEl.focused = true;
areaRebuilds = 0;
R.backspace();
ok('复习答错后删除逐字生效', rs.input === 'uu', 'input=' + rs.input);
ok('复习答错后删除不重建输入框', areaRebuilds === 0, 'rebuilds=' + areaRebuilds);
ok('复习答错后删除自动回焦', inputEl.focused === true);

// --- 5. 删除后再次输入，历史内容不得复现 ---
st = resetDictWrong('uuu');
D.backspace(); // 内部状态 uuu -> uu
ok('删除后输入框 value 同步为删后内容', inputEl.value === 'uu', 'value=' + inputEl.value);
// 模拟真实浏览器：在输入框现有 value 末尾继续输入一个字符
inputEl.value = inputEl.value + 'x';
inputEl.dataset.len = String(inputEl.value.length - 1);
handlers.input.forEach(function (fn) { fn({ target: inputEl }); });
ok('删除后再次输入不出现历史内容', st.input === 'uux', 'input=' + st.input);

// 连续删除后输入
st = resetDictWrong('uuu');
D.backspace(); D.backspace(); // uuu -> u
ok('连续删除后输入框 value 同步', inputEl.value === 'u', 'value=' + inputEl.value);
inputEl.value = inputEl.value + 'x';
inputEl.dataset.len = String(inputEl.value.length - 1);
handlers.input.forEach(function (fn) { fn({ target: inputEl }); });
ok('连续删除后再次输入不出现历史内容', st.input === 'ux', 'input=' + st.input);

// --- 6. 提交按钮不带对勾图标 ---
function submitButtonsHTML() {
  return [
    (elements['_btn_dictation-submit'] || {}).innerHTML || '',
    (elements['_vk-submit'] || {}).innerHTML || ''
  ].join(' ');
}
st = resetDictWrong('uuu');
D.inputLiveRefresh();
ok('提交答案按钮不含 SVG 对勾', submitButtonsHTML().indexOf('<svg') < 0, submitButtonsHTML().slice(0, 80));
st.submitted = false; st.retyping = false;
D.inputLiveRefresh();
ok('未提交态提交按钮不含 SVG 对勾', submitButtonsHTML().indexOf('<svg') < 0);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
