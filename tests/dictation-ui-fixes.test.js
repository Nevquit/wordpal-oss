/*
 * 默写页三处 UI 修复单测：
 * 1) 倍速菜单改为向右弹出的直线条带，避免弧形糊状与上方遮挡；
 * 2) 输入线按答案单词数生成独立线框（每词一线），与老风格逻辑一致；
 * 3) 键盘显示/收起开关在两种主题下均水平居中。
 * 运行：node tests/dictation-ui-fixes.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const app = read('js/app.js');
const base = read('css/base.css');
const jade = read('css/themes/jade.css');

console.log('\n=== 默写页三处 UI 修复单测 ===\n');

/* ---------- 1. 倍速向右展开 ---------- */
ok('倍速容器定位在按钮右侧', /\.rate-fan\s*\{[^}]*left:\s*calc\(100%/.test(base),
  (base.match(/\.rate-fan\s*\{[^}]*}/) || [''])[0]);
ok('倍速选项为直线条带（容器 flex 排列）', /\.rate-fan\s*\{[^}]*display:\s*inline-flex/.test(base),
  (base.match(/\.rate-fan\s*\{[^}]*}/) || [''])[0]);
ok('倍速选项不做弧形旋转定位', !/\.rate-opt\s*\{[^}]*rotate\(var\(--angle\)/.test(base));
ok('倍速不再向上方展开', !/\.rate-fan\s*\{[^}]*bottom:\s*calc\(100%/.test(base));
ok('不再计算半弧角度', !/const angle\s*=\s*\(i\s*-\s*mid\)/.test(app) && !/--angle:/.test(app));

/* ---------- 2. 输入按单词个数决定 ---------- */
ok('分槽函数按答案单词数生成槽位', /function dictationSlots[\s\S]{0,200}split/.test(app));
ok('每个单词渲染一条独立输入线', /slots\.map\(function \(s, i\)[\s\S]{0,500}dict-line/.test(app));
ok('每个词槽有自身柳叶底线（逐词结构保留）', /\.dict-line::after\s*\{[^}]*Q260 3 517 10/.test(base) && /slots\.map\(function \(s, i\)[\s\S]{0,500}dict-line/.test(app));
ok('jade 不再用单条通栏下划线掩盖分格', !/html\[data-theme="jade"\] \.dict-lines::after/.test(jade));

/* ---------- 3. 键盘开关居中 ---------- */
ok('base 层键盘开关水平居中', /\.kbd-toggle\s*\{[^}]*left:\s*50%[^}]*transform:\s*translateX\(-50%\)/.test(base),
  (base.match(/\.kbd-toggle\s*\{[^}]*}/) || [''])[0]);
ok('jade 层键盘开关保持居中', /html\[data-theme="jade"\] \.kbd-toggle\s*\{[^}]*left:\s*50%[^}]*translateX\(-50%\)/.test(jade));

/* ---------- 4. 分槽行为（Doc/VM） ---------- */
const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
const elements = {};
function makeEl(id) {
  if (!elements[id]) {
    elements[id] = {
      id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
      className: '', tagName: 'DIV', dataset: {},
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener() {}, focus() {}, remove() {}, appendChild() {}, closest() { return this; },
      querySelector() { return null; }, querySelectorAll() { return []; }
    };
  }
  return elements[id];
}
const storage = { english_learner_state_v1: JSON.stringify({ textbooks: [], library: [], users: [{ id: 'u', name: 'stu', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }], currentUserId: 'u' }) };
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
  setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
  location: { hash: '#/dictation', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {},
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
  FormData: function () { this.get = function () { return ''; }; },
  SpeechSynthesisUtterance: function (text) { this.text = text; },
  speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
  AudioContext: function () {
    function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
    return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer() { return { getChannelData() { return new Float32Array(1); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, resume() {} };
  },
  document: {
    getElementById: makeEl, createElement() { return makeEl('_' + Math.random()); },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
    querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
  },
  addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
};
context.window = context;
vm.createContext(context);
['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
  vm.runInContext(read(f), context, { filename: f });
});
if (context.AppViews && context.AppViews.slots) {
  const slots = context.AppViews.slots('point but', 'poinbut');
  ok('短语按单词数分成两条输入线', slots.length === 2, JSON.stringify(slots));
  ok('输入按空格落到对应线', slots[0].typed === 'poinbut' && slots[1].typed === '', JSON.stringify(slots));
  const one = context.AppViews.slots('morning', 'morning');
  ok('单词答案只有一条线', one.length === 1, JSON.stringify(one));
}

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
