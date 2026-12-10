/*
 * 音效扩展单元测试（Node + vm，无浏览器依赖）
 * 覆盖：音色元数据、默认设置、旧数据迁移、结果音独立开关、各音色合成不报错。
 * 运行：node tests/audio.test.js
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

/* 记录所有创建的振荡器/噪声源，验证各音色确实发声 */
function makeAudioContextStub(log) {
  function node() {
    return {
      frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      type: '', buffer: null,
      connect() {}, start() { log.push('start'); }, stop() {}
    };
  }
  return function () {
    return {
      sampleRate: 44100, currentTime: 0, state: 'running', destination: {},
      createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; },
      createBufferSource() { return node(); },
      createOscillator() { return node(); },
      createGain() { return node(); },
      createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; },
      resume() {}
    };
  };
}

function buildContext(seed) {
  const soundLog = [];
  const handlers = { click: [], input: [], keydown: [], change: [], submit: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) elements[id] = {
      id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      dataset: {}, addEventListener() {}, focus() {}, remove() {}, querySelector() { return null; },
      querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
    };
    return elements[id];
  }
  const defaultSeed = {
    textbooks: [{ id: 'bk', title: '测试教材', units: [] }],
    users: [{ id: 'u1', name: 'tester', password: '123456', settings: { accent: 'US', gender: 'female', rate: 1, typingSound: true, soundType: 'mechanical', volume: 0.4 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u1'
  };
  const store = { english_learner_state_v1: JSON.stringify(seed || defaultSeed) };
  const audioLog = [];
  const audioInstances = [];
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval,
    Audio: function (src) {
      this.src = src; this.playbackRate = 1; this.currentTime = 0;
      this.onended = null; this.onerror = null;
      audioInstances.push(this);
      this.play = function () { audioLog.push({ src: src, rate: this.playbackRate }); return Promise.resolve(); };
      this.pause = function () { audioLog.push({ pause: src }); };
    },
    localStorage: {
      getItem(k) { return store[k] === undefined ? null : store[k]; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {}, speechSynthesis: undefined,
    AudioContext: makeAudioContextStub(soundLog),
    FileReader: function () { this.readAsText = function (f) { this.result = f.content; this.onload(); }; },
    Blob: function () {},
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
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, soundLog, audioLog, audioInstances, handlers, elements };
}

console.log('\n=== 音效扩展单元测试 ===\n');

/* 1. 音色元数据 */
{
  const { context } = buildContext();
  const types = context.AudioEngine.SOUND_TYPES;
  ok('音色元数据存在且为数组', Array.isArray(types));
  const ids = types.map(function (t) { return t.id; });
  ok('包含机械/普通/打字机三种经典键盘', ['mechanical', 'normal', 'typewriter'].every(function (x) { return ids.indexOf(x) >= 0; }));
  ok('包含麻将声', ids.indexOf('mahjong') >= 0);
  ok('包含射击声', ids.indexOf('shooter') >= 0);
  ok('包含雨滴声与木琴声', ids.indexOf('rain') >= 0 && ids.indexOf('xylophone') >= 0);
  ok('每种音色含 id/label/group', types.every(function (t) { return t.id && t.label && t.group; }));
}

/* 2. 默认设置包含 resultSound */
{
  const { context } = buildContext();
  const u = context.Store.currentUser();
  ok('新用户 resultSound 默认开启', u.settings.resultSound === true);
  ok('新用户 soundType 默认 mechanical', u.settings.soundType === 'mechanical');
}

/* 3. 旧用户数据迁移：缺少 resultSound 补 true */
{
  const seed = {
    textbooks: [{ id: 'bk', title: '旧教材', units: [] }],
    users: [{ id: 'u1', name: 'old', password: 'p', createdAt: '2026-01-01',
      settings: { accent: 'US', gender: 'female', rate: 1, typingSound: true, soundType: 'typewriter', volume: 0.5 },
      progress: {}, errors: [], stats: {}, exams: [], draft: null }],
    currentUserId: 'u1'
  };
  const { context } = buildContext(seed);
  ok('旧用户 resultSound 迁移为 true', context.Store.currentUser().settings.resultSound === true);
  ok('旧用户 soundType 保留 typewriter', context.Store.currentUser().settings.soundType === 'typewriter');
}

/* 4. 结果提示音独立开关 */
{
  const { context, soundLog } = buildContext();
  const Sound = context.AudioEngine.Sound;
  Sound.setVolume(0.5);
  /* 开启时结果音产生发声节点 */
  soundLog.length = 0;
  Sound.result(true);
  ok('通过音开启时发声', soundLog.length > 0, 'nodes=' + soundLog.length);
  soundLog.length = 0;
  Sound.result(false);
  ok('告警音开启时发声', soundLog.length > 0, 'nodes=' + soundLog.length);
  /* 关闭结果音后不再发声 */
  context.Store.updateSettings({ resultSound: false });
  soundLog.length = 0;
  Sound.result(true);
  Sound.result(false);
  ok('resultSound 关闭后结果音静音', soundLog.length === 0, 'nodes=' + soundLog.length);
  /* 但按键音仍受 typingSound 控制，不受 resultSound 影响 */
  soundLog.length = 0;
  Sound.key();
  ok('结果音关闭不影响按键音', soundLog.length > 0, 'nodes=' + soundLog.length);
  context.Store.updateSettings({ typingSound: false });
  soundLog.length = 0;
  Sound.key();
  Sound.delete();
  Sound.complete();
  ok('typingSound 关闭后按键类音效静音', soundLog.length === 0, 'nodes=' + soundLog.length);
}

/* 5. 每种音色都能合成发声，且无异常 */
{
  const { context, soundLog } = buildContext();
  const Sound = context.AudioEngine.Sound;
  Sound.setVolume(0.5);
  const ids = context.AudioEngine.SOUND_TYPES.map(function (t) { return t.id; });
  let allOk = true;
  ids.forEach(function (id) {
    context.Store.updateSettings({ soundType: id, typingSound: true, resultSound: true });
    soundLog.length = 0;
    try {
      Sound.key();
      Sound.delete();
      if (soundLog.length === 0) allOk = false;
    } catch (e) { allOk = false; }
  });
  ok('全部 ' + ids.length + ' 种音色按键/删除均正常发声', allOk);
}

/* 6. 本地音频优先播放：verified 条目走 Audio，missing 回退 TTS */
{
  const { context, audioLog, audioInstances } = buildContext();
  context.WORD_AUDIO_MANIFEST = {
    items: [
      { key: 'ready', word: 'ready', status: 'verified', audioUrl: 'data/audio/en_us/ready.mp3' },
      { key: 'textbook', word: 'textbook', status: 'missing', audioUrl: '' }
    ]
  };
  let ended = false;
  context.AudioEngine.Speech.speak('Ready', { onend: function () { ended = true; } });
  ok('verified 词条播放本地音频', audioLog.some(function (x) { return x.src === 'data/audio/en_us/ready.mp3'; }));
  if (audioInstances.length) audioInstances[audioInstances.length - 1].onended();
  audioLog.length = 0;
  context.AudioEngine.Speech.speak('textbook');
  ok('missing 词条不播放本地音频', audioLog.length === 0, JSON.stringify(audioLog));
  ok('本地音频可触发结束回调', ended === true);
}

/* 7. 设置页渲染出新增控件 */
{
  const { context, handlers, elements } = buildContext();
  function fireHash(hash) { context.location.hash = hash; handlers.hashchange.forEach(function (h) { h(); }); }
  fireHash('#/settings');
  const html = elements.app.innerHTML;
  ok('设置页含结果提示音开关', html.indexOf('data-setting="resultSound"') >= 0);
  ok('设置页含试听通过音按钮', html.indexOf('test-pass') >= 0);
  ok('设置页含试听告警音按钮', html.indexOf('test-fail') >= 0);
  ok('设置页音色分组含趣味音效', html.indexOf('趣味音效') >= 0);
  ok('设置页列出麻将声', html.indexOf('麻将声') >= 0);
  ok('设置页列出射击声', html.indexOf('射击声') >= 0);
}

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
