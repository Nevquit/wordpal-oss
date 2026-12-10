/*
 * 学习端消息中心单测（红灯）：
 * 1. 「我的 → 消息」为真实入口并显示未读数字红点；
 * 2. 消息列表含申请人/教材/理由/时间/未读态，支持已读、全部已读、作者同意授权；
 * 3. 登录后定时轮询新消息，未读增加时用 Web Audio 发出提示音。
 * 运行：node tests/messages-center.test.js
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
const api = read('js/api-client.js');
const base = read('css/base.css');

console.log('\n=== 学习端消息中心单测 ===\n');

/* ---------- 1. 源码结构 ---------- */
ok('ApiClient 提供收件箱方法', /getInbox/.test(api));
ok('ApiClient 提供单条已读方法', /markMessageRead/.test(api));
ok('ApiClient 提供全部已读方法', /markAllMessagesRead/.test(api));
ok('ApiClient 提供作者授权方法', /authorizeMessage/.test(api));
ok('存在消息页视图函数', /function messagesView\(/.test(app));
ok('路由注册 messages 页', /case 'messages':/.test(app));
ok('我的页消息入口指向消息页', /row\('clock', '消息'[\s\S]{0,200}#\/messages/.test(app));
ok('我的页渲染未读数字红点', /msg-badge/.test(app) && /inboxUnread/.test(app));
ok('消息页显示全部已读动作', /'msg-read-all'/.test(app));
ok('消息项支持单条已读', /'msg-read'/.test(app));
ok('作者可同意授权', /'msg-authorize'/.test(app));
ok('定时轮询新消息', /setInterval\(pollInbox|msgPollTimer\s*=\s*setInterval/.test(app));
ok('新消息用 Web Audio 提示音', /AudioContext/.test(app) && /playMessageSound/.test(app));
ok('未读红点为显眼样式', /\.msg-badge\s*\{[^}]*background:\s*var\(--coral\)/.test(base));
ok('未读消息有高亮样式', /\.msg-item\.unread\s*\{/.test(base));

/* ---------- 2. DOM 交互 ---------- */
const handlers = { click: [], hashchange: [] };
const elements = {};
function makeEl(id) {
  if (!elements[id]) elements[id] = {
    id, innerHTML: '', textContent: '', value: '', disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    dataset: {}, addEventListener() {}, focus() {}, remove() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
  };
  return elements[id];
}
const calls = [];
let inboxCalls = 0;
const inboxPayload = {
  items: [{
    id: 'req_1', sender_id: 'u_applicant', sender_name: '小明', textbook_id: 'b_1',
    book_title: '八上-外研-天津', reason: '想学习这本教材', status: 'pending',
    is_read: false, created_at: '2026-12-04T10:00:00+00:00'
  }],
  unread: 1
};
let audioCtxCount = 0;
function FakeAudioContext() {
  audioCtxCount++;
  this.state = 'running';
  this.currentTime = 0;
  this.sampleRate = 44100;
  this.createOscillator = function () {
    return { type: '', frequency: { value: 0, setValueAtTime() {} }, connect() {}, start() {}, stop() {}, onended: null };
  };
  this.createGain = function () {
    return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  };
  this.destination = {};
  this.resume = function () { return Promise.resolve(); };
  this.createBuffer = function () { return { getChannelData() { return new Float32Array(1); } }; };
  this.createBufferSource = function () { return { buffer: null, connect() {}, start() {}, stop() {} }; };
  this.createBiquadFilter = function () { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; };
}

const context = {
  console, Date, Math, JSON, URL, URLSearchParams, Promise,
  setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    /* 消息中心是已登录场景：提供登录态，启动轮询才会触发（与真实用户一致）。
       首次 getInbox 返回空、手动 pollMessages 才来新消息，验证提示音响铃。 */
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
  location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
  navigator: {}, confirm() { return true; }, scrollTo() {}, speechSynthesis: undefined,
  fetch() { return Promise.resolve({}); },
  AudioContext: FakeAudioContext,
  FormData: function () { this.get = function () { return ''; }; },
  ApiClient: {
    DEFAULT_BASE: '/api/v1',
    config() { return { token: 'tok', enabled: true, baseUrl: '/api/v1' }; },
    request() { return Promise.resolve({}); },
    connect() { return Promise.resolve({ enabled: true }); },
    getInbox() {
      calls.push('getInbox');
      inboxCalls++;
      return Promise.resolve(inboxCalls === 1
        ? { items: [], unread: 0 }
        : JSON.parse(JSON.stringify(inboxPayload)));
    },
    markMessageRead(id) { calls.push('read:' + id); return Promise.resolve({ id: id, is_read: true }); },
    markAllMessagesRead() { calls.push('read-all'); return Promise.resolve({ updated: 1 }); },
    authorizeMessage(id) { calls.push('authorize:' + id); return Promise.resolve({ id: id, status: 'approved' }); },
    hydrate() { return Promise.resolve(); },
    restoreSession() { return Promise.resolve(); },
    login() { return Promise.resolve({ ok: true }); },
    register() { return Promise.resolve({ ok: true }); }
  },
  document: {
    getElementById: makeEl,
    createElement(tag) { const e = makeEl('_' + tag + Math.random()); e.tagName = tag.toUpperCase(); return e; },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
    querySelector() { return null; }, querySelectorAll() { return []; }, body: makeEl('body')
  },
  addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
};
context.window = context;
vm.createContext(context);
/* api-client.js 只做源码静态断言，不加载进 vm，避免覆盖上面的桩对象 */
['user-admin/core.js', 'js/core.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
});

const Views = context.AppViews || {};
ok('导出消息页视图供测试', typeof Views.messages === 'function');
ok('导出收件箱轮询供测试', typeof Views.pollMessages === 'function');

if (typeof Views.messages === 'function') {
  const html = Views.messages(inboxPayload);
  ok('消息页渲染申请人姓名', /小明/.test(html), html.slice(0, 200));
  ok('消息页渲染教材标题', /八上-外研-天津/.test(html));
  ok('消息页渲染申请理由', /想学习这本教材/.test(html));
  ok('消息页渲染同意授权按钮', /msg-authorize/.test(html));
  ok('未读消息有 unread 标记', /unread/.test(html));
  ok('消息页含全部已读按钮', /msg-read-all/.test(html));
}

/* 触发动作 */
function clickAction(action, id) {
  const node = { dataset: { action: action, id: id }, closest() { return this; } };
  handlers.click.forEach(function (fn) { fn({ target: node, preventDefault() {} }); });
}

clickAction('msg-read-all');
setTimeout(function () {
  ok('点击全部已读调用后端', calls.indexOf('read-all') >= 0, calls.join(','));

  clickAction('msg-authorize', 'req_1');
  setTimeout(function () {
    ok('点击同意授权调用后端', calls.indexOf('authorize:req_1') >= 0, calls.join(','));

    if (typeof Views.pollMessages === 'function') {
      Views.pollMessages();
      setTimeout(function () {
        ok('轮询拉取收件箱', calls.indexOf('getInbox') >= 0, calls.join(','));
        ok('新消息触发提示音', audioCtxCount > 0, 'AudioContext=' + audioCtxCount);
        console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
        process.exit(fail ? 1 : 0);
      }, 40);
    } else {
      console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
      process.exit(fail ? 1 : 0);
    }
  }, 40);
}, 40);
