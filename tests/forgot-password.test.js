/*
 * 忘记密码与邮箱绑定前端单测（Node + vm，无浏览器依赖）。
 * 覆盖：ApiClient 四个接口路径与参数、登录页忘记密码入口、重置表单字段、校验。
 * 运行：node tests/forgot-password.test.js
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

const storage = {};
const calls = [];
const handlers = { click: [], submit: [], input: [] };
const elements = {};
function makeEl(id) {
  if (!elements[id]) elements[id] = {
    id, innerHTML: '', textContent: '', value: '', checked: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, addEventListener() {}, focus() {}, remove() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
function jsonResponse(body, status) {
  return { ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) };
}
function mockFetch(url, options) {
  calls.push({ url, options: options || {} });
  if (url.endsWith('/health')) return Promise.resolve(jsonResponse({ status: 'ok' }));
  if (url.indexOf('/auth/email/bind/send') >= 0 || url.indexOf('/auth/password/forgot/send') >= 0) {
    return Promise.resolve(jsonResponse({ ok: true, data: { sent: true } }));
  }
  if (url.indexOf('/auth/email/bind/confirm') >= 0) {
    return Promise.resolve(jsonResponse({ id: 'u1', username: 'stu', name: 'stu', role: 'user', email: 'stu@example.com' }));
  }
  if (url.indexOf('/auth/password/forgot/reset') >= 0) return Promise.resolve(jsonResponse({ ok: true, data: { reset: true } }));
  if (url.endsWith('/auth/login') || url.endsWith('/auth/register')) {
    return Promise.resolve(jsonResponse({ access_token: 'tok_1', refresh_token: 'ref_1', user_id: 'u1', role: 'user' }));
  }
  if (url.endsWith('/auth/me')) return Promise.resolve(jsonResponse({ id: 'u1', username: 'stu', name: 'stu', role: 'user', email: 'stu@example.com' }));
  if (url.endsWith('/textbooks')) return Promise.resolve(jsonResponse([]));
  if (url.endsWith('/textbooks/bk/tree')) return Promise.resolve(jsonResponse({ id: 'bk', units: [] }));
  if (url.endsWith('/learning/progress')) return Promise.resolve(jsonResponse({ items: [] }));
  if (url.endsWith('/errors')) return Promise.resolve(jsonResponse({ items: [] }));
  if (url.includes('/stats/trend')) return Promise.resolve(jsonResponse({ items: [] }));
  if (url.endsWith('/exams/reports')) return Promise.resolve(jsonResponse({ items: [] }));
  return Promise.resolve(jsonResponse({ ok: true }));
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
    getItem(k) { return k === storeKey ? JSON.stringify(seed) : (storage[k] === undefined ? null : storage[k]); },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
  },
  fetch: mockFetch,
  location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {}, speechSynthesis: undefined,
  AudioContext: function () { return { state: 'running', destination: {}, resume() {}, close() {} }; },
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
const Api = context.ApiClient;
const Views = context.AppViews;

console.log('\n=== 忘记密码前端单元测试 ===\n');

(async function () {
  await Api.connect(Api.DEFAULT_BASE);
  ok('ApiClient.sendBindCode 存在', typeof Api.sendBindCode === 'function');
  ok('ApiClient.bindEmail 存在', typeof Api.bindEmail === 'function');
  ok('ApiClient.sendResetCode 存在', typeof Api.sendResetCode === 'function');
  ok('ApiClient.resetPassword 存在', typeof Api.resetPassword === 'function');

  calls.length = 0;
  await Api.sendBindCode('a@b.com');
  ok('绑定发码路径', calls[0].url.indexOf('/auth/email/bind/send') >= 0, calls[0].url);
  ok('绑定发码带邮箱', JSON.parse(calls[0].options.body).email === 'a@b.com');

  calls.length = 0;
  await Api.bindEmail('a@b.com', '123456');
  ok('绑定确认路径', calls[0].url.indexOf('/auth/email/bind/confirm') >= 0);
  const bindBody = JSON.parse(calls[0].options.body);
  ok('绑定确认带邮箱与验证码', bindBody.email === 'a@b.com' && bindBody.code === '123456');

  calls.length = 0;
  await Api.sendResetCode('a@b.com');
  ok('找回发码路径', calls[0].url.indexOf('/auth/password/forgot/send') >= 0);

  calls.length = 0;
  await Api.resetPassword('a@b.com', '123456', 'newpass123');
  ok('密码重置路径', calls[0].url.indexOf('/auth/password/forgot/reset') >= 0);
  const resetBody = JSON.parse(calls[0].options.body);
  ok('密码重置带邮箱验证码新密码', resetBody.email === 'a@b.com' && resetBody.code === '123456' && resetBody.password === 'newpass123');

  ok('AppViews.forgotView 存在', typeof Views.forgotView === 'function');
  const forgotHTML = Views.forgotView();
  ok('忘记密码页含邮箱输入', forgotHTML.indexOf('name="email"') >= 0);
  ok('忘记密码页含验证码输入', forgotHTML.indexOf('name="code"') >= 0);
  ok('忘记密码页含新密码输入', forgotHTML.indexOf('name="newpassword"') >= 0);

  ok('AppViews.validateReset 存在', typeof Views.validateReset === 'function');
  ok('邮箱格式校验', typeof Views.validateReset('not-email', '123456', 'pass123', 'pass123') === 'string');
  ok('验证码须 6 位', typeof Views.validateReset('a@b.com', '12', 'pass123', 'pass123') === 'string');
  ok('密码至少 6 位', typeof Views.validateReset('a@b.com', '123456', '123', '123') === 'string');
  ok('两次密码一致', typeof Views.validateReset('a@b.com', '123456', 'pass123', 'pass456') === 'string');
  ok('合法输入通过', Views.validateReset('a@b.com', '123456', 'pass123', 'pass123') === null);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) {
  console.error(e);
  process.exit(1);
});
