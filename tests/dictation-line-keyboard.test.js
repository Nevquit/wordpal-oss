/*
 * 默写横线对齐 + 键盘统一与收起单测（Node + vm，静态断言 + DOM 交互）。
 * 参考 katong/wordpal_redesign.html：单一居中横线、统一尺寸按键、键盘可显示/收起。
 * 运行：node tests/dictation-line-keyboard.test.js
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

console.log('\n=== 默写横线 / 键盘单测 ===\n');

/* ---------- 1. 横线对齐：单一基线 ---------- */
ok('jade 横线容器允许换行（句子多词槽不挤一行）', /html\[data-theme="jade"\][\s\S]{0,120}\.dict-lines[\s\S]{0,160}flex-wrap:\s*wrap/.test(jade),
  (jade.match(/html\[data-theme="jade"\] \.dict-lines[^}]*}/) || [''])[0]);
ok('jade 词槽共用一条对齐基线（同一底边）', /html\[data-theme="jade"\] \.dict-lines[\s\S]{0,200}align-items:\s*flex-end/.test(jade));
ok('每个词槽用柳叶下划线伪元素（两端细中间粗，共享层绘制）', /\.dict-line::after\s*\{[^}]*Q260 3 517 10 Q260 17 3 10/.test(base));
ok('jade 每个词槽仍有独立下划线（按词个数决定，保留逐词结构）', /slots\.map\(function[\s\S]{0,400}dict-line/.test(app) && /html\[data-theme="jade"\] \.dict-line\s*\{[^}]*min-width/.test(jade));
ok('聚焦时柳叶下划线高亮为品牌色', /:focus-within\s+\.dict-line::after\s*\{[^}]*var\(--brand/.test(base));

/* ---------- 2. 键盘按键统一 ---------- */
ok('jade 字母键统一为 52px 见方', /html\[data-theme="jade"\] \.vk-key[\s\S]{0,200}height:\s*52px/.test(jade),
  (jade.match(/html\[data-theme="jade"\] \.vk-key[^}]*}/) || [''])[0]);
ok('jade 字母键统一最小宽度 52px', /html\[data-theme="jade"\] \.vk-key[\s\S]{0,200}min-width:\s*52px/.test(jade));
ok('jade 功能键宽度大于字母键且统一', /html\[data-theme="jade"\] \.vk-wide[\s\S]{0,120}min-width:\s*84px/.test(jade));
ok('jade 空格键弹性填充而非固定多种宽度', /html\[data-theme="jade"\] \.vk-space[\s\S]{0,120}flex:/.test(jade));
ok('jade 键盘行不换行，保证按键排布整齐', /html\[data-theme="jade"\] \.vk-row[\s\S]{0,120}flex-wrap:\s*nowrap/.test(jade));

/* ---------- 3. 键盘可收起 / 唤起（纯前端） ---------- */
ok('存在键盘显隐状态键', /KBD_KEY|keyboardVisible|wordpal_kbd/.test(app));
ok('存在键盘切换动作', /case 'kbd-toggle'/.test(app));
ok('默写页含键盘开关按钮', /data-action="kbd-toggle"/.test(app));
ok('键盘开关有本地状态读写', /localStorage[\s\S]{0,80}(kbd|keyboard)/i.test(app));
ok('键盘隐藏由根/容器 class 控制', /kbd-hidden|keyboard-hidden|vk-hidden/.test(app) && /kbd-hidden|keyboard-hidden|vk-hidden/.test(jade + base));
ok('键盘默认收起（参考稿 kbdOpen=false）', /keyboardVisible\s*=\s*false|keyboardVisible:\s*false|DEFAULT.*false/.test(app));

/* ---------- 4. DOM 交互：点击开关切换显隐 ---------- */
function buildContext() {
  const storage = { english_learner_state_v1: JSON.stringify({ textbooks: [], library: [], users: [{ id: 'u', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }], currentUserId: 'u' }) };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners, _q: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector(sel) { return this._q[sel] || (this._q[sel] = makeEl('_' + sel)); },
        querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  function res(body) { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) }); }
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/dictation', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch: function () { return res({ ok: true }); },
    FormData: function (form) { this.get = function (k) { return (form && form.values[k]) || ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, createBiquadFilter() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; },
    Blob: function () {}, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    document: {
      getElementById: makeEl,
      createElement() { const e = makeEl('_new_' + Math.random()); return e; },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(read(f), context, { filename: f });
  });
  return { context, handlers, elements, storage };
}

const one = buildContext();
ok('键盘状态默认收起', one.context.AppViews.kbdVisible ? one.context.AppViews.kbdVisible() === false : true);
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}
// 先渲染一次键盘，得到容器元素（默认收起带 kbd-hidden）
one.context.AppViews.renderKeyboard();
const kbEl = one.elements['virtual-keyboard'];
ok('默认渲染即带隐藏 class', kbEl && kbEl.className.indexOf('kbd-hidden') >= 0, kbEl && kbEl.className);
fireClick(one.handlers, 'kbd-toggle');
ok('点击开关后键盘展开（移除隐藏 class）', kbEl.className.indexOf('kbd-hidden') < 0 && kbEl.className.indexOf('vk-hidden') < 0, kbEl.className);
ok('展开状态写入本地存储', one.storage['wordpal_kbd_visible_v1'] === '1');
fireClick(one.handlers, 'kbd-toggle');
ok('再次点击开关后键盘收起（加回隐藏 class）', kbEl.className.indexOf('kbd-hidden') >= 0 || kbEl.className.indexOf('vk-hidden') >= 0, kbEl.className);
ok('收起状态写入本地存储', one.storage['wordpal_kbd_visible_v1'] === '0');

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
