/*
 * 登录加载效果单元测试。
 * 覆盖：登录/注册提交后立即进入加载态（按钮禁用 + spinner + 登录中/注册中），
 *      服务端连接期间保持加载态，失败后恢复可重试。
 * 运行：node tests/auth-loading.test.js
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
    id, innerHTML: '', textContent: '', value: '', disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, addEventListener() {}, focus() {}, remove() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
const store = {};
let releaseConnect = null;
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise,
  setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    getItem(k) { return store[k] === undefined ? null : store[k]; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  },
  location: { hash: '#/auth', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {}, speechSynthesis: undefined,
  fetch() { return Promise.resolve({}); },
  FormData: function () {
    this._d = { username: 'loader_user', password: 'pw123456', password2: 'pw123456' };
    this.get = function (k) { return this._d[k] || ''; };
  },
  ApiClient: {
    DEFAULT_BASE: '/api/v1',
    config() { return { token: null }; },
    connect() { return new Promise(function (res) { releaseConnect = res; }); },
    login() { return Promise.resolve({ ok: true, user: { id: 'u_loader', name: 'loader_user' } }); },
    register() { return Promise.resolve({ ok: true, user: { id: 'u_loader', name: 'loader_user' } }); }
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
['user-admin/core.js', 'js/core.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
});

const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css/base.css'), 'utf8');

console.log('\n=== 登录加载效果单元测试 ===\n');

/* 1. 源码结构断言 */
ok('登录提交按钮有稳定 id', /id="auth-submit"/.test(appSrc));
ok('加载态使用 spinner 元素', /btn-spinner/.test(appSrc) && /btn-spinner/.test(cssSrc));
ok('登录加载文案「登录中」', /登录中/.test(appSrc));
ok('注册加载文案「注册中」', /注册中/.test(appSrc));
ok('提交链路进入加载态', /setAuthBusy\(true\)/.test(appSrc));
ok('失败链路恢复可重试', /setAuthBusy\(false\)/.test(appSrc));

/* 2. 加载态控制函数 */
const Views = context.AppViews;
ok('导出加载态控制函数', Views && typeof Views.setAuthBusy === 'function');
if (Views && Views.setAuthBusy) {
  Views.setAuthBusy(true);
  const btn = elements['auth-submit'];
  ok('加载态按钮禁用', !!btn && btn.disabled === true);
  ok('加载态按钮显示 spinner 文案', !!btn && /登录中|注册中/.test(btn.innerHTML) && /btn-spinner/.test(btn.innerHTML));
  Views.setAuthBusy(false);
  ok('恢复后按钮可用', !!btn && btn.disabled === false);
  ok('恢复后文案还原', !!btn && !/登录中|注册中/.test(btn.innerHTML));
}

/* 3. 真实提交流程：点击登录后立即加载，连接期间保持 */
const form = makeEl('auth-form');
const submitEvent = { target: form, preventDefault() {} };
handlers.submit.forEach(function (h) { h(submitEvent); });
const loadingBtn = elements['auth-submit'];
ok('提交后立即禁用按钮', !!loadingBtn && loadingBtn.disabled === true);
ok('提交后立即显示加载文案', !!loadingBtn && /登录中|注册中/.test(loadingBtn.innerHTML));
ok('服务端连接仍在进行', typeof releaseConnect === 'function');

/* 恢复连接，等待异步完成 */
if (releaseConnect) releaseConnect();
setTimeout(function () {
  const btn = elements['auth-submit'];
  ok('完成后不残留加载态', !btn || btn.disabled === false);
  console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
  process.exit(fail ? 1 : 0);
}, 30);
