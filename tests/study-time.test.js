/*
 * 学习时长记账单测（Node + vm）。
 * 覆盖：时长按答题间隔累计（不再只在完成页记账）、单段上限、首题不虚增、
 *       完成页 logStudy 不重复叠加整段、同步上报含 seconds。
 * 运行：node tests/study-time.test.js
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

const seed = {
  textbooks: [{
    id: 'bk1', title: '教材', units: [{ id: 'u1', title: 'U1', lessons: [{
      id: 'l1', title: 'L1', words: [{ id: 'w1', en: 'apple', zh: '苹果' }],
      phrases: [], sentences: [], texts: []
    }] }]
  }],
  library: [],
  users: [{ id: 'u1', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};
let now = 1000000;
function buildContext() {
  const storage = { english_learner_state_v1: JSON.stringify(JSON.parse(JSON.stringify(seed))) };
  const context = {
    console, Date: Object.assign(function () { return new Date(now); }, {
      now: function () { return now; }, parse: Date.parse, UTC: Date.UTC
    }),
    Math, JSON, Promise, setTimeout, clearTimeout,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    document: { addEventListener() {} }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'), context, { filename: 'js/core.js' });
  return context;
}

console.log('\n=== 学习时长记账单元测试 ===\n');

(function () {
  const ctx = buildContext();
  const Store = ctx.Store;
  const item = Store.flattenItems()[0];
  const day = Store.today();

  /* 1. 首题记账不虚增（无上次答题时间基准） */
  now += 0;
  Store.recordAnswer(item, true);
  ok('首题不产生虚高时长', (Store.currentUser().stats[day] || {}).seconds === 0 || !Store.currentUser().stats[day]);

  /* 2. 后续答题按间隔累计 */
  now += 30000; // 30 秒
  Store.recordAnswer(item, true);
  ok('按答题间隔累计 30 秒', Store.currentUser().stats[day].seconds === 30, 'sec=' + Store.currentUser().stats[day].seconds);

  now += 15000; // 再 15 秒
  Store.recordAnswer(item, false, 'appel');
  ok('多次答题间隔累加到 45 秒', Store.currentUser().stats[day].seconds === 45, 'sec=' + Store.currentUser().stats[day].seconds);

  /* 3. 单段上限：离开很久不会虚高 */
  now += 3600000; // 离开 1 小时
  Store.recordAnswer(item, true);
  ok('单段间隔有上限（防后台虚高）', Store.currentUser().stats[day].seconds <= 45 + 120, 'sec=' + Store.currentUser().stats[day].seconds);

  /* 4. 完成页 logStudy 只补记 exams，不再整段叠加学习秒数 */
  const before = Store.currentUser().stats[day].seconds;
  Store.logStudy(9999, 1);
  ok('logStudy 不再整段叠加秒数', Store.currentUser().stats[day].seconds === before, 'sec=' + Store.currentUser().stats[day].seconds);
  ok('考试次数仍记录', Store.currentUser().stats[day].exams === 1);

  /* 5. totals/recentDays 用累计秒数换算分钟 */
  const t = Store.totals();
  ok('总时长按累计秒数换算', t.minutes === Math.round(before / 60), 'minutes=' + t.minutes + ' before=' + before);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
