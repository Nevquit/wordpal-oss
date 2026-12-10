/*
 * 新注册账号继承全部教材（跨账号串号）回归测试：
 * 1) 源码级：upsertRemoteUser 在 currentUserId 为空时也必须清空本地教材残留；
 * 2) 行为级：模拟「账号 A 导入教材 → 登出(currentUserId=null) → 注册账号 B」，
 *    B 不应看到 A 的教材；再模拟登录 B，也不应把 A 的教材补传到云端。
 * 运行：node tests/new-account-textbook-isolation.test.js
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

console.log('\n=== 新注册账号教材隔离回归测试 ===\n');

const core = read('js/core.js');
const api = read('js/api-client.js');

/* ---------- 源码级约束 ---------- */
ok('clearBooksForUserSwitch 覆盖 currentUserId 为空的场景',
  /function clearBooksForUserSwitch[\s\S]{0,400}state\.currentUserId\s*\?\s*String\(state\.currentUserId\)\s*:\s*''/.test(core) ||
  /function clearBooksForUserSwitch[\s\S]{0,400}String\(state\.currentUserId\s*\|\|\s*''\)/.test(core),
  (core.match(/function clearBooksForUserSwitch[\s\S]{0,320}/) || [''])[0]);
ok('register 仍以 isRegister=true 调用 afterAuth（不补传残留）',
  /afterAuth\(me,\s*true\)/.test(api) || /finishAuth\(me,\s*true,/.test(api));

/* ---------- 行为级：VM 加载真实 core.js ---------- */
function buildCore(initial) {
  const storage = { english_learner_state_v1: JSON.stringify(initial) };
  const ctx = {
    console, Date, Math, JSON, Promise, setTimeout, clearTimeout,
    localStorage: {
      getItem(k) { return storage[k] === undefined ? null : storage[k]; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    location: { hash: '#/home', hostname: 'localhost' }, navigator: {},
    document: { getElementById() { return null; }, addEventListener() {}, querySelectorAll() { return []; }, documentElement: { dataset: {} } },
    addEventListener() {}, fetch() { return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') }); }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(core, ctx, { filename: 'core.js' });
  return { ctx, storage };
}

/* 场景：A 导入教材后登出（currentUserId=null，本地残留 textbooks） */
const seed = {
  textbooks: [
    { id: 'bk_a1', title: 'A的教材1', units: [] },
    { id: 'bk_a2', title: 'A的教材2', units: [] }
  ],
  library: [],
  users: [
    { id: 'uA', name: 'alice', password: 'pw', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }
  ],
  currentUserId: null
};
const env = buildCore(seed);
ok('前置：登出态本地仍残留 A 的 2 本教材', env.ctx.Store.books().length === 2);

/* 新账号 B 注册成功 → upsertRemoteUser（服务端 me） */
env.ctx.Store.upsertRemoteUser({ id: 'uB', name: 'bob', username: 'bob' });
ok('新账号 B 注册后不继承 A 的教材残留', env.ctx.Store.books().length === 0,
  'books=' + JSON.stringify(env.ctx.Store.books().map(function (b) { return b.title; })));
ok('B 已成为当前用户', env.ctx.Store.currentUser() && env.ctx.Store.currentUser().name === 'bob');

/* 再模拟「从 localStorage 重载」：残留不应复活 */
const persisted = JSON.parse(env.storage.english_learner_state_v1);
const env2 = buildCore(persisted);
ok('持久化后重载，B 的教材仍为空', env2.ctx.Store.books().length === 0,
  'books=' + JSON.stringify(env2.ctx.Store.books().map(function (b) { return b.title; })));

/* 边界：同一账号刷新（currentUserId 已是该 id）不应误清云端恢复的教材 */
const sameUser = {
  textbooks: [{ id: 'bk_b1', title: 'B的教材', units: [] }],
  library: [],
  users: [
    { id: 'uB', name: 'bob', password: '', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }
  ],
  currentUserId: 'uB'
};
const env3 = buildCore(sameUser);
env3.ctx.Store.upsertRemoteUser({ id: 'uB', name: 'bob', username: 'bob' });
ok('同账号刷新不误清已恢复的教材', env3.ctx.Store.books().length === 1);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
