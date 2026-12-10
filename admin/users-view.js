/* 统一管理后台 · 用户管理视图（渲染 + 事件）。
 * 依赖 window.ConsoleUsers（后端 API 数据层）、window.AdminAuth。
 * 挂 window.UsersView = { render, bind, reload }，由 app.js 在切换到「用户管理」时调用。
 */
(function (root) {
  'use strict';
  const U = function () { return root.ConsoleUsers; };
  let State = { users: [], classes: [], audit: [], filter: { keyword: '', role: 'all', classId: 'all', status: 'all' }, selected: {}, loaded: false, error: '' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function btn(label, action, extra, cls) {
    return '<button class="btn ' + (cls || '') + '" data-action="' + action + '" ' + (extra || '') + '>' + label + '</button>';
  }
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  async function reload() {
    const u = U();
    const [ur, cr] = await Promise.all([u.listUsers(State.filter), u.listClasses()]);
    if (!ur.ok) { State.error = ur.error; State.loaded = true; return; }
    State.users = ur.data; State.classes = cr.ok ? cr.data : []; State.loaded = true; State.error = '';
  }

  function filtered() {
    return State.users.filter(function (x) {
      if (State.filter.keyword && x.username.toLowerCase().indexOf(State.filter.keyword.toLowerCase()) < 0) return false;
      if (State.filter.role !== 'all' && x.role !== State.filter.role) return false;
      if (State.filter.classId !== 'all' && x.classId !== State.filter.classId) return false;
      if (State.filter.status === 'active' && !x.active) return false;
      if (State.filter.status === 'disabled' && x.active) return false;
      return true;
    });
  }

  function stat(value, label, cls) {
    return '<div class="card stat-card"><span class="stat-icon ' + (cls || '') + '"><b style="font-size:18px">' +
      esc(label.slice(0, 1)) + '</b></span><div><div class="stat-value">' + value + '</div><div class="stat-label">' + esc(label) + '</div></div></div>';
  }

  function renderHTML() {
    if (!State.loaded) return '<div class="empty">正在加载账号…</div>';
    if (State.error) return '<div class="feedback wrong"><b>加载失败：' + esc(State.error) + '</b></div>';
    const list = filtered();
    const roleLabel = { user: '普通用户', admin: '管理员' };
    const clsName = {};
    State.classes.forEach(function (c) { clsName[c.id] = c.name; });
    const rows = list.map(function (x) {
      // 权限：管理员账号仅可更新密码；普通用户只读，可停用/启用，不可编辑/重置/删除。
      const actions = x.role === 'admin'
        ? btn('更新密码', 'uv-reset', 'data-id="' + x.id + '"', 'btn-soft btn-sm')
        : btn(x.active ? '停用' : '启用', 'uv-toggle', 'data-id="' + x.id + '"', 'btn-soft btn-sm');
      return '<tr>' +
        '<td><div class="name-cell">' + esc(x.username) + '</div><div class="sub-cell">' + esc(x.name || '') + '</div></td>' +
        '<td class="sub-cell uid-cell" title="' + esc(x.id || '') + '">' + esc((x.id || '-').slice(0, 8)) + '</td>' +
        '<td><span class="badge ' + x.role + '">' + (roleLabel[x.role] || x.role) + '</span></td>' +
        '<td>' + (x.classId && clsName[x.classId] ? '<span class="badge class">' + esc(clsName[x.classId]) + '</span>' : '<span class="sub-cell">未分配</span>') + '</td>' +
        '<td>' + esc(x.grade || '-') + '</td>' +
        '<td><span class="badge ' + (x.active ? 'active' : 'disabled') + '">' + (x.active ? '启用' : '停用') + '</span></td>' +
        '<td class="sub-cell">' + esc(x.createdAt || '-') + '</td>' +
        '<td><div class="ua-actions">' + actions + '</div></td></tr>';
    }).join('');

    return '<div class="ua-main">' +
      '<div class="ua-hero"><h1>账号与班级管理</h1><p>数据直接读写服务端数据库，仅管理员可操作。</p><span class="sticker sun">权威账号源</span></div>' +
      '<div class="ua-stats">' +
        stat(State.users.length, '全部账号', 'grape') +
        stat(State.users.filter(function (x) { return x.role === 'user'; }).length, '普通用户', 'mint') +
        stat(State.users.filter(function (x) { return x.role === 'admin'; }).length, '管理员', 'sky') +
        stat(State.users.filter(function (x) { return !x.active; }).length, '停用', 'coral') +
        stat(State.classes.length, '班级', 'sun') +
      '</div>' +
      '<div class="card">' +
        '<div class="ua-toolbar">' +
          '<input class="input grow" id="uv-search" placeholder="搜索用户名" value="' + esc(State.filter.keyword) + '">' +
          '<select class="select" id="uv-role"><option value="all">全部角色</option>' +
            ['user', 'admin'].map(function (r) { return '<option value="' + r + '"' + (State.filter.role === r ? ' selected' : '') + '>' + roleLabel[r] + '</option>'; }).join('') + '</select>' +
          '<select class="select" id="uv-class"><option value="all">全部班级</option>' +
            State.classes.map(function (c) { return '<option value="' + c.id + '"' + (State.filter.classId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
          '<select class="select" id="uv-status"><option value="all">全部状态</option>' +
            '<option value="active"' + (State.filter.status === 'active' ? ' selected' : '') + '>启用</option>' +
            '<option value="disabled"' + (State.filter.status === 'disabled' ? ' selected' : '') + '>停用</option></select>' +
        '</div>' +
        '<div class="row wrap gap-8 mb-16">' +
          btn('新增账号', 'uv-add', '', 'btn-primary btn-sm') +
          btn('批量导入 CSV', 'uv-import', '', 'btn-soft btn-sm') +
          btn('下载 CSV 模板', 'uv-template', '', 'btn-soft btn-sm') +
          btn('导出账号', 'uv-export', '', 'btn-soft btn-sm') +
          btn('新增班级', 'uv-addclass', '', 'btn-soft btn-sm') +
          btn('查看审计', 'uv-audit', '', 'btn-soft btn-sm') +
        '</div>' +
        '<div class="ua-table-wrap"><table class="ua-table"><thead><tr>' +
          '<th>用户名</th><th>用户ID</th><th>角色</th><th>班级</th><th>年级</th><th>状态</th><th>创建日期</th><th>操作</th>' +
        '</tr></thead><tbody>' + (rows || '<tr><td colspan="8" class="ua-empty">暂无符合条件的账号</td></tr>') + '</tbody></table></div>' +
      '</div>' +
    '</div>';
  }

  function openModal(title, body, onConfirm) {
    const mr = document.getElementById('modal-root');
    if (!mr) return;
    mr.innerHTML = '<div class="ua-modal-mask"><div class="ua-modal"><h3>' + esc(title) + '</h3>' + body +
      '<div class="ua-modal-foot">' + btn('取消', 'uv-modal-close', '', 'btn-soft') + btn('确定', 'uv-modal-confirm', '', 'btn-primary') + '</div></div></div>';
    mr._confirm = onConfirm;
  }
  function closeModal() {
    const mr = document.getElementById('modal-root');
    if (mr) { mr.innerHTML = ''; mr._confirm = null; }
  }
  function val(id) { const el = document.getElementById(id); return el ? el.value : ''; }
  function classOptions(selected) {
    return '<option value="">未分配</option>' + State.classes.map(function (c) {
      return '<option value="' + c.id + '"' + (selected === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
  }
  function userForm(x) {
    return '<div class="field"><label>用户名</label><input id="uv-f-user" class="input" value="' + esc(x ? x.username : '') + '"' + (x ? ' disabled' : '') + '></div>' +
      (x ? '' : '<div class="field"><label>初始密码</label><input id="uv-f-pass" class="input" placeholder="请输入初始密码"></div>') +
      '<div class="field"><label>姓名</label><input id="uv-f-name" class="input" value="' + esc(x ? (x.name || '') : '') + '"></div>' +
      '<div class="field"><label>角色</label><select id="uv-f-role" class="select">' +
        ['user', 'admin'].map(function (r) { return '<option value="' + r + '"' + (x && x.role === r ? ' selected' : '') + '>' + (r === 'user' ? '普通用户' : '管理员') + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>班级</label><select id="uv-f-class" class="select">' + classOptions(x ? x.classId : '') + '</select></div>' +
      '<div class="field"><label>年级</label><input id="uv-f-grade" class="input" value="' + esc(x ? (x.grade || '') : '') + '"></div>';
  }
  function find(id) { return State.users.find(function (x) { return x.id === id; }); }
  function rowActionAllowed(action, x) {
    if (!x) return false;
    if (x.role === 'admin') return action === 'uv-reset';
    return action === 'uv-toggle';
  }
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function handle(action, el) {
    const id = el.dataset.id;
    const u = U();
    if (['uv-edit', 'uv-reset', 'uv-toggle', 'uv-delete'].indexOf(action) >= 0 && !rowActionAllowed(action, find(id))) {
      toast('该账号不允许此操作'); return;
    }
    switch (action) {
      case 'uv-search': return;
      case 'uv-add':
        openModal('新增账号', userForm(null), async function () {
          const r = await u.createUser({ username: val('uv-f-user'), password: val('uv-f-pass'), name: val('uv-f-name'), role: val('uv-f-role'), classId: val('uv-f-class'), grade: val('uv-f-grade') });
          if (!r.ok) { toast(r.error); return false; }
          toast('账号已创建'); await reload(); root.UsersView.refresh(); return true;
        });
        return;
      case 'uv-edit': {
        const x = find(id); if (!x) return;
        openModal('编辑账号', userForm(x), async function () {
          const r = await u.updateUser(id, { name: val('uv-f-name'), role: val('uv-f-role'), classId: val('uv-f-class'), grade: val('uv-f-grade') });
          if (!r.ok) { toast(r.error); return false; }
          toast('已保存'); await reload(); root.UsersView.refresh(); return true;
        });
        return;
      }
      case 'uv-reset': {
        const x = find(id); if (!x) return;
        openModal((x.role === 'admin' ? '更新密码' : '重置密码') + ' · ' + x.username, '<div class="field"><label>新密码</label><input id="uv-f-newpwd" class="input" placeholder="请输入新密码"></div>', async function () {
          const r = await u.resetPassword(id, val('uv-f-newpwd'));
          if (!r.ok) { toast(r.error); return false; }
          toast('密码已重置'); return true;
        });
        return;
      }
      case 'uv-toggle': {
        const x = find(id); if (!x) return;
        const r = await u.toggleActive(id, x.active);
        if (r.ok) { toast(r.data.active ? '账号已启用' : '账号已停用'); await reload(); root.UsersView.refresh(); }
        else toast(r.error);
        return;
      }
      case 'uv-delete':
        if (!window.confirm('确定删除该账号？')) return;
        {
          const r = await u.deleteUser(id);
          if (r.ok) { toast('账号已删除'); await reload(); root.UsersView.refresh(); }
          else toast(r.error);
        }
        return;
      case 'uv-addclass':
        openModal('新增班级', '<div class="field"><label>班级名称</label><input id="uv-f-cname" class="input"></div><div class="field"><label>年级</label><input id="uv-f-cgrade" class="input"></div>', async function () {
          const r = await u.createClass(val('uv-f-cname'), val('uv-f-cgrade'));
          if (!r.ok) { toast(r.error); return false; }
          toast('班级已新增'); await reload(); root.UsersView.refresh(); return true;
        });
        return;
      case 'uv-template':
        download('用户导入模板.csv', u.csvTemplate(), 'text/csv;charset=utf-8'); toast('模板已下载'); return;
      case 'uv-export':
        download('账号导出.csv', u.exportCSV(State.users, State.classes), 'text/csv;charset=utf-8'); toast('账号已导出'); return;
      case 'uv-import':
        openModal('批量导入 CSV', '<div class="ua-note">表头：用户名,姓名,密码,角色,班级,年级。逐条写入服务端数据库。</div><input type="file" id="uv-f-csv" accept=".csv,.txt" class="input">', async function () {
          const f = document.getElementById('uv-f-csv');
          const file = f && f.files && f.files[0];
          if (!file) { toast('请选择 CSV 文件'); return false; }
          const reader = new FileReader();
          reader.onload = async function () {
            const r = await u.importCSV(String(reader.result || ''), State.classes);
            if (r.ok) { toast('导入完成：新增 ' + r.added + '，跳过 ' + r.skipped); await reload(); root.UsersView.refresh(); }
            else toast(r.error);
          };
          reader.readAsText(file, 'UTF-8');
          return true;
        });
        return;
      case 'uv-audit': {
        const r = await u.listAudit(50);
        if (!r.ok) { toast(r.error); return; }
        const logs = r.data.slice(0, 30).map(function (l) {
          return '<div class="batch-item"><div class="batch-main"><b>' + esc(l.action) + '</b><small>' + esc(l.detail || '') + '</small></div><small>' + esc(l.created_at || '') + '</small></div>';
        }).join('') || '<div class="ua-empty">暂无操作记录</div>';
        openModal('操作审计（最近 30 条）', '<div>' + logs + '</div>', function () { return true; });
        return;
      }
      case 'uv-select': State.selected[id] = el.checked; return;
      case 'uv-modal-close': closeModal(); return;
      case 'uv-modal-confirm':
        if (modalConfirmRoot() && modalConfirmRoot()._confirm) {
          if (modalConfirmRoot()._confirm() === false) return;
          closeModal();
        }
        return;
    }
  }
  function modalConfirmRoot() { return document.getElementById('modal-root'); }

  let clickBound = false;
  function bindClicks() {
    if (clickBound || typeof document === 'undefined') return;
    document.addEventListener('click', function (e) {
      const t = e.target && e.target.closest && e.target.closest('[data-action]');
      if (!t) return;
      const action = t.dataset.action;
      if (!action || action.indexOf('uv-') !== 0) return;
      handle(action, t);
    });
    clickBound = true;
  }
  function bind(container) {
    bindClicks();
    container.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'uv-search') {
        State.filter.keyword = e.target.value;
        root.UsersView.refresh();
        const s = document.getElementById('uv-search');
        if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
      }
    });
    container.addEventListener('change', function (e) {
      const t = e.target;
      if (!t || !t.id) return;
      if (t.id === 'uv-role') State.filter.role = t.value;
      else if (t.id === 'uv-class') State.filter.classId = t.value;
      else if (t.id === 'uv-status') State.filter.status = t.value;
      else return;
      root.UsersView.refresh();
    });
  }

  const view = {
    renderHTML: renderHTML,
    reload: reload,
    bind: bind,
    refresh: function () { if (typeof root.ConsoleApp === 'object' && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent(); },
    state: function () { return State; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = view;
  if (root) root.UsersView = view;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
