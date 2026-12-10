/*
 * 教材库与账号隔离修复单测（2026-12-04）：
 * 1) 教材库移除「更新教材库」按钮与连接服务端 admin 登录弹窗（遗留功能）；
 * 2) 跨账号数据串号：切换/新建账号时清空上一账号残留的本地教材，新账号不补传残留；
 * 3) 经典模式书写线单词字号放大；
 * 4) 青玉模式按词书写线宽度按大字号计算，两词不重叠。
 * 运行：node tests/library-and-account-fixes.test.js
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

const app = read('js/app.js');
const core = read('js/core.js');
const api = read('js/api-client.js');
const base = read('css/base.css');
const jade = read('css/themes/jade.css');

console.log('\n=== 教材库与账号隔离修复单测 ===\n');

/* ---------- 1. 移除教材库更新按钮与连接弹窗 ---------- */
ok('教材库页面无「更新教材库」按钮', !/更新教材库/.test(app));
ok('无「连接服务端教材」登录弹窗', !/连接服务端教材|服务端用户名|服务端密码/.test(app));
ok('无 textbook-pull 动作与处理', !/textbook-pull/.test(app));
ok('无 pullServerTextbooks 遗留函数', !/function pullServerTextbooks/.test(app));
ok('保留 ApiClient.pullTextbooks（导入时按需拉内容）', /function pullTextbooks/.test(api) && /ApiClient\.pullTextbooks\(\)/.test(app));

/* ---------- 2. 跨账号数据串号 ---------- */
ok('upsertRemoteUser 切换账号时清空残留教材', /function upsertRemoteUser[\s\S]{0,700}(clearBooksForUserSwitch|resetLocalBooks|state\.textbooks\s*=\s*\[\])/.test(core));
ok('注册新账号不补传上一账号本地教材', /function afterAuth[\s\S]{0,1600}(isNew|fresh|register|skipLocalBooks|books\(\)\.length\s*<\s*1)/.test(api) ||
  /afterAuth\([^)]*,\s*(true|isNew|fresh)/.test(api) || /finishAuth\(me,\s*true,/.test(api));
ok('register 与 login 的 afterAuth 调用可区分',
  /afterAuth\(me,\s*(true|false|isRegister|wasRegister)\)/.test(api) ||
  /finishAuth\(me,\s*(true|false),/.test(api));

/* VM 真实 core.js：模拟账号 A 导入教材 → 切到账号 B → B 不应看到 A 的教材 */
function buildCoreContext() {
  const storage = { english_learner_state_v1: JSON.stringify({
    textbooks: [], library: [],
    users: [
      { id: 'uA', name: 'alice', password: 'pw', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null },
      { id: 'uB', name: 'bob', password: 'pw', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }
    ], currentUserId: 'uA'
  }) };
  const ctx = {
    console, Date, Math, JSON, Promise, setTimeout, clearTimeout,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/home', hostname: 'localhost' }, navigator: {},
    document: { getElementById() { return null; }, addEventListener() {}, querySelectorAll() { return []; }, documentElement: { dataset: {} } },
    addEventListener() {}, fetch() { return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') }); }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('js/core.js'), ctx, { filename: 'core.js' });
  return { ctx, storage };
}
const c = buildCoreContext();
c.ctx.Store.login('alice', 'pw');
c.ctx.Store.state.textbooks.push({ id: 'private_of_alice', title: 'A的私库', units: [] });
c.ctx.Store.save();
ok('账号 A 有 1 本教材（前置）', c.ctx.Store.books().length === 1);
/* 切到账号 B（模拟服务端登录后 upsertRemoteUser） */
c.ctx.Store.upsertRemoteUser({ id: 'uB', name: 'bob', username: 'bob' });
ok('切到账号 B 后教材残留被清空', c.ctx.Store.books().length === 0,
  'books=' + JSON.stringify(c.ctx.Store.books().map(function (b) { return b.title; })));

/* ---------- 3. 经典模式单词字体放大 ---------- */
ok('base 书写线单词字号 >= 34px', (function () {
  const m = base.match(/\.dict-word\s*\{[^}]*font-size:\s*(\d+)px/);
  return !!m && Number(m[1]) >= 34;
})());

/* ---------- 4. 青玉两词不重叠 ---------- */
ok('书写线宽度用 ch 单位按字符数计算（随字号缩放）', /'calc\('\s*\+\s*s\.answer\.length\s*\+\s*'ch/.test(app),
  (app.match(/const width = [^;]+;/) || [''])[0]);
ok('dict-line 字号与单词一致以支撑 ch 缩放', /\.dict-line\s*\{[^}]*font-size:\s*36px/.test(base) && /html\[data-theme="jade"\]\s+\.dict-line\s*\{[^}]*font-size:\s*46px/.test(jade));
ok('青玉词槽有水平间距避免两词贴连', /dict-slot\.dict-gap[^}]*margin-left:\s*(\d+)px/.test(jade));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
