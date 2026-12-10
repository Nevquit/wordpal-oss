/*
 * 复习手写输入与默写风格对齐单测（Node + vm，无浏览器依赖）。
 * 覆盖：复习手写模式用下划线书写线 + 虚拟键盘 + 逐字绿红标色 + 提交后改错重交。
 * 运行：node tests/review-dictation.test.js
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
    dataset: {}, addEventListener() {}, focus() {}, remove() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
const seed = {
  textbooks: [],
  users: [{ id: 'u1', name: 'stu', password: '123456', settings: { rate: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};
const storeKey = 'english_learner_state_v1';
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
  setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    getItem(k) { return k === storeKey ? JSON.stringify(seed) : null; },
    setItem() {}, removeItem() {}
  },
  fetch() { return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') }); },
  location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {}, speechSynthesis: undefined,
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
      createGain() { return node(); },
      createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; },
      resume() {} };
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
const R = context.ReviewEngine;

console.log('\n=== 复习与默写风格对齐单元测试 ===\n');

ok('ReviewEngine 已挂载', !!R);
if (!R) { console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败'); process.exit(1); }

const items = [
  { id: 'w1', en: 'get ready', zh: '准备好', type: 'phrase', phonetic: '' },
  { id: 'w2', en: 'apple', zh: '苹果', type: 'word', phonetic: '' }
];
R.start('zh-en', items);
ok('复习会话已创建', R.state() && R.state().mode === 'review');
ok('会话带书写输入态', R.state().input === '' && R.state().submitted === false);
R.renderQuestion();
let html = elements['question-area'].innerHTML;
ok('手写复习用下划线书写线', html.indexOf('dict-writing') >= 0 && html.indexOf('dict-line') >= 0, html.slice(0, 120));
ok('手写复习不再用大输入框', html.indexOf('answer-input') < 0);
ok('手写复习含虚拟键盘', elements['virtual-keyboard'].innerHTML.indexOf('vk-key') >= 0);
ok('书写线一词一线', (html.match(/dict-slot/g) || []).length === 2);

// 虚拟键盘输入落到复习会话
R.typeKey('g'); R.typeKey('e'); R.typeKey('t');
ok('虚拟键盘写入复习输入', R.state().input === 'get', R.state().input);
R.backspace();
ok('虚拟键盘退格删末字符', R.state().input === 'ge');
R.state().input = '';
R.renderQuestion();

// 提交后逐字标色
R.state().input = 'get rady';
R.submit();
html = elements['question-area'].innerHTML;
ok('提交后进入判错态', R.state().submitted === true && R.state().submittedCorrect === false);
ok('提交后逐字绿红标色', html.indexOf('char-good') >= 0 && html.indexOf('char-bad') >= 0);
ok('提交后可直接改错重交', html.indexOf('重新提交') >= 0 || html.indexOf('dictation-clear') >= 0 || html.indexOf('清空重输') >= 0);

// 重输态回车/改错不清判错框，改动后变重新提交
R.typeKey('!');
ok('改动后保留判错框并进入重输态', R.state().submitted === true && R.state().retyping === true);

// 下一题重置输入态
R.next();
ok('下一题重置输入', R.state().input === '' && R.state().submitted === false);

// 旧 translate 值已废弃：兼容映射到听音默写，同样走书写线（与默写彻底对齐）
R.start('translate', items);
R.renderQuestion();
html = elements['question-area'].innerHTML;
ok('旧 translate 兼容为听音默写手写', R.state().cue === 'audio' && html.indexOf('dict-writing') >= 0 && html.indexOf('choice-btn') < 0);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
