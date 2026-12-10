/*
 * 管理后台 TOTP 两步登录前端单测（Node + vm）。
 * 覆盖：login 返回 requires_totp → 不建正式会话；绑定页展示密钥；
 *       enable/verify 换取正式 token；恢复码只展示一次；pending token 不落会话。
 * 运行：node tests/console-totp.test.js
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

function buildHarness(loginBody) {
  const storage = {};
  const handlers = { click: [], change: [], input: [] };
  const calls = [];
  let nextRole = 'admin';
  function res(body, status) {
    return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
  }
  function mockFetch(url, options) {
    calls.push({ url, options: options || {} });
    if (url.endsWith('/auth/login')) return res(Object.assign({}, loginBody));
    if (url.endsWith('/auth/totp/enable') || url.endsWith('/auth/totp/verify')) {
      return res({ access_token: 'tok_admin', refresh_token: 'ref', role: nextRole, user_id: 'u1', recovery_codes: ['ABCD-EFGH', 'IJKL-MNOP'] });
    }
    if (url.endsWith('/auth/me')) return res({ id: 'u1', username: 'admin', name: '管理员', role: nextRole });
    if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return res([]);
    if (url.endsWith('/users/classes/list')) return res([]);
    if (url.indexOf('/users/audit/logs') >= 0) return res([]);
    if (url.indexOf('/textbooks') >= 0) return res(url.indexOf('/tree') >= 0 ? { units: [] } : []);
    return res({ ok: true });
  }
  function makeEl(id) {
    return {
      id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      dataset: {}, files: [], style: {},
      addEventListener() {}, focus() {}, setSelectionRange() {}, remove() {},
      appendChild() {}, click() {}, closest() { return this; },
      querySelector(sel) { return sel === '.console-main' ? makeEl('console-main') : null; },
      querySelectorAll() { return []; }
    };
  }
  const elements = { app: makeEl('app'), toast: makeEl('toast'), 'modal-root': makeEl('modal-root') };
  const context = {
    console, Date, Math, JSON, Promise, encodeURIComponent, setTimeout, clearTimeout,
    Blob: function () {}, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    fetch: mockFetch,
    localStorage: {
      getItem(k) { return storage[k] || null; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      createElement() { return makeEl('tmp'); },
      body: { appendChild() {}, removeChild() {} }
    },
    location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; },
    confirm() { return true; }
  };
  context.window = context; context.global = context;
  context.addEventListener = function (type, fn) { if (handlers[type]) handlers[type].push(fn); };
  vm.createContext(context);
  ['admin/config.js', 'admin/importer.js', 'admin/api-client.js', 'admin/auth.js', 'admin/qrcode.js', 'admin/user-core.js', 'admin/users-view.js', 'admin/dashboard.js', 'admin/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  function fireClick(action, extra) {
    const el = Object.assign(makeEl('x'), { dataset: Object.assign({ action }, extra || {}) });
    el.closest = function () { return el; };
    handlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
  }
  return { context, elements, storage, calls, fireClick, setRole(r) { nextRole = r; } };
}

const wait = (ms) => new Promise(function (r) { setTimeout(r, ms); });

async function main() {
  // ===== 场景 1：首次登录返回绑定信息 =====
  const setupBody = {
    access_token: '', refresh_token: '', role: 'admin', user_id: 'u1',
    requires_totp: true, pending_token: 'pending_123',
    totp_secret: 'JBSWY3DPEHPK3PXP', totp_uri: 'otpauth://totp/WordPal%3Aadmin?secret=JBSWY3DPEHPK3PXP'
  };
  const h = buildHarness(setupBody);
  ok('初始未登录', h.context.AdminAuth.isAuthenticated() === false);
  ok('登录页不显示 API 地址', h.elements.app.innerHTML.indexOf('lg-base') < 0);
  ok('Auth 暴露 totpEnable', typeof h.context.AdminAuth.totpEnable === 'function');
  ok('Auth 暴露 totpVerify', typeof h.context.AdminAuth.totpVerify === 'function');

  h.context.document.getElementById('lg-user').value = 'admin';
  h.context.document.getElementById('lg-pass').value = '123456';
  h.fireClick('login');
  await wait(60);

  ok('requires_totp 不建正式会话', h.context.AdminAuth.isAuthenticated() === false);
  const html = h.elements.app.innerHTML;
  ok('显示绑定步骤', html.indexOf('绑定验证器') >= 0 || html.indexOf('二次验证') >= 0);
  ok('展示密钥', html.indexOf('JBSWY3DPEHPK3PXP') >= 0);
  ok('展示绑定二维码', html.indexOf('qr-box') >= 0 && html.indexOf('qr-svg') >= 0);
  ok('二维码提示可扫', html.indexOf('扫一扫') >= 0);
  ok('展示动态码输入框', html.indexOf('lg-code') >= 0);
  ok('pending token 未写入会话 token', !h.storage[h.context.AdminAuth.SKEY] || h.storage[h.context.AdminAuth.SKEY].indexOf('pending_123') < 0);

  // 提交错误动态码（mock 统一成功，验证链路请求到 enable）
  h.context.document.getElementById('lg-code').value = '123456';
  h.fireClick('totp-submit');
  await wait(60);
  const enableCall = h.calls.filter(function (c) { return c.url.indexOf('/auth/totp/enable') >= 0; });
  ok('提交走到 enable 接口', enableCall.length === 1);
  ok('enable 携带 pending token', enableCall.length && JSON.parse(enableCall[0].options.body).pending_token === 'pending_123');
  ok('绑定后建立正式会话', h.context.AdminAuth.isAuthenticated() === true);
  ok('进入主框架', h.elements.app.innerHTML.indexOf('console-shell') >= 0);
  ok('恢复码展示一次', h.elements.app.innerHTML.indexOf('ABCD-EFGH') >= 0);

  // ===== 场景 2：已绑定账号登录只要求动态码 =====
  const verifyBody = {
    access_token: '', refresh_token: '', role: 'admin', user_id: 'u1',
    requires_totp: true, pending_token: 'pending_456'
  };
  const h2 = buildHarness(verifyBody);
  h2.context.document.getElementById('lg-user').value = 'admin';
  h2.context.document.getElementById('lg-pass').value = '123456';
  h2.fireClick('login');
  await wait(60);
  const html2 = h2.elements.app.innerHTML;
  ok('已绑定时不显示密钥', html2.indexOf('JBSWY3DPEHPK3PXP') < 0);
  ok('已绑定时不显示二维码', html2.indexOf('qr-box') < 0);
  ok('已绑定时提示输入动态码', html2.indexOf('动态码') >= 0 || html2.indexOf('恢复码') >= 0);
  h2.context.document.getElementById('lg-code').value = '654321';
  h2.fireClick('totp-submit');
  await wait(60);
  const verifyCall = h2.calls.filter(function (c) { return c.url.indexOf('/auth/totp/verify') >= 0; });
  ok('已绑定提交走 verify 接口', verifyCall.length === 1);
  ok('verify 成功后登录', h2.context.AdminAuth.isAuthenticated() === true);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
