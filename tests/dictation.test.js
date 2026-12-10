/*
 * 单词默写引擎单测（Node + vm，无浏览器依赖）。
 * 覆盖：三阶段连贯构造、逐词下划线分格、阶段推进、错误标红、提示/答案、开放输入渲染、课文跟读段落。
 * 运行：node tests/dictation.test.js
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

const book = {
  id: 'bk1', title: '测试教材', units: [{
    id: 'u1', title: 'Unit 1', lessons: [{
      id: 'l1', title: 'Lesson 1',
      words: [{ id: 'w1', en: 'morning', zh: '早晨', phonetic: 'ˈmɔːnɪŋ' }, { id: 'w2', en: 'hello', zh: '你好' }],
      phrases: [{ id: 'p1', en: 'good morning', zh: '早上好' }],
      sentences: [{ id: 's1', en: 'I get up at six.', zh: '我六点起床。' }],
      texts: [{ id: 't1', title: 'My Day', paragraphs: [{ en: 'I get up at six.', zh: '我六点起床。' }, { en: 'I go to school.', zh: '我去上学。' }] }]
    }]
  }]
};
const seed = {
  textbooks: [book],
  users: [{ id: 'u1', name: 'student', password: '123456', settings: { rate: 1 }, progress: {}, errors: [], stats: {}, exams: [], draft: null }],
  currentUserId: 'u1'
};

function buildContext() {
  const handlers = { click: [], input: [], keydown: [], change: [], hashchange: [], message: [] };
  const elements = {};
  function makeEl(id) {
    if (!elements[id]) {
      const el = {
        id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false,
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        dataset: {}, addEventListener() {}, focus() { this.focused = (this.focused || 0) + 1; }, remove() {}, querySelector() { return null; },
        querySelectorAll() { return []; }, appendChild() {}, closest() { return this; }
      };
      // 模拟真实 DOM：局部刷新整个按钮区会反映到父级 dict-area
      if (id === 'dict-control-buttons' || id === 'review-control-buttons') {
        let _html = '';
        Object.defineProperty(el, 'innerHTML', {
          configurable: true,
          get() { return _html; },
          set(v) {
            _html = String(v);
            const area = elements['dict-area'];
            if (!area || typeof area.innerHTML !== 'string') return;
            const re = new RegExp('(<div class="row" id="' + id + '"[^>]*>)[\\s\\S]*?(<\\/div>)');
            area.innerHTML = area.innerHTML.replace(re, function (_, open, close) { return open + _html + close; });
          }
        });
      }
      // 模拟真实 DOM：局部刷新改按钮子节点 innerHTML 会反映到父级 dict-area
      if (id === '_btn_dictation-submit' || id === '_btn_submit-answer' || id === '_vk-submit') {
        const action = id === '_btn_dictation-submit' ? 'dictation-submit'
          : (id === '_btn_submit-answer' ? 'submit-answer' : '');
        let _html = '';
        Object.defineProperty(el, 'innerHTML', {
          configurable: true,
          get() { return _html; },
          set(v) {
            _html = String(v);
            const area = elements['dict-area'];
            if (!area || typeof area.innerHTML !== 'string') return;
            const re = action
              ? new RegExp('(<button[^>]*data-action="' + action + '"[^>]*>)[\\s\\S]*?(<\\/button>)')
              : /(<button[^>]*class="vk-key vk-submit"[^>]*>)[\s\S]*?(<\/button>)/;
            area.innerHTML = area.innerHTML.replace(re, function (_, open, close) { return open + _html + close; });
          }
        });
      }
      // 模拟真实 DOM：改答案行子节点 innerHTML 会反映到父级 dict-area 的 innerHTML
      if (id === 'dict-answer-line') {
        let _html = '';
        Object.defineProperty(el, 'innerHTML', {
          configurable: true,
          get() { return _html; },
          set(v) {
            _html = String(v);
            const area = elements['dict-area'];
            if (area && typeof area.innerHTML === 'string') {
              area.innerHTML = area.innerHTML.replace(
                /(<div class="answer-line" id="dict-answer-line">)[\s\S]*?(<\/div>)/,
                function (_, open, close) { return open + _html + close; }
              );
            }
          }
        });
      }
      elements[id] = el;
    }
    return elements[id];
  }
  const store = { 'english_learner_state_v1': JSON.stringify(seed) };
  const spoken = [];
  const context = {
    console, Date, Math, JSON, URL, URLSearchParams, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem(k) { return store[k] === undefined ? null : store[k]; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
    location: { hash: '#/home', hostname: 'localhost', port: '8000', origin: 'http://localhost:8000' },
    navigator: {}, confirm() { return true; }, scrollTo() {},
    SpeechSynthesisUtterance: function (text) { this.text = text; spoken.push(text); },
    speechSynthesis: { speak(u) { spoken.push(u.text); }, cancel() {}, getVoices() { return []; } },
    AudioContext: function () {
      function node() {
        return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '', buffer: null,
          connect() {}, start() {}, stop() {} };
      }
      return { sampleRate: 44100, currentTime: 0, state: 'running', destination: {},
        createBuffer(ch, len) { return { getChannelData() { return new Float32Array(len); } }; },
        createBufferSource() { return node(); }, createOscillator() { return node(); },
        createGain() { return node(); },
        createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; },
        resume() {} };
    },
    Audio: function () { this.play = function () { return Promise.resolve(); }; this.pause = function () {}; },
    FileReader: function () { this.readAsText = function () {}; },
    Blob: function () {}, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
    document: {
      getElementById: makeEl,
      createElement(tag) { const e = makeEl('_' + tag + Math.random()); e.tagName = tag.toUpperCase(); return e; },
      addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); },
      querySelector(sel) {
        if (sel === '[data-action="dictation-submit"]') return makeEl('_btn_dictation-submit');
        if (sel === '[data-action="submit-answer"]') return makeEl('_btn_submit-answer');
        if (sel === '.vk-submit') return makeEl('_vk-submit');
        return null;
      }, querySelectorAll() { return []; }, body: makeEl('body')
    },
    addEventListener(type, fn) { if (handlers[type]) handlers[type].push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  ['js/core.js', 'js/api-client.js', 'js/audio-manifest.js', 'js/audio.js', 'js/pet-bridge.js', 'js/app.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  });
  return { context, handlers, elements, spoken };
}

console.log('\n=== 单词默写引擎单元测试 ===\n');

/* 1. 三阶段构造 */
const { context, handlers, elements, spoken } = buildContext();
const E = context.DictationEngine;
ok('默写引擎已暴露', !!E);
const phases = E.buildPhases('l1');
ok('构造出三个阶段', phases.length === 3);
ok('阶段顺序为单词/短语/句子', phases.map(function (p) { return p.type; }).join(',') === 'word,phrase,sentence');
ok('阶段一含 2 个单词', phases[0].items.length === 2);
ok('阶段二含 1 个短语', phases[1].items.length === 1);
ok('阶段三含 1 个句子', phases[2].items.length === 1);
ok('空课程不产生阶段', E.buildPhases('missing').length === 0);

