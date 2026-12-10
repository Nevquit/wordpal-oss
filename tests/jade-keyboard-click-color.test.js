/*
 * 青玉模式虚拟键盘「鼠标点击要变色」回归测试：
 * 1) 源码级：引入跨 DOM 重建存活的按下状态 vkPressState；
 *    renderVirtualKeyboard 生成按键时读取该状态给匹配键加 vk-pressed；
 *    鼠标点击 handler（vk-key/space/backspace/enter/shift）调用 flashVirtualKey 设置状态；
 *    flashVirtualKey 用 markVkPress 设置持久状态而非只在当前 DOM 加 class；
 *    clearVkPress 只移除 class、不重建键盘。
 * 2) 行为级：在 vm 中注入真实源码函数 + 轻量 DOM桩，
 *    验证「点击 → 键盘整体重建 → 变色仍在 → 定时清除 → 再重建无残留」。
 * 运行：node tests/jade-keyboard-click-color.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 青玉虚拟键盘点击变色回归测试 ===\n');

const app = read('js/app.js');
const jade = read('css/themes/jade.css').replace(/\/\*[\s\S]*?\*\//g, '');

/* ---------- 源码级约束 ---------- */
ok('存在跨重建的按下状态 vkPressState',
  /(?:let|var)\s+vkPressState\s*=\s*null\s*;/.test(app));
ok('flashVirtualKey 通过 markVkPress 设置持久状态',
  /function flashVirtualKey[\s\S]{0,700}markVkPress\s*\(/.test(app));
ok('renderVirtualKeyboard 的字母键读取按下状态',
  /function renderVirtualKeyboard[\s\S]{0,900}vkPressClass\s*\(\s*'vk-key'\s*,\s*ch\s*\)/.test(app));
ok('renderVirtualKeyboard 的功能键也读取按下状态',
  /function renderVirtualKeyboard[\s\S]{0,2400}vkPressClass\s*\(\s*'vk-shift'\s*\)[\s\S]{0,300}vkPressClass\s*\(\s*'vk-backspace'\s*\)[\s\S]{0,300}vkPressClass\s*\(\s*'vk-space'\s*\)[\s\S]{0,300}vkPressClass\s*\(\s*'vk-enter'\s*\)/.test(app));
ok('clearVkPress 只移除 class 不重建键盘',
  /function clearVkPress[\s\S]{0,500}querySelectorAll\s*\([^)]*\)\s*[\s\S]{0,400}classList\.remove/.test(app) &&
  !/function clearVkPress[\s\S]{0,400}innerHTML\s*=/.test(app));
ok('鼠标点击 vk-key 分支先标记再输入',
  /case 'vk-key':\s*flashVirtualKey\s*\(\s*d\.key\s*\)\s*;\s*vkType/.test(app));
ok('鼠标点击 vk-space/backspace/enter 分支也标记',
  /case 'vk-space':\s*flashVirtualKey[\s\S]{0,180}case 'vk-backspace':\s*flashVirtualKey[\s\S]{0,180}case 'vk-enter':\s*flashVirtualKey/.test(app));
