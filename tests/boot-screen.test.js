/*
 * 学习端宠物主题加载页单测（Node + vm）。
 * 覆盖：index.html 嵌入与脚本顺序；提示语轮播；淡出类与移除；重复 hide 幂等。
 * 运行：node tests/boot-screen.test.js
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

function makeContext() {
  const timers = [], intervals = [], events = {};
  const elements = {};
  let removed = false;
  function makeEl(id) {
    const classes = {};
    return {
      id, textContent: '', classes,
      classList: {
        add(c) { classes[c] = true; },
        remove(c) { delete classes[c]; },
        contains(c) { return !!classes[c]; }
      },
      parentNode: { removeChild() { removed = true; } }
    };
  }
  elements['boot-screen'] = makeEl('boot-screen');
  elements['boot-tip'] = makeEl('boot-tip');
  const context = {
    console, Date, Math, JSON, String,
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout(id) { if (id) timers[id - 1] = null; },
    setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval(id) { if (id) intervals[id - 1] = null; },
    document: {
      readyState: 'loading',
      getElementById(id) { return elements[id] || null; }
    },
    addEventListener(type, fn) { events[type] = fn; }
  };
  context.window = context;
  context.global = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'boot-screen.js'), 'utf8'), context, { filename: 'js/boot-screen.js' });
  return { context, elements, timers, intervals, events, removed: () => removed, flushLast() {
    for (let i = timers.length - 1; i >= 0; i--) {
      if (timers[i]) { const t = timers[i]; timers[i] = null; t.fn(); return t; }
    }
    return null;
  } };
}

function main() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok('首页包含加载遮罩', html.indexOf('id="boot-screen"') >= 0);
  ok('首页包含宠物吉祥物', html.indexOf('class="boot-pet"') >= 0 && html.indexOf('ABC') >= 0);
  ok('加载脚本先于其他脚本', html.indexOf('js/boot-screen.js') < html.indexOf('js/core.js'));
  ok('提示语容器存在', html.indexOf('id="boot-tip"') >= 0);
  ok('静态资源已升版本', /js\/app\.js\?v=\d{8}[a-z]/.test(html));

  const h = makeContext();
  const api = h.context.BootScreen;
  ok('暴露 BootScreen', !!api && typeof api.hide === 'function');
  ok('提示语数量', api.TIPS.length === 4);
  ok('首条提示已渲染', h.elements['boot-tip'].textContent === api.TIPS[0]);
  ok('监听 window.load', typeof h.events.load === 'function');
  ok('注册轮播定时器', h.intervals.length === 1 && h.intervals[0].ms === 1100);

  h.intervals[0].fn();
  ok('提示语轮播', h.elements['boot-tip'].textContent === api.TIPS[1]);
  api.setMessage('正在布置宠物小屋');
  ok('自定义提示语', h.elements['boot-tip'].textContent === '正在布置宠物小屋');

  api.hide();
  ok('淡出添加 is-hidden', h.elements['boot-screen'].classList.contains('is-hidden'));
  ok('hide 幂等', (function () { const before = h.timers.filter(Boolean).length; api.hide(); return h.timers.filter(Boolean).length === before; })());
  const removal = h.flushLast();
  ok('淡出后移除节点', removal && removal.ms === 450 && h.removed());

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
