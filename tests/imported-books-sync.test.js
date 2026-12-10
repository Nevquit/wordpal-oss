/*
 * 「我的教材」云端同步前端单测（Node + vm）。
 * 覆盖：登录后按服务端 imported_books 从教材库恢复我的教材、
 *       导入后上传最新列表、上传失败不影响本地、无 token 不上传。
 * 运行：node tests/imported-books-sync.test.js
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
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function tree(id, title) {
  return { id: id, title: title, units: [{ id: 'u_' + id, title: 'U1', lessons: [{
    id: 'l_' + id, title: 'L1', words: [{ id: 'w_' + id, en: 'apple', zh: '苹果' }],
    phrases: [], sentences: [], texts: []
  }] }] };
}
const trees = { bk_a: tree('bk_a', '教材A'), bk_b: tree('bk_b', '教材B') };

function buildContext(opts) {
  opts = opts || {};
  const localTextbooks = opts.localTextbooks || [];
  const localBookIds = localTextbooks.map(function (b) { return b.id; });
  const storage = { english_learner_state_v1: JSON.stringify({
    textbooks: localTextbooks, library: opts.localLibrary || [],
    users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_local'
  }) };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  const calls = [];
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = { id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners, _q: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector(sel) { return this._q[sel] || (this._q[sel] = makeEl('_' + sel)); },
        querySelectorAll() { return []; } };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
  function res(b, status) { return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(b)) }); }
  function mockFetch(url, opt) {
    calls.push({ url: url, method: (opt && opt.method) || 'GET', body: opt && opt.body });
    if (url.indexOf('/me/imported-books') >= 0) {
      if (opt && opt.method === 'PUT') return res({ data: { book_ids: JSON.parse(opt.body).book_ids } });
      /* 模拟服务端：本地已导入、但在服务端教材库里且不在授权列表的 ID 标记为撤销。 */
      const serverList = opts.serverTextbooks === undefined
        ? [{ id: 'bk_a' }, { id: 'bk_b' }] : opts.serverTextbooks;
      const serverIds = serverList.map(function (b) { return b.id; });
      const owned = opts.serverBooks || [];
      const revoked = serverIds.filter(function (id) { return owned.indexOf(id) < 0 && localBookIds.indexOf(id) >= 0; });
      return res({ data: { book_ids: owned, revoked_ids: revoked } });
    }
    if (url.endsWith('/health')) return res({ status: 'ok' });
    if (url.endsWith('/auth/login') || url.endsWith('/auth/register')) return res({ access_token: 'tok_srv', refresh_token: 'ref_srv' });
    if (url.endsWith('/auth/me')) return res({ id: 'u_srv', username: 'demo', name: 'demo', role: 'user', imported_books: opts.serverBooks || [] });
    if (url.endsWith('/textbooks')) return res(opts.serverTextbooks === undefined
      ? [{ id: 'bk_a', title: '教材A' }, { id: 'bk_b', title: '教材B' }] : opts.serverTextbooks);
    if (url.indexOf('/textbooks/bk_a/tree') >= 0) return res(trees.bk_a);
    if (url.indexOf('/textbooks/bk_b/tree') >= 0) return res(trees.bk_b);
    if (url.endsWith('/learning/progress')) return res({ items: [] });
    if (url.endsWith('/errors')) return res({ items: [] });
    if (url.indexOf('/stats/trend') >= 0) return res({ items: [] });
    if (url.endsWith('/exams/reports')) return opts.failReports ? res({ error: { message: 'boom' } }, 500) : res({ items: [] });
    if (url.endsWith('/migration/local')) return res({ progressImported: 0 });
    return res({ ok: true });
  }
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem(k) { return storage[k] === undefined ? null : storage[k]; }, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {}, fetch: mockFetch,
    FormData: function (form) { this.get = function (k) { return (form && form.values[k]) || ''; }; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', connect() {}, start() {}, stop() {} }; }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {}, createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; }, createBufferSource() { return node(); }, createOscillator() { return node(); }, createGain() { return node(); }, createBiquadFilter() { return node(); }, resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    FileReader: function () { this.readAsText = function () {}; },
    Blob: function () {}, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    document: { getElementById: makeEl, createElement() { const e = makeEl('_new_' + Math.random()); return e; },
      addEventListener(t, f) { if (handlers[t]) handlers[t].push(f); }, querySelector() { return null; }, querySelectorAll() { return []; }, body: body },
    addEventListener(t, f) { if (handlers[t]) handlers[t].push(f); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, calls };
}
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}
function fireSubmit(h, values) {
  const form = { id: 'auth-form', values: values };
  h.submit.slice().forEach(function (fn) { fn({ target: form, preventDefault() {} }); });
}

console.log('\n=== 「我的教材」云端同步前端单元测试 ===\n');

