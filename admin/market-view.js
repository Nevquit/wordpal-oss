/* 统一管理后台 · 站外学习资源管理（列表 / 添加 / 删除）。
 * 数据源：GET/POST/DELETE /api/v1/market（GET 公开，写操作 admin 鉴权）。
 * 挂 window.MarketView = { renderHTML, reload, bind, addLink, deleteLink, state }。
 */
(function (root) {
  'use strict';

  let State = { data: null, loaded: false, busy: false, error: '', form: { subject: '', title: '', url: '', description: '' } };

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
      const r = await A().request('/market');
      State.data = (r && r.data) || r || null;
      State.loaded = true;
    } catch (e) {
      State.error = e.message || '加载站外资源失败';
      State.data = null;
      State.loaded = true;
    }
    State.busy = false;
    return State.data;
  }

  async function addLink(form) {
    const payload = {
      subject: String(form.subject || '').trim(),
      title: String(form.title || '').trim(),
      url: String(form.url || '').trim(),
      description: String(form.description || '').trim()
    };
    if (!payload.subject || !payload.title || !payload.url) {
      State.error = '学科、标题、网址为必填项';
      rerender();
      return null;
    }
    State.busy = true; State.error = '';
    try {
      await A().request('/market', { method: 'POST', body: JSON.stringify(payload) });
      State.form = { subject: '', title: '', url: '', description: '' };
      await reload();
    } catch (e) {
      State.error = e.message || '添加失败';
    }
    State.busy = false;
    rerender();
    return State.data;
  }

  async function deleteLink(id) {
    if (!id) return;
    State.busy = true;
    try {
      await A().request('/market/' + encodeURIComponent(id), { method: 'DELETE' });
      await reload();
    } catch (e) {
      State.error = e.message || '删除失败';
    }
    State.busy = false;
    rerender();
  }

  function formHTML() {
    const f = State.form || {};
    function input(key, label, type) {
      return '<label class="field"><span>' + label + '</span><input type="' + (type || 'text') +
        '" data-field="' + key + '" value="' + esc(f[key] || '') + '"' +
        (key === 'url' ? ' placeholder="https://example.com"' : '') + '></label>';
    }
    return '<form class="card" data-action="market-add">' +
      '<div class="card-head"><h3>添加站外资源</h3></div>' +
      '<p class="small muted">填写学科、标题、网址与简介；仅 http(s) 链接可用。提交后所有用户（含访客）可见。</p>' +
      '<div class="form-grid">' +
      input('subject', '学科', 'text') + input('title', '标题', 'text') +
      input('url', '网址', 'url') + input('description', '简介', 'text') +
      '</div>' +
      '<div class="row row-end mt-16"><button type="submit" class="btn btn-primary btn-sm">' +
      (State.busy ? '处理中…' : '添加资源') + '</button></div></form>';
  }

  function listHTML() {
    const groups = (State.data && State.data.groups) || [];
    if (!groups.length) return '<div class="empty">暂无站外资源，先在上方添加一条。</div>';
    let html = '';
    groups.forEach(function (g) {
      html += '<div class="card mt-16"><div class="card-head"><h3>' + esc(g.subject) +
        '</h3><span class="small muted">' + (g.items || []).length + ' 条</span></div>';
      (g.items || []).forEach(function (it) {
        html += '<div class="row" style="align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--line)">' +
          '<div><b>' + esc(it.title) + '</b><div class="small muted">' + esc(it.url) + '</div>' +
          (it.description ? '<div class="small">' + esc(it.description) + '</div>' : '') + '</div>' +
          '<button class="btn btn-ghost btn-sm" data-action="market-delete" data-id="' + esc(it.id) + '">删除</button>' +
          '</div>';
      });
      html += '</div>';
    });
    return html;
  }

  function renderHTML() {
    let html = '';
    if (State.error) html += '<div class="feedback wrong">' + esc(State.error) + '</div>';
    return html + '<section class="view-section">' +
      '<div class="card"><div class="card-head"><h2>站外资源</h2>' +
      '<button class="btn btn-soft btn-sm" data-action="market-refresh">' +
      (State.busy ? '刷新中…' : '刷新列表') + '</button></div>' +
      '<p class="small muted">站外市场按学科分组展示，共 ' +
      esc((State.data && State.data.total) || 0) + ' 条资源。删除后访客与登录用户均不可见。</p></div>' +
      formHTML() + listHTML() + '</section>';
  }

  function bind(main) {
    if (!main) return;
    const form = main.querySelector('[data-action="market-add"]');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const payload = {};
        form.querySelectorAll('[data-field]').forEach(function (el) {
          payload[el.getAttribute('data-field')] = el.value;
        });
        addLink(payload);
      });
    }
    main.querySelectorAll('[data-action="market-delete"]').forEach(function (btn) {
      btn.addEventListener('click', function () { deleteLink(btn.getAttribute('data-id')); });
    });
    const refresh = main.querySelector('[data-action="market-refresh"]');
    if (refresh) refresh.addEventListener('click', function () { reload().then(rerender); });
  }

  root.MarketView = {
    renderHTML: renderHTML, reload: reload, bind: bind,
    addLink: addLink, deleteLink: deleteLink, state: State
  };
})(window);
