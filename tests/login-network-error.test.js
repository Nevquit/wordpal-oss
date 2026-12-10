/*
 * 登录网络异常单测（红灯）：
 * 1. 曾连接服务端（config.enabled=true），网络不好 connect 失败 → 不能降级本地账号误报「密码不正确」，应提示网络异常。
 * 2. 从未连接服务端（离线模式），connect 失败 → 本地账号登录照常可用。
 * 3. connect 成功但 login 请求网络中断 → 提示网络异常，不误报密码错误。
 * 运行：node tests/login-network-error.test.js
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
let apiEnabled = true;
let connectImpl = function () { return Promise.resolve({ enabled: true }); };
let loginImpl = function () { return Promise.resolve({ ok: true }); };
let formUser = 'remote_user';
let formPass = 'right_pw';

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
    this.get = function (k) {
      if (k === 'username') return formUser;
      if (k === 'password') return formPass;
      if (k === 'password2') return formPass;
      return '';
    };
  },
  ApiClient: {
    DEFAULT_BASE: '/api/v1',
    config() { return { token: null, enabled: apiEnabled, baseUrl: '/api/v1' }; },
    connect() { return connectImpl(); },
    login() { return loginImpl(); },
    register() { return Promise.resolve({ ok: true }); }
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

function submitAuth() {
  const form = makeEl('auth-form');
  handlers.submit.forEach(function (fn) { fn({ target: form, preventDefault() {} }); });
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function toastText() { return String((elements['toast'] || {}).textContent || ''); }

console.log('\n=== 登录网络异常单元测试 ===\n');

/* 1. 源码结构：降级前必须区分「曾连接服务端」，网络错误有独立提示 */
ok('源码含网络异常提示文案', /网络连接失败|网络异常|检查网络/.test(appSrc));
ok('降级本地登录前有服务端连接状态守卫', /config\(\)\.enabled|wasServerConnected|apiWasConnected/.test(appSrc));

/* 2. 曾连接服务端 + 网络失败：不能降级到本地账号误报密码错误 */
context.Store.upsertRemoteUser({ id: 'u_remote', name: 'remote_user', username: 'remote_user' });
formUser = 'remote_user'; formPass = 'right_pw';
apiEnabled = true;
connectImpl = function () { return Promise.reject(new Error('Failed to fetch')); };

submitAuth();

setTimeout(function () {
  const msg = toastText();
  ok('已连服务端网络失败时不显示密码错误', !/密码不正确|密码错误|用户名不存在/.test(msg), msg);
  ok('已连服务端网络失败时提示网络异常', /网络|连接/.test(msg), msg);

  /* 3. 纯离线用户：从未连接服务端，本地账号登录仍可用 */
  context.Store.register('local_user', 'local_pw');
  formUser = 'local_user'; formPass = 'local_pw';
  apiEnabled = false;
  connectImpl = function () { return Promise.reject(new Error('Failed to fetch')); };

  submitAuth();

  setTimeout(function () {
    const offlineMsg = toastText();
    ok('离线模式本地账号仍可登录', /本地账号/.test(offlineMsg), offlineMsg);
    ok('离线模式不误报密码错误', !/密码不正确/.test(offlineMsg), offlineMsg);

    /* 4. 连接成功但 login 请求网络中断 */
    formUser = 'remote_user'; formPass = 'right_pw';
    apiEnabled = true;
    connectImpl = function () { return Promise.resolve({ enabled: true }); };
    loginImpl = function () { return Promise.reject(new Error('Failed to fetch')); };

    submitAuth();

    setTimeout(function () {
      const fetchMsg = toastText();
      ok('login 网络中断提示网络异常', /网络|连接/.test(fetchMsg), fetchMsg);
      ok('login 网络中断不误报密码错误', !/密码不正确/.test(fetchMsg), fetchMsg);

      console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
      process.exit(fail ? 1 : 0);
    }, 40);
  }, 40);
}, 40);