ok('青玉 CSS 保留按下反色规则',
  /html\[data-theme="jade"\]\s*\.vk-key(?::active|\.vk-pressed)[^{]*\{[^}]*background:\s*var\(--brand-deep\)/.test(jade));

/* ---------- 行为级：vm 注入真实函数 + 轻量 DOM桩 ---------- */
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing function ' + name);
  let i = src.indexOf('{', start), depth = 0, str = null, block = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (block === 1) { if (c === '*' && src[i + 1] === '/') { block = 0; i++; } continue; }
    if (str) { if (c === '\\') { i++; continue; } if (c === str) str = null; continue; }
    if (c === '/' && src[i + 1] === '*') { block = 1; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { str = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced function ' + name);
}

try {
  const stateDecl = (app.match(/(?:let|var)\s+vkPressState\s*=\s*null\s*;/) || [''])[0];
  const timerDecl = (app.match(/(?:let|var)\s+vkPressTimer\s*=\s*null\s*;/) || [''])[0];
  const code = [
    stateDecl, timerDecl,
    extractFunction(app, 'vkPressClass'),
    extractFunction(app, 'clearVkPress'),
    extractFunction(app, 'markVkPress'),
    extractFunction(app, 'renderVirtualKeyboard'),
    extractFunction(app, 'flashVirtualKey'),
    'globalThis.__api = { renderVirtualKeyboard, flashVirtualKey, clearVkPress, getState: function(){ return vkPressState; } };'
  ].join('\n');

  // DOM 桩：innerHTML 赋值时重建元素缓存；querySelectorAll 返回同一批对象，
  // 这样 classList.add 的即时变色能被下一次查询看到（贴近真实浏览器行为）。
  const root = {
    className: '', _html: '', _nodes: [],
    get innerHTML() { return this._html; },
    set innerHTML(v) {
      this._html = v;
      this._nodes = [];
      const re = /<button[^>]*class="([^"]*)"[^>]*data-action="([^"]*)"(?:[^>]*data-key="([^"]*)")?[^>]*>/g;
      let mm;
      while ((mm = re.exec(v))) {
        const cls = mm[1].split(/\s+/).filter(Boolean);
        this._nodes.push({
          dataset: { action: mm[2], key: mm[3] || '' },
          classList: {
            add: c => { if (cls.indexOf(c) < 0) cls.push(c); },
            remove: c => { const i = cls.indexOf(c); if (i >= 0) cls.splice(i, 1); },
            contains: c => cls.indexOf(c) >= 0
          }
        });
      }
    },
    querySelectorAll: function (sel) {
      const m = sel.match(/data-action="([^"]+)"/);
      if (!m) return [];
      return this._nodes.filter(n => n.dataset.action === m[1]);
    }
  };

  let timers = [], timerId = 0;
  const ctx = {
    document: { getElementById: id => (id === 'virtual-keyboard' ? root : null) },
    isTouchLayout: () => false,
    Store: { currentUser: () => ({ settings: { keyboardSkin: 'jade' } }) },
    activeWriting: () => ({ ws: { keyboardShift: false, submitted: false }, item: () => null, rerender: () => {} }),
    KEYBOARD_SKINS: [{ id: 'jade', label: '青玉' }],
    keyboardVisible: true, skinPanelOpen: false, console: console,
    setTimeout: fn => { const id = ++timerId; timers.push({ id, fn }); return id; },
    clearTimeout: id => { timers = timers.filter(t => t.id !== id); }
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const api = ctx.__api;

  api.renderVirtualKeyboard();
  ok('初始渲染无按下态', !/vk-pressed/.test(root.innerHTML));

  api.flashVirtualKey('a');
  const aNow = root.querySelectorAll('[data-action="vk-key"]').filter(b => b.dataset.key === 'a')[0];
  ok('点击 a 立即在当前 DOM 加 vk-pressed', !!(aNow && aNow.classList.contains('vk-pressed')));

  api.renderVirtualKeyboard(); // 模拟 wsType → rerender → 键盘整体重建
  const aAfter = root.innerHTML.match(/<button class="([^"]*)" data-action="vk-key" data-key="a">/);
  ok('键盘重建后 a 键保留 vk-pressed（核心）', !!(aAfter && /vk-pressed/.test(aAfter[1])),
    aAfter ? aAfter[1] : 'no a button');

  api.flashVirtualKey('Backspace');
  api.renderVirtualKeyboard();
  ok('键盘重建后删除键保留 vk-pressed',
    /class="[^"]*vk-pressed[^"]*" data-action="vk-backspace"/.test(root.innerHTML));

  ok('定时器已安排清除', timers.length > 0);
  const last = timers[timers.length - 1];
  if (last) last.fn();
  ok('清除后状态归空', api.getState() === null);
  api.renderVirtualKeyboard();
  ok('清除后重建无残留 vk-pressed', !/vk-pressed/.test(root.innerHTML));
} catch (e) {
  ok('行为级测试可执行（源码函数缺失或提取失败）', false, String(e && e.message || e));
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
