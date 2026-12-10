/* 轻量流量埋点：匿名访客 ID 存本地，每天上报一次 page_view。
 * 失败静默、不阻塞页面；登录/新用户事件由后端认证接口记录，不在这里伪造。 */
(function () {
  'use strict';

  var VISITOR_KEY = 'wordpal_visitor_id';
  var DAY_KEY = 'wordpal_track_day';

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function visitorId(ls) {
    try {
      var existing = ls.getItem(VISITOR_KEY);
      if (existing && existing.length >= 4) return existing;
      var id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      ls.setItem(VISITOR_KEY, id);
      return id;
    } catch (e) { return 'v-anonymous'; }
  }

  function baseUrl() {
    try {
      var cfg = JSON.parse((window.localStorage || {}).getItem ? window.localStorage.getItem('wordpal_api_config_v1') : 'null');
      if (cfg && cfg.baseUrl) return String(cfg.baseUrl).replace(/\/+$/, '');
    } catch (e) {}
    try {
      var host = window.location && String(window.location.hostname || '').toLowerCase();
      if (host && host !== 'localhost' && host !== '127.0.0.1') return '/api/v1';
    } catch (e) {}
    return 'http://localhost:8080/api/v1';
  }

  async function trackPageView() {
    var ls;
    try { ls = window.localStorage; } catch (e) { return; }
    if (!ls) return;
    var day = today();
    try {
      if (ls.getItem(DAY_KEY) === day) return;
    } catch (e) { return; }
    var id = visitorId(ls);
    var path = '';
    try { path = (window.location && window.location.pathname) || ''; } catch (e) {}
    try { ls.setItem(DAY_KEY, day); } catch (e) {}
    try {
      var res = await fetch(baseUrl() + '/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'page_view', visitor_id: id, path: path }),
        keepalive: true
      });
      /* 非 2xx 时回滚去重标记，下次访问还有机会补报。 */
      if (!res || !res.ok) { try { ls.removeItem(DAY_KEY); } catch (e) {} }
    } catch (e) {
      try { ls.removeItem(DAY_KEY); } catch (e2) {}
    }
  }

  window.WordPalTracker = { trackPageView: trackPageView, today: today, visitorId: visitorId };

  /* 启动即上报（同源部署下匿名可用），不 await、不阻塞首屏渲染。 */
  try { trackPageView(); } catch (e) {}
})();
