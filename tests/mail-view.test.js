/*
 * 管理后台邮件管理模块单测（Node + vm，无浏览器依赖）。
 * 覆盖：邮件 tab、配置状态（脱敏）、测试发信入口、验证码记录列表、发信动作调用接口。
 * 运行：node tests/mail-view.test.js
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
const docHandlers = { click: [], change: [], input: [] };
const calls = [];
let loginUser = { id: 'u1', username: 'admin', name: '管理员', role: 'admin' };

function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url, options) {
  calls.push({ url, method: (options && options.method) || 'GET', body: options && options.body ? JSON.parse(options.body) : null });
  if (url.endsWith('/auth/login')) return res({ access_token: 'tok', refresh_token: 'ref', role: 'admin' });
  if (url.endsWith('/auth/me')) return res(loginUser);
  if (url.endsWith('/admin/mail/status')) return res({ ok: true, data: {
    configured: true, host: 'smtp.qq.com', port: 587, user: 'noreply@wordpal.cloud',
    password_set: true, sender: 'WordPal <noreply@wordpal.cloud>', use_tls: true,
    code_ttl_minutes: 5, resend_cooldown_seconds: 60
  } });
  if (url.endsWith('/admin/mail/config') && (!options || options.method === 'GET')) return res({ ok: true, data: {
    configured: true, host: 'smtp.qq.com', port: 587, user: 'noreply@wordpal.cloud',
    password_set: true, sender: 'WordPal <noreply@wordpal.cloud>', use_tls: true,
    code_ttl_minutes: 5, resend_cooldown_seconds: 60
  } });
  if (url.endsWith('/admin/mail/config') && options && options.method === 'PUT') return res({ ok: true, data: {
    configured: true, host: 'smtp.exmail.qq.com', port: 465, user: 'noreply@wordpal.cloud',
    password_set: true, sender: 'WordPal <noreply@wordpal.cloud>', use_tls: false,
    code_ttl_minutes: 10, resend_cooldown_seconds: 45
  } });
  if (url.endsWith('/admin/mail/config') && options && options.method === 'DELETE') return res({ ok: true, data: {
    configured: false, host: '', port: 587, user: '',
    password_set: false, sender: 'WordPal <noreply@wordpal.local>', use_tls: true,
    code_ttl_minutes: 5, resend_cooldown_seconds: 60
  } });
  if (url.endsWith('/admin/mail/test')) return res({ ok: true, data: { sent: true, error: '' } });
  if (url.indexOf('/admin/mail/codes') >= 0) return res({ ok: true, data: {
    items: [
      { id: 'c1', email: 'stu@example.com', purpose: 'bind', created_at: '2026-12-03T01:00:00', expires_at: '2026-12-03T01:05:00', used: false, attempts: 0 },
      { id: 'c2', email: 'x@example.com', purpose: 'reset', created_at: '2026-12-03T00:00:00', expires_at: '2026-12-03T00:05:00', used: true, attempts: 1 }
    ], total: 2, offset: 0, limit: 20
  } });
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) return res([]);
  if (url.endsWith('/users/classes/list')) return res([]);
  if (url.indexOf('/users/audit/logs') >= 0) return res([]);
  if (url.endsWith('/textbooks')) return res([]);
  return res({ ok: true });
}

function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, files: [], style: {},
    addEventListener() {}, focus() {}, setSelectionRange() {}, remove() {},
    appendChild() {}, click() {}, closest() { return this; },
    querySelector(sel) { return sel === '.console-main' ? makeEl('console-main') : null; }, querySelectorAll() { return []; }
  };
}
function buildContext() {
  const elements = { app: makeEl('app'), toast: makeEl('toast'), 'modal-root': makeEl('modal-root') };
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, Blob: function () {},
    URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    fetch: mockFetch,
    localStorage: {
      getItem(k) { return storage[k] || null; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    document: {
      getElementById(id) { return elements[id] || (elements[id] = makeEl(id)); },
      addEventListener(type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); },
      createElement() { return makeEl('tmp'); },
      body: { appendChild() {}, removeChild() {} }
    },
    window: null, location: { origin: 'http://localhost:8001' },
    open() { return { postMessage() {} }; }, confirm() { return true; }
  };
  context.window = context; context.global = context;
  context.addEventListener = function (type, fn) { if (docHandlers[type]) docHandlers[type].push(fn); };
  vm.createContext(context);
  ['admin/config.js', 'admin/importer.js', 'admin/api-client.js', 'admin/auth.js',
   'admin/user-core.js', 'admin/users-view.js', 'admin/mail-view.js', 'admin/dashboard.js', 'admin/app.js'
  ].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, elements };
}
function fireClick(action, extra) {
  const el = Object.assign(makeEl('x'), { dataset: Object.assign({ action: action }, extra || {}) });
  el.closest = function () { return el; };
  docHandlers.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}

(async function () {
  Object.keys(storage).forEach(function (k) { delete storage[k]; });
  const { context, elements } = buildContext();

  ok('MailView 模块已挂载', !!context.MailView);
  ok('MailView 提供 renderHTML', typeof context.MailView.renderHTML === 'function');
  ok('MailView 提供 reload', typeof context.MailView.reload === 'function');
  ok('MailView 提供 sendTest', typeof context.MailView.sendTest === 'function');

  context.document.getElementById('lg-user').value = 'admin';
  context.document.getElementById('lg-pass').value = '123456';
  fireClick('login');
  await new Promise(function (r) { setTimeout(r, 60); });

  const shell = elements.app.innerHTML;
  ok('主框架含邮件管理 tab', shell.indexOf('邮件管理') >= 0 && shell.indexOf('data-tab="mail"') >= 0);

  fireClick('tab', { tab: 'mail' });
  await new Promise(function (r) { setTimeout(r, 80); });
  const mailHtml = elements.app.innerHTML;
  ok('邮件页显示配置状态', mailHtml.indexOf('邮件服务配置') >= 0);
  ok('邮件页显示 SMTP 主机', mailHtml.indexOf('smtp.qq.com') >= 0);
  ok('邮件页显示发件人', mailHtml.indexOf('noreply@wordpal.cloud') >= 0);
  ok('邮件页密码脱敏', mailHtml.indexOf('已设置') >= 0 && mailHtml.indexOf('super-secret') < 0);
  ok('邮件页含测试发信入口', mailHtml.indexOf('mail-test') >= 0);
  ok('邮件页显示验证码记录', mailHtml.indexOf('验证码发送记录') >= 0);
  ok('邮件页显示记录邮箱', mailHtml.indexOf('stu@example.com') >= 0);
  ok('邮件页显示记录用途', mailHtml.indexOf('绑定邮箱') >= 0 && mailHtml.indexOf('找回密码') >= 0);
  ok('邮件页不泄露验证码哈希', mailHtml.indexOf('code_hash') < 0);
  ok('MailView 数据已加载', context.MailView.state().loaded === true);

  // 测试发信：填入邮箱并触发
  context.document.getElementById('mail-test-email').value = 'me@example.com';
  fireClick('mail-test');
  await new Promise(function (r) { setTimeout(r, 60); });
  ok('测试发信调用后端接口', calls.some(function (c) { return c.url.indexOf('/admin/mail/test') >= 0 && c.body && c.body.email === 'me@example.com'; }));

  // ===== 邮件配置可编辑 =====
  ok('MailView 提供 saveConfig', typeof context.MailView.saveConfig === 'function');
  ok('邮件页含配置表单', mailHtml.indexOf('mail-config-form') >= 0);
  ok('配置表单含主机输入', mailHtml.indexOf('mail-cfg-host') >= 0);
  ok('配置表单含密码输入', mailHtml.indexOf('mail-cfg-password') >= 0);
  ok('配置表单含有效期输入', mailHtml.indexOf('mail-cfg-ttl') >= 0);
  ok('配置表单含保存按钮', mailHtml.indexOf('mail-config-save') >= 0);
  ok('配置表单含恢复默认入口', mailHtml.indexOf('mail-config-reset') >= 0);
  ok('配置表单含代理输入框', mailHtml.indexOf('mail-cfg-proxy') >= 0);

  // 填表并保存：应调用 PUT /admin/mail/config
  context.document.getElementById('mail-cfg-host').value = 'smtp.exmail.qq.com';
  context.document.getElementById('mail-cfg-port').value = '465';
  context.document.getElementById('mail-cfg-user').value = 'noreply@wordpal.cloud';
  context.document.getElementById('mail-cfg-password').value = 'authcode456';
  context.document.getElementById('mail-cfg-sender').value = 'WordPal <noreply@wordpal.cloud>';
  context.document.getElementById('mail-cfg-ttl').value = '10';
  context.document.getElementById('mail-cfg-cooldown').value = '45';
  context.document.getElementById('mail-cfg-proxy').value = '127.0.0.1:7897';
  const tlsEl = context.document.getElementById('mail-cfg-tls');
  if (tlsEl) tlsEl.checked = false;
  fireClick('mail-config-save');
  await new Promise(function (r) { setTimeout(r, 60); });
  const saveCall = calls.filter(function (c) { return c.url.indexOf('/admin/mail/config') >= 0 && c.method === 'PUT'; }).pop();
  ok('保存配置调用 PUT 接口', !!saveCall);
  ok('保存配置提交主机', !!saveCall && saveCall.body.host === 'smtp.exmail.qq.com', saveCall && JSON.stringify(saveCall.body));
  ok('保存配置提交端口为数字', !!saveCall && saveCall.body.port === 465);
  ok('保存配置提交密码', !!saveCall && saveCall.body.password === 'authcode456');
  ok('保存配置提交有效期', !!saveCall && saveCall.body.code_ttl_minutes === 10);
  ok('保存配置提交重发间隔', !!saveCall && saveCall.body.resend_cooldown_seconds === 45);
  ok('保存配置提交加密方式', !!saveCall && saveCall.body.use_tls === false);
  ok('保存配置提交代理', !!saveCall && saveCall.body.proxy === '127.0.0.1:7897');

  // 恢复默认：应调用 DELETE /admin/mail/config
  fireClick('mail-config-reset');
  await new Promise(function (r) { setTimeout(r, 60); });
  ok('恢复默认调用 DELETE 接口', calls.some(function (c) { return c.url.indexOf('/admin/mail/config') >= 0 && c.method === 'DELETE'; }));

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
