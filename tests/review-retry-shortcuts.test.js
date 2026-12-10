/*
 * 复习模式：答错重输朗读 + 快捷键展示/行为对齐默写
 * 运行：node tests/review-retry-shortcuts.test.js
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

function fireKeydown(extra) {
  const e = Object.assign({
    target: elements['dict-input'], ctrlKey: false, shiftKey: false, metaKey: false, altKey: false,
    preventDefault() { this.prevented = true; }
  }, extra || {});
  handlers.keydown.slice().forEach(function (fn) { fn(e); });
  return e;
}
function setWrong(ws, input) {
  ws.cue = 'audio'; ws.spoken = true; ws.submitted = true; ws.submittedCorrect = false;
  ws.locked = false; ws.retyping = false; ws.retrySpoken = false; ws.input = input;
  ws.showAnswer = false; ws.hint = false;
}

console.log('\n=== 复习重输朗读与快捷键对齐单测 ===\n');
const R = context.ReviewEngine, D = context.DictationEngine;
ok('复习/默写引擎已挂载', !!R && !!D);
if (!R || !D) { console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n'); process.exit(1); }
const items = [{ id: 'w1', en: 'morning', zh: '早晨', type: 'word' }];

// --- 1. 快捷键说明展示（与默写同款） ---
context.location.hash = '#/practice';
R.start('audio', items);
const shortcuts = R.view();
ok('复习页展示快捷键区块', shortcuts.indexOf('dict-shortcuts') >= 0);
ok('快捷键说明包含播放/提交/显示答案/提示/跳过/切换',
  shortcuts.indexOf('播放发音') >= 0 && shortcuts.indexOf('Enter</b> 提交') >= 0 &&
  shortcuts.indexOf('显示/隐藏答案') >= 0 && shortcuts.indexOf('空格×3') >= 0 &&
  shortcuts.indexOf('Ctrl+9') >= 0 && shortcuts.indexOf('Ctrl+Shift') >= 0, shortcuts);

// --- 2. 快捷键行为对齐 ---
spoken.length = 0;
const keyPlay = fireKeydown({ key: 'Control', ctrlKey: true });
ok('复习 Ctrl 播放当前题目发音', spoken.indexOf('morning') >= 0, JSON.stringify(spoken));
ok('Ctrl 播放快捷键阻止浏览器默认行为', keyPlay.prevented === true);

R.state().showAnswer = false;
fireKeydown({ key: 'Enter', ctrlKey: true });
ok('复习 Ctrl+Enter 显示答案', R.state().showAnswer === true &&
  elements['question-area'].innerHTML.indexOf('隐藏答案') >= 0);
fireKeydown({ key: 'Enter', ctrlKey: true });
ok('复习 Ctrl+Enter 再次隐藏答案', R.state().showAnswer === false &&
  elements['question-area'].innerHTML.indexOf('隐藏答案') < 0);

const cueBefore = R.state().cue;
fireKeydown({ key: 'Shift', ctrlKey: true, shiftKey: true });
ok('复习 Ctrl+Shift 切换提示方式', R.state().cue !== cueBefore,
  JSON.stringify({ before: cueBefore, after: R.state().cue }));

const idxBefore = R.state().index;
fireKeydown({ key: '9', ctrlKey: true });
ok('复习 Ctrl+9 跳过当前题', R.state().index === idxBefore + 1,
  JSON.stringify({ before: idxBefore, after: R.state().index }));

// --- 3. 答错后再次输入自动朗读（听音默写） ---
R.start('audio', items);
setWrong(R.state(), 'mornin');
R.renderQuestion();
spoken.length = 0;
R.typeKey('g');
ok('复习答错后重新输入自动朗读题目', spoken.indexOf('morning') >= 0, JSON.stringify(spoken));
ok('重输后进入 retyping 态', R.state().retyping === true);
const spokenCount = spoken.length;
R.typeKey('s');
ok('同一轮重输只朗读一次，不会逐字重复', spoken.length === spokenCount, JSON.stringify(spoken));

// 中文默写不朗读英文答案
R.start('zh', items);
setWrong(R.state(), 'mornin');
R.state().cue = 'zh';
R.renderQuestion();
spoken.length = 0;
R.typeKey('x');
ok('中文默写重输不朗读英文答案', spoken.length === 0, JSON.stringify(spoken));

// 默写同样在答错重输时朗读（两端彻底对齐）
context.location.hash = '#/dictation';
D.start('l1');
setWrong(D.state(), 'mornin');
D.renderQuestion();
spoken.length = 0;
D.typeKey('g');
ok('默写答错后重新输入自动朗读题目', spoken.indexOf('morning') >= 0, JSON.stringify(spoken));

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
