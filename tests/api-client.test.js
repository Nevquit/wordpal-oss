/*
 * 学习端 API 客户端单元测试：配置、快照映射、迁移、写入镜像。
 * 运行：node tests/api-client.test.js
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
const tree = {
  id: 'bk_server', title: '服务端教材',
  units: [{
    id: 'unit_server', title: 'U1',
    lessons: [{
      id: 'lesson_server', title: 'L1',
      words: [{ id: 'w_server', en: 'apple', zh: '苹果', phonetic: '' }],
      phrases: [], sentences: [],
      texts: []
    }]
  }]
};
function jsonResponse(body, status) {
  return { ok: status === undefined || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) };
}
function mockFetch(url, options) {
  calls.push({ url, options: options || {} });
  if (url.endsWith('/health')) return Promise.resolve(jsonResponse({ status: 'ok' }));
  if (url.endsWith('/auth/login') || url.endsWith('/auth/register')) {
    return Promise.resolve(jsonResponse({ access_token: 'tok_1', refresh_token: 'ref_1', user_id: 'u1', role: 'user' }));
  }
  if (url.endsWith('/auth/me')) return Promise.resolve(jsonResponse({ id: 'u1', username: 'stu', name: 'stu', role: 'user' }));
  if (url.endsWith('/textbooks')) return Promise.resolve(jsonResponse([{ id: 'bk_server', title: '服务端教材' }]));
  if (url.endsWith('/textbooks/bk_server/tree')) return Promise.resolve(jsonResponse(tree));
  if (url.endsWith('/learning/progress')) return Promise.resolve(jsonResponse({ items: [{ itemId: 'w_server', level: 1, correct: 1 }], learned: 1 }));
  if (url.endsWith('/errors')) return Promise.resolve(jsonResponse({ items: [], total: 0 }));
  if (url.includes('/stats/trend')) return Promise.resolve(jsonResponse({ items: [], days: 90 }));
  if (url.endsWith('/exams/reports')) return Promise.resolve(jsonResponse({ items: [], total: 0 }));
  if (url.endsWith('/migration/local')) return Promise.resolve(jsonResponse({ progressImported: 1, errorsImported: 0, statsImported: 0, examsImported: 0, draftImported: false }));
  return Promise.resolve(jsonResponse({ ok: true }));
}

const localBooks = [{
  id: 'bk_local', title: '本地教材',
  units: [{ id: 'unit_local', title: 'U1', lessons: [{
    id: 'lesson_local', title: 'L1',
    words: [{ id: 'w_local', en: 'apple', zh: '苹果' }], phrases: [], sentences: [], texts: []
  }] }]
}];
const user = {
  id: 'u_local', name: 'stu',
  progress: { 'word:w_local': { level: 1, dueAt: '2026-12-02', seen: 1, correct: 1, wrong: 0, streak: 1, mastered: false } },
  errors: [{ id: 'e1', itemId: 'w_local', en: 'apple', correctAnswer: 'apple', wrongAnswer: 'appel', count: 1, lastAt: '2026-12-02', mastered: false }],
  stats: { '2026-12-02': { seconds: 60, practice: 1, correct: 1, wrong: 0, reviews: 0, exams: 0 } },
  exams: [{ id: 'exam1', score: 100, pass: 60, total: 1, correct: 1, durationSec: 10, config: { scope: 'lesson' } }],
  draft: null
};
const Store = {
  books() { return localBooks; },
  currentUser() { return user; },
  replaceBooks(books) { this.replaced = books; },
  replaceLibrary(books) { this.replacedLibrary = books; },
  applyRemoteSnapshot(snapshot) { this.snapshot = snapshot; this.uploadBeforeSnapshot = calls.some(c => c.url.endsWith('/migration/local')); },
  upsertRemoteUser(me) { user.id = me.id; user.name = me.name; return user; },
  recordAnswer() { return { seen: 1 }; },
  addExam() { return { id: 'new' }; },
  logStudy() { return true; },
  markErrorMastered() { return true; },
  setDraft() { return true; }
};
const context = {
  console, Date, Math, JSON, Promise, setTimeout, clearTimeout,
  localStorage: {
    getItem(k) { return storage[k] === undefined ? null : storage[k]; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
  },
  fetch: mockFetch,
  document: { addEventListener() {} },
  Store: Store
};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/api-client.js'), 'utf8'), context, { filename: 'js/api-client.js' });
const Api = context.ApiClient;

console.log('\n=== 学习端 API 客户端单元测试 ===\n');

(async function () {
  ok('默认离线且使用 8080', Api.enabled() === false && Api.config().baseUrl === Api.DEFAULT_BASE);

  const conn = await Api.connect('http://localhost:8080/api/v1');
  ok('连接后开启同步', conn.enabled === true && Api.enabled() === true);
  ok('token 保存到配置', !!Api.config().token === false);

  const books = Api.booksFromTrees([tree]);
  ok('树形教材转为本地结构', books[0].units[0].lessons[0].words[0].id === 'w_server');

  const map = Api.buildMapping([{ id: 'w_local', en: 'apple' }], [{ id: 'w_server', en: 'Apple' }]);
  ok('按英文内容映射旧 id 到服务端 id', map.w_local === 'w_server');

  const snapshot = await Api.hydrate();
  ok('拉取服务端快照', snapshot.progress.items[0].itemId === 'w_server');
  ok('教材写入教材库（不覆盖我的教材）', Store.replacedLibrary && Store.replacedLibrary[0].id === 'bk_server' && !Store.replaced);
  ok('学习数据写入 Store', !!Store.snapshot);

  await Api.login('stu', 'pw1234');
  ok('登录后拿到 token', !!Api.config().token);
  ok('服务端用户写入 Store', user.id === 'u1');

  const migrated = await Api.migrateLocal();
  ok('本地迁移返回统计', migrated.progressImported === 1);
  const migrationCall = calls.filter(c => c.url.endsWith('/migration/local')).pop();
  const payload = JSON.parse(migrationCall.options.body);
  ok('迁移进度 id 已映射', payload.progress[0].itemId === 'w_server');
  ok('迁移错题 id 已映射', payload.errors[0].itemId === 'w_server');
  ok('迁移包含统计与考试', payload.stats.length === 1 && payload.exams.length === 1);

  ok('写操作已安装镜像包装', Store.__wordpalApiWrapped === true);
  const before = calls.filter(c => c.url.endsWith('/migration/local')).length;
  Store.recordAnswer({ id: 'w_server' }, true);
  await new Promise(resolve => setTimeout(resolve, 800));
  ok('答题后自动回写服务端', calls.filter(c => c.url.endsWith('/migration/local')).length > before);

  /* 登录即上传本地学习状态到服务端数据库（先上传、再拉取，避免本地历史数据被快照覆盖） */
  calls.length = 0;
  await Api.login('stu', 'pw1234');
  const loginUpload = calls.filter(c => c.url.endsWith('/migration/local')).pop();
  ok('登录时自动上传本地学习状态', !!loginUpload);
  if (loginUpload) {
    const up = JSON.parse(loginUpload.options.body);
    ok('登录上传进度带服务端 id 映射', up.progress.length > 0 && up.progress[0].itemId === 'w_server');
    ok('登录上传包含错题/统计/考试', up.errors.length === 1 && up.stats.length === 1 && up.exams.length === 1);
  }
  ok('快照覆盖本地前已完成上传', Store.uploadBeforeSnapshot === true);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
