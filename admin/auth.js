/* 统一管理后台鉴权：后端 /auth 登录 + /auth/me 校验 admin + token 会话。
 * 会话存 localStorage；任何请求 401/403 时自动失效并回调跳登录页。
 * 浏览器挂 window.AdminAuth；Node vm 测试通过 context.AdminAuth 读取。
 */
(function (root) {
  'use strict';
  const SKEY = 'el_console_session_v1';
  const DEFAULT_BASE = (root && root.WORDPAL_API_BASE) || 'http://localhost:8080/api/v1';

  function defaultSession() {
    return { token: '', role: '', username: '', baseUrl: DEFAULT_BASE };
  }
  function read() {
    try {
      const saved = JSON.parse((root.localStorage && root.localStorage.getItem(SKEY)) || 'null');
      const s = Object.assign(defaultSession(), saved || {});
      if (!s.baseUrl) s.baseUrl = DEFAULT_BASE;
      return s;
    } catch (e) { return defaultSession(); }
  }
  function save(patch) {
    const s = Object.assign(read(), patch || {});
    try { if (root.localStorage) root.localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }
  function clear() {
    try { if (root.localStorage) root.localStorage.removeItem(SKEY); } catch (e) {}
  }

  let onUnauthorized = null;
  function setUnauthorizedHandler(fn) { onUnauthorized = fn; }
  function triggerUnauthorized(message) {
    clear();
    if (typeof onUnauthorized === 'function') onUnauthorized(message || '登录已失效，请重新登录');
  }

  function request(path, options) {
    const s = read();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    if (s.token) headers.Authorization = 'Bearer ' + s.token;
    const base = String(s.baseUrl || DEFAULT_BASE).replace(/\/+$/, '');
    const url = base + path;
    const fetchFn = root.fetch;
    if (typeof fetchFn !== 'function') return Promise.reject(new Error('当前环境不支持 fetch'));
    return fetchFn(url, Object.assign({}, options || {}, { headers: headers })).then(function (res) {
      return res.text().then(function (text) {
        let body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
        if (res.status === 401 || res.status === 403) {
          const msg = (body && body.error && body.error.message) || '登录已失效';
          triggerUnauthorized(msg);
          const err = new Error(msg); err.status = res.status; throw err;
        }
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

  function finishLogin(me, fallbackName) {
    if (me.role !== 'admin') {
      clear();
      throw new Error('仅管理员账号可进入管理后台（当前角色：' + me.role + '）');
    }
    save({ role: me.role, username: me.username || me.name || fallbackName || '管理员' });
    return { ok: true, username: me.username || me.name || fallbackName, role: me.role };
  }

  function login(username, password, baseUrl) {
    if (baseUrl) save({ baseUrl: baseUrl });
    return request('/auth/login', {
      method: 'POST', body: JSON.stringify({ username: username, password: password })
    }).then(function (tokens) {
      // 管理员强制二次验证：只返回中间态，不落正式 token、不查 /auth/me。
      if (tokens.requires_totp) {
        return {
          ok: false, requiresTotp: true, pendingToken: tokens.pending_token,
          totpSecret: tokens.totp_secret || '', totpUri: tokens.totp_uri || '',
          username: username
        };
      }
      save({ token: tokens.access_token });
      return request('/auth/me').then(function (me) { return finishLogin(me, username); });
    }).catch(function (e) {
      if (!e.requiresTotp && e.message && e.message.indexOf('管理员') < 0) clear();
      throw e;
    });
  }

  function totpSubmit(path, pendingToken, code) {
    if (!pendingToken || !code) return Promise.reject(new Error('请填写动态码'));
    return request(path, {
      method: 'POST', body: JSON.stringify({ pending_token: pendingToken, code: code })
    }).then(function (tokens) {
      save({ token: tokens.access_token });
      return request('/auth/me').then(function (me) {
        const result = finishLogin(me, 'admin');
        result.recoveryCodes = tokens.recovery_codes || [];
        return result;
      });
    });
  }

  function totpEnable(pendingToken, code) { return totpSubmit('/auth/totp/enable', pendingToken, code); }
  function totpVerify(pendingToken, code) { return totpSubmit('/auth/totp/verify', pendingToken, code); }

  function logout() { clear(); return { ok: true }; }
  function isAuthenticated() {
    const s = read();
    return !!(s.token && s.role === 'admin');
  }
  function session() { return read(); }

  const auth = {
    SKEY: SKEY,
    DEFAULT_BASE: DEFAULT_BASE,
    login: login, logout: logout, session: session,
    totpEnable: totpEnable, totpVerify: totpVerify,
    isAuthenticated: isAuthenticated, request: request,
    setUnauthorizedHandler: setUnauthorizedHandler
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = auth;
  if (root) root.AdminAuth = auth;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
