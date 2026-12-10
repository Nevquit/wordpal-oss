/*
 * 管理端学员行为可视化单测（Node + vm）。
 *  - 模块从 /stats/admin/activity 加载全员学习行为汇总
 *  - 三种视图：时间趋势 / 学员排行 / 行为类型分布，可切换
 *  - 图表为内联 SVG（折线 + 条形），含真实姓名与数值
 *  - 顶部 tab 入口与刷新/天数切换接线
 * 运行：node tests/admin-activity.test.js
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

const ACTIVITY = {
  summary: { students: 2, activeStudents: 2, minutes: 35, practice: 35, attempts: 35, accuracy: 74 },
  trend: { days: 7, items: [
    { date: '2026-12-03', label: '12/03', minutes: 10, practice: 10, reviews: 0, exams: 0, accuracy: 80 },
    { date: '2026-12-04', label: '12/04', minutes: 25, practice: 25, reviews: 4, exams: 1, accuracy: 70 }
  ] },
  ranking: [
    { userId: 'u1', name: '张三', minutes: 30, practice: 30, attempts: 30, accuracy: 77 },
    { userId: 'u2', name: '李四', minutes: 5, practice: 5, attempts: 5, accuracy: 60 }
  ],
  distribution: { practice: 35, reviews: 4, exams: 1, correct: 26, wrong: 9 }
};
const calls = [];
function buildContext() {
  const ctx = {
    console, setTimeout, clearTimeout, Date, Math, JSON, Promise, encodeURIComponent,
    document: { getElementById() { return null; } },
    AdminAuth: {
      request(url) { calls.push(url); return Promise.resolve({ data: ACTIVITY }); }
    },
    ConsoleApp: { renderCurrent() {} }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('admin/activity-view.js'), ctx, { filename: 'admin/activity-view.js' });
  return ctx;
}

(async function () {
  console.log('\n=== 学员行为可视化单测 ===\n');
  const ctx = buildContext();
  const AV = ctx.ActivityView;
  ok('ActivityView 已挂载', !!AV && typeof AV.renderHTML === 'function');
  ok('暴露三种视图', AV.VIEWS.map(function (v) { return v.key; }).join(',') === 'trend,ranking,distribution');

  await AV.reload();
  ok('从 admin 行为接口加载', calls.some(function (u) { return u.indexOf('/stats/admin/activity') >= 0; }));

  // 时间趋势视图（默认）
  let html = AV.renderHTML();
  ok('默认时间趋势视图', html.indexOf('每日学习时长') >= 0);
  ok('趋势为折线 SVG', html.indexOf('<polyline') >= 0 && html.indexOf('activity-chart') >= 0);
  ok('顶部含三种视图切换', html.indexOf('data-view="trend"') >= 0 && html.indexOf('data-view="ranking"') >= 0 && html.indexOf('data-view="distribution"') >= 0);
  ok('含学员数概览', html.indexOf('学员数') >= 0 && html.indexOf('累计时长') >= 0);
  ok('含天数切换', html.indexOf('data-days="7"') >= 0 && html.indexOf('data-days="30"') >= 0);
  ok('含刷新入口', html.indexOf('activity-refresh') >= 0);

  // 学员排行视图
  AV.setView('ranking');
  html = AV.renderHTML();
  ok('切换到学员排行', html.indexOf('学员学习时长排行') >= 0);
  ok('排行显示真实姓名', html.indexOf('张三') >= 0 && html.indexOf('李四') >= 0);
  ok('排行显示正确率', html.indexOf('正确率 77%') >= 0);
  ok('排行为条形 SVG', html.indexOf('<rect') >= 0);

  // 行为类型分布视图
  AV.setView('distribution');
  html = AV.renderHTML();
  ok('切换到行为类型分布', html.indexOf('行为类型分布') >= 0);
  ok('分布含练习/复习/考试/答对/答错', ['练习', '复习', '考试', '答对', '答错'].every(function (k) { return html.indexOf(k) >= 0; }));

  // 天数切换重新加载
  calls.length = 0;
  AV.setDays(30);
  await new Promise(function (r) { setTimeout(r, 20); });
  ok('天数切换触发重新加载', calls.some(function (u) { return u.indexOf('days=30') >= 0; }));

  // admin/app.js 接线
  const appjs = read('admin/app.js');
  const htmlFile = read('admin/index.html');
  ok('管理后台含学员行为 tab', appjs.indexOf('>学员行为<') >= 0);
  ok('管理后台引入 activity-view 脚本', htmlFile.indexOf('activity-view.js') >= 0);
  ok('app 处理视图切换动作', /case 'activity-view'/.test(appjs) && /case 'activity-days'/.test(appjs));

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
