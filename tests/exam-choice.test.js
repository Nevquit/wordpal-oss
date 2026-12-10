/*
 * 考试单选题：第 0 项必须可选、可计数、可判分
 * 运行：node tests/exam-choice.test.js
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
const seed = {
  textbooks: [{ id: 'bk', title: '教材', units: [{ id: 'u1', title: 'U1', lessons: [{ id: 'l1', title: 'L1', words: [
    { id: 'w1', en: 'morning', zh: '早晨', type: 'word' }
  ] }] }] }],
  users: [{ id: 'u1', name: 'stu', password: 'pw1234', settings: { rate: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};
const store = { 'english_learner_state_v1': JSON.stringify(seed) };
let confirmed = false;
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem(k) { return store[k] === undefined ? null : store[k]; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
  location: { hash: '#/exam', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { confirmed = true; return true; }, scrollTo() {},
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
    dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON'
  });
  el.closest = function (sel) { return sel === '[data-action]' ? el : null; };
  handlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

console.log('\n=== 考试单选题第 0 项单测 ===\n');
const E = context.ExamEngine;
ok('ExamEngine 已挂载', !!E);
if (!E) { console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n'); process.exit(1); }

const s = E.start({ scope: 'book', target: 'bk', count: 1, duration: 15, pass: 60, retake: false, kinds: ['choice'] });
ok('考试卷已生成', !!s && s.questions.length === 1);
const q = s.questions[0];
ok('答案为唯一选项（索引 0）', q.options.indexOf(q.answer) === 0, JSON.stringify(q.options));
E.render();
fireClick('exam-choice', { index: '0' });
ok('第 0 项写入答案', s.answers[q.id] === 0, JSON.stringify(s.answers));
ok('第 0 项计入已答', elements['exam-q-count'].textContent.indexOf('已答 1 /') >= 0, elements['exam-q-count'].textContent);
ok('第 0 项高亮为已选', /btn-primary[^>]*data-index="0"/.test(elements['exam-area'].innerHTML), elements['exam-area'].innerHTML);

confirmed = false;
E.submit();
ok('全部已答时不弹未作答确认', confirmed === false);
const exams = context.Store.currentUser().exams || [];
ok('第 0 项判分正确', exams.length === 1 && exams[0].results[0].correct === true, JSON.stringify(exams));

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
