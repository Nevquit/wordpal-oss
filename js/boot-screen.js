/* 词伴 WordPal · 首屏加载页（宠物系统预告）
 * 资源加载期间展示贴纸风宠物动画；window.load 后最短展示 900ms 再淡出。
 * 挂 window.BootScreen，Node vm 测试可通过 module.exports 读取。
 */
(function (root) {
  'use strict';
  var TIPS = [
    '小词伴正在把单词卡摆整齐…',
    '给宠物喂一口「abandon」补充能量…',
    '正在擦亮课文跟读的小耳朵…',
    '马上就好，今天也要一起加油呀！'
  ];
  var MIN_SHOW_MS = 900;
  var FALLBACK_MS = 8000;
  var startedAt = Date.now();
  var timer = null;
  var hidden = false;
  var index = -1;

  function tipEl() { return document.getElementById('boot-tip'); }
  function nextTip() {
    index = (index + 1) % TIPS.length;
    var el = tipEl();
    if (el) el.textContent = TIPS[index];
  }
  function setMessage(text) {
    var el = tipEl();
    if (el && text) el.textContent = String(text);
  }
  function hide() {
    if (hidden) return;
    hidden = true;
    if (timer) { clearInterval(timer); timer = null; }
    var el = document.getElementById('boot-screen');
    if (!el) return;
    el.classList.add('is-hidden');
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 450);
  }
  function finishSoon() {
    setTimeout(hide, Math.max(0, MIN_SHOW_MS - (Date.now() - startedAt)));
  }

  if (typeof document !== 'undefined') {
    nextTip();
    timer = setInterval(nextTip, 1100);
    setTimeout(hide, FALLBACK_MS);
    if (document.readyState === 'complete') finishSoon();
    else if (root && root.addEventListener) root.addEventListener('load', finishSoon);
  }

  var api = { TIPS: TIPS, setMessage: setMessage, hide: hide, isHidden: function () { return hidden; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BootScreen = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
