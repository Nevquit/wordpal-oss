/*
 * 小伙伴陪伴组件单测：可拖动 / 可关闭 / Ctrl+M 唤起 / 点击弹出中英提示卡。
 * 运行：node tests/pet-companion.test.js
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
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

const SNAP = {
  id: 'pet_1', name: '小橘', kind: 'cat', level: 3, mood: 90, hunger: 80, points: 120,
  equipped: { hat: 'bow_blue' }, inventory: []
};
function buildContext(withSnap) {
  const storage = {
    english_learner_state_v1: JSON.stringify({
      textbooks: [], library: [],
      users: [{ id: 'u1', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
      currentUserId: 'u1'
    }),
    pet_snapshot_cache_v1: withSnap === false ? '' : JSON.stringify(SNAP)
  };
  if (withSnap === false) delete storage.pet_snapshot_cache_v1;
  const handlers = { click: [], keydown: [], mousedown: [], mousemove: [], mouseup: [], touchstart: [], touchmove: [], touchend: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', className: '', tagName: 'DIV',
        dataset: {}, style: {}, offsetLeft: 800, offsetTop: 600, offsetWidth: 104, offsetHeight: 90,
        _listeners: listeners,
        classList: {
          _set: {},
          add(c) { this._set[c] = true; }, remove(c) { delete this._set[c]; },
          toggle(c, on) { if (on === undefined) on = !this._set[c]; if (on) this._set[c] = true; else delete this._set[c]; },
          contains(c) { return !!this._set[c]; }
        },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() { elements[id] = null; }, appendChild() {}, closest() { return this; },
        querySelector() { return null; }, querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    innerWidth: 1440, innerHeight: 900,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); },
    FormData: function (form) { this.get = function (k) { return (form && form.values[k]) || ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, createBiquadFilter() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; },
    Blob: function () {},
    document: {
      getElementById: makeEl,
      createElement() { return makeEl('_new_' + Math.random()); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, storage };
}
function fire(list, ev) { (list || []).slice().forEach(function (fn) { fn(ev); }); }
function ev(extra) { return Object.assign({ preventDefault() {}, stopImmediatePropagation() {}, target: { dataset: {} } }, extra || {}); }

console.log('\n=== 小伙伴拖曳 / 关闭 / 唤起 / 提示卡测试 ===\n');

const js = read('js/pet-bridge.js');
const css = read('styles.css');
ok('伙伴支持指针或触摸拖动', /pointerdown|touchstart|mousedown/.test(js));
ok('伙伴有关闭按钮', /pet-close/.test(js) && /pet-close/.test(css));
ok('伙伴支持 Ctrl+M 唤起', /toLowerCase\(\)\s*===\s*'m'/.test(js) && /ctrlKey/.test(js));
ok('提示卡默认中英加油', /加油/.test(js) && /Keep going/.test(js));
ok('提示卡说明后续功能会逐步释放', /后面精彩功能会慢慢释放/.test(js));
ok('拖动位置写入本地存储', /pet_companion_pos_v1/.test(js));

const c = buildContext();
const el = c.elements['pet-companion'];
ok('有小伙伴时显示陪伴组件', !!el && el.classList.contains('visible'));

/* Ctrl+M 隐藏 / 唤起 */
fire(c.handlers.keydown, ev({ ctrlKey: true, key: 'M' }));
ok('Ctrl+M 隐藏伙伴', !el.classList.contains('visible'));
fire(c.handlers.keydown, ev({ ctrlKey: true, key: 'm' }));
ok('再次 Ctrl+M 唤起伙伴', el.classList.contains('visible'));
ok('唤起不依赖快照刷新', c.storage.pet_companion_hidden_v1 ? JSON.parse(c.storage.pet_companion_hidden_v1) === false : false);

/* 点击伙伴：弹出默认中英提示卡 */
fire(el._listeners.click, ev({ target: { dataset: {} } }));
const tip = c.elements['pet-tip-card'];
ok('点击伙伴弹出提示卡', !!tip);
ok('提示卡默认中文加油', !!tip && tip.innerHTML.indexOf('加油') >= 0);
ok('提示卡默认英文 Keep going', !!tip && tip.innerHTML.indexOf('Keep going') >= 0);
ok('提示卡含后续功能释放说明', !!tip && tip.innerHTML.indexOf('后面精彩功能会慢慢释放') >= 0);
ok('提示卡可关闭', /pet-tip-close/.test(tip ? tip.innerHTML : ''));

/* 关闭按钮隐藏并持久化 */
fire(el._listeners.click, ev({ target: { dataset: { action: 'pet-close' } } }));
ok('点关闭按钮隐藏伙伴', !el.classList.contains('visible'));
ok('关闭状态持久化', c.storage.pet_companion_hidden_v1 ? JSON.parse(c.storage.pet_companion_hidden_v1) === true : false);
fire(c.handlers.keydown, ev({ ctrlKey: true, key: 'm' }));
ok('关闭后仍可快捷键唤起', el.classList.contains('visible'));

/* 拖动：移动后写入位置，且点击不再误开提示卡 */
const start = ev({ clientX: 200, clientY: 200, target: el });
fire(el._listeners.mousedown || [], start);
fire(c.handlers.mousemove, ev({ clientX: 260, clientY: 250 }));
fire(c.handlers.mouseup, ev({ clientX: 260, clientY: 250 }));
ok('拖动后位置更新', /px/.test(el.style.left || '') && /px/.test(el.style.top || ''), JSON.stringify(el.style));
const pos = JSON.parse(c.storage.pet_companion_pos_v1 || 'null');
ok('拖动位置持久化', !!pos && typeof pos.x === 'number' && typeof pos.y === 'number');

/* 远端没有宠物端快照时，依然能显示与唤起 */
const noSnap = buildContext(false);
const noSnapEl = noSnap.elements['pet-companion'];
ok('无快照时伙伴仍显示', !!noSnapEl && noSnapEl.classList.contains('visible'));
fire(noSnap.handlers.keydown, ev({ ctrlKey: true, key: 'm' }));
ok('无快照时 Ctrl+M 可隐藏', !noSnapEl.classList.contains('visible'));
const restore = noSnap.elements['pet-restore'];
ok('隐藏后出现可点击的唤起入口', !!restore);
if (restore) fire(restore._listeners.click, ev());
ok('点唤起入口可恢复伙伴', noSnapEl.classList.contains('visible'));
fire(noSnap.handlers.keydown, ev({ altKey: true, key: 'm' }));
ok('Alt+M 也可切换（浏览器拦截 Ctrl+M 时兜底）', !noSnapEl.classList.contains('visible'));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
