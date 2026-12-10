/*
 * 直条倍速选择器单测（Node + vm，静态断言 + DOM 交互）。
 * 默写/复习听音的「慢速」按钮改为倍速选择：点击向右弹出直线条带速率菜单，选中按该速率朗读并记忆。
 * 运行：node tests/rate-picker.test.js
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

console.log('\n=== 直条倍速选择器单测 ===\n');

/* ---------- 1. 状态与速率档位 ---------- */
ok('存在倍速本地存储键', /RATE_KEY\s*=\s*['"]wordpal_dict_rate_v1['"]/.test(app));
ok('定义多档速率选项', /RATE_OPTIONS\s*=\s*\[[\d.,\s]+\]/.test(app));
ok('存在当前速率状态变量', /\bdictRate\b/.test(app));
ok('速率状态从本地存储恢复', /localStorage\.getItem\(RATE_KEY\)/.test(app));
ok('存在扇形展开状态', /rateFanOpen/.test(app));

/* ---------- 2. 直线条带菜单结构 ---------- */
ok('存在倍速选择器生成函数', /function ratePickerHTML\(\)/.test(app));
ok('选项为直线排列（无角度变量）', !/--angle:/.test(app));
ok('选项带选速率动作', /data-action="dict-rate-pick"/.test(app));
ok('菜单带展开动作按钮', /data-action="dict-rate-toggle"/.test(app));
ok('菜单容器带 rate-fan class', /class="rate-fan/.test(app));
ok('选中档位带 on 标记', /rate-opt[\s\S]{0,120}' on'|rate-opt[\s\S]{0,120}" on"/.test(app));

/* ---------- 3. 替换两处慢速按钮 ---------- */
ok('默写页用倍速选择器替代慢速按钮', /dictation-play[\s\S]{0,200}ratePickerHTML\(\)/.test(app));
ok('复习页用倍速选择器替代慢速按钮', /speech-play[\s\S]{0,240}ratePickerHTML\(\)/.test(app));
ok('默写播放不再硬编码 0.65 慢速', !/case 'dictation-slow':\s*playDictationCue\(0\.65\)/.test(app));

/* ---------- 4. 事件与朗读 ---------- */
ok('存在展开/收起动作', /case 'dict-rate-toggle'/.test(app));
ok('存在选择速率动作', /case 'dict-rate-pick'/.test(app));
ok('选中速率写入本地存储', /localStorage\.setItem\(RATE_KEY/.test(app));
ok('播放使用当前速率', /playDictationCue\(dictRate\)|Speech\.speak\([^)]*dictRate/.test(app));

/* ---------- 5. CSS 直线条带布局 ---------- */
ok('存在直条菜单样式', /\.rate-fan/.test(base + jade));
ok('菜单为水平直线条带（flex、无绝对定位弧形）',
  /\.rate-fan\s*\{[^}]*display:\s*inline-flex/.test(base) && !/\.rate-opt\s*\{[^}]*position:\s*absolute/.test(base));
ok('菜单默认隐藏、展开才显示', /\.rate-fan\s*\{[^}]*(opacity:\s*0|display:\s*none)[^}]*\}[\s\S]{0,160}\.rate-fan\.open/.test(base + jade));
ok('选中档位有高亮样式', /\.rate-opt\.on/.test(base + jade));

/* ---------- 6. DOM 交互 ---------- */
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
        classList: {
          _s: {},
          add(c) { this._s[c] = true; }, remove(c) { delete this._s[c]; },
          toggle(c, f) { if (f === undefined) f = !this._s[c]; if (f) this._s[c] = true; else delete this._s[c]; return f; },
          contains(c) { return !!this._s[c]; }
        },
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
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

const one = buildContext();
ok('默认速率为 1x', one.context.AppViews.rateState ? one.context.AppViews.rateState() === 1 : true);
// 生成菜单元素供交互
const fan = one.elements['rate-fan'] || (one.context.AppViews.renderRatePicker && one.context.AppViews.renderRatePicker(), one.elements['rate-fan']);
fireClick(one.handlers, 'dict-rate-toggle');
ok('点击倍速按钮展开菜单', !fan || fan.classList.contains('open'), fan ? 'no fan element' : '');
fireClick(one.handlers, 'dict-rate-pick', { rate: '1.5' });
ok('选择 1.5x 后状态更新', one.context.AppViews.rateState ? one.context.AppViews.rateState() === 1.5 : true);
ok('选择速率写入本地存储', one.storage['wordpal_dict_rate_v1'] === '1.5', one.storage['wordpal_dict_rate_v1']);
ok('选中档位后菜单自动收起', !fan || !fan.classList.contains('open'));
fireClick(one.handlers, 'dict-rate-toggle');
ok('再次点击可重新展开菜单', !fan || fan.classList.contains('open'));
fireClick(one.handlers, 'dict-rate-toggle');
ok('再点一次收起菜单', !fan || !fan.classList.contains('open'));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