(async function () {
  /* 1. 换电脑：服务端有 imported_books，登录后自动恢复我的教材 */
  const one = buildContext({ serverBooks: ['bk_a', 'bk_b'] });
  fireSubmit(one.handlers, { username: 'demo', password: '123456' });
  await wait(180);
  const Store = one.context.Store;
  ok('登录后恢复全部已导入教材', Store.books().length === 2, 'books=' + Store.books().map(function (b) { return b.id; }).join(','));
  ok('我的教材内容与服务端一致', Store.book('bk_a').units[0].lessons[0].words[0].id === 'w_bk_a');

  /* 2. 导入后上传到服务端 */
  const two = buildContext({ serverBooks: [] });
  fireSubmit(two.handlers, { username: 'demo', password: '123456' });
  await wait(150);
  ok('初始我的教材为空', two.context.Store.books().length === 0);
  const beforePut = two.calls.filter(function (c) { return c.url.indexOf('/me/imported-books') >= 0 && c.method === 'PUT'; }).length;
  fireClick(two.handlers, 'import-book', { book: 'bk_b' });
  await wait(120);
  const puts = two.calls.filter(function (c) { return c.url.indexOf('/me/imported-books') >= 0 && c.method === 'PUT'; });
  ok('导入后触发云端上传', puts.length > beforePut, 'puts=' + puts.length);
  ok('上传内容含新导入教材', puts.length && puts[puts.length - 1].body.indexOf('bk_b') >= 0);

  /* 3. 导出接口存在且可用 */
  ok('ApiClient 暴露 getImportedBooks', typeof two.context.ApiClient.getImportedBooks === 'function');
  ok('ApiClient 暴露 saveImportedBooks', typeof two.context.ApiClient.saveImportedBooks === 'function');
  const got = await two.context.ApiClient.getImportedBooks();
  ok('getImportedBooks 返回列表', Array.isArray(got));

  /* 4. 新设备已保存登录态、刷新页面（不重新登录）也要恢复我的教材 */
  const three = buildContext({ serverBooks: ['bk_b'] });
  three.context.localStorage.setItem('wordpal_api_config_v1', JSON.stringify({
    enabled: true, baseUrl: 'http://localhost:8080/api/v1', token: 'tok_srv'
  }));
  ok('ApiClient 暴露 restoreSession', typeof three.context.ApiClient.restoreSession === 'function');
  await three.context.ApiClient.restoreSession();
  await wait(150);
  ok('已登录会话启动后恢复教材', three.context.Store.books().length === 1,
    'books=' + three.context.Store.books().map(function (b) { return b.id; }).join(','));

  /* 5. 快照接口报错不能阻断我的教材恢复 */
  const four = buildContext({ serverBooks: ['bk_a'], failReports: true });
  fireSubmit(four.handlers, { username: 'demo', password: '123456' });
  await wait(250);
  ok('快照接口失败仍恢复我的教材', four.context.Store.books().length === 1,
    'books=' + four.context.Store.books().map(function (b) { return b.id; }).join(','));

  /* 6. 撤销授权后：服务端教材列表为空时，hydrate 必须清空本地教材库（含空列表） */
  const five = buildContext({
    serverTextbooks: [], serverBooks: [],
    localLibrary: [trees.bk_a, trees.bk_b], localTextbooks: [trees.bk_a]
  });
  five.context.localStorage.setItem('wordpal_api_config_v1', JSON.stringify({
    enabled: true, baseUrl: 'http://localhost:8080/api/v1', token: 'tok_srv'
  }));
  await five.context.ApiClient.hydrate();
  ok('服务端返回空教材列表时清空本地教材库', five.context.Store.libraryBooks().length === 0,
    'library=' + five.context.Store.libraryBooks().map(function (b) { return b.id; }).join(','));

  /* 7. 撤销授权后：云端 ID 列表已过滤，恢复会话时移除本地无权教材 */
  const six = buildContext({
    serverTextbooks: [trees.bk_a], serverBooks: [], localTextbooks: [trees.bk_a]
  });
  six.context.localStorage.setItem('wordpal_api_config_v1', JSON.stringify({
    enabled: true, baseUrl: 'http://localhost:8080/api/v1', token: 'tok_srv'
  }));
  await six.context.ApiClient.restoreSession();
  ok('无权教材从本地「我的教材」移除', six.context.Store.books().length === 0,
    'books=' + six.context.Store.books().map(function (b) { return b.id; }).join(','));

  /* 8. 部分撤销：仅保留云端仍在授权的教材，其余本地教材移除 */
  const seven = buildContext({
    serverTextbooks: [trees.bk_a, trees.bk_b], serverBooks: ['bk_b'],
    localTextbooks: [trees.bk_a, trees.bk_b]
  });
  seven.context.localStorage.setItem('wordpal_api_config_v1', JSON.stringify({
    enabled: true, baseUrl: 'http://localhost:8080/api/v1', token: 'tok_srv'
  }));
  await seven.context.ApiClient.restoreSession();
  ok('部分撤销后仅保留授权教材', seven.context.Store.books().length === 1
    && seven.context.Store.books()[0].id === 'bk_b',
    'books=' + seven.context.Store.books().map(function (b) { return b.id; }).join(','));

  /* 9. 撤销授权后学员重新登录：登录后同步链路也要清掉本地无权教材，且不能把它们写回云端 */
  const eight = buildContext({
    serverTextbooks: [trees.bk_a], serverBooks: [], localTextbooks: [trees.bk_a]
  });
  fireSubmit(eight.handlers, { username: 'demo', password: '123456' });
  await wait(250);
  ok('重新登录后移除本地无权教材', eight.context.Store.books().length === 0,
    'books=' + eight.context.Store.books().map(function (b) { return b.id; }).join(','));
  const writeBack = eight.calls.filter(function (c) {
    return c.url.indexOf('/me/imported-books') >= 0 && c.method === 'PUT' && c.body.indexOf('bk_a') >= 0;
  });
  ok('无权教材 ID 不被写回云端', writeBack.length === 0, 'writeBack=' + writeBack.length);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
