/* 统一管理后台 · 站点流量看板（渲染 + 天数切换）。
 * 数据源：GET /stats/admin/traffic?days=N（PV/UV/登录/新用户 + 按日趋势）。
 * 挂 window.TrafficView = { renderHTML, reload, setDays, state }。
 */
(function (root) {
  'use strict';

  let State = { data: null, days: 7, loaded: false, busy: false, error: '' };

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
      const r = await A().request('/stats/admin/traffic?days=' + State.days);
      State.data = (r && r.data) || r || null;
      State.loaded = true;
    } catch (e) {
      State.error = e.message || '加载流量数据失败';
      State.data = null;
      State.loaded = true;
    }
    State.busy = false;
    return State.data;
  }

  function setDays(days) {
    const n = Number(days);
    if ([7, 14, 30].indexOf(n) >= 0 && n !== State.days) {
      State.days = n;
      reload().then(rerender);
    }
  }

  function statCard(value, label, cls) {
    return '<div class="card stat-card"><span class="stat-icon ' + esc(cls || '') + '">' +
      '<b style="font-size:18px">' + esc(String(label).slice(0, 1)) + '</b></span><div>' +
      '<div class="stat-value">' + esc(value == null ? 0 : value) + '</div>' +
      '<div class="stat-label">' + esc(label) + '</div></div></div>';
  }

  /* 按日趋势折线：访问量与新用户两条线，共用同一坐标轴。 */
  function trendSVG(items) {
    if (!items || !items.length) return '<div class="empty">暂无趋势数据</div>';
    const w = 640, h = 240, padL = 42, padB = 34, padT = 16, padR = 16;
    const max = Math.max(1, Math.max.apply(null, items.map(function (i) { return Number(i.views) || 0; })));
    const innerW = w - padL - padR, innerH = h - padT - padB;
    const step = items.length > 1 ? innerW / (items.length - 1) : 0;
    function points(key) {
      return items.map(function (it, i) {
        return (padL + i * step) + ',' + (padT + innerH - ((Number(it[key]) || 0) / max) * innerH);
      }).join(' ');
    }
    let s = '<svg class="activity-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img">';
    s += '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (w - padR) + '" y2="' + (padT + innerH) + '" class="chart-axis"/>';
    s += '<text x="4" y="' + (padT + 10) + '" class="chart-label">' + max + '</text>';
    s += '<polyline points="' + points('views') + '" fill="none" stroke="var(--mint)" stroke-width="3"/>';
    s += '<polyline points="' + points('registers') + '" fill="none" stroke="var(--coral)" stroke-width="3" stroke-dasharray="5 4"/>';
    items.forEach(function (it, i) {
      const x = padL + i * step;
      s += '<circle cx="' + x + '" cy="' + (padT + innerH - ((Number(it.views) || 0) / max) * innerH) + '" r="3" fill="var(--mint)"/>';
      s += '<text x="' + x + '" y="' + (h - 10) + '" text-anchor="middle" class="chart-label">' + esc(it.label) + '</text>';
    });
    return s + '</svg>';
  }

  function trendTable(items) {
    if (!items || !items.length) return '';
    let s = '<div class="card mt-16"><div class="card-head"><h3>每日明细</h3></div>' +
      '<table class="table"><thead><tr><th>日期</th><th>访问</th><th>访客</th><th>登录</th><th>新用户</th></tr></thead><tbody>';
    items.slice().reverse().forEach(function (it) {
      s += '<tr><td>' + esc(it.date) + '</td><td>' + esc(it.views) + '</td><td>' +
        esc(it.visitors) + '</td><td>' + esc(it.logins) + '</td><td>' + esc(it.registers) + '</td></tr>';
    });
    return s + '</tbody></table></div>';
  }

  function renderHTML() {
    if (State.busy && !State.data) return '<div class="empty">正在加载流量数据…</div>';
    if (State.error) return '<div class="feedback wrong">' + esc(State.error) + '</div>';
    const d = State.data || {};
    const today = d.today || {}, total = d.total || {};
    const daysBtns = [7, 14, 30].map(function (n) {
      return '<button class="btn ' + (State.days === n ? 'btn-primary' : 'btn-soft') +
        ' btn-sm" data-action="traffic-days" data-days="' + n + '">' + n + ' 天</button>';
    }).join(' ');
    return '<section class="view-section">' +
      '<div class="card"><div class="card-head"><h2>站点流量</h2>' +
      '<div class="row row-end">' + daysBtns +
      '<button class="btn btn-soft btn-sm" data-action="traffic-refresh">' +
      (State.busy ? '刷新中…' : '刷新') + '</button></div></div>' +
      '<p class="small muted">访问由前端匿名上报（按访客去重统计独立访客），登录与新用户由服务端认证记录。</p>' +
      '<div class="stats-grid">' +
      statCard(today.views, '今日访问', 'view') +
      statCard(today.visitors, '今日访客', 'user') +
      statCard(today.logins, '今日登录', 'login') +
      statCard(today.registers, '今日新用户', 'star') +
      '</div></div>' +
      '<div class="card mt-16"><div class="card-head"><h3>趋势（绿色=访问，虚线=新用户）</h3></div>' +
      trendSVG(d.trend) + '</div>' +
      trendTable(d.trend) +
      '<div class="card mt-16"><div class="card-head"><h3>累计</h3></div>' +
      '<p class="small">总访问 ' + esc(total.views || 0) + ' · 独立访客 ' + esc(total.visitors || 0) +
      ' · 登录 ' + esc(total.logins || 0) + ' · 新用户 ' + esc(total.registers || 0) + '</p></div>' +
      '</section>';
  }

  root.TrafficView = {
    renderHTML: renderHTML,
    reload: reload,
    setDays: setDays,
    state: State
  };
})(window);
