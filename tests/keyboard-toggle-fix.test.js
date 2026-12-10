/*
 * 键盘显隐修复回归单测（Node + vm，静态断言 + DOM 交互）。
 * Bug1：经典主题键盘隐藏无效——kbd-hidden 隐藏规则只在 jade，需下沉共享层 base。
 * Bug2：青玉收起键盘后无缩小图标——FAB 原按 keyboardVisible 条件渲染，
 *       从展开→收起只重绘键盘、不重绘卡片，FAB 不在 DOM、querySelector 找不到。
 *       修复：FAB 始终渲染，用 hidden class 控制显隐。
 * 运行：node tests/keyboard-toggle-fix.test.js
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
const classic = read('css/themes/classic.css');
const jade = read('css/themes/jade.css');

console.log('\n=== 键盘显隐修复回归单测 ===\n');

/* ---------- Bug1：共享层隐藏规则对所有主题生效 ---------- */
ok('base 共享层定义 .virtual-keyboard.kbd-hidden 隐藏', /\.virtual-keyboard\.kbd-hidden\s*\{[^}]*display:\s*none/.test(base));
ok('隐藏规则不带 data-theme 前缀（对所有主题生效）', !/html\[data-theme[^\]]*\]\s+\.virtual-keyboard\.kbd-hidden\s*\{[^}]*display:\s*none/.test(base));
ok('classic 主题文件存在且被加载', classic.length > 0 && /data-theme="classic"/.test(classic));
ok('classic 自身无需重复定义隐藏规则（共享层兜底）', !/\.virtual-keyboard\.kbd-hidden/.test(classic));

/* ---------- Bug2：FAB 始终渲染（不按 keyboardVisible 条件删掉） ---------- */
ok('不再用 keyboardVisible ? 空 : FAB 的条件渲染', !/keyboardVisible\s*\?\s*''\s*:\s*'<button[^>]*kbd-fab/.test(app));
ok('FAB class 用 hidden 后缀拼接', /class="kbd-fab'\s*\+\s*\(keyboardVisible\s*\?\s*'\s*hidden'\s*:\s*''\)/.test(app));
const fabRenderCount = (app.match(/class="kbd-fab'/g) || []).length;
ok('FAB 在共享快捷键行常驻渲染（默写页/复习页共用一份）', fabRenderCount === 1, '找到 ' + fabRenderCount + ' 处');
ok('kbd-toggle 用 toggle(hidden, keyboardVisible) 同步 FAB', /classList\.toggle\('hidden',\s*keyboardVisible\)/.test(app));
ok('base 有 .kbd-fab.hidden 隐藏规则', /\.kbd-fab\.hidden\s*\{[^}]*display:\s*none/.test(base));

/* ---------- Bug3：FAB 放在快捷键行（页面级），切题不重建、不随反馈区下移 ---------- */
/* 结构要求：FAB 位于 writingShortcutsHTML 内、dict-shortcuts 容器中。 */
const shortcutsBlock = app.slice(app.indexOf('function writingShortcutsHTML'), app.indexOf('function dictationView'));
ok('FAB 位于共享快捷键行 writingShortcutsHTML 内', /class="kbd-fab'/.test(shortcutsBlock) && /dict-shortcuts/.test(shortcutsBlock));
ok('FAB 已移出逐题区 dict-writing', !/dict-writing[\s\S]{0,700}?kbd-fab/.test(app));
ok('快捷键行在默写页与复习页都被调用（两页共享 FAB）',
  (app.match(/writingShortcutsHTML\(\)/g) || []).length >= 2);

/* ---------- DOM 交互：切换后 FAB 仍存在且 hidden 状态正确 ---------- */
function makeClassList(initialHidden) {
  const set = new Set(initialHidden ? ['hidden'] : []);
  return {
    add: function (c) { set.add(c); },
    remove: function (c) { set.delete(c); },
    toggle: function (c, force) {
      const on = force === undefined ? !set.has(c) : !!force;
      if (on) set.add(c); else set.delete(c);
      return on;
    },
    contains: function (c) { return set.has(c); }
  };
}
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
        classList: makeClassList(false),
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
  // FAB：常驻 DOM，默认收起态（keyboardVisible=false）下无 hidden
  const fabEl = makeEl('kbd-fab-el');
  fabEl.classList = makeClassList(false);
  fabEl.tagName = 'BUTTON';
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/dictation', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch: function () { return Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify({ ok: true })) }); },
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
      querySelector(sel) { return sel === '.kbd-fab' ? fabEl : null; },
      querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(read(f), context, { filename: f });
  });
  return { context, handlers, elements, storage, fabEl };
}
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

const c = buildContext();
ok('初始键盘收起', c.context.AppViews.kbdVisible() === false);
ok('初始 FAB 可见（无 hidden）', !c.fabEl.classList.contains('hidden'));

// 展开键盘：键盘移除 kbd-hidden，FAB 加 hidden
fireClick(c.handlers, 'kbd-toggle');
const kbEl = c.elements['virtual-keyboard'];
ok('展开后键盘移除 kbd-hidden', kbEl && kbEl.className.indexOf('kbd-hidden') < 0, kbEl && kbEl.className);
ok('展开后 FAB 被隐藏（有 hidden）', c.fabEl.classList.contains('hidden'));

// 收起键盘：键盘加回 kbd-hidden，FAB 移除 hidden（关键：FAB 元素始终存在可被找回）
fireClick(c.handlers, 'kbd-toggle');
ok('收起后键盘加回 kbd-hidden', kbEl.className.indexOf('kbd-hidden') >= 0, kbEl.className);
ok('收起后 FAB 恢复可见（移除 hidden）', !c.fabEl.classList.contains('hidden'));
ok('FAB 元素在整轮切换中始终存在于 DOM', c.fabEl !== null && c.fabEl.tagName === 'BUTTON');

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
