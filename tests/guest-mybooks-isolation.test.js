/*
 * 访客「我的教材」数据隔离回归测试：
 * 1) 源码级：mybooks 不在访客白名单；logout 清空本地教材残留；
 * 2) 行为级：账号 A 导入教材 → 登出 → 本地教材清空；访客直接进 #/mybooks 被引导注册。
 * 运行：node tests/guest-mybooks-isolation.test.js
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

console.log('\n=== 访客我的教材隔离回归测试 ===\n');

const app = read('js/app.js');
const core = read('js/core.js');

/* ---------- 源码级 ---------- */
const guestRoutes = (app.match(/const GUEST_ROUTES = \[[^\]]*\]/) || [''])[0];
ok('mybooks 不在访客白名单', guestRoutes.indexOf("'mybooks'") < 0, guestRoutes);
const logoutSrc = (core.match(/function logout\(\)\s*\{[^}]*\}/) || [''])[0];
ok('logout 清空本地教材残留', /textbooks\s*=\s*\[\]/.test(logoutSrc), logoutSrc);
ok('底栏访客的 mybooks 归为受限项（引导注册）',
  /const GUEST_LOCKED = \[[^\]]*'mybooks'/.test(app) &&
  /GUEST_LOCKED\.indexOf\(n\.key\)\s*>=\s*0/.test(app));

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

const seed = {
  textbooks: [
    { id: 'bk_a1', title: 'A的教材1', units: [] },
    { id: 'bk_a2', title: 'A的教材2', units: [] },
    { id: 'bk_a3', title: 'A的教材3', units: [] }
  ],
  library: [
    { id: 'bk_a1', title: 'A的教材1', units: [] },
    { id: 'bk_a2', title: 'A的教材2', units: [] },
    { id: 'bk_a3', title: 'A的教材3', units: [] }
  ],
  users: [
    { id: 'uA', name: 'alice', password: 'pw', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }
  ],
  currentUserId: 'uA'
};
const env = buildCore(seed);
ok('前置：账号 A 已导入 3 本教材', env.ctx.Store.books().length === 3);
env.ctx.Store.logout();
ok('登出后 currentUserId 为空', env.ctx.Store.currentUser() === null);
ok('登出后本地教材清空（访客不再看到残留）', env.ctx.Store.books().length === 0,
  'books=' + JSON.stringify(env.ctx.Store.books().map(function (b) { return b.title; })));
const persisted = JSON.parse(env.storage.english_learner_state_v1);
ok('清空已持久化，刷新不复活', persisted.textbooks.length === 0);

/* ---------- 源码级替代：渲染分支里 mybooks 属受限路由 ---------- */
ok('渲染分支对访客拦截 mybooks', /GUEST_ROUTES\.indexOf\(key\)\s*<\s*0/.test(app) &&
  /const GUEST_ROUTES = \[[^\]]*\]/.test(app) && guestRoutes.indexOf("'mybooks'") < 0);

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
