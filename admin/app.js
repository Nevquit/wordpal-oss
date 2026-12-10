/* 词伴 WordPal · 统一管理后台（端口 8001）
 * 打开即登录页（后端 admin 鉴权）；登录后进入双模块：教材管理 / 用户管理。
 * 教材管理：下载模板 → 上传解析 → 预览 → 入库服务端数据库；下方看板展示已入库数据。
 * 用户管理：由 users-view.js 提供，读写后端 /users API。
 */
(function () {
  const Auth = window.AdminAuth;
  const Importer = window.Importer;
  const UsersView = window.UsersView;
  const MailView = window.MailView;
  const ReviewView = window.ReviewView;
  const ActivityView = window.ActivityView;
  const TrafficView = window.TrafficView;
  const MarketView = window.MarketView;
  const Dashboard = window.TextbookDashboard;
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  let tab = 'textbooks';

  let State = {
    file: null, parsed: null, error: '', mode: 'new',
    busy: false, msg: '',
    dashboard: null, dashboardError: '', dashboardBusy: false,
    totp: null, recoveryCodes: null,
    visibility: null,  // { bookId, title, users:[{id,name,username}], checked:[ids], busy, error }
    viewers: null  // { title, users:[{id,name}], scope }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }
  function btn(label, action, extra, cls) {
    return '<button class="btn ' + (cls || '') + '" data-action="' + action + '" ' + (extra || '') + '>' + label + '</button>';
  }
  function mascot() {
    return '<svg class="mascot" viewBox="0 0 100 100" aria-hidden="true">' +
      '<path d="M50 10c25 0 40 18 39 43-1 22-17 37-39 37S11 75 10 53C9 28 25 10 50 10Z" fill="#a98bff" stroke="#222a4d" stroke-width="4"/>' +
      '<rect x="9" y="39" width="15" height="23" rx="7" fill="#49b9f5" stroke="#222a4d" stroke-width="4"/>' +
      '<rect x="76" y="39" width="15" height="23" rx="7" fill="#49b9f5" stroke="#222a4d" stroke-width="4"/>' +
      '<circle cx="37" cy="53" r="8" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="63" cy="53" r="8" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="39" cy="54" r="3.5" fill="#222a4d"/><circle cx="65" cy="54" r="3.5" fill="#222a4d"/>' +
      '<path d="M42 70q8 9 16 0" fill="none" stroke="#222a4d" stroke-width="3.5" stroke-linecap="round"/>' +
      '</svg>';
  }
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function stat(value, label, cls) {
    return '<div class="card stat-card"><span class="stat-icon ' + (cls || '') + '"><b style="font-size:18px">' +
      esc(label.slice(0, 1)) + '</b></span><div><div class="stat-value">' + esc(value) + '</div><div class="stat-label">' + esc(label) + '</div></div></div>';
  }
  function booksLabel(books) {
    return (books || []).map(function (b) { return b.title; }).join('、') || '未命名教材';
  }
  function qrHTML(uri) {
    const lib = window.QRCodeLib;
    if (!lib || !uri) return '';
    try {
      return '<div class="qr-box"><div class="qr-paper">' +
        lib.svgMarkup(uri, { size: 212, quiet: 4 }) +
        '</div><div class="qr-hint">用谷歌验证器扫一扫，添加「词伴」账号</div></div>';
    } catch (e) { return ''; }
  }

  /* ---------- 登录门 ---------- */
  function loginHTML() {
    // 二次验证阶段：先用谷歌验证器绑定，再输 6 位动态码（或一次性恢复码）。
    if (State.totp) {
      const setup = !!State.totp.totpSecret;
      const secretBox = setup
        ? '<div class="totp-setup totp-setup-qr"><b>第一次登录，请绑定验证器</b>' +
          '<p class="small">用谷歌验证器（Google Authenticator）扫描二维码；扫不了也可手动输入密钥。恢复码请先抄写保存。</p>' +
          qrHTML(State.totp.totpUri) +
          '<div class="small muted">或手动输入密钥：</div>' +
          '<div class="totp-secret" id="totp-secret">' + esc(State.totp.totpSecret) + '</div></div>'
        : '<div class="totp-setup"><b>二次验证</b><p class="small">请输入谷歌验证器的 6 位动态码，或使用一次性恢复码。</p></div>';
      if (State.recoveryCodes && State.recoveryCodes.length) {
        secretBox += '<div class="totp-setup"><b>请抄写保存恢复码（仅显示一次）</b><div class="totp-codes">' +
          State.recoveryCodes.map(function (c) { return '<code>' + esc(c) + '</code>'; }).join(' ') +
          '</div></div>';
      }
      return '<div class="console-login">' +
        '<div class="console-login-card">' +
          '<div class="console-login-brand">' + mascot() + '<div><h1>词伴 · 管理后台</h1><p>安全验证</p></div></div>' +
          secretBox +
          '<div class="field"><label>动态码 / 恢复码</label><input id="lg-code" class="input" placeholder="6 位动态码或 XXXX-XXXX" autocomplete="one-time-code"></div>' +
          (State.msg ? '<div class="feedback wrong">' + esc(State.msg) + '</div>' : '') +
          '<div class="console-login-actions">' +
            btn(State.busy ? '验证中…' : '验证并登录', 'totp-submit', '', 'btn-primary btn-lg') +
            btn('返回', 'totp-back', '', 'btn-ghost') +
          '</div>' +
        '</div>' +
      '</div>';
    }
    return '<div class="console-login">' +
      '<div class="console-login-card">' +
        '<div class="console-login-brand">' + mascot() + '<div><h1>词伴 · 管理后台</h1><p>教材与账号统一管理</p></div></div>' +
        '<div class="field"><label>管理员账号</label><input id="lg-user" class="input" placeholder="admin" autocomplete="username"></div>' +
        '<div class="field"><label>密码</label><input id="lg-pass" class="input" type="password" placeholder="密码" autocomplete="current-password"></div>' +
        (State.msg ? '<div class="feedback wrong">' + esc(State.msg) + '</div>' : '') +
        '<div class="console-login-actions">' + btn(State.busy ? '登录中…' : '登 录', 'login', '', 'btn-primary btn-lg') + '</div>' +
        '<div class="admin-note">仅 admin 角色可进入；管理员需通过谷歌验证器完成二次验证。</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 主框架 ---------- */
  function shellHTML(inner) {
    const s = Auth.session();
    return '<div class="console-shell">' +
      '<header class="console-top"><div class="console-top-inner">' +
        '<div class="console-brand">' + mascot() + '<span>词伴 · 管理后台</span></div>' +
        '<nav class="console-nav">' +
          '<span class="console-tab' + (tab === 'textbooks' ? ' active' : '') + '" data-action="tab" data-tab="textbooks">教材管理</span>' +
          '<span class="console-tab' + (tab === 'users' ? ' active' : '') + '" data-action="tab" data-tab="users">用户管理</span>' +
          '<span class="console-tab' + (tab === 'mail' ? ' active' : '') + '" data-action="tab" data-tab="mail">邮件管理</span>' +
          '<span class="console-tab' + (tab === 'review' ? ' active' : '') + '" data-action="tab" data-tab="review">投稿审核</span>' +
          '<span class="console-tab' + (tab === 'activity' ? ' active' : '') + '" data-action="tab" data-tab="activity">学员行为</span>' +
          '<span class="console-tab' + (tab === 'traffic' ? ' active' : '') + '" data-action="tab" data-tab="traffic">流量看板</span>' +
          '<span class="console-tab' + (tab === 'market' ? ' active' : '') + '" data-action="tab" data-tab="market">站外资源</span>' +
        '</nav>' +
        '<div class="console-user"><span>' + esc(s.username || '管理员') + '（admin）</span>' + btn('退出', 'logout', '', 'btn-ghost btn-sm') + '</div>' +
      '</div></header>' +
      '<main class="console-main">' + inner + '</main>' +
    '</div>';
  }

  /* ---------- 教材管理 ---------- */
  function previewHTML() {
    if (!State.file) {
      return '<div class="empty"><b>还没有上传模板</b><p>上传后在下方看到统计、问题提示和内容预览。</p></div>';
    }
    if (State.error) {
      return '<div class="feedback wrong"><b>解析失败：' + esc(State.error) + '</b></div>';
    }
    const p = State.parsed;
    if (!p) return '<div class="empty">正在解析…</div>';
    const s = p.stats;
    const rows = p.books.slice(0, 2).flatMap(function (b) {
      return (b.units || []).flatMap(function (u) {
        return (u.lessons || []).slice(0, 2).flatMap(function (l) {
          const out = [];
          ['word', 'phrase', 'sentence', 'text'].forEach(function (t) {
            const key = ({ word: 'words', phrase: 'phrases', sentence: 'sentences', text: 'texts' })[t];
            (l[key] || []).slice(0, 2).forEach(function (item) {
              out.push('<tr><td>' + esc(u.title) + '</td><td>' + esc(l.title) + '</td><td>' +
                ({ word: '单词', phrase: '短语', sentence: '句子', text: '课文' })[t] + '</td><td>' +
                esc(t === 'text' ? item.title : item.en) + '</td><td>' +
                esc(t === 'text' ? ((item.paragraphs || [])[0] || {}).zh || '' : item.zh) + '</td></tr>');
            });
          });
          return out;
        });
      });
    }).slice(0, 12).join('');
    return '<div class="grid grid-4">' +
      stat(s.books + ' 本', '教材', 'primary') + stat(s.units + ' / ' + s.lessons, '单元 / 课程', 'green') +
      stat(s.word + ' / ' + s.phrase, '单词 / 短语', 'orange') + stat(s.sentence + ' / ' + s.text, '句子 / 课文', 'red') + '</div>' +
      '<div class="field mt-16"><label>入库方式</label><div class="row">' +
      [['new', '作为新教材追加（推荐）'], ['replace', '替换全部教材']].map(function (m) {
        return '<span class="chip ' + (State.mode === m[0] ? 'primary' : '') + '" data-action="admin-mode" data-value="' + m[0] + '" style="cursor:pointer">' + m[1] + '</span>';
      }).join('') + '</div></div>' +
      (p.warnings && p.warnings.length ? '<div class="feedback wrong mt-16"><b>有 ' + p.warnings.length + ' 条提示，问题行已跳过</b><div class="small mt-8">' +
        p.warnings.slice(0, 8).map(function (w) { return '<div>· ' + esc(w) + '</div>'; }).join('') + '</div></div>' : '') +
      '<h3 class="mt-16">内容预览：' + esc(booksLabel(p.books)) + '</h3>' +
      '<div style="overflow:auto"><table class="preview-table"><thead><tr><th>单元</th><th>课程</th><th>类型</th><th>英文</th><th>中文</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      '<div class="row row-end mt-16">' +
        btn(State.busy ? '正在入库…' : '入库到服务端数据库', 'server-import',
          'data-mode="' + (State.mode === 'replace' ? 'replace' : 'append') + '"' + (State.busy ? ' disabled' : ''),
          'btn-primary btn-lg') +
      '</div>' +
      (State.msg ? '<div class="feedback mt-8">' + esc(State.msg) + '</div>' : '');
  }

  function dashboardHTML() {
    const inner = State.dashboardError
      ? '<div class="feedback wrong">' + esc(State.dashboardError) + '</div>' + Dashboard.renderHTML(State.dashboard)
      : Dashboard.renderHTML(State.dashboard);
    return '<div class="card"><div class="card-head"><h3><span class="chip primary">3</span> 已入库数据看板</h3>' +
      '<div class="row gap-8">' +
        btn(State.dashboardBusy ? '刷新中…' : '刷新数据', 'dashboard-refresh', '', 'btn-soft btn-sm') +
        btn('导出教材 JSON', 'dashboard-export', '', 'btn-soft btn-sm') +
      '</div></div>' + inner + '</div>';
  }

  function textbooksHTML() {
    return '<div class="console-page">' +
      '<div class="ua-hero">' + mascot() +
        '<div><h1>教材管理</h1><p>上传教材模板，解析后入库到服务端数据库；下方看板展示当前已入库数据。</p></div>' +
        '<span class="sticker sun">教材中心</span>' +
      '</div>' +
      '<div class="card"><div class="card-head"><h3><span class="chip primary">1</span> 上传教材模板</h3></div>' +
        '<div class="row wrap gap-8 mb-16">' +
          btn('下载 CSV 模板', 'download-csv', '', 'btn-soft btn-sm') +
          btn('下载 JSON 模板', 'download-json', '', 'btn-soft btn-sm') +
        '</div>' +
        '<div class="upload-zone"><input type="file" id="admin-file" accept=".json,.csv,.txt">' +
          '<div class="upload-hint">点击选择文件，或把教材包拖到这里（JSON / CSV）</div></div>' +
      '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3><span class="chip primary">2</span> 解析与预览</h3></div>' +
        '<div id="preview-root">' + previewHTML() + '</div>' +
      '</div>' +
      '<div class="mt-16">' + dashboardHTML() + '</div>' +
    '</div>';
  }

  /* ---------- 入库 / 看板 操作 ---------- */
  function parseFile(file) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        State.parsed = Importer.parse(file.name, String(reader.result || ''));
        State.error = '';
        toast('解析成功：' + State.parsed.books.length + ' 本教材（尚未入库，需点「入库到服务端数据库」）');
      } catch (e) {
        State.parsed = null; State.error = e.message || '解析失败';
        toast('解析失败：' + State.error);
      }
      State.file = file.name;
      renderCurrent();
    };
    reader.onerror = function () { State.error = '文件读取失败'; State.file = file.name; State.parsed = null; renderCurrent(); };
    reader.readAsText(file, 'UTF-8');
  }

  async function serverImport(books, mode) {
    if (!books || !books.length) { toast('没有可入库的教材'); return; }
    if (!Auth || !Auth.isAuthenticated()) { toast('请先登录管理员'); return; }
    State.busy = true; State.msg = '正在入库…'; renderCurrent();
    try {
      const r = await Auth.request('/textbooks/import', {
        method: 'POST',
        body: JSON.stringify({ name: State.file || '导入台入库', books: books, mode: mode === 'replace' ? 'replace' : 'append' })
      });
      const d = (r && r.data) || r || {};
      State.msg = '入库成功：教材 ' + (d.books || 0) + ' / 单元 ' + (d.units || 0) + ' / 课程 ' + (d.lessons || 0) + ' / 内容 ' + (d.items || 0);
      toast(State.msg);
      await loadDashboard();
    } catch (e) {
      State.msg = '入库失败：' + e.message;
      toast(State.msg);
    }
    State.busy = false;
    renderCurrent();
  }

  /* ---------- 教材可见学员授权 ---------- */
  async function openVisibility(bookId, title) {
    if (!Auth || !Auth.isAuthenticated()) return;
    State.visibility = { bookId: bookId, title: title || '', users: [], checked: [], busy: true, error: '' };
    renderVisibility();
    try {
      const list = await Auth.request('/users?role=user&status=active&limit=200');
      const users = (Array.isArray(list) ? list : (list && list.data) || []).map(function (u) {
        return { id: u.id, name: u.name || u.username, username: u.username || '' };
      });
      const row = ((State.dashboard && State.dashboard.rows) || []).find(function (r) { return r.id === bookId; });
      State.visibility.users = users;
      State.visibility.checked = row && Array.isArray(row.visible_users) ? row.visible_users.slice() : [];
    } catch (e) {
      State.visibility.error = '学员列表加载失败：' + e.message;
    }
    State.visibility.busy = false;
    renderVisibility();
  }

  function renderVisibility() {
    const mr = document.getElementById('modal-root');
    const v = State.visibility;
    if (!mr) return;
    if (!v) { mr.innerHTML = ''; return; }
    const body = v.busy ? '<div class="empty">正在加载学员…</div>'
      : v.error ? '<div class="feedback wrong">' + esc(v.error) + '</div>'
      : !v.users.length ? '<div class="empty">暂无可授权的学员，请先在「用户管理」创建学员账号。</div>'
      : '<p class="small muted">勾选后可看到这本教材；不勾选任何学员则仅管理员可见。</p>' +
        '<div class="uv-check-list">' + v.users.map(function (u) {
          return '<label class="uv-check-row"><input type="checkbox" data-role="vis-check" value="' + esc(u.id) + '"' +
            (v.checked.indexOf(u.id) >= 0 ? ' checked' : '') + '> ' +
            esc(u.name) + (u.username && u.username !== u.name ? ' <span class="muted small">@' + esc(u.username) + '</span>' : '') +
            '</label>';
        }).join('') + '</div>';
    mr.innerHTML = '<div class="ua-modal-mask"><div class="ua-modal"><h3>授权学员 · ' + esc(v.title) + '</h3>' +
      body + (v.error ? '' : '<div class="ua-modal-foot">' +
        btn('取消', 'vis-cancel', '', 'btn-soft') +
        btn(v.busy ? '保存中…' : '保存授权', 'vis-save', v.busy ? 'disabled' : '', 'btn-primary') + '</div>') +
      '</div></div>';
  }

  function toggleVisibility(id, checked) {
    const v = State.visibility;
    if (!v) return;
    const at = v.checked.indexOf(id);
    if (checked && at < 0) v.checked.push(id);
    if (!checked && at >= 0) v.checked.splice(at, 1);
  }

  async function saveVisibility() {
    const v = State.visibility;
    if (!v || !Auth) return;
    v.busy = true; renderVisibility();
    try {
      await Auth.request('/textbooks/' + encodeURIComponent(v.bookId), {
        method: 'PATCH', body: JSON.stringify({ visible_users: v.checked.slice() })
      });
      State.visibility = null; renderVisibility();
      toast('授权已保存');
      await loadDashboard();
    } catch (e) {
      v.busy = false; v.error = '保存失败：' + e.message; renderVisibility();
    }
  }

  /* ---------- 可见学员明细：点击人数后展开，支持导出 CSV ---------- */
  function openViewers(bookId) {
    const row = ((State.dashboard && State.dashboard.rows) || []).find(function (r) { return r.id === bookId; });
    if (!row) return;
    const users = Array.isArray(row.visible_users) ? row.visible_users : [];
    const names = row.visible_user_names || {};
    const isPublic = users.indexOf('*') >= 0;
    State.viewers = {
      row: row,
      title: row.title,
      scope: isPublic ? '所有人可见' : '授权学员可见',
      users: users.map(function (uid) {
        return { id: uid, name: uid === '*' ? '所有人' : (names[uid] || uid) };
      })
    };
    renderViewers();
  }

  function renderViewers() {
    const mr = document.getElementById('modal-root');
    const v = State.viewers;
    if (!mr) return;
    if (!v) { mr.innerHTML = ''; return; }
    const body = !v.users.length ? '<div class="empty">仅管理员可见，暂无学员</div>'
      : '<p class="small muted">' + esc(v.scope) + '，共 ' + v.users.length + ' 项。</p>' +
        '<div class="uv-check-list">' + v.users.map(function (u) {
          return '<div class="uv-check-row">' + esc(u.name) + '</div>';
        }).join('') + '</div>';
    mr.innerHTML = '<div class="ua-modal-mask"><div class="ua-modal"><h3>可见学员 · ' + esc(v.title) + '</h3>' +
      body + '<div class="ua-modal-foot">' +
      btn('导出 CSV', 'viewers-csv', '', 'btn-soft') +
      btn('关闭', 'viewers-close', '', 'btn-primary') + '</div></div></div>';
  }

  async function loadDashboard() {
    if (!Dashboard) return;
    State.dashboardBusy = true; State.dashboardError = '';
    try {
      State.dashboard = await Dashboard.load(Auth);
    } catch (e) {
      State.dashboardError = '看板数据加载失败：' + e.message;
      State.dashboard = State.dashboard || Dashboard.aggregate([], []);
    }
    State.dashboardBusy = false;
    renderCurrent();
  }

  /* ---------- 渲染 ---------- */
  function renderCurrent() {
    if (!app) return;
    if (!Auth || !Auth.isAuthenticated()) {
      app.innerHTML = loginHTML();
      return;
    }
    const recoveryBanner = State.recoveryCodes && State.recoveryCodes.length
      ? '<div class="card totp-recovery-banner"><b>请抄写保存恢复码（仅显示一次）</b>' +
        '<p class="small muted">手机丢失时可用恢复码登录，每个只能使用一次。</p><div class="totp-codes">' +
        State.recoveryCodes.map(function (c) { return '<code>' + esc(c) + '</code>'; }).join(' ') +
        '</div>' + btn('我已保存', 'totp-saved', '', 'btn-primary btn-sm') + '</div>'
      : '';
    const inner = recoveryBanner + (tab === 'users' ? (UsersView ? UsersView.renderHTML() : '<div class="empty">用户模块未加载</div>')
      : tab === 'mail' ? (MailView ? MailView.renderHTML() : '<div class="empty">邮件模块未加载</div>')
      : tab === 'review' ? (ReviewView ? ReviewView.renderHTML() : '<div class="empty">审核模块未加载</div>')
      : tab === 'activity' ? (ActivityView ? ActivityView.renderHTML() : '<div class="empty">学员行为模块未加载</div>')
      : tab === 'traffic' ? (TrafficView ? TrafficView.renderHTML() : '<div class="empty">流量看板模块未加载</div>')
      : tab === 'market' ? (MarketView ? MarketView.renderHTML() : '<div class="empty">站外资源模块未加载</div>')
      : textbooksHTML());
    app.innerHTML = shellHTML(inner);
    if (tab === 'users' && UsersView) {
      const main = app.querySelector('.console-main');
      if (main) UsersView.bind(main);
    }
    if (tab === 'mail' && MailView) {
      const main = app.querySelector('.console-main');
      if (main) MailView.bind(main);
    }
    if (tab === 'review' && ReviewView) {
      const main = app.querySelector('.console-main');
      if (main) ReviewView.bind(main);
    }
    if (tab === 'market' && MarketView) {
      const main = app.querySelector('.console-main');
      if (main) MarketView.bind(main);
    }
  }

  async function init() {
    if (Auth) {
      Auth.setUnauthorizedHandler(function (msg) {
        State.msg = msg || '登录已失效';
        tab = 'textbooks';
        renderCurrent();
      });
    }
    if (Auth && Auth.isAuthenticated()) {
      if (tab === 'users' && UsersView) await UsersView.reload();
      await loadDashboard();
    }
    renderCurrent();
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const action = t.dataset.action;
    switch (action) {
      case 'tab':
        tab = t.dataset.tab; State.msg = '';
        if (tab === 'users' && UsersView) UsersView.reload().then(renderCurrent);
        else if (tab === 'mail' && MailView) MailView.reload().then(renderCurrent);
        else if (tab === 'review' && ReviewView) ReviewView.reload().then(renderCurrent);
        else if (tab === 'activity' && ActivityView) ActivityView.reload().then(renderCurrent);
        else if (tab === 'traffic' && TrafficView) TrafficView.reload().then(renderCurrent);
        else if (tab === 'market' && MarketView) MarketView.reload().then(renderCurrent);
        else { renderCurrent(); if (!State.dashboard) loadDashboard(); }
        break;
      case 'activity-view':
        if (ActivityView) ActivityView.setView(t.dataset.view);
        break;
      case 'activity-days':
        if (ActivityView) ActivityView.setDays(t.dataset.days);
        break;
      case 'activity-refresh':
        if (ActivityView) ActivityView.reload().then(renderCurrent);
        break;
      case 'traffic-days':
        if (TrafficView) TrafficView.setDays(t.dataset.days);
        break;
      case 'traffic-refresh':
        if (TrafficView) TrafficView.reload().then(renderCurrent);
        break;
      case 'market-refresh':
        if (MarketView) MarketView.reload().then(renderCurrent);
        break;
      case 'mail-refresh':
        if (MailView) MailView.reload().then(renderCurrent);
        break;
      case 'mail-config-save':
        if (MailView) MailView.saveConfig();
        break;
      case 'mail-config-reset':
        if (MailView) MailView.resetConfig();
        break;
      case 'mail-test': {
        const emailEl = document.getElementById('mail-test-email');
        const email = emailEl && emailEl.value.trim();
        if (MailView && email) MailView.sendTest(email);
        else if (MailView) MailView.sendTest('');
        break;
      }
      case 'logout':
        if (Auth) Auth.logout();
        tab = 'textbooks'; State.msg = ''; State.dashboard = null; renderCurrent();
        toast('已退出登录');
        break;
      case 'login': {
        const u = document.getElementById('lg-user'), p = document.getElementById('lg-pass');
        const username = u && u.value.trim(), password = p && p.value;
        const baseUrl = (Auth && Auth.DEFAULT_BASE) || '';
        if (!username || !password) { State.msg = '请填写账号和密码'; renderCurrent(); return; }
        State.busy = true; State.msg = ''; renderCurrent();
        Auth.login(username, password, baseUrl).then(function (r) {
          State.busy = false; State.msg = '';
          if (r && r.requiresTotp) {
            State.totp = { pendingToken: r.pendingToken, totpSecret: r.totpSecret, totpUri: r.totpUri, username: r.username };
            State.recoveryCodes = null;
            renderCurrent();
            return;
          }
          State.totp = null; tab = 'textbooks';
          renderCurrent(); toast('登录成功，欢迎进入管理后台');
          loadDashboard();
        }).catch(function (err) {
          State.busy = false; State.msg = '登录失败：' + err.message; renderCurrent();
        });
        break;
      }
      case 'totp-submit': {
        if (!State.totp) break;
        const codeEl = document.getElementById('lg-code');
        const code = codeEl && codeEl.value.trim();
        if (!code) { State.msg = '请输入动态码或恢复码'; renderCurrent(); break; }
        State.busy = true; State.msg = ''; renderCurrent();
        const submitting = State.totp;
        const done = function () {
          State.busy = false; State.msg = ''; State.totp = null; tab = 'textbooks';
          renderCurrent(); toast('验证通过，欢迎进入管理后台');
          loadDashboard();
        };
        const failed = function (err) {
          State.busy = false; State.msg = '验证失败：' + err.message;
          State.totp = submitting; renderCurrent();
        };
        const promise = submitting.totpSecret
          ? Auth.totpEnable(submitting.pendingToken, code)
          : Auth.totpVerify(submitting.pendingToken, code);
        promise.then(function (r) {
          State.busy = false; State.msg = '';
          if (submitting.totpSecret && r && r.recoveryCodes && r.recoveryCodes.length) {
            // 保存恢复码供主框架横幅展示一次；会话已由 Auth 建立。
            State.recoveryCodes = r.recoveryCodes;
          }
          State.totp = null; tab = 'textbooks';
          renderCurrent();
          toast(submitting.totpSecret ? '绑定成功，请先抄写恢复码' : '验证通过，欢迎进入管理后台');
          if (!State.recoveryCodes) loadDashboard();
        }).catch(failed);
        break;
      }
      case 'totp-saved': {
        State.recoveryCodes = null; State.totp = null; tab = 'textbooks';
        renderCurrent(); toast('已进入管理后台');
        loadDashboard();
        break;
      }
      case 'totp-back': {
        State.totp = null; State.recoveryCodes = null; State.msg = ''; renderCurrent();
        break;
      }
      case 'admin-mode':
        State.mode = t.dataset.value; renderCurrent();
        break;
      case 'download-csv': download('教材导入模板.csv', Importer.csvTemplate(), 'text/csv;charset=utf-8'); toast('CSV 模板已下载'); break;
      case 'download-json': download('教材导入模板.json', Importer.jsonTemplate(), 'application/json;charset=utf-8'); toast('JSON 模板已下载'); break;
      case 'review-download':
        if (ReviewView && ReviewView.downloadPayload) ReviewView.downloadPayload(t.dataset.id);
        break;
      case 'review-refresh':
        if (ReviewView && ReviewView.reload) ReviewView.reload().then(renderCurrent);
        break;
      case 'server-import':
        if (!State.parsed) { toast('请先上传并解析模板'); break; }
        serverImport(State.parsed.books, t.dataset.mode);
        break;
      case 'dashboard-refresh':
        loadDashboard();
        break;
      case 'book-visibility': {
        const id = t.dataset.book;
        const row = ((State.dashboard && State.dashboard.rows) || []).find(function (r) { return r.id === id; });
        openVisibility(id, row ? row.title : '');
        break;
      }
      case 'book-public': {
        const id = t.dataset.book;
        if (!id) break;
        if (!confirm('确认授权全体学员可见这本教材？授权后不可按单个学员回收。')) break;
        Auth.request('/textbooks/' + encodeURIComponent(id), {
          method: 'PATCH', body: JSON.stringify({ visible_users: ['*'] })
        }).then(function () {
          toast('已授权全体学员可见');
          return loadDashboard();
        }).catch(function (e) { toast('授权全体失败：' + (e.message || '请稍后重试')); });
        break;
      }
      case 'book-delete': {
        const id = t.dataset.book;
        if (!id) break;
        if (!confirm('确认删除这本教材？删除后不可恢复，已导入学员的本地教材需重新导入。')) break;
        Auth.request('/textbooks/' + encodeURIComponent(id), { method: 'DELETE' })
          .then(function () {
            toast('教材已删除');
            if (State.viewers && State.viewers.row && State.viewers.row.id === id) { State.viewers = null; renderViewers(); }
            return loadDashboard();
          })
          .catch(function (e) { toast('删除失败：' + (e.message || '请稍后重试')); });
        break;
      }
      case 'book-viewers': openViewers(t.dataset.book); break;
      case 'viewers-close': State.viewers = null; renderViewers(); break;
      case 'viewers-csv': {
        const target = State.viewers && State.viewers.row;
        const csv = Dashboard && target ? Dashboard.exportViewersCSV(target) : '';
        if (!csv || csv.length <= 1) { toast('暂无可导出的学员'); break; }
        download('词伴_可见学员_' + new Date().toISOString().slice(0, 10) + '.csv', csv, 'text/csv;charset=utf-8');
        toast('已导出可见学员名单 CSV');
        break;
      }
      case 'vis-cancel': State.visibility = null; renderVisibility(); break;
      case 'vis-save': saveVisibility(); break;
      case 'dashboard-export': {
        const json = Dashboard ? Dashboard.exportJSON(State.dashboard) : '';
        if (!json) { toast('暂无可导出的教材数据，请先刷新看板'); break; }
        download('词伴_教材导出_' + new Date().toISOString().slice(0, 10) + '.json', json, 'application/json;charset=utf-8');
        toast('已导出服务端教材数据（可重新导入）');
        break;
      }
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'admin-file' && e.target.files && e.target.files[0]) parseFile(e.target.files[0]);
    if (e.target && e.target.dataset && e.target.dataset.role === 'vis-check') {
      toggleVisibility(e.target.value, !!e.target.checked);
    }
  });
  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) parseFile(f);
  });

  // 暴露给测试与视图模块
  window.ConsoleApp = {
    renderCurrent: renderCurrent,
    tab: function () { return tab; },
    state: function () { return State; },
    loadDashboard: loadDashboard,
    openVisibility: openVisibility,
    toggleVisibility: toggleVisibility,
    saveVisibility: saveVisibility,
    renderVisibility: renderVisibility,
    openViewers: openViewers,
    renderViewers: renderViewers
  };
  init();
})();
