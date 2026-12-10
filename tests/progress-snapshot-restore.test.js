/*
 * 登录进度恢复回归测试：
 * 本地「我的教材」为空（登出/切换账号被清空）时，applyRemoteSnapshot
 * 必须仍能凭服务端快照自带的教材树，把进度还原到本地 user.progress。
 * 运行：node tests/progress-snapshot-restore.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 登录进度恢复测试 ===\n');

const core = read('js/core.js');
const storage = {
  english_learner_state_v1: JSON.stringify({
    textbooks: [], // 关键：本地教材为空（模拟登出/切换账号后）
    library: [], users: [{ id: 'u1', name: 'stu', password: '123456',
      progress: {}, errors: [], stats: {}, exams: [], draft: null,
      settings: { soundType: 'bell', volume: 1, rate: 1, answerHold: 1800, dictTimer: { enabled: false, types: [], seconds: 30 } } }],
    currentUserId: 'u1'
  })
};
const ctx = {
  console, Date, Math, JSON, Promise, setTimeout, clearTimeout,
  localStorage: {
    getItem(k) { return storage[k] === undefined ? null : storage[k]; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
  },
  location: { hash: '#/home', hostname: 'localhost' },
  navigator: {},
  document: { documentElement: { dataset: {}, classList: { add() {}, remove() {}, toggle() {} } }, addEventListener() {} },
  addEventListener() {},
  fetch() { return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') }); }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(core, ctx, { filename: 'core.js' });

// 服务端快照：进度 itemId 仅在 snapshot.books 的教材树里出现，本地 textbooks 为空
const snapshot = {
  books: [{
    id: 'bk_srv', title: '服务端教材', subtitle: '',
    units: [{ id: 'u1', title: 'U1', lessons: [{
      id: 'l1', title: 'L1',
      words: [{ id: 'w_srv', en: 'apple', zh: '苹果', phonetic: '', example: '' }],
      phrases: [], sentences: [], texts: []
    }] }]
  }],
  progress: { items: [{ itemId: 'w_srv', level: 3, dueAt: '2026-12-20T00:00:00', seen: 5, correct: 4, wrong: 1, streak: 3, mastered: true, lastAt: '2026-12-08T00:00:00' }], learned: 1 },
  errors: { items: [] },
  trend: { items: [] },
  reports: { items: [] }
};

const result = ctx.Store.applyRemoteSnapshot(snapshot);
const user = ctx.Store.currentUser();
ok('applyRemoteSnapshot 执行成功', result === true);
ok('本地教材为空时进度仍被还原', !!user.progress['word:w_srv'], JSON.stringify(user.progress));
ok('进度数值正确', user.progress['word:w_srv'] && user.progress['word:w_srv'].level === 3 && user.progress['word:w_srv'].mastered === true);
ok('进度未被误清空', Object.keys(user.progress).length === 1);

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