/* 2. 逐词下划线分格 */
const slotsWord = E.slots('morning', 'morn');
ok('单词一条下划线', slotsWord.length === 1);
ok('已输入格标记 done 依据是否完整', slotsWord[0].done === false);
const slotsDone = E.slots('morning', 'morning');
ok('输入完整则 done', slotsDone[0].done === true);
const slotsPhrase = E.slots('good morning', 'good morning');
ok('短语按词分成两条', slotsPhrase.length === 2);
ok('短语每格独立判定', slotsPhrase[0].done === true && slotsPhrase[1].done === true);
const slotsSentence = E.slots('I get up at six.', 'i get');
ok('句子按词分格', slotsSentence.length === 5);
ok('句子逐格判定', slotsSentence[0].done === true && slotsSentence[1].done === true && slotsSentence[2].done === false);
ok('大小写不敏感', E.slots('Hello', 'hello')[0].done === true);

/* 3. 阶段推进 */
const D = { phases: phases, phaseIndex: 0, index: 0, submitted: true };
let r = E.advance(D);
ok('提交后进入下一题', r.changed === true && D.index === 1 && D.phaseIndex === 0);
D.submitted = true;
r = E.advance(D);
ok('阶段结束切到短语阶段', r.phaseChanged === true && D.phaseIndex === 1 && D.index === 0);
D.submitted = true;
r = E.advance(D);
ok('短语阶段结束切到句子阶段', r.phaseChanged === true && D.phaseIndex === 2);
D.submitted = true;
r = E.advance(D);
ok('全部结束返回 summary', r.summary === true);
const notSubmitted = { phases: phases, phaseIndex: 0, index: 0, submitted: false };
ok('未提交不推进', E.advance(notSubmitted).changed === false);

