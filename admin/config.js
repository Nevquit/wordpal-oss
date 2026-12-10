/* 词伴 WordPal · 管理后台运行时配置
 * 本地开发直连 localhost:8080；部署后走同源 /api/v1（由 Nginx 反代，8080 不对外）。
 * 修改后强制刷新浏览器即可生效，无需重新安装。
 */
(function () {
  var loc = window.location || {};
  var host = String(loc.hostname || '').toLowerCase();
  var isLocal = !host || host === 'localhost' || host === '127.0.0.1';
  window.WORDPAL_API_BASE = isLocal ? 'http://localhost:8080/api/v1' : '/api/v1';
})();
