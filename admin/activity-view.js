/* 统一管理后台 · 学员学习行为可视化（渲染 + 视图切换）。
 * 数据源：GET /stats/admin/activity?days=N（基于全部学员 study_logs）。
 * 三种视图：时间趋势 / 学员排行 / 行为类型分布，可切换。
 * 挂 window.ActivityView = { renderHTML, reload, setView, bind, state }。
 */
(function (root) {
  'use strict';
  const VIEWS = [
    { key: 'trend', label: '时间趋势' },
    { key: 'ranking', label: '学员排行' },
    { key: 'distribution', label: '行为类型分布' }
  ];
  const palette = ['var(--mint)', 'var(--sky)', 'var(--sun)', 'var(--grape, #a98bff)', 'var(--coral)'];

  let State = { data: null, view: 'trend', days: 7, loaded: false, busy: false, error: '' };

  function A() { return root.AdminAuth; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rerender() {
    if (root.ConsoleApp && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent();
  }

  async function reload() {
    State.busy = true; State.error = '';
    try {
      const r = await A().request('/stats/admin/activity?days=' + State.days);
      State.data = (r && r.data) || r || null;
      State.loaded = true;
    } catch (e) {
      State.error = e.message || '加载学员行为数据失败';
      State.data = null;
      State.loaded = true;
    }
    State.busy = false;
    return State.data;
  }
  function setView(view) {
    if (VIEWS.some(function (v) { return v.key === view; })) { State.view = view; rerender(); }
  }
  function setDays(days) {
    const n = Number(days);
    if ([7, 14, 30].indexOf(n) >= 0) { State.days = n; reload().then(rerender); }
  }

  // 横向条形图（用于学员排行 / 行为分布）：返回 SVG
  function barsHTML(items, opts) {
    opts = opts || {};
    if (!items.length) return '<div class="empty">暂无数据</div>';
    const max = Math.max.apply(null, items.map(function (i) { return i.value; })) || 1;
    const rowH = 34, labelW = opts.labelW || 120, chartW = 420, pad = 8;
    const h = items.length * rowH + pad * 2;
    const w = labelW + chartW + 60;
    let s = '<svg class="activity-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img">';
    items.forEach(function (it, i) {
      const y = pad + i * rowH;
      const bw = Math.round((it.value / max) * chartW);
      s += '<text x="' + (labelW - 6) + '" y="' + (y + 17) + '" text-anchor="end" class="chart-label">' + esc(it.label) + '</text>';
      s += '<rect x="' + labelW + '" y="' + (y + 4) + '" width="' + bw + '" height="18" rx="6" fill="' + (it.color || palette[i % palette.length]) + '"/>';
      s += '<text x="' + (labelW + bw + 8) + '" y="' + (y + 17) + '" class="chart-value">' + esc(it.display != null ? it.display : it.value) + '</text>';
    });
    return s + '</svg>';
  }

  // 折线图（时间趋势）：按天展示学习时长（分钟）
  function lineHTML(items) {
    if (!items.length) return '<div class="empty">暂无数据</div>';
    const w = 640, h = 240, padL = 42, padB = 34, padT = 16, padR = 16;
    const max = Math.max.apply(null, items.map(function (i) { return i.minutes; })) || 1;
    const innerW = w - padL - padR, innerH = h - padT - padB;
    const step = items.length > 1 ? innerW / (items.length - 1) : 0;
    const pts = items.map(function (it, i) {
      return { x: padL + i * step, y: padT + innerH - (it.minutes / max) * innerH, v: it.minutes, label: it.label };
    });
    let s = '<svg class="activity-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img">';
    s += '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (w - padR) + '" y2="' + (padT + innerH) + '" class="chart-axis"/>';
    s += '<text x="4" y="' + (padT + 10) + '" class="chart-label">' + max + '分</text>';
    s += '<text x="4" y="' + (padT + innerH) + '" class="chart-label">0</text>';
    s += '<polyline fill="none" stroke="var(--mint)" stroke-width="3" points="' +
      pts.map(function (p) { return p.x + ',' + p.y; }).join(' ') + '"/>';
    pts.forEach(function (p) {
      s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4" fill="var(--mint)"><title>' + esc(p.label) + ' ' + p.v + '分钟</title></circle>';
      s += '<text x="' + p.x + '" y="' + (h - 10) + '" text-anchor="middle" class="chart-label">' + esc(p.label) + '</text>';
    });
    return s + '</svg>';
  }

  function summaryHTML(s) {
    if (!s) return '';
    const boxes = [
      [s.students, '学员数'], [s.activeStudents, '有学习记录'],
      [s.minutes + ' 分', '累计时长'], [s.practice, '练习次数'],
      [s.attempts, '答题次数'], [s.accuracy + '%', '正确率']
    ];
    return '<div class="activity-summary">' + boxes.map(function (b) {
      return '<div class="card activity-stat"><b>' + esc(b[0]) + '</b><span class="small muted">' + esc(b[1]) + '</span></div>';
    }).join('') + '</div>';
  }

  function renderHTML() {
    let head = '<div class="page-head"><div><div class="row"><h1 class="mb-0">学员行为</h1>' +
      '<span class="sticker green">学习日志</span></div>' +
      '<p class="subtitle mt-8">基于全体学员的学习行为日志（时长 / 练习 / 答题 / 复习 / 考试）</p></div>' +
      '<button class="btn btn-soft btn-sm" data-action="activity-refresh">刷新</button></div>';
    if (State.busy || !State.loaded) return head + '<div class="empty">正在加载学员行为数据…</div>';
    if (State.error) return head + '<div class="feedback wrong">' + esc(State.error) + '</div>';
    if (!State.data) return head + '<div class="empty">暂无学员行为数据</div>';
    const d = State.data;
    const tabs = '<div class="activity-tabs">' + VIEWS.map(function (v) {
      return '<button class="btn ' + (State.view === v.key ? 'btn-primary' : 'btn-soft') + ' btn-sm" ' +
        'data-action="activity-view" data-view="' + v.key + '">' + v.label + '</button>';
    }).join('') + '</div>';
    const days = '<div class="activity-days">' + [7, 14, 30].map(function (n) {
      return '<button class="chip ' + (State.days === n ? 'primary' : '') + '" data-action="activity-days" data-days="' + n + '">' + n + ' 天</button>';
    }).join('') + '</div>';
    let chart = '';
    if (State.view === 'trend') {
      chart = '<h3 class="mt-16">每日学习时长（分钟）</h3>' + lineHTML((d.trend && d.trend.items) || []);
    } else if (State.view === 'ranking') {
      const items = (d.ranking || []).map(function (r) {
        return { label: r.name, value: r.minutes, display: r.minutes + ' 分 · 正确率 ' + r.accuracy + '%' };
      });
      chart = '<h3 class="mt-16">学员学习时长排行</h3>' + barsHTML(items);
    } else {
      const ds = d.distribution || {};
      const items = [
        { label: '练习', value: ds.practice || 0, color: palette[0] },
        { label: '复习', value: ds.reviews || 0, color: palette[1] },
        { label: '考试', value: ds.exams || 0, color: palette[2] },
        { label: '答对', value: ds.correct || 0, color: palette[3] },
        { label: '答错', value: ds.wrong || 0, color: palette[4] }
      ];
      chart = '<h3 class="mt-16">行为类型分布（次数）</h3>' + barsHTML(items, { labelW: 80 });
    }
    return head + summaryHTML(d.summary) + '<div class="activity-toolbar">' + tabs + days + '</div>' + chart;
  }

  function bind() { /* 事件由 app.js 全局委托处理 */ }

  function state() { return State; }

  const api = { renderHTML: renderHTML, reload: reload, setView: setView, setDays: setDays, bind: bind, state: state,
    barsHTML: barsHTML, lineHTML: lineHTML, VIEWS: VIEWS };
  root.ActivityView = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