/* 4. 启动默写后渲染开放输入 */
E.start('l1');
const st = E.state();
ok('启动后阶段为零', st.phaseIndex === 0 && st.index === 0);
ok('启动后提示方式默认听音', st.cue === 'audio');
let html = E.view();
ok('页面含三阶段标题', html.indexOf('单词默写') >= 0);
ok('页面含快捷键提示', html.indexOf('Ctrl+Enter') >= 0 && html.indexOf('空格×3') >= 0);
E.renderQuestion();
ok('进入题目自动朗读单词', spoken.indexOf('morning') >= 0);
const qhtml = elements['dict-area'].innerHTML;
ok('开放输入框无边框', qhtml.indexOf('dict-input') >= 0 && qhtml.indexOf('answer-input') < 0);
ok('按单词生成下划线', qhtml.indexOf('dict-line') >= 0);
ok('提示方式按钮存在', qhtml.indexOf('dictation-cue') >= 0 && qhtml.indexOf('听音默写') >= 0 && qhtml.indexOf('中文默写') >= 0);

/* 5. 提示与展示答案 */
E.hint();
ok('三次空格提示显示中文', elements['dict-area'].innerHTML.indexOf('提示：早晨') >= 0);
ok('提示包含读音', elements['dict-area'].innerHTML.indexOf('ˈmɔːnɪŋ') >= 0);
ok('提示播放发音', spoken.indexOf('morning') >= 0);
E.showAnswer();
ok('展示答案显示正确英文', elements['dict-area'].innerHTML.indexOf('正确答案') >= 0 && elements['dict-area'].innerHTML.indexOf('morning') >= 0);

/* 6. 提交判分与标红 */
st.input = 'moring';
E.submit();
ok('提交后标记已提交', st.submitted === true && st.submittedCorrect === false);
const wrongHtml = elements['dict-area'].innerHTML;
ok('错误反馈标红类存在', wrongHtml.indexOf('feedback wrong') >= 0);
ok('错误逐字符标红', wrongHtml.indexOf('char-bad') >= 0);
ok('错误显示正确答案', wrongHtml.indexOf('正确答案：') >= 0);
ok('错误不立即跳题', st.index === 0);

