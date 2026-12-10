/* 统一管理后台 · 投稿审核视图（渲染 + 事件）。
 * 依赖 window.AdminAuth.request：调用 /user-content/submissions/pending|approve|reject。
 * 用户上传的教材先落独立暂存库，审核通过才并入主库并进入分享市场。
 * 挂 window.ReviewView = { renderHTML, reload, approve, reject, bind, state }。
 */
(function (root) {
  'use strict';
  let State = { items: [], loaded: false, busy: false, error: '', msg: '' };

  function A() { return root.AdminAuth; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function btn(label, action, id, cls) {
    return '<button class="btn ' + (cls || 'btn-sm') + '" data-action="' + action + '" data-id="' + esc(id) + '">' + label + '</button>';
  }
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function rerender() {
    if (root.ConsoleApp && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent();
  }

  async function reload() {
    State.busy = true; State.error = '';
    try {
      // 拉全部投稿历史（pending/approved/rejected），不再只看待审
      const r = await A().request('/user-content/submissions/history');
      State.items = (r && r.data && r.data.items) || [];
      State.loaded = true;
    } catch (e) {
      State.error = e.message || '加载投稿历史失败';
      State.items = [];
      State.loaded = true;
    }
    State.busy = false;
    return State.items;
  }

  const STATUS_LABEL = { pending: '待审', approved: '已通过', rejected: '已驳回' };
  function statusChip(status) {
    const key = status || 'pending';
    const cls = key === 'approved' ? 'green' : key === 'rejected' ? 'warning' : '';
    return '<span class="chip ' + cls + '" data-status="' + esc(key) + '">' +
      esc(STATUS_LABEL[key] || key) + '</span>';
  }

  function rowsHTML() {
    if (!State.items.length) {
      return '<div class="card empty"><p class="muted">暂无投稿记录。用户上传的教材会先进入暂存库，审核通过后才会出现在分享市场。</p></div>';
    }
    return State.items.map(function (s) {
      const who = s.owner_id ? esc(s.owner_id.slice(0, 8)) : '未知用户';
      const when = s.created_at ? esc(String(s.created_at).replace('T', ' ').slice(0, 16)) : '—';
      const pending = (s.status || 'pending') === 'pending';
      const vis = s.visibility === 'private' ? '私有' : '公开';
      return '<div class="card review-row" style="margin-bottom:12px">' +
        '<div class="row" style="justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">' +
          '<div><b style="font-size:16px">' + esc(s.title || '未命名教材') + '</b> ' + statusChip(s.status) +
          '<div class="small muted mt-8">投稿用户：' + who + ' · 提交时间：' + when + ' · 可见性：' + vis + '</div></div>' +
          '<div class="row" style="gap:8px">' +
            '<button class="btn btn-soft btn-sm" data-action="review-download" data-id="' + esc(s.id) + '">下载投稿教材</button>' +
            (pending
              ? btn('通过并发布', 'review-approve', s.id, 'btn btn-primary btn-sm') +
                btn('驳回', 'review-reject', s.id, 'btn btn-ghost btn-sm')
              : '') +
          '</div>' +
        '</div></div>';
    }).join('');
  }

  function renderHTML() {
    let out = '<div class="page-head"><div><div class="row"><h2 class="mb-0">投稿审核</h2></div>' +
      '<p class="subtitle mt-8">保留全部投稿历史（待审 / 已通过 / 已驳回）；通过后并入主库并免费公开分享，可下载投稿教材原文留档。</p></div>' +
      btn('刷新列表', 'review-refresh', '', 'btn btn-soft btn-sm') + '</div>';
    if (State.error) out += '<div class="card warn" style="margin-bottom:12px">加载失败：' + esc(State.error) + '</div>';
    if (State.msg) out += '<div class="card" style="margin-bottom:12px">' + esc(State.msg) + '</div>';
    out += rowsHTML();
    return out;
  }

  async function approve(id) {
    if (!id) return false;
    State.busy = true;
    try {
      await A().request('/user-content/submissions/' + encodeURIComponent(id) + '/approve', { method: 'POST' });
      State.msg = '已通过并发布，教材已并入主库。';
      toast(State.msg);
    } catch (e) {
      State.msg = '审核通过失败：' + (e.message || '请稍后重试');
      toast(State.msg);
    }
    State.busy = false;
    await reload();
    rerender();
    return true;
  }

  async function reject(id) {
    if (!id) return false;
    State.busy = true;
    try {
      await A().request('/user-content/submissions/' + encodeURIComponent(id) + '/reject', { method: 'POST' });
      State.msg = '已驳回该投稿。';
      toast(State.msg);
    } catch (e) {
      State.msg = '驳回失败：' + (e.message || '请稍后重试');
      toast(State.msg);
    }
    State.busy = false;
    await reload();
    rerender();
    return true;
  }

  async function downloadPayload(id) {
    if (!id) return false;
    try {
      const r = await A().request(`/user-content/submissions/${encodeURIComponent(id)}/payload`);
      const data = (r && r.data) || {};
      const name = data.filename || ((data.title || '投稿') + '.json');
      const content = JSON.stringify(data.payload || {}, null, 2);
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      State.msg = '已下载投稿教材原文：' + name;
      toast('已下载投稿教材原文');
      rerender();
      return true;
    } catch (e) {
      State.msg = '下载失败：' + (e.message || '请稍后重试');
      toast(State.msg);
      rerender();
      return false;
    }
  }

  function bind(main) {
    if (!main || !main.querySelectorAll) return;
    main.querySelectorAll('[data-action="review-approve"]').forEach(function (b) {
      b.addEventListener('click', function () { approve(b.dataset.id); });
    });
    main.querySelectorAll('[data-action="review-reject"]').forEach(function (b) {
      b.addEventListener('click', function () { reject(b.dataset.id); });
    });
    main.querySelectorAll('[data-action="review-download"]').forEach(function (b) {
      b.addEventListener('click', function () { downloadPayload(b.dataset.id); });
    });
    const refresh = main.querySelector('[data-action="review-refresh"]');
    if (refresh) refresh.addEventListener('click', function () { reload().then(rerender); });
  }

  root.ReviewView = {
    renderHTML: renderHTML, reload: reload, approve: approve, reject: reject, bind: bind,
    downloadPayload: downloadPayload,
    state: State
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
