/*
 * 申请者提示单测（Node + vm）：
 * 1) ApiClient 暴露 getMyRequests()（GET /textbooks/my-requests）；
 * 2) 消息页显示「我的申请」区，列出状态（待处理/已同意）；
 * 3) 轮询对比上次状态：pending→approved 时提示申请者「申请已同意」；
 * 4) 申请者视角与作者收件箱互不混淆。
 * 运行：node tests/applicant-requests.test.js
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

console.log('\n=== 申请者提示单元测试 ===\n');

/* ---- 静态断言 ---- */
const apiJS = read('js/api-client.js');
const appJS = read('js/app.js');
ok('ApiClient 暴露 getMyRequests', /function getMyRequests\(\)/.test(apiJS) && /getMyRequests: getMyRequests/.test(apiJS));
ok('getMyRequests 走 /textbooks/my-requests', /getMyRequests[\s\S]{0,120}\/textbooks\/my-requests/.test(apiJS) ||
  /request\('\/textbooks\/my-requests'\)/.test(apiJS));
ok('消息页含「我的申请」区', /我的申请/.test(appJS));
ok('申请状态显示已同意/待处理', /已同意/.test(appJS) && /待处理/.test(appJS));
ok('轮询检测状态变化并提示申请者', /myReqFingerprint|myRequestsFingerprint|申请已同意/.test(appJS));

/* ---- 行为：ApiClient.getMyRequests 请求路径 ---- */
function makeApiCtx() {
  const calls = [];
  function res(body) { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) }); }
  const ctx = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    fetch(url, opts) { calls.push(url); return res({ items: [{ id: 'r1', status: 'approved' }] }); },
    localStorage: {
      getItem(k) { return k === 'wordpal_api_config_v1' ? JSON.stringify({ enabled: true, baseUrl: '/api/v1', token: 'tok' }) : null; },
      setItem() {}, removeItem() {}
    },
    location: { hostname: 'localhost' },
    document: { addEventListener() {}, getElementById() { return null; } }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(apiJS, ctx, { filename: 'js/api-client.js' });
  return { ctx, calls };
}
/* ---- 行为：轮询检测 pending→approved 并提示 ---- */
function makeAppCtx() {
  const toasts = [];
  let myStatus = 'pending';
  const handlers = { click: [], hashchange: [], submit: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) elements[id] = {
      id, innerHTML: '', textContent: '', value: '', dataset: {}, tagName: 'DIV',
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener() {}, focus() {}, remove() {}, appendChild() {}, closest() { return this; },
      querySelector() { return null; }, querySelectorAll() { return []; }
    };
    return elements[id];
  }
  const ctx = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, encodeURIComponent,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: {
      getItem(k) {
        if (k === 'english_learner_state_v1') {
          return JSON.stringify({
            textbooks: [], library: [], currentUserId: 'u1',
            users: [{ id: 'u1', name: 'tester', createdAt: '2026-01-01', settings: {}, progress: {}, errors: [], stats: {}, exams: [], draft: null }]
          });
        }
        return null;
      },
      setItem() {}, removeItem() {}
    },
    location: { hash: '#/messages', hostname: 'localhost', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    fetch() { return Promise.resolve({}); },
    FormData: function () {}, Blob: function () {},
    SpeechSynthesisUtterance: function () {}, speechSynthesis: { speak() {}, cancel() {}, getVoices() { return []; } },
    AudioContext: function () { return { currentTime: 0, destination: {}, createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; }, createGain() { return { gain: {}, connect() {} }; } }; },
    ApiClient: {
      config() { return { enabled: true, token: 'tok', baseUrl: '/api/v1' }; },
      connect() { return Promise.resolve({ enabled: true }); },
      getInbox() { return Promise.resolve({ items: [], unread: 0 }); },
      getMyRequests() { return Promise.resolve({ items: [{ id: 'r1', textbook_id: 'b1', book_title: '作者教材', author_name: '作者', status: myStatus, created_at: '2026-01-01T00:00:00' }] }); },
      hydrate() { return Promise.resolve(); }, restoreSession() { return Promise.resolve(); }
    },
    document: {
      getElementById: makeEl, createElement() { return makeEl('_new'); },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  /* api-client.js 只做静态断言，不加载进 vm，避免覆盖上面的 ApiClient 桩 */
  ['js/core.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(read(f), ctx, { filename: f });
  });
  /* 捕获 toast：app.js 的 toast() 写 #toast.textContent */
  return { ctx, elements, setStatus(v) { myStatus = v; }, toastText() { return String((elements.toast || {}).textContent || ''); } };
}

(async function () {
  const a = makeApiCtx();
  const data = await a.ctx.ApiClient.getMyRequests();
  ok('getMyRequests 返回申请列表', data.items[0].status === 'approved');
  ok('getMyRequests 请求正确接口', a.calls.some(function (u) { return String(u).endsWith('/textbooks/my-requests'); }), a.calls.join(','));

  const b = makeAppCtx();
  await new Promise(function (r) { setTimeout(r, 40); });
  ok('首次轮询加载我的申请区', String(b.elements.app.innerHTML).indexOf('我的申请') >= 0);
  ok('首次加载不误报已同意', b.toastText().indexOf('已获作者同意') < 0, b.toastText());
  b.setStatus('approved');
  await b.ctx.AppViews.pollMessages();
  await new Promise(function (r) { setTimeout(r, 40); });
  ok('状态变 approved 时提示申请者', b.toastText().indexOf('已获作者同意') >= 0, b.toastText());
  ok('我的申请显示已同意', String(b.elements.app.innerHTML).indexOf('已同意') >= 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
  process.exit(fail ? 1 : 0);
})();
