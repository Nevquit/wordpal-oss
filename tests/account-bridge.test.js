/*
 * 账号打通单元测试：用户管理台 -> 学习端
 * 覆盖：批量导入、进度保留、密码权威、ID 保留（宠物关联）、登录、消息接收与同源校验、端到端闭环。
 * 运行：node tests/account-bridge.test.js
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
    id, innerHTML: '', textContent: '', value: '', checked: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, addEventListener() {}, focus() {}, remove() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
const store = {};
const context = {
  console, Date, Math, JSON, URL, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    getItem(k) { return store[k] === undefined ? null : store[k]; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  },
  location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {}, speechSynthesis: undefined,
  FileReader: function () { this.readAsText = function (f) { this.result = f.content; this.onload(); }; },
  Blob: function () {},
  document: {
    getElementById: makeEl,
    createElement(tag) { const e = makeEl('_' + tag + Math.random()); e.tagName = tag.toUpperCase(); return e; },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
    querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
  },
  addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
};
context.window = context;
const NativeURL = URL;
function TestURL(u) { return new NativeURL(u); }
TestURL.createObjectURL = function () { return 'blob:test'; };
TestURL.revokeObjectURL = function () {};
context.URL = TestURL;
vm.createContext(context);
/* 依次加载：管理端数据层 + 学习端全部脚本 */
['user-admin/core.js', 'js/core.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
});
const Admin = context.UserAdminCore;
const Store = context.Store;

console.log('\n=== 账号打通单元测试 ===\n');

/* 1. 管理端建账号并导出 */
Admin.reset();
const cls = Admin.classes()[0];
const a = Admin.addUser({ username: 'bridge_user', password: 'pw123', role: 'user', classId: cls.id });
ok('管理端创建账号', a.ok);
const disabled = Admin.addUser({ username: 'disabled_user', password: 'pw', role: 'user' });
Admin.toggleActive(disabled.user.id);
const accounts = Admin.exportAccounts();
ok('导出仅含启用账号', accounts.length === 1 && accounts[0].name === 'bridge_user');
ok('导出字段含 id/name/password', !!(accounts[0].id && accounts[0].name && accounts[0].password));

/* 2. 学习端导入账号 */
const r = Store.importAccounts(accounts);
ok('学习端新增账号', r.added === 1 && r.updated === 0);
const imported = Store.state.users.find(function (u) { return u.name === 'bridge_user'; });
ok('保留管理端 id（宠物 userId 关联）', imported && imported.id === a.user.id);
ok('密码正确导入', imported.password === 'pw123');
ok('角色/班级信息带入', imported.role === 'user' && imported.className === cls.name);
ok('新账号具备完整学习数据结构', Array.isArray(imported.errors) && imported.settings && imported.stats && imported.progress);

/* 3. 已存在账号：更新密码但保留学习进度 */
imported.errors.push({ id: 'e1', word: 'test' });
imported.stats['2026-12-01'] = { seconds: 120, correct: 3 };
const changed = Admin.updateUser(a.user.id, {});
/* 模拟管理端改密后重新推送 */
Admin.resetPassword(a.user.id, 'pw456');
const accounts2 = Admin.exportAccounts();
const r2 = Store.importAccounts(accounts2);
ok('已存在账号更新而非新增', r2.updated === 1 && r2.added === 0);
const updated = Store.state.users.find(function (u) { return u.name === 'bridge_user'; });
ok('密码以管理端为准更新', updated.password === 'pw456');
ok('学习进度保留', updated.errors.length === 1 && updated.stats['2026-12-01'].seconds === 120);
ok('用户 id 不变', updated.id === a.user.id);

/* 4. 学习端可用新密码登录 */
const login = Store.login('bridge_user', 'pw456');
ok('用管理端密码登录成功', login.ok);
ok('当前用户切换正确', Store.currentUser().name === 'bridge_user');
ok('旧密码登录失败', !Store.login('bridge_user', 'pw123').ok);

/* 5. 空用户名跳过（3 个无效项：空格、空串、null） */
const r3 = Store.importAccounts([{ name: '   ' }, { name: '' }, null]);
ok('空用户名被跳过', r3.skipped === 3 && r3.added === 0, JSON.stringify(r3));

/* 6. 消息接收：同源成功、伪造来源拦截 */
function fireMessage(origin, data) {
  handlers.message.forEach(function (h) { h({ origin: origin, data: data, source: { postMessage() {} } }); });
}
const beforeCount = Store.state.users.length;
fireMessage('http://localhost:8003', { type: 'EL_USER_IMPORT', accounts: [{ id: 'u_msg', name: 'msg_user', password: 'm1' }] });
ok('同源管理端推送被接收', Store.state.users.length === beforeCount + 1);
ok('消息推送账号可登录', Store.login('msg_user', 'm1').ok);
const afterGood = Store.state.users.length;
fireMessage('http://evil.example.com', { type: 'EL_USER_IMPORT', accounts: [{ id: 'u_bad', name: 'bad_user', password: 'x' }] });
ok('伪造来源被拦截', Store.state.users.length === afterGood);
fireMessage('http://localhost:8003', { type: 'EL_USER_IMPORT', accounts: [] });
ok('空账号列表被忽略', Store.state.users.length === afterGood);
fireMessage('http://localhost:8003', { type: 'UNKNOWN_EVENT', accounts: [{ name: 'x' }] });
ok('未知事件类型被忽略', Store.state.users.length === afterGood);

/* 7. 教材推送仍正常（回归） */
const beforeBooks = Store.books().length;
fireMessage('http://localhost:8003', { type: 'EL_IMPORT_TEXTBOOKS', books: [{ title: '推送教材', units: [] }], mode: 'new' });
ok('教材推送未受账号改动影响', Store.books().length === beforeBooks + 1);

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