/* 7. 短语阶段空行区分 */
st.phaseIndex = 1; st.index = 0; st.input = 'good morning'; st.submitted = false; st.showAnswer = false; st.hint = false;
E.renderQuestion();
const phraseHtml = elements['dict-area'].innerHTML;
ok('短语两条下划线', (phraseHtml.match(/dict-line(?=[ "])/g) || []).length === 2, phraseHtml.slice(phraseHtml.indexOf('dict-lines'), phraseHtml.indexOf('dict-lines')+300));
ok('短语词间空行样式', phraseHtml.indexOf('dict-gap') >= 0);

/* 8. 课文跟读段落 */
const ref = context.Store.allLessons().find(function (l) { return l.id === 'l1'; });
ok('课文含两个段落', ref.texts[0].paragraphs.length === 2);
const paras = ref.texts[0].paragraphs.map(function (p) { return { en: p.en, zh: p.zh }; });
ok('跟读内容来自课文段落', paras[0].en === 'I get up at six.' && paras[1].en === 'I go to school.');
ok('跟读非句子表', paras.length !== ref.sentences.length);

/* 9. 课程页只剩默写与跟读两个入口 */
const V = context.AppViews;
ok('页面视图接口已暴露', !!V);
const lessonHtml = V.lesson('bk1', 'u1', 'l1', new URLSearchParams());
ok('课程页含单词默写入口', lessonHtml.indexOf('dictation-lesson') >= 0);
ok('课程页含课文跟读入口', lessonHtml.indexOf('shadow-text') >= 0);
ok('课程页已移除句子抄写', lessonHtml.indexOf('句子抄写') < 0 && lessonHtml.indexOf('data-mode="copy"') < 0);
ok('课程页无逐个新增内容按钮', lessonHtml.indexOf('practice-one') < 0 || lessonHtml.indexOf('add-item') < 0);
ok('课程页头部分为信息与操作两栏', lessonHtml.indexOf('lesson-hero-main') >= 0 && lessonHtml.indexOf('lesson-actions') >= 0);
/* 分类型默写：单词/短语/句子 + 课文跟读，共 4 个快捷入口 */
ok('课程页四个操作入口（分类型默写 + 跟读）', (lessonHtml.match(/class="quick-action"/g) || []).length === 4);
ok('课程页含分类型默写入口', ['word', 'phrase', 'sentence'].every(function (t) {
  return lessonHtml.indexOf('data-action="dictation-lesson" data-type="' + t + '"') >= 0;
}));
ok('默写入口携带课程路径', lessonHtml.indexOf('data-book="bk1" data-unit="u1"') >= 0);
const cssText = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
ok('课程头部使用两栏布局', /\.lesson-hero\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(300px/.test(cssText));

/* 10. 学习端教材管理页只读 */
const manageHtml = V.manage();
ok('教材管理页为只读查看页', manageHtml.indexOf('查看教材的单元与内容') >= 0 && manageHtml.indexOf('返回我的教材') >= 0);
ok('教材管理页无新增单元', manageHtml.indexOf('add-unit') < 0);
ok('教材管理页无新增课程', manageHtml.indexOf('add-lesson') < 0);
ok('教材管理页无新增内容', manageHtml.indexOf('add-item') < 0);
ok('教材管理页无删除/编辑操作', manageHtml.indexOf('delete-item') < 0 && manageHtml.indexOf('edit-item') < 0 && manageHtml.indexOf('move-item') < 0);
ok('教材管理页仍可浏览单元课程', manageHtml.indexOf('Unit 1') >= 0 && manageHtml.indexOf('Lesson 1') >= 0);

/* 11. 设置页去掉服务端同步并加保存按钮 */
const settingsHtml = V.settings();
ok('设置页无服务端同步区块', settingsHtml.indexOf('服务端同步') < 0 && settingsHtml.indexOf('api-connect') < 0);
ok('设置页无 API 地址输入', settingsHtml.indexOf('api-base') < 0);
ok('设置页含保存设置按钮', settingsHtml.indexOf('save-settings') >= 0 && settingsHtml.indexOf('保存设置') >= 0);
ok('设置页保留朗读与音效设置', settingsHtml.indexOf('英语朗读') >= 0 && settingsHtml.indexOf('键盘打字音效') >= 0);

/* 12. 退出默写回到原课程 */
E.start('l1');
ok('启动后进入默写页', context.location.hash === '#/dictation');
E.exit();
ok('关闭默写回到原课程路径', context.location.hash === '#/lesson/bk1/u1/l1');
ok('退出后清空默写状态', E.state() === null);

/* 13. 自动聚焦、中文默写后朗读、虚拟键盘与换肤 */
E.start('l1');
E.renderQuestion();
E.focus();
ok('默写框可自动聚焦', elements['dict-input'].focused > 0);
const zhSt = E.state();
zhSt.cue = 'zh'; zhSt.spoken = true; zhSt.submitted = false; zhSt.input = 'morning'; zhSt.showAnswer = false; zhSt.hint = false;
spoken.length = 0;
E.submit();
ok('中文默写正确后朗读单词', spoken.indexOf('morning') >= 0);
E.keyboard();
const kb = elements['virtual-keyboard'].innerHTML;
ok('虚拟键盘含字母键', kb.indexOf('data-key="q"') >= 0 && kb.indexOf('data-key="z"') >= 0);
ok('虚拟键盘含空格/删除/提交键', kb.indexOf('vk-space') >= 0 && kb.indexOf('vk-backspace') >= 0 && kb.indexOf('vk-enter') >= 0);
ok('虚拟键盘含换肤入口', kb.indexOf('vk-skin') >= 0 && kb.indexOf('奶油黄') >= 0);
const kbSt = E.state();
kbSt.submitted = false; kbSt.locked = false; kbSt.input = '';
E.typeKey('m'); E.typeKey('o');
ok('点按字母键写入输入框', kbSt.input === 'mo' && elements['dict-input'].value === 'mo');
E.backspace();
ok('退格键删除末字符', kbSt.input === 'm');
context.Store.updateSettings({ keyboardSkin: 'mint' });
E.keyboard();
ok('键盘皮肤可切换', elements['virtual-keyboard'].className.indexOf('vk-skin-mint') >= 0);
ok('键盘皮肤已保存', context.Store.currentUser().settings.keyboardSkin === 'mint');

/* 14. 跟读语速快捷键与逐词高亮 */
handlers.click.slice().forEach(function (fn) {
  fn({ target: { dataset: { action: 'shadow-text', lesson: 'l1' }, closest() { return this; } }, preventDefault() {} });
});
ok('进入跟读页', context.location.hash === '#/shadow');
const SH = context.ShadowEngine;
ok('跟读引擎已暴露', !!SH);
const shadowHtml = SH.view();
ok('跟读文本按词拆分', shadowHtml.indexOf('id="shadow-text"') >= 0 && (shadowHtml.match(/class="word-token"/g) || []).length >= 4);
ok('跟读页显示语速与快捷键提示', shadowHtml.indexOf('shadow-rate') >= 0 && shadowHtml.indexOf('[ / ]') >= 0);
const rateBefore = context.Store.currentUser().settings.rate;
handlers.keydown.slice().forEach(function (fn) { fn({ key: ']', target: { id: '' }, preventDefault() {} }); });
ok('快捷键 ] 提高语速', context.Store.currentUser().settings.rate === Math.round((rateBefore + 0.1) * 10) / 10);
handlers.keydown.slice().forEach(function (fn) { fn({ key: '[', target: { id: '' }, preventDefault() {} }); });
ok('快捷键 [ 降低语速', context.Store.currentUser().settings.rate === rateBefore);
const tokens = [0, 1, 2].map(function () {
  const classes = [];
  return { classes: classes, classList: { add(c) { if (classes.indexOf(c) < 0) classes.push(c); }, remove(c) { const i = classes.indexOf(c); if (i >= 0) classes.splice(i, 1); }, contains(c) { return classes.indexOf(c) >= 0; } } };
});
context.document.querySelectorAll = function (sel) { return sel === '#shadow-text .word-token' ? tokens : []; };
SH.highlight(1);
ok('朗读到第 2 个词时高亮该词', !tokens[0].classList.contains('speaking') && tokens[1].classList.contains('speaking'));
SH.highlight(-1);
ok('朗读结束清除高亮', tokens.every(function (t) { return !t.classList.contains('speaking'); }));

/* 15. 单词落在书写线上 + 绿对红错 */
E.start('l1');
const writeSt = E.state();
writeSt.cue = 'audio'; writeSt.spoken = true; writeSt.submitted = false; writeSt.locked = false;
writeSt.showAnswer = false; writeSt.hint = false; writeSt.input = 'morn';
E.renderQuestion();
const writeHtml = elements['dict-area'].innerHTML;
ok('书写区包含输入捕获框与书写线容器', writeHtml.indexOf('dict-writing') >= 0 && writeHtml.indexOf('id="dict-lines-root"') >= 0);
const lineHtml = E.linesHTML();
ok('已输入的词落在书写线上', lineHtml.indexOf('class="dict-word">morn<') >= 0 || lineHtml.indexOf('>morn<') >= 0);
ok('未完成词显示光标', lineHtml.indexOf('dict-caret') >= 0);
writeSt.input = 'morning'; E.renderQuestion();
const doneLine = E.linesHTML();
ok('输入完整时书写线标记 done', doneLine.indexOf('dict-line done') >= 0);
ok('输入完整时光标移到末尾或隐藏', doneLine.indexOf('dict-caret') < 0 || doneLine.indexOf('dict-line done') >= 0);
writeSt.submitted = true; writeSt.submittedCorrect = true; writeSt.locked = true;
E.renderQuestion();
ok('提交正确后书写线为绿色', E.linesHTML().indexOf('dict-line correct') >= 0);
writeSt.submitted = true; writeSt.submittedCorrect = false; writeSt.locked = false; writeSt.input = 'moring';
E.renderQuestion();
const wrongLine = E.linesHTML();
ok('提交错误后错误词书写线为红色', wrongLine.indexOf('dict-line wrong') >= 0);
ok('错误反馈提示可修改重交', elements['dict-area'].innerHTML.indexOf('可直接修改后重新提交') >= 0);
ok('答错后输入框不锁定', elements['dict-input'].disabled === false);

/* 16. 答错后可删除回退、重新提交不重复计数 */
const retrySt = E.state();
const wrongBefore = retrySt.wrong;
E.backspace();
ok('答错后退格逐字删并保留判错态', retrySt.submitted === true && retrySt.input === 'moring'.slice(0, -1) && retrySt.retyping === true);
retrySt.input = 'moring';
E.submit();
ok('答错计入一次错误', retrySt.submitted === true && retrySt.wrong === wrongBefore + 1);
E.submit();
ok('重新提交仍判错但不重复计分', retrySt.submitted === true && retrySt.wrong === wrongBefore + 1);
E.typeKey('n');
ok('再次输入仍保留判错态并追加字符', retrySt.submitted === true && retrySt.input === 'moringn');

/* 16b. 单词不换行、书写线加宽、虚拟键不依赖输入框节点 */
const wordCss = (cssText.match(/\.dict-word\s*\{[^}]*\}/) || [''])[0];
ok('书写单词不换行', wordCss.indexOf('white-space: nowrap') >= 0 && wordCss.indexOf('word-break: break-all') < 0);
const noWrapSt = E.state();
noWrapSt.input = 'morning'; noWrapSt.submitted = false; noWrapSt.locked = false;
E.renderQuestion();
const wideHtml = E.linesHTML();
const lineWidthCh = Number((wideHtml.match(/style="width:calc\((\d+)ch/) || [0, 0])[1]);
ok('书写线用 ch 单位按字符数加宽（随字号自动缩放）', lineWidthCh === 7);
const origGet = context.document.getElementById;
context.document.getElementById = function (id) { return id === 'dict-input' ? null : origGet(id); };
noWrapSt.input = 'abc';
E.backspace();
ok('无输入框节点时删除键仍生效', noWrapSt.input === 'ab');
E.typeKey('c');
ok('无输入框节点时字母键仍生效', noWrapSt.input === 'abc');
context.document.getElementById = origGet;

/* 17. Ctrl+Enter 显示/隐藏答案切换 */
E.start('l1');
const ansSt = E.state();
ansSt.spoken = true;
E.showAnswer();
ok('显示答案后状态为 true', ansSt.showAnswer === true && elements['dict-area'].innerHTML.indexOf('隐藏答案') >= 0);
E.hideAnswer();
ok('再次调用隐藏答案', ansSt.showAnswer === false && elements['dict-area'].innerHTML.indexOf('正确答案') < 0);
E.showAnswer();
const allHandlers = handlers.keydown.slice();
allHandlers.forEach(function (fn) {
  fn({ key: 'Enter', ctrlKey: true, target: { id: 'dict-input' }, preventDefault() {} });
});
ok('Ctrl+Enter 再次按下隐藏答案', ansSt.showAnswer === false);
ok('快捷键文案标注显示/隐藏', E.view().indexOf('显示/隐藏答案') >= 0);

/* 18. 物理键盘按下映射虚拟键反馈 */
const kbRoot = elements['virtual-keyboard'];
const flashed = [];
kbRoot.querySelectorAll = function (sel) {
  if (sel.indexOf('vk-key') < 0) return [];
  return ['a', 'q', 'z'].map(function (ch) {
    const classes = [];
    return {
      dataset: { key: ch, action: 'vk-key' },
      classList: {
        add(c) { if (classes.indexOf(c) < 0) classes.push(c); flashed.push(ch + ':' + c); },
        remove(c) { const i = classes.indexOf(c); if (i >= 0) classes.splice(i, 1); },
        contains(c) { return classes.indexOf(c) >= 0; }
      }
    };
  });
};
const mapped = E.flashKey('A');
ok('物理键 A 映射到虚拟键并加按下样式', !!mapped && flashed.indexOf('a:vk-pressed') >= 0);
ok('未知按键不产生映射', E.flashKey('Control') === null);

/* 19. 输错后点删除键直接删内容并回焦，无需先点输入框 */
E.start('l1');
const delSt = E.state();
delSt.cue = 'audio'; delSt.spoken = true; delSt.submitted = true; delSt.submittedCorrect = false;
delSt.locked = false; delSt.input = 'moring'; delSt.showAnswer = false; delSt.hint = false;
E.renderQuestion();
const wrongAfterSubmitHtml = elements['dict-area'].innerHTML;
ok('答错后显示错误反馈与下一题按钮', wrongAfterSubmitHtml.indexOf('可直接修改后重新提交') >= 0 &&
  wrongAfterSubmitHtml.indexOf('data-action="dictation-next"') >= 0);
const focusBefore = elements['dict-input'].focused || 0;
E.backspace();
ok('点删除键直接删末字符', delSt.input === 'morin');
ok('删除后保留判错态与红框', delSt.submitted === true && delSt.retyping === true &&
  elements['dict-area'].innerHTML.indexOf('可直接修改后重新提交') >= 0);
const fixedHtml = elements['dict-area'].innerHTML;
ok('删除后仍显示重新提交按钮', fixedHtml.indexOf('可直接修改后重新提交') >= 0 &&
  fixedHtml.indexOf('data-action="dictation-submit"') >= 0 && fixedHtml.indexOf('重新提交') >= 0);
ok('删除后自动聚焦输入框', (elements['dict-input'].focused || 0) > focusBefore);
const physSt = E.state();
physSt.input = 'mornin'; physSt.submitted = false; physSt.locked = false;
let backspacePrevented = false;
handlers.keydown.slice().forEach(function (fn) {
  fn({ key: 'Backspace', target: { id: 'virtual-keyboard' }, ctrlKey: false, metaKey: false, altKey: false,
       preventDefault() { backspacePrevented = true; } });
});
ok('焦点不在输入框时物理退格直接删除', physSt.input === 'morni' && backspacePrevented);

/* 20. 走真实按钮点击链路：点虚拟删除键直接删内容 */
E.start('l1');
const clickSt = E.state();
clickSt.cue = 'audio'; clickSt.spoken = true; clickSt.submitted = true; clickSt.submittedCorrect = false;
clickSt.locked = false; clickSt.input = 'rrr'; clickSt.showAnswer = false; clickSt.hint = false;
E.renderQuestion();
const delBtn = { dataset: { action: 'vk-backspace' }, tagName: 'BUTTON', closest() { return this; } };
let clickPrevented = false;
handlers.click.slice().forEach(function (fn) {
  fn({ target: delBtn, preventDefault() { clickPrevented = true; } });
});
ok('走点击链路点删除键删末字符', clickSt.input === 'rr');
ok('走点击链路后保留判错态与红框', clickSt.submitted === true && clickSt.retyping === true &&
  elements['dict-area'].innerHTML.indexOf('可直接修改后重新提交') >= 0);
ok('走点击链路后错误标记仍在', elements['dict-area'].innerHTML.indexOf('char-bad') >= 0);
ok('点击链路被正常拦截', clickPrevented);

/* 21. 答错后「清空重输」一键清空 */
E.start('l1');
const clearSt = E.state();
clearSt.cue = 'audio'; clearSt.spoken = true; clearSt.submitted = true; clearSt.submittedCorrect = false;
clearSt.locked = false; clearSt.input = 'rrr'; clearSt.showAnswer = false; clearSt.hint = false;
E.renderQuestion();
ok('答错反馈含清空重输按钮', elements['dict-area'].innerHTML.indexOf('dictation-clear') >= 0);
const clearBtn = { dataset: { action: 'dictation-clear' }, tagName: 'BUTTON', closest() { return this; } };
handlers.click.slice().forEach(function (fn) {
  fn({ target: clearBtn, preventDefault() {} });
});
ok('点击清空重输清空输入', clearSt.input === '');
ok('清空后退出判错态', clearSt.submitted === false);
ok('清空后错误反馈消失', elements['dict-area'].innerHTML.indexOf('可直接修改后重新提交') < 0);

/* 22b. 答对停留时长可配置 */
ok('默认停留时长为 1800ms', context.Store.currentUser().settings.answerHold === 1800);
context.Store.updateSettings({ answerHold: 2500 });
ok('停留时长可保存', context.Store.currentUser().settings.answerHold === 2500);
const holdHtml = V.settings();
ok('设置页含停留时长控件', holdHtml.indexOf('data-setting="answerHold"') >= 0 && holdHtml.indexOf('答对后停留') >= 0);
ok('停留时长标签显示秒数', holdHtml.indexOf('2.5s') >= 0);

/* 22c. 默写「上一题」回退 */
E.start('l1');
const backSt = E.state();
E.renderQuestion();
ok('默写页含上一题按钮', elements['dict-area'].innerHTML.indexOf('dictation-prev') >= 0);
// 在第 2 题回退到第 1 题
backSt.index = 1; backSt.input = 'hello'; backSt.submitted = true; backSt.locked = false;
E.prev();
ok('同阶段回退到上一题', backSt.index === 0 && backSt.phaseIndex === 0);
ok('回退后清空当前输入与判分态', backSt.input === '' && backSt.submitted === false && backSt.locked === false);
// 在短语阶段第 1 题回退到单词阶段最后一题
backSt.phaseIndex = 1; backSt.index = 0;
E.prev();
ok('跨阶段回退到上一阶段最后一题', backSt.phaseIndex === 0 && backSt.index === 1);
// 第一题第一阶段回退无变化
backSt.phaseIndex = 0; backSt.index = 0; backSt.input = 'abc';
E.prev();
ok('开头回退不越界', backSt.phaseIndex === 0 && backSt.index === 0 && backSt.input === 'abc');

/* 22. 多词默写：光标只在按空格后移动到下一格，拼对第一个词不自动跳 */
function caretSlotIndex(html) {
  const slots = html.split('class="dict-slot');
  for (let i = 1; i < slots.length; i++) if (slots[i].indexOf('dict-caret') >= 0) return i - 1;
  return -1;
}
E.start('l1');
const cursorSt = E.state();
cursorSt.phaseIndex = 1; cursorSt.index = 0; // good morning 两个词
cursorSt.cue = 'audio'; cursorSt.spoken = true; cursorSt.submitted = false;
cursorSt.locked = false; cursorSt.showAnswer = false; cursorSt.hint = false;
cursorSt.input = '';
E.renderQuestion();
ok('多词空输入时光标在第一格', caretSlotIndex(E.linesHTML()) === 0);
cursorSt.input = 'good';
E.renderQuestion();
ok('第一个词拼对但未按空格，光标不自动跳到第二格', caretSlotIndex(E.linesHTML()) === 0);
cursorSt.input = 'good ';
E.renderQuestion();
ok('按空格后光标移动到第二格', caretSlotIndex(E.linesHTML()) === 1);
cursorSt.input = 'good morning';
E.renderQuestion();
ok('输完两个词后仍停在最后一格', caretSlotIndex(E.linesHTML()) === 1);
ok('两词各自独立成格', (E.linesHTML().match(/dict-line(?=[ "])/g) || []).length === 2);

/* 22d. 答错后回车清空输入并停留在当前题 */
E.start('l1');
const enterSt = E.state();
enterSt.phaseIndex = 0; enterSt.index = 0; enterSt.cue = 'audio'; enterSt.spoken = true;
enterSt.submitted = true; enterSt.submittedCorrect = false; enterSt.locked = false;
enterSt.input = 'moring'; enterSt.showAnswer = false; enterSt.hint = false;
E.renderQuestion();
handlers.keydown.slice().forEach(function (fn) {
  fn({ key: 'Enter', target: { id: 'dict-input' }, preventDefault() {} });
});
ok('答错后按回车清空输入', enterSt.input === '');
ok('答错后按回车不跳下一题', enterSt.index === 0 && enterSt.phaseIndex === 0);
ok('答错后按回车退出判错态', enterSt.submitted === false && enterSt.locked === false);
ok('答错后按回车错误反馈消失', elements['dict-area'].innerHTML.indexOf('可直接修改后重新提交') < 0);
enterSt.submitted = true; enterSt.submittedCorrect = false; enterSt.locked = false; enterSt.input = 'moring';
E.renderQuestion();
const enterBtn = { dataset: { action: 'vk-enter' }, tagName: 'BUTTON', closest() { return this; } };
handlers.click.slice().forEach(function (fn) { fn({ target: enterBtn, preventDefault() {} }); });
ok('虚拟键盘回车同样清空输入', enterSt.input === '');
ok('虚拟键盘回车同样不跳下一题', enterSt.index === 0 && enterSt.phaseIndex === 0);

/* 23. 答错后逐字删：保留红框、错误标记实时更新、可重新提交 */
function answerLineOf(html) {
  const m = html.match(/<div class="answer-line"(?: id="dict-answer-line")?>([\s\S]*?)<\/div>/);
  return m ? m[1] : '';
}
E.start('l1');
const keepSt = E.state();
keepSt.phaseIndex = 0; keepSt.index = 0; keepSt.cue = 'audio'; keepSt.spoken = true;
keepSt.input = 'moring'; keepSt.showAnswer = false; keepSt.hint = false;
E.submit();
ok('真实提交答错并进入判错态', keepSt.submitted === true && keepSt.submittedCorrect === false && keepSt.locked === false);
const keepBefore = answerLineOf(elements['dict-area'].innerHTML);
ok('答错红框初始含逐字符错误标记', keepBefore.indexOf('char-bad') >= 0);
E.backspace();
ok('答错后虚拟删除逐字删末字符', keepSt.input === 'morin');
ok('答错后删除保留红框不退出判错态', keepSt.submitted === true && elements['dict-area'].innerHTML.indexOf('可直接修改后重新提交') >= 0);
ok('答错后删除进入重输态', keepSt.retyping === true);
ok('红框错误标记跟随输入更新', answerLineOf(elements['dict-area'].innerHTML) !== keepBefore);
ok('重输态显示重新提交按钮', elements['dict-area'].innerHTML.indexOf('重新提交') >= 0 && elements['dict-area'].innerHTML.indexOf('data-action="dictation-submit"') >= 0);
const keepAfterVirtual = answerLineOf(elements['dict-area'].innerHTML);
// 物理退格：模拟焦点在输入框内按退格，浏览器改 value 后触发 input 事件
const liveInp = elements['dict-input'];
liveInp.value = 'mori'; liveInp.dataset.len = '5';
handlers.input.slice().forEach(function (fn) { fn({ target: liveInp }); });
ok('物理退格逐字删末字符', keepSt.input === 'mori');
ok('物理退格保留红框与重输态', keepSt.submitted === true && keepSt.retyping === true);
ok('物理退格后红框标记同步更新', answerLineOf(elements['dict-area'].innerHTML) !== keepAfterVirtual);
// 重输态点「重新提交」应重新判分，且不重复计错
const wrongKeepBefore = keepSt.wrong;
const resubmitBtn = { dataset: { action: 'dictation-submit' }, tagName: 'BUTTON', closest() { return this; } };
handlers.click.slice().forEach(function (fn) { fn({ target: resubmitBtn, preventDefault() {} }); });
ok('重新提交后仍判错但不重复计错', keepSt.submitted === true && keepSt.submittedCorrect === false && keepSt.wrong === wrongKeepBefore);
ok('重新提交后退出重输态', keepSt.retyping === false);
// 「清空重输」仍一次性清空并退出判错态
keepSt.submitted = true; keepSt.submittedCorrect = false; keepSt.locked = false; keepSt.retyping = true; keepSt.input = 'mori';
E.renderQuestion();
const clearAgain = { dataset: { action: 'dictation-clear' }, tagName: 'BUTTON', closest() { return this; } };
handlers.click.slice().forEach(function (fn) { fn({ target: clearAgain, preventDefault() {} }); });
ok('清空重输仍一次性清空并退出判错态', keepSt.input === '' && keepSt.submitted === false && keepSt.retyping === false);

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
