/*
 * 教材云端同步状态条单测（Node + vm）：
 * 1) 启动登录会话拉取教材期间右上角显示「同步中」并带转圈；
 * 2) 拉取成功显示「已同步」，短暂后自动淡出；
 * 3) 拉取失败显示「同步失败」并带「重试」按钮，点击重试复用同一入口；
 * 4) 访客（无登录用户）不显示同步条、不触发云端拉取；
 * 5) 样式走主题令牌、位置固定在右上角，且资源版本统一升级。
 * 运行：node tests/sync-banner.test.js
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
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

console.log('\n=== 教材云端同步状态条单元测试 ===\n');

/* ---- 静态断言 ---- */
const css = read('css/base.css');
const html = read('index.html');
ok('同步条样式存在且固定在右上角', /\.sync-banner\s*\{[^}]*position:\s*fixed[^}]*right:/.test(css));
ok('同步条三态样式齐全（默认/ok/error）',
  css.indexOf('.sync-banner.show') >= 0 && css.indexOf('.sync-banner.sync-ok') >= 0 && css.indexOf('.sync-banner.sync-error') >= 0);
ok('同步条视觉走主题令牌（主题解耦）',
  /\.sync-banner\s*\{[^}]*var\(--paper\)/.test(css) && /\.sync-banner\s*\{[^}]*var\(--ink\)/.test(css) &&
  /\.sync-banner-text\s*\{[^}]*var\(--ink\)/.test(css));
ok('同步条有移动端避让样式', /@media[^{]*520px[\s\S]*\.sync-banner\s*\{/.test(css));
const ver = (html.match(/v=(2026\d{4}[a-z0-9]+)/) || [])[1] || '';
ok('静态资源版本已升级到 20261209e', html.indexOf('css/base.css?v=20261209e') >= 0 && html.indexOf('js/app.js?v=20261209e') >= 0, ver);
ok('app.js APP_VERSION 与资源版本一致', new RegExp("APP_VERSION\\s*=\\s*['\"]20261209e['\"]").test(read('js/app.js')));
ok('app.js 暴露同步状态控制器供测试', read('js/app.js').indexOf('syncBanner: {') >= 0);

/* ---- 行为测试 ---- */
function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', disabled: false, tagName: 'DIV', dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild() {}, remove() {}, setAttribute() {}, addEventListener() {}, closest() { return this; },
    querySelector() { return null; }, querySelectorAll() { return []; }, parentNode: null
  };
}
function buildContext(opts) {
  opts = opts || {};
  const loggedIn = opts.loggedIn !== false;
  const storage = {
    english_learner_state_v1: JSON.stringify({
      textbooks: [], library: [], currentUserId: loggedIn ? 'u1' : null,
      users: loggedIn ? [{ id: 'u1', name: 'tester', createdAt: '2026-01-01', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }] : []
    }),
    wordpal_api_config_v1: JSON.stringify({ enabled: true, baseUrl: 'https://wordpal.cloud/api/v1', token: 'tok' })
  };
  const handlers = { click: [], submit: [], input: [], hashchange: [] };
  const elements = {};
  function getEl(id) { if (!elements[id]) elements[id] = makeEl(id); return elements[id]; }
  let hydrateCount = 0;
  let restoreFail = !!opts.restoreFail;
  const ctx = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: {
      getItem(k) { return storage[k] === undefined ? null : storage[k]; },
      setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; }
    },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch() { return Promise.resolve({ ok: true, status: 200, text() { return Promise.resolve('{}'); } }); },
    FormData: function () { this.get = function () { return ''; }; },
    SpeechSynthesisUtterance: function (t) { this.text = t; },
    speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function n() { return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
      return { currentTime: 0, destination: {}, createOscillator() { return n(); }, createGain() { return n(); } };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; },
    Blob: function () {}, FileReader: function () { this.readAsText = function () {}; },
    URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    ApiClient: {
      config() { return { enabled: true, baseUrl: 'https://wordpal.cloud/api/v1', token: 'tok' }; },
      connect() { return Promise.resolve({ enabled: true }); },
      hydrate() { hydrateCount++; return Promise.resolve({ books: [] }); },
      restoreSession() { return restoreFail ? Promise.reject(new Error('net down')) : Promise.resolve(null); },
      getInbox() { return Promise.resolve({ items: [], unread: 0 }); },
      login() { return Promise.resolve({ ok: true }); }, register() { return Promise.resolve({ ok: true }); }
    },
    document: {
      getElementById(id) { return getEl(id); },
      createElement() { return makeEl('_new'); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      body: getEl('body'), documentElement: getEl('html')
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  ['js/core.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(read(f), ctx, { filename: f });
  });
  return { ctx, handlers, elements, getEl, hydrateCount: function () { return hydrateCount; }, setFail: function (v) { restoreFail = v; } };
}

(async function () {
  /* 登录会话：启动即显示同步中，随后已同步并淡出 */
  const a = buildContext();
  const SB = a.ctx.AppViews.syncBanner;
  ok('登录会话启动触发云端教材拉取', a.hydrateCount() >= 1, 'hydrate=' + a.hydrateCount());
  ok('启动期间显示同步中并带转圈',
    SB.state() === 'syncing' && SB.html().indexOf('btn-spinner') >= 0 && SB.html().indexOf('正在同步') >= 0, SB.html());
  await wait(60);
  ok('拉取成功显示已同步', SB.state() === 'synced' && SB.html().indexOf('已同步') >= 0, SB.html());
  await wait(2300);
  ok('已同步状态短暂后自动淡出', SB.state() === 'idle');

  /* 失败场景：显示同步失败 + 重试按钮，点击重试再次拉取 */
  const b = buildContext({ restoreFail: true });
  const SB2 = b.ctx.AppViews.syncBanner;
  await wait(60);
  ok('拉取失败显示同步失败', SB2.state() === 'error' && SB2.html().indexOf('同步失败') >= 0, SB2.html());
  ok('失败态提供重试按钮', SB2.html().indexOf('data-action="sync-retry"') >= 0);
  const before = b.hydrateCount();
  b.setFail(false);
  const retryNode = { dataset: { action: 'sync-retry' }, tagName: 'BUTTON', closest() { return this; } };
  b.handlers.click.slice().forEach(function (fn) { fn({ target: retryNode, preventDefault() {} }); });
  ok('点击重试复用同步入口并再次拉取', b.hydrateCount() === before + 1, before + ' -> ' + b.hydrateCount());
  await wait(60);
  ok('重试成功后回到已同步', SB2.state() === 'synced');

  /* 访客：不拉取、不显示同步条 */
  const c = buildContext({ loggedIn: false });
  const SB3 = c.ctx.AppViews.syncBanner;
  await wait(60);
  ok('访客不触发云端教材拉取', c.hydrateCount() === 0, 'hydrate=' + c.hydrateCount());
  ok('访客不显示同步状态条', SB3.state() === 'idle' && SB3.html() === '');

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
