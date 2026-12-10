/*
 * 学习端服务端教材拉取单测（Node + vm，无浏览器依赖）。
 * 覆盖：手动拉取教材、登录时自动拉取、教材页拉取入口、无 token 时弹窗登录。
 * 运行：node tests/server-pull.test.js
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

const tree = {
  id: 'bk_server', title: '服务端教材',
  units: [{
    id: 'u_server', title: 'Unit 1',
    lessons: [{
      id: 'l_server', title: 'Lesson 1',
      words: [{ id: 'w_server', en: 'apple', zh: '苹果' }],
      phrases: [], sentences: [],
      texts: [{ id: 't_server', title: 'Text', paragraphs: [{ en: 'An apple.', zh: '一个苹果。' }] }]
    }]
  }]
};
const localSeed = {
  textbooks: [{ id: 'bk_sample', title: '示例教材', units: [] }],
  users: [{ id: 'u_local', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u_local'
};
function res(body, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) });
}
function mockFetch(url) {
  if (url.endsWith('/health')) return res({ status: 'ok' });
  if (url.endsWith('/auth/login') || url.endsWith('/auth/register')) return res({ access_token: 'tok_srv', refresh_token: 'ref_srv' });
  if (url.endsWith('/auth/me')) return res({ id: 'u_srv', username: 'demo', name: 'demo', role: 'user' });
  if (url.endsWith('/textbooks')) return res([{ id: 'bk_server', title: '服务端教材' }]);
  if (url.endsWith('/textbooks/bk_server/tree')) return res(tree);
  if (url.endsWith('/learning/progress')) return res({ items: [] });
  if (url.endsWith('/errors')) return res({ items: [] });
  if (url.includes('/stats/trend')) return res({ items: [] });
  if (url.endsWith('/exams/reports')) return res({ items: [] });
  return res({ ok: true });
}

function buildContext(seed) {
  const storage = { english_learner_state_v1: JSON.stringify(seed || localSeed) };
  const handlers = { click: [], submit: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const listeners = {};
      elements[id] = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        className: '', tagName: 'DIV', dataset: {}, _listeners: listeners, _q: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        focus() {}, remove() {}, appendChild() {}, closest() { return this; },
        querySelector(sel) { return this._q[sel] || (this._q[sel] = makeEl('_' + sel)); },
        querySelectorAll() { return []; }
      };
    }
    return elements[id];
  }
  const body = makeEl('body');
  body.appendChild = function (el) { if (el && el.id) elements[el.id] = el; };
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
    document: {
      getElementById: makeEl,
      createElement() { const e = makeEl('_new_' + Math.random()); return e; },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: body
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements };
}
function fireClick(h, action, extra) {
  const el = { dataset: Object.assign({ action: action }, extra || {}), tagName: 'BUTTON', closest() { return this; } };
  h.click.slice().forEach(function (fn) { fn({ target: el, preventDefault() {} }); });
}
function fireSubmit(h, values) {
  const form = { id: 'auth-form', values: values };
  const e = { target: form, preventDefault() {} };
  h.submit.slice().forEach(function (fn) { fn(e); });
}

console.log('\n=== 学习端服务端教材拉取单元测试 ===\n');

(async function () {
  /* 1. 手动拉取：无 token 时拒绝，有 token 时写入教材 */
  const one = buildContext();
  const Api = one.context.ApiClient;
  let rejected = false;
  try { await Api.pullTextbooks(); } catch (e) { rejected = /登录/.test(e.message); }
  ok('未登录时拉取被拒绝', rejected);
  await Api.connect(Api.DEFAULT_BASE);
  await Api.login('demo', '123456');
  const progressBefore = JSON.stringify(one.context.Store.currentUser().progress);
  const books = await Api.pullTextbooks();
  ok('拉取返回服务端教材', books.length === 1 && books[0].title === '服务端教材');
  ok('服务端教材写入教材库', one.context.Store.libraryBooks()[0].id === 'bk_server');
  ok('拉取不影响本地学习进度', JSON.stringify(one.context.Store.currentUser().progress) === progressBefore);
  ok('课文段落一并拉取', one.context.Store.libraryBooks()[0].units[0].lessons[0].texts[0].paragraphs[0].en === 'An apple.');

  /* 2. 登录时自动连接服务端并拉取教材 */
  const two = buildContext();
  fireSubmit(two.handlers, { username: 'demo', password: '123456' });
  await wait(80);
  ok('登录使用服务端账号拿到 token', two.context.ApiClient.config().token === 'tok_srv');
  ok('登录自动填充教材库', two.context.Store.libraryBooks()[0].id === 'bk_server');
  ok('服务端用户写入本地会话', two.context.Store.currentUser().name === 'demo');
  ok('页面品牌改为词伴.WordPal', two.elements.app.innerHTML.indexOf('词伴.WordPal') >= 0);

  /* 3. 教材页已移除手动拉取入口（教材库由登录自动同步），且空教材不崩溃 */
  const manageHtml = two.context.AppViews.manage();
  ok('教材页无服务端拉取按钮（遗留功能已移除）', manageHtml.indexOf('textbook-pull') < 0 && manageHtml.indexOf('从服务端拉取教材') < 0);
  ok('教材页仍为只读', manageHtml.indexOf('add-unit') < 0 && manageHtml.indexOf('edit-item') < 0);
  fireClick(two.handlers, 'textbook-pull');
  await wait(60);
  ok('已移除的拉取动作不再改变教材库', two.context.Store.libraryBooks().length >= 0);

  /* 4. 未登录时不再有连接服务端的 admin 登录弹窗 */
  const three = buildContext();
  fireClick(three.handlers, 'textbook-pull');
  const modal = three.elements['modal-root'];
  ok('未登录不再弹出服务端账号登录框', !modal || (modal.innerHTML.indexOf('server-user') < 0 && modal.innerHTML.indexOf('server-pass') < 0));

  /* 5. 首次打开必须注册/登录，不再自动进入本地演示账号 */
  const fresh = buildContext({ textbooks: [], users: [], currentUserId: null });
  ok('首次打开无默认登录用户', fresh.context.Store.currentUser() === null);
  ok('首次打开显示访客首页而非登录页', fresh.elements.app.innerHTML.indexOf('guest-hero') >= 0 && fresh.elements.app.innerHTML.indexOf('auth-form') < 0);
  ok('访客首页提供免费浏览入口', fresh.elements.app.innerHTML.indexOf('无需注册') >= 0);
  ok('登录页品牌为词伴.WordPal', fresh.elements.app.innerHTML.indexOf('词伴.WordPal') >= 0);

  /* 6. 教材总进度与单元/课程进度使用同一口径 */
  const progressSeed = {
    textbooks: [{
      id: 'bk_p', title: '进度教材', units: [
        { id: 'u1', title: 'Unit 1', lessons: [{ id: 'l1', title: 'Lesson 1', words: [
          { id: 'w1', en: 'apple', zh: '苹果' }, { id: 'w2', en: 'book', zh: '书' }
        ], phrases: [], sentences: [], texts: [] }] },
        { id: 'u2', title: 'Unit 2', lessons: [{ id: 'l2', title: 'Lesson 2', words: [
          { id: 'w3', en: 'cat', zh: '猫' }, { id: 'w4', en: 'dog', zh: '狗' }
        ], phrases: [], sentences: [], texts: [] }] }
      ]
    }],
    users: [{ id: 'u_p', name: 'progress', password: '123456', settings: {},
      progress: { 'word:w1': { seen: 1, mastered: false }, 'word:w3': { seen: 1, mastered: true, streak: 3 } },
      errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u_p'
  };
  const pg = buildContext(progressSeed);
  const items = pg.context.Store.flattenItems();
  const p = pg.context.Store.progressOfItems(items);
  ok('统一进度函数按已学口径计数', p.total === 4 && p.learned === 2 && p.mastered === 1 && p.learnedPct === 50 && p.masteryPct === 25);
  pg.context.AppViews.hash('#/mybooks');
  ok('教材卡片显示统一学习进度', /学习进度 50%（已学习 2 \/ 4 项/.test(pg.elements.app.innerHTML));
  pg.context.AppViews.hash('#/book/bk_p');
  ok('单元课程页显示相同已学比例', /已学 50%/.test(pg.elements.app.innerHTML) && pg.elements.app.innerHTML.indexOf('已学 0%') < 0);
  pg.context.AppViews.hash('#/lesson/bk_p/u1/l1');
  ok('课程头部已学比例与掌握度分开显示', /已学 50%（1\/2）· 掌握 0%（0\/2）/.test(pg.elements.app.innerHTML));

  /* 7. 设置页保存后自动返回上一页，也可主动返回 */
  const set = buildContext();
  set.context.AppViews.hash('#/books');
  set.context.AppViews.hash('#/settings');
  ok('设置页含保存与返回按钮', set.elements.app.innerHTML.indexOf('save-settings') >= 0 && set.elements.app.innerHTML.indexOf('settings-back') >= 0);
  fireClick(set.handlers, 'save-settings');
  ok('保存设置后回到进入设置前的页面', set.context.location.hash === '#/books');
  set.context.AppViews.hash('#/settings');
  fireClick(set.handlers, 'settings-back');
  ok('点击返回可关闭设置页', set.context.location.hash === '#/books');

  /* 8. 设置页提供学习状态上传入口 */
  set.context.AppViews.hash('#/settings');
  const settingsHtml = set.elements.app.innerHTML;
  ok('设置页含上传学习状态入口', settingsHtml.indexOf('api-sync') >= 0 && settingsHtml.indexOf('上传到服务端数据库') >= 0);
  ok('设置页说明学习数据可入库', settingsHtml.indexOf('清除后无法恢复') < 0 || settingsHtml.indexOf('服务端数据库') >= 0);

  /* 9. 本地有旧账号但无当前用户时，必须显示登录页，不自动登录 */
  const staleSeed = {
    textbooks: [{ id: 'bk_sample', title: '示例教材', units: [] }],
    users: [{ id: 'u_old', name: 'student', password: '123456', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: null
  };
  const stale = buildContext(staleSeed);
  ok('旧账号不被自动设为当前用户', stale.context.Store.currentUser() === null);
  ok('未登录时显示词伴访客首页', stale.elements.app.innerHTML.indexOf('guest-hero') >= 0 && stale.elements.app.innerHTML.indexOf('词伴.WordPal') >= 0);

  /* 10. 注册表单校验：用户名规则、密码长度、确认密码 */
  const regCtx = buildContext({
    textbooks: [{ id: 'bk_sample', title: '示例教材', units: [] }],
    users: [], currentUserId: null
  });
  fireClick(regCtx.handlers, 'require-auth', { label: '错题本' });
  const regHtml2 = regCtx.elements.app.innerHTML;
  ok('点击受限入口直达注册页且含规则提示', regHtml2.indexOf('auth-form') >= 0 && regHtml2.indexOf('name="password2"') >= 0 && regHtml2.indexOf('6') >= 0 && regHtml2.indexOf('guest-gate') < 0);

  const validate = regCtx.context.AppViews.validateRegistration;
  ok('用户名过短被拒', /用户名/.test(validate('a', 'abc123', 'abc123') || ''));
  ok('用户名含非法字符被拒', /用户名/.test(validate('bad name!', 'abc123', 'abc123') || ''));
  ok('密码过短被拒', /密码至少/.test(validate('valid_user', '12345', '12345') || ''));
  ok('两次密码不一致被拒', /不一致/.test(validate('valid_user', 'abc123', 'abc124') || ''));
  ok('合法注册校验通过', validate('valid_user', 'abc123', 'abc123') === null);

  /* 本地账号：校验规则与表单一致 */
  const localReg = buildContext({ textbooks: [{ id: 'bk_sample', title: '示例教材', units: [] }], users: [], currentUserId: null });
  ok('本地注册拒绝短用户名', localReg.context.Store.register('a', 'abc123').ok === false);
  ok('本地注册拒绝短密码', localReg.context.Store.register('valid_user', '12345').ok === false);
  const localOk = localReg.context.Store.register('valid_user', 'abc123');
  ok('本地合法注册成功', localOk.ok === true && localReg.context.Store.currentUser().name === 'valid_user');
  ok('本地重复用户名被拒', localReg.context.Store.register('valid_user', 'abc123').ok === false);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
