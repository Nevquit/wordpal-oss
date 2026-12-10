/* 独立用户管理台：账号列表/筛选/CRUD/班级/密码/启停/CSV/审计/推送学习端 */
(function () {
  const Core = window.UserAdminCore;
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const modalRoot = document.getElementById('modal-root');
  let toastTimer = null;
  let Filter = { keyword: '', role: 'all', classId: 'all', status: 'all' };
  let Selected = {};
  let win = null;
  let pending = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }
  function btn(label, action, extra, cls) {
    return '<button class="btn ' + (cls || '') + '" data-action="' + action + '" ' + (extra || '') + '>' + label + '</button>';
  }
  function mascot() {
    return '<svg class="mascot" viewBox="0 0 100 100" aria-hidden="true">' +
      '<path d="M50 10c25 0 40 18 39 43-1 22-17 37-39 37S11 75 10 53C9 28 25 10 50 10Z" fill="#ffc93c" stroke="#222a4d" stroke-width="4"/>' +
      '<circle cx="37" cy="52" r="7" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="63" cy="52" r="7" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="39" cy="53" r="3" fill="#222a4d"/><circle cx="65" cy="53" r="3" fill="#222a4d"/>' +
      '<path d="M42 68q8 8 16 0" fill="none" stroke="#222a4d" stroke-width="3.5" stroke-linecap="round"/>' +
      '<path d="M20 30l8-12 8 12M72 30l8-12 8 12" fill="#ff6b7a" stroke="#222a4d" stroke-width="3" stroke-linejoin="round"/>' +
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

  function filteredUsers() {
    return Core.users().filter(function (u) {
      if (Filter.keyword && u.username.toLowerCase().indexOf(Filter.keyword.toLowerCase()) < 0) return false;
      if (Filter.role !== 'all' && u.role !== Filter.role) return false;
      if (Filter.classId !== 'all' && u.classId !== Filter.classId) return false;
      if (Filter.status === 'active' && !u.active) return false;
      if (Filter.status === 'disabled' && u.active) return false;
      return true;
    });
  }

  function render() {
    if (!app) return;
    const users = Core.users();
    const classes = Core.classes();
    const shown = filteredUsers();
    const stat = function (value, label, cls) {
      return '<div class="card stat-card"><span class="stat-icon ' + (cls || '') + '"><b style="font-size:18px">' +
        esc(label.slice(0, 1)) + '</b></span><div><div class="stat-value">' + value + '</div><div class="stat-label">' + esc(label) + '</div></div></div>';
    };
    const roleLabel = { user: '普通用户', admin: '管理员' };
    const rows = shown.map(function (u) {
      const checked = Selected[u.id] ? ' checked' : '';
      return '<tr>' +
        '<td><input type="checkbox" data-action="select" data-id="' + u.id + '"' + checked + '></td>' +
        '<td><div class="name-cell">' + esc(u.username) + '</div><div class="sub-cell">' + esc(u.id) + '</div></td>' +
        '<td><span class="badge ' + u.role + '">' + (roleLabel[u.role] || u.role) + '</span></td>' +
        '<td>' + (u.className ? '<span class="badge class">' + esc(u.className) + '</span>' : '<span class="sub-cell">未分配</span>') + '</td>' +
        '<td>' + esc(u.grade || '-') + '</td>' +
        '<td><span class="badge ' + (u.active ? 'active' : 'disabled') + '">' + (u.active ? '启用' : '停用') + '</span></td>' +
        '<td class="sub-cell">' + esc(u.createdAt) + '</td>' +
        '<td><div class="ua-actions">' +
          btn('编辑', 'edit-user', 'data-id="' + u.id + '"', 'btn-soft btn-sm') +
          btn('重置密码', 'reset-pwd', 'data-id="' + u.id + '"', 'btn-soft btn-sm') +
          btn(u.active ? '停用' : '启用', 'toggle-user', 'data-id="' + u.id + '"', 'btn-soft btn-sm') +
          btn('删除', 'delete-user', 'data-id="' + u.id + '"', 'btn-danger btn-sm') +
        '</div></td></tr>';
    }).join('');

    app.innerHTML = '<div class="ua-shell">' +
      '<header class="ua-top"><div class="ua-top-inner">' +
        '<div class="ua-brand">' + mascot() + '<span>词伴 · 用户管理台</span></div>' +
        '<div class="row gap-8"><span class="ua-port">独立端口 8003</span>' + btn('推送账号到学习端', 'push-accounts', '', 'btn-primary btn-sm') + '</div>' +
      '</div></header>' +
      '<main class="ua-main">' +
        '<div class="ua-hero">' + mascot() +
          '<div><h1>账号与班级管理</h1><p>统一管理普通用户和管理员账号；账号以 userId 与其他端关联。</p></div>' +
          '<span class="sticker sun">权威账号源</span>' +
        '</div>' +
        '<div class="ua-stats">' +
          stat(users.length, '全部账号', 'grape') +
          stat(users.filter(function (u) { return u.role === 'user'; }).length, '普通用户', 'mint') +
          stat(users.filter(function (u) { return u.role === 'admin'; }).length, '管理员', 'sky') +
          stat(users.filter(function (u) { return !u.active; }).length, '停用', 'coral') +
          stat(classes.length, '班级', 'sun') +
        '</div>' +
        '<div class="card">' +
          '<div class="ua-toolbar">' +
            '<input class="input grow" id="ua-search" placeholder="搜索用户名" value="' + esc(Filter.keyword) + '">' +
            '<select class="select" id="ua-role"><option value="all">全部角色</option>' +
              ['user', 'admin'].map(function (r) {
                const lb = { user: '普通用户', admin: '管理员' }[r];
                return '<option value="' + r + '"' + (Filter.role === r ? ' selected' : '') + '>' + lb + '</option>';
              }).join('') + '</select>' +
            '<select class="select" id="ua-class"><option value="all">全部班级</option>' +
              classes.map(function (c) { return '<option value="' + c.id + '"' + (Filter.classId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
            '<select class="select" id="ua-status"><option value="all">全部状态</option>' +
              '<option value="active"' + (Filter.status === 'active' ? ' selected' : '') + '>启用</option>' +
              '<option value="disabled"' + (Filter.status === 'disabled' ? ' selected' : '') + '>停用</option></select>' +
          '</div>' +
          '<div class="row wrap gap-8 mb-16">' +
            btn('新增账号', 'add-user', '', 'btn-primary btn-sm') +
            btn('批量导入 CSV', 'import-csv', '', 'btn-soft btn-sm') +
            btn('下载 CSV 模板', 'download-template', '', 'btn-soft btn-sm') +
            btn('导出账号', 'export-csv', '', 'btn-soft btn-sm') +
            btn('新增班级', 'add-class', '', 'btn-soft btn-sm') +
            btn('推送勾选账号', 'push-selected', '', 'btn-soft btn-sm') +
            btn('查看审计', 'view-audit', '', 'btn-soft btn-sm') +
            btn('推送设置', 'push-settings', '', 'btn-soft btn-sm') +
          '</div>' +
          '<div class="ua-table-wrap"><table class="ua-table"><thead><tr>' +
            '<th></th><th>用户名</th><th>角色</th><th>班级</th><th>年级</th><th>状态</th><th>创建日期</th><th>操作</th>' +
          '</tr></thead><tbody>' + (rows || '<tr><td colspan="8" class="ua-empty">暂无符合条件的账号</td></tr>') + '</tbody></table></div>' +
        '</div>' +
        '<div class="ua-note">当前数据保存在本管理端浏览器。推送账号到学习端时，学习端会把启用账号写入自己的用户列表；停用账号不会推送。学习端不读取角色和班级之外的管理数据。</div>' +
      '</main>' +
    '</div>';
    bind();
  }

  function bind() {
    const search = document.getElementById('ua-search');
    if (search) search.addEventListener('input', function (e) { Filter.keyword = e.target.value; render(); const s = document.getElementById('ua-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
    [['ua-role', 'role'], ['ua-class', 'classId'], ['ua-status', 'status']].forEach(function (pair) {
      const el = document.getElementById(pair[0]);
      if (el) el.addEventListener('change', function (e) { Filter[pair[1]] = e.target.value; render(); });
    });
  }

  function openModal(title, body, onConfirm) {
    if (!modalRoot) return;
    modalRoot.innerHTML = '<div class="ua-modal-mask"><div class="ua-modal">' +
      '<h3>' + esc(title) + '</h3>' + body +
      '<div class="ua-modal-foot">' + btn('取消', 'modal-close', '', 'btn-soft') + btn('确定', 'modal-confirm', '', 'btn-primary') + '</div>' +
      '</div></div>';
    modalRoot._confirm = onConfirm;
  }
  function closeModal() { if (modalRoot) { modalRoot.innerHTML = ''; modalRoot._confirm = null; } }
  function modalValue(id) { const el = document.getElementById(id); return el ? el.value : ''; }

  function userForm(u) {
    const classes = Core.classes();
    const isEdit = !!u;
    return '<div class="field"><label>用户名</label><input id="f-username" class="input" value="' + esc(u ? u.username : '') + '"' + (isEdit ? '' : ' placeholder="请输入用户名"') + '></div>' +
      (isEdit ? '' : '<div class="field"><label>初始密码</label><input id="f-password" class="input" placeholder="请输入初始密码"></div>') +
      '<div class="field"><label>角色</label><select id="f-role" class="select">' +
        ['user', 'admin'].map(function (r) {
          const lb = { user: '普通用户', admin: '管理员' }[r];
          return '<option value="' + r + '"' + (u && u.role === r ? ' selected' : '') + '>' + lb + '</option>';
        }).join('') + '</select></div>' +
      '<div class="field"><label>班级</label><select id="f-class" class="select"><option value="">未分配</option>' +
        classes.map(function (c) { return '<option value="' + c.id + '"' + (u && u.classId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>';
  }

  function pushAccounts(ids) {
    const accounts = Core.exportAccounts(ids);
    if (!accounts.length) { toast('没有启用状态的账号可推送'); return; }
    let url;
    try { url = new URL(Core.state().target); } catch (e) { toast('学习端地址无效，请在推送设置中填写完整 URL'); return; }
    if (!/^https?:$/.test(url.protocol)) { toast('仅支持 http/https 地址'); return; }
    try { win = window.open(url.href, 'el_learning_app'); } catch (e) {}
    if (!win) { toast('弹窗被拦截，请允许本站弹窗后重试'); return; }
    const payload = { type: 'EL_USER_IMPORT', accounts: accounts, from: location.origin, nonce: Date.now().toString(36) };
    pending = { payload: payload, origin: url.origin, win: win };
    try { win.postMessage(payload, url.origin); } catch (e) {}
    setTimeout(function () { if (pending && pending.win === win) { try { win.postMessage(payload, url.origin); } catch (e) {} } }, 900);
    toast('已向学习端推送 ' + accounts.length + ' 个账号');
  }

  document.addEventListener('click', function (e) {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const action = t.dataset.action;
    const id = t.dataset.id;
    switch (action) {
      case 'add-user':
        openModal('新增账号', userForm(null), function () {
          const r = Core.addUser({ username: modalValue('f-username'), password: modalValue('f-password'), role: modalValue('f-role'), classId: modalValue('f-class') });
          if (!r.ok) { toast(r.error); return false; }
          toast('账号已创建'); render(); return true;
        });
        break;
      case 'edit-user': {
        const u = Core.find(id); if (!u) break;
        openModal('编辑账号', userForm(u), function () {
          const r = Core.updateUser(id, { username: modalValue('f-username'), role: modalValue('f-role'), classId: modalValue('f-class') });
          if (!r.ok) { toast(r.error); return false; }
          toast('已保存'); render(); return true;
        });
        break;
      }
      case 'reset-pwd': {
        const u = Core.find(id); if (!u) break;
        openModal('重置密码 · ' + esc(u.username), '<div class="field"><label>新密码</label><input id="f-newpwd" class="input" placeholder="请输入新密码"></div>', function () {
          const r = Core.resetPassword(id, modalValue('f-newpwd'));
          if (!r.ok) { toast(r.error); return false; }
          toast('密码已重置'); render(); return true;
        });
        break;
      }
      case 'toggle-user': {
        const r = Core.toggleActive(id);
        if (r.ok) { toast(r.active ? '账号已启用' : '账号已停用'); render(); }
        break;
      }
      case 'delete-user':
        if (!window.confirm('确定删除该账号？')) break;
        Core.deleteUser(id); toast('账号已删除'); render(); break;
      case 'add-class':
        openModal('新增班级', '<div class="field"><label>班级名称</label><input id="f-cname" class="input" placeholder="例如 七年级三班"></div><div class="field"><label>年级</label><input id="f-grade" class="input" placeholder="例如 七年级"></div>', function () {
          const r = Core.addClass(modalValue('f-cname'), modalValue('f-grade'));
          if (!r.ok) { toast(r.error); return false; }
          toast('班级已新增'); render(); return true;
        });
        break;
      case 'select': Selected[id] = t.checked; break;
      case 'push-accounts': pushAccounts(null); break;
      case 'push-selected': {
        const ids = Object.keys(Selected).filter(function (k) { return Selected[k]; });
        if (!ids.length) { toast('请先勾选账号'); break; }
        pushAccounts(ids); break;
      }
      case 'download-template': download('用户导入模板.csv', Core.csvTemplate(), 'text/csv;charset=utf-8'); toast('模板已下载'); break;
      case 'export-csv': download('账号导出.csv', Core.exportCSV(), 'text/csv;charset=utf-8'); toast('账号已导出'); break;
      case 'import-csv':
        openModal('批量导入 CSV', '<div class="ua-note">支持表头：用户名,密码,角色,班级,年级。重复的_username 会跳过。</div><input type="file" id="f-csv" accept=".csv,.txt" class="input">', function () {
          const fileEl = document.getElementById('f-csv');
          const file = fileEl && fileEl.files && fileEl.files[0];
          if (!file) { toast('请选择 CSV 文件'); return false; }
          const reader = new FileReader();
          reader.onload = function () {
            const r = Core.importCSV(String(reader.result || ''));
            toast('导入完成：新增 ' + r.added + '，跳过 ' + r.skipped);
            render();
          };
          reader.readAsText(file, 'UTF-8');
          return true;
        });
        break;
      case 'view-audit': {
        const logs = Core.audit().slice(0, 30).map(function (l) {
          return '<div class="batch-item"><div class="batch-main"><b>' + esc(l.action) + '</b><small>' + esc(l.detail) + '</small></div><small>' + esc(l.at) + '</small></div>';
        }).join('') || '<div class="ua-empty">暂无操作记录</div>';
        openModal('操作审计（最近 30 条）', '<div>' + logs + '</div>', function () { return true; });
        break;
      }
      case 'push-settings':
        openModal('推送设置', '<div class="field"><label>学习端地址</label><input id="f-target" class="input" value="' + esc(Core.state().target) + '"></div><div class="ua-note">学习端默认 http://localhost:8000。修改后推送会发往新地址。</div>', function () {
          Core.setTarget(modalValue('f-target')); toast('推送地址已保存'); return true;
        });
        break;
      case 'modal-close': closeModal(); break;
      case 'modal-confirm':
        if (modalRoot && modalRoot._confirm) { if (modalRoot._confirm() === false) break; closeModal(); }
        break;
    }
  });

  window.addEventListener('message', function (e) {
    if (!e.data || e.data.type !== 'EL_LEARN_READY') return;
    if (pending && e.origin === pending.origin) {
      try { e.source.postMessage(pending.payload, pending.origin); } catch (err) {}
    }
  });

  render();
})();
