/* 版本更新探测：定时核对服务器 index.html 里的 app.js 版本号，
 * 发现新版时显示可点击刷新的提示条。纯静态实现，不依赖后端。 */
(function () {
  'use strict';

  var INTERVAL_MS = 5 * 60 * 1000;   // 每 5 分钟检查一次
  var BOOT_DELAY_MS = 3000;          // 启动后延迟 3 秒首次检查
  var APP_RE = /app\.js\?v=([0-9a-z]+)/i;
  var banner = null;
  var dismissed = '';
  var checking = false;

  /* 从 HTML 文本里提取 app.js 的版本号（纯函数，便于测试）。 */
  function extractVersion(html) {
    var m = String(html == null ? '' : html).match(APP_RE);
    return m ? m[1] : '';
  }

  /* 从当前页面已加载的 <script> 里取本地版本号。 */
  function localVersion(doc) {
    var d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d || !d.getElementsByTagName) return '';
    var scripts = d.getElementsByTagName('script');
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute('src') || scripts[i].src || '';
      var m = String(src).match(APP_RE);
      if (m) return m[1];
    }
    return '';
  }

  function ensureBanner(doc) {
    var d = doc || document;
    if (banner && banner.parentNode) return banner;
    banner = d.createElement('div');
    banner.className = 'update-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML =
      '<span class="update-banner-text">发现新版本，刷新后生效</span>' +
      '<button type="button" class="update-banner-refresh">立即刷新</button>' +
      '<button type="button" class="update-banner-close" aria-label="稍后再说">×</button>';
    banner.querySelector('.update-banner-refresh').addEventListener('click', function () {
      if (typeof location !== 'undefined') location.reload(true);
    });
    banner.querySelector('.update-banner-close').addEventListener('click', function () {
      hideBanner();
      dismissed = currentVersion;
    });
    (d.body || d.documentElement).appendChild(banner);
    return banner;
  }

  var currentVersion = '';
  function showBanner(version, doc) {
    currentVersion = version || '';
    var b = ensureBanner(doc);
    b.classList.add('show');
  }
  function hideBanner() {
    if (banner) banner.classList.remove('show');
  }

  /* 执行一次检查：no-store + 时间戳绕过缓存，返回 Promise<boolean>（是否发现新版）。 */
  function check() {
    var local = localVersion();
    if (!local || typeof fetch !== 'function' || checking) return Promise.resolve(false);
    checking = true;
    var url = 'index.html?t=' + Date.now();
    return fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var remote = extractVersion(html);
        if (remote && remote !== local && remote !== dismissed) {
          showBanner(remote);
          return true;
        }
        return false;
      })
      .catch(function () { return false; })
      .then(function (found) { checking = false; return found; });
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    if (typeof setTimeout === 'function') setTimeout(check, BOOT_DELAY_MS);
    if (typeof setInterval === 'function') setInterval(check, INTERVAL_MS);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) check();
      });
    }
  }

  window.UpdateChecker = {
    extractVersion: extractVersion,
    localVersion: localVersion,
    check: check,
    start: start,
    showBanner: showBanner,
    hideBanner: hideBanner,
    _reset: function () { started = false; checking = false; dismissed = ''; if (banner && banner.parentNode) banner.parentNode.removeChild(banner); banner = null; }
  };

  /* 测试环境可设 window.WORDPAL_NO_AUTO_UPDATE = true 关闭自动启动。 */
  if (typeof document !== 'undefined' && !window.WORDPAL_NO_AUTO_UPDATE) start();
})();
