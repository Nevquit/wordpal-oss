/* 导入台服务端客户端：登录鉴权 + 教材包真入库（POST /textbooks/import）。
 * 默认离线；只有点击「连接服务端」后才启用，令牌存本地，不写后端数据以外的任何存储。
 */
(function (root) {
  'use strict';
  const CKEY = 'el_admin_api_config_v1';
  const DEFAULT_BASE = (root && root.WORDPAL_API_BASE) || 'http://localhost:8080/api/v1';

  function defaultConfig() {
    return { enabled: false, baseUrl: DEFAULT_BASE, token: '', role: '', username: '' };
  }
  function readConfig() {
    try {
      const saved = JSON.parse((root.localStorage && root.localStorage.getItem(CKEY)) || 'null');
      return Object.assign(defaultConfig(), saved || {});
    } catch (e) { return defaultConfig(); }
  }
  function saveConfig(patch) {
    const cfg = Object.assign(readConfig(), patch || {});
    try { if (root.localStorage) root.localStorage.setItem(CKEY, JSON.stringify(cfg)); } catch (e) {}
    return cfg;
  }
  function request(path, options) {
    const cfg = readConfig();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    if (cfg.token) headers.Authorization = 'Bearer ' + cfg.token;
    const url = String(cfg.baseUrl || DEFAULT_BASE).replace(/\/+$/, '') + path;
    return root.fetch(url, Object.assign({}, options || {}, { headers: headers })).then(function (res) {
      return res.text().then(function (text) {
        let body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
        if (!res.ok) {
          let msg = 'HTTP ' + res.status;
          if (body && body.error && body.error.message) msg = body.error.message;
          else if (body && body.detail) msg = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
          const err = new Error(msg); err.status = res.status; throw err;
        }
        return body;
      });
    });
  }
  function connect(baseUrl) {
    const cfg = saveConfig({ baseUrl: baseUrl || readConfig().baseUrl });
    return request('/health', {}, true).then(function () {
      saveConfig({ enabled: true });
      return { ok: true, baseUrl: cfg.baseUrl };
    }).catch(function (e) {
      return { ok: false, error: e.message || '连接失败' };
    });
  }
  function disconnect() {
    saveConfig({ enabled: false, token: '', role: '', username: '' });
    return { ok: true };
  }
  function login(username, password, baseUrl) {
    const cfg = readConfig();
    const urlBase = baseUrl || cfg.baseUrl;
    if (urlBase && urlBase !== cfg.baseUrl) saveConfig({ baseUrl: urlBase });
    return request('/auth/login', {
      method: 'POST', body: JSON.stringify({ username: username, password: password })
    }).then(function (tokens) {
      saveConfig({ token: tokens.access_token });
      return request('/auth/me');
    }).then(function (me) {
      if (me.role !== 'admin') {
        saveConfig({ token: '' });
        throw new Error('仅管理员账号可导入教材（当前角色：' + me.role + '）');
      }
      saveConfig({ enabled: true, role: me.role, username: me.username || username });
      return { ok: true, username: me.username || username, role: me.role };
    });
  }
  function importBooks(books, mode, name) {
    const cfg = readConfig();
    if (!cfg.enabled || !cfg.token) return Promise.reject(new Error('请先连接服务端并以管理员登录'));
    return request('/textbooks/import', {
      method: 'POST',
      body: JSON.stringify({ name: name || '导入台入库', books: books, mode: mode === 'replace' ? 'replace' : 'append' })
    });
  }
  function listBooks() {
    return request('/textbooks');
  }

  const api = {
    DEFAULT_BASE: DEFAULT_BASE,
    config: readConfig, request: request,
    connect: connect, disconnect: disconnect, login: login,
    importBooks: importBooks, listBooks: listBooks
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.AdminApi = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
