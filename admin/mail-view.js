/* 统一管理后台 · 邮件管理视图（渲染 + 事件）。
 * 依赖 window.AdminAuth（request）：调用 /admin/mail/status|test|codes。
 * 挂 window.MailView = { renderHTML, reload, bind, sendTest, state }。
 */
(function (root) {
  'use strict';
  const A = function () { return root.AdminAuth; };
  let State = { status: null, codes: [], total: 0, loaded: false, error: '', busy: false, msg: '' };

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
    State.busy = true; State.error = '';
    try {
      const [sr, cr] = await Promise.all([
        A().request('/admin/mail/status'),
        A().request('/admin/mail/codes?offset=0&limit=50')
      ]);
      State.status = (sr && sr.data) || null;
      State.codes = (cr && cr.data && cr.data.items) || [];
      State.total = (cr && cr.data && cr.data.total) || 0;
      State.loaded = true;
    } catch (e) {
      State.error = e.message || '加载邮件配置失败';
      State.loaded = true;
    }
    State.busy = false;
  }

  async function sendTest(email) {
    const value = String(email || '').trim();
    if (!value) { State.msg = '请填写接收测试邮件的邮箱'; toast(State.msg); return false; }
    State.busy = true;
    try {
      const r = await A().request('/admin/mail/test', {
        method: 'POST', body: JSON.stringify({ email: value })
      });
      const d = (r && r.data) || {};
      State.msg = d.sent
        ? '测试邮件已发送至 ' + value
        : '发送失败：' + (d.error || '请检查 SMTP 配置（端口/加密方式/授权码）');
      toast(State.msg);
    } catch (e) {
      State.msg = '测试发信失败：' + e.message;
      toast(State.msg);
    }
    State.busy = false;
    if (root.ConsoleApp && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent();
    return true;
  }

  function val(id) {
    const el = document.getElementById(id);
    return el ? String(el.value == null ? '' : el.value).trim() : '';
  }

  async function saveConfig() {
    const payload = {
      host: val('mail-cfg-host'),
      port: Number(val('mail-cfg-port') || 587),
      user: val('mail-cfg-user'),
      password: val('mail-cfg-password'),
      sender: val('mail-cfg-sender'),
      use_tls: (function () { const el = document.getElementById('mail-cfg-tls'); return el ? !!el.checked : true; })(),
      code_ttl_minutes: Number(val('mail-cfg-ttl') || 5),
      resend_cooldown_seconds: Number(val('mail-cfg-cooldown') || 60),
      proxy: val('mail-cfg-proxy')
    };
    State.busy = true;
    try {
      const r = await A().request('/admin/mail/config', { method: 'PUT', body: JSON.stringify(payload) });
      State.status = (r && r.data) || State.status;
      State.msg = 'SMTP 配置已保存并立即生效';
      toast(State.msg);
    } catch (e) {
      State.msg = '保存失败：' + e.message;
      toast(State.msg);
    }
    State.busy = false;
    if (root.ConsoleApp && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent();
    return true;
  }

  async function resetConfig() {
    State.busy = true;
    try {
      const r = await A().request('/admin/mail/config', { method: 'DELETE' });
      State.status = (r && r.data) || null;
      State.msg = '已恢复为服务器环境变量配置';
      toast(State.msg);
    } catch (e) {
      State.msg = '恢复默认失败：' + e.message;
      toast(State.msg);
    }
    State.busy = false;
    if (root.ConsoleApp && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent();
    return true;
  }

  function configFormHTML() {
    const s = State.status || {};
    return '<form class="mail-config-form" id="mail-config-form" onsubmit="return false">' +
      '<div class="mail-form-grid">' +
        '<div class="mail-form-item"><label>SMTP 主机</label><input id="mail-cfg-host" class="input" placeholder="smtp.qq.com" value="' + esc(s.host || '') + '"></div>' +
        '<div class="mail-form-item"><label>端口</label><input id="mail-cfg-port" class="input" type="number" min="1" max="65535" value="' + esc(String(s.port || 587)) + '"></div>' +
        '<div class="mail-form-item"><label>发信账号</label><input id="mail-cfg-user" class="input" placeholder="noreply@wordpal.cloud" value="' + esc(s.user || '') + '"></div>' +
        '<div class="mail-form-item"><label>授权码／密码</label><input id="mail-cfg-password" class="input" type="password" placeholder="' + (s.password_set ? '已设置，留空则保留原密码' : '未设置') + '" value=""></div>' +
        '<div class="mail-form-item span-2"><label>发件人显示名</label><input id="mail-cfg-sender" class="input" value="' + esc(s.sender || '') + '"></div>' +
        '<div class="mail-form-item"><label>验证码有效期（分钟）</label><input id="mail-cfg-ttl" class="input" type="number" min="1" max="1440" value="' + esc(String(s.code_ttl_minutes || 5)) + '"></div>' +
        '<div class="mail-form-item"><label>重发间隔（秒）</label><input id="mail-cfg-cooldown" class="input" type="number" min="0" max="3600" value="' + esc(String(s.resend_cooldown_seconds == null ? 60 : s.resend_cooldown_seconds)) + '"></div>' +
        '<div class="mail-form-item span-2"><label>HTTP 代理（可选，直连受限时填，如 127.0.0.1:7897）</label><input id="mail-cfg-proxy" class="input" placeholder="留空则直连" value="' + esc(s.proxy || '') + '"></div>' +
      '</div>' +
      '<label class="mail-form-check"><input id="mail-cfg-tls" type="checkbox" ' + (s.use_tls !== false ? 'checked' : '') + '> 使用 TLS（STARTTLS）；不勾选则走 SSL（端口通常 465）</label>' +
      '<div class="row gap-8 mt-12">' +
        btn(State.busy ? '保存中…' : '保存配置', 'mail-config-save', '', 'btn-primary') +
        btn('恢复默认', 'mail-config-reset', '', 'btn-soft btn-sm') +
      '</div>' +
      '<p class="small muted mt-8">配置保存在服务器数据库，保存后立即生效，无需重启。密码不会在页面回显。</p>' +
      '</form>';
  }

  function statusHTML() {
    const s = State.status;
    if (!s) return '<div class="empty">暂无邮件配置数据</div>';
    const rows = [
      ['运行状态', s.configured ? '<span class="chip primary">正式发信</span>' : '<span class="chip">未配置 SMTP</span>'],
      ['SMTP 主机', esc(s.host || '未配置')],
      ['端口', esc(String(s.port || ''))],
      ['加密方式', s.use_tls ? 'TLS（STARTTLS）' : 'SSL'],
      ['发信账号', esc(s.user || '未配置')],
      ['登录密码', s.password_set ? '<span class="chip primary">已设置</span>' : '<span class="chip">未设置</span>'],
      ['发件人', esc(s.sender || '未配置')],
      ['网络代理', s.proxy ? esc(s.proxy) : '直连'],
      ['验证码有效期', esc(String(s.code_ttl_minutes)) + ' 分钟'],
      ['重发间隔', esc(String(s.resend_cooldown_seconds)) + ' 秒']
    ];
    return '<div class="mail-status-grid">' + rows.map(function (r) {
      return '<div class="mail-status-row"><span class="mail-status-key">' + r[0] + '</span><span class="mail-status-val">' + r[1] + '</span></div>';
    }).join('') + '</div>';
  }

  function codesHTML() {
    if (!State.codes.length) return '<div class="empty">暂无验证码发送记录</div>';
    const purposeLabel = { bind: '绑定邮箱', reset: '找回密码' };
    return '<div style="overflow:auto"><table class="preview-table"><thead><tr>' +
      '<th>邮箱</th><th>用途</th><th>发送时间</th><th>过期时间</th><th>状态</th><th>尝试</th>' +
      '</tr></thead><tbody>' + State.codes.map(function (c) {
        const status = c.used ? '<span class="chip">已使用</span>'
          : (new Date(c.expires_at) < new Date() ? '<span class="chip">已过期</span>' : '<span class="chip primary">有效</span>');
        return '<tr><td>' + esc(c.email) + '</td><td>' + esc(purposeLabel[c.purpose] || c.purpose) + '</td><td>' +
          esc(c.created_at || '-') + '</td><td>' + esc(c.expires_at) + '</td><td>' + status + '</td><td>' +
          esc(String(c.attempts)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="small muted mt-8">共 ' + State.total + ' 条记录（仅展示最近 50 条，不含验证码明文与哈希）</div>';
  }

  function renderHTML() {
    if (!State.loaded) return '<div class="console-page"><div class="empty">邮件配置加载中…</div></div>';
    return '<div class="console-page">' +
      '<div class="ua-hero"><div class="ua-mascot-placeholder"></div>' +
        '<div><h1>邮件管理</h1><p>查看 SMTP 配置状态、发送测试邮件、追踪验证码发送记录。</p></div>' +
        '<span class="sticker mint">通知中心</span>' +
      '</div>' +
      (State.error ? '<div class="feedback wrong">' + esc(State.error) + '</div>' : '') +
      '<div class="card"><div class="card-head"><h3><span class="chip primary">1</span> 邮件服务配置</h3>' +
        btn('刷新状态', 'mail-refresh', '', 'btn-soft btn-sm') + '</div>' +
        statusHTML() + '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3><span class="chip primary">2</span> 编辑 SMTP 配置</h3></div>' +
        configFormHTML() + '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3><span class="chip primary">3</span> 发送测试邮件</h3></div>' +
        '<p class="small muted">验证 SMTP 配置是否可用；验证码仅通过邮件送达，接口不回显。</p>' +
        '<div class="row gap-8 wrap"><input id="mail-test-email" class="input" style="max-width:320px" placeholder="输入接收邮箱" autocomplete="email">' +
        btn(State.busy ? '发送中…' : '发送测试邮件', 'mail-test', '', 'btn-primary') + '</div>' +
        (State.msg ? '<div class="feedback mt-8">' + esc(State.msg) + '</div>' : '') +
      '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3><span class="chip primary">4</span> 验证码发送记录</h3></div>' +
        codesHTML() + '</div>' +
    '</div>';
  }

  function bind(container) {
    if (!container) return;
    // 事件由 app.js 全局委托处理（mail-test / mail-refresh）
  }

  const view = {
    renderHTML: renderHTML,
    reload: reload,
    bind: bind,
    sendTest: sendTest,
    saveConfig: saveConfig,
    resetConfig: resetConfig,
    refresh: function () { if (root.ConsoleApp && root.ConsoleApp.renderCurrent) root.ConsoleApp.renderCurrent(); },
    state: function () { return State; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = view;
  if (root) root.MailView = view;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
