/* 学习端 → 宠物端事件桥：只发学习事件、只收状态快照，不读写宠物业务数据 */
(function () {
  const PET_ORIGIN = 'http://localhost:8002';
  const QKEY = 'pet_event_queue_v1';
  const SKEY = 'pet_snapshot_cache_v1';
  const POS_KEY = 'pet_companion_pos_v1';
  const HIDDEN_KEY = 'pet_companion_hidden_v1';
  const listeners = [];
  let petWin = null;
  let animTimer = null;
  let drag = null;
  let suppressClick = false;
  let tipLayer = null;
  let restoreChip = null;

  function uid(prefix) { return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function queue() { return read(QKEY, []); }
  function currentUser() { return window.Store && Store.currentUser ? Store.currentUser() : null; }
  function sameHost(origin) {
    try { return new URL(origin).hostname === location.hostname; } catch (e) { return false; }
  }
  function emit(type, data) {
    const u = currentUser();
    if (!u) return null;
    const ev = {
      id: uid('evt'), type: type, userId: u.id,
      at: new Date().toISOString(), source: 'learning', data: data || {}
    };
    const q = queue(); q.push(ev); write(QKEY, q);
    flush();
    return ev;
  }
  function flush() {
    if (!petWin || petWin.closed) return;
    try { petWin.postMessage({ type: 'pet.events', events: queue() }, PET_ORIGIN); } catch (e) {}
  }
  function openPet() {
    const u = currentUser();
    const url = PET_ORIGIN + '/?userId=' + encodeURIComponent(u ? u.id : '') + '&name=' + encodeURIComponent(u ? u.name : '');
    try { petWin = window.open(url, 'pet_companion'); } catch (e) {}
    if (petWin) setTimeout(function () {
      try { petWin.postMessage({ type: 'pet.hello', userId: u ? u.id : '', name: u ? u.name : '' }, PET_ORIGIN); } catch (e) {}
      flush();
    }, 500);
    return petWin;
  }
  function snapshot() { return read(SKEY, null); }
  function onSnapshot(cb) { if (typeof cb === 'function') listeners.push(cb); }

  window.addEventListener('message', function (e) {
    const d = e.data || {};
    if (!sameHost(e.origin)) return;
    if (d.type === 'pet.ready') {
      petWin = e.source;
      const u = currentUser();
      try { e.source.postMessage({ type: 'pet.hello', userId: u ? u.id : '', name: u ? u.name : '' }, e.origin); } catch (err) {}
      flush();
    }
    if (d.type === 'pet.acked' && Array.isArray(d.ids)) {
      const done = d.ids;
      write(QKEY, queue().filter(function (ev) { return done.indexOf(ev.id) < 0; }));
    }
    if (d.type === 'pet.state.snapshot' && d.snapshot) {
      write(SKEY, d.snapshot);
      listeners.forEach(function (cb) { cb(d.snapshot); });
      mountCompanion();
      const card = document.getElementById('pet-summary-card');
      if (card) card.innerHTML = summaryHTML();
    }
  });

  /* 学习小伙伴 = 首页 logo 同款「戴耳机大头娃娃」双手捧读一本翻开的书（保留装备叠加）。
   * 图2 效果：大脑袋占画面主体、蓝色头戴耳机、黑豆眼带高光、腮红微笑，书捧在胸前。 */
  function petSVG(snap, size) {
    const s = snap || {};
    const eq = s.equipped || {};
    const w = size || 58;
    /* 装备叠加：帽子/头饰在头顶，围巾/披风在身侧，绘制在头之后、脸之前。 */
    let acc = '';
    if (eq.hat === 'hat_red') acc += '<path d="M56 42q44-30 88 0l-10 12H66z" fill="#ff6b7a" stroke="#222a4d" stroke-width="4"/>';
    if (eq.hat === 'bow_blue') acc += '<path d="M100 30 74 18v24zM100 30l26-12v24z" fill="#49b9f5" stroke="#222a4d" stroke-width="3.5"/><circle cx="100" cy="30" r="6" fill="#ffc93c" stroke="#222a4d" stroke-width="3"/>';
    if (eq.hat === 'crown_gold') acc += '<path d="M62 42 68 14 84 30 100 8 116 30 132 14 138 42z" fill="#ffc93c" stroke="#222a4d" stroke-width="4"/>';
    if (eq.scarf === 'scarf_sun') acc += '<path d="M64 152q36 18 72 0v12q-36 18-72 0z" fill="#ffc93c" stroke="#222a4d" stroke-width="3.5"/>';
    if (eq.outfit === 'cape_star') acc += '<path d="M56 150 26 194q74 22 148 0l-30-44z" fill="#a98bff" stroke="#222a4d" stroke-width="4"/>';
    /* 双手捧着读的翻开的书：左右两页 + 中缝 + 页内横线。 */
    const book = '<g class="pet-book">' +
      '<path class="pet-book-leaf" d="M100 146Q70 136 46 150L50 180Q76 170 100 180Z" fill="#fff" stroke="#222a4d" stroke-width="3.5" stroke-linejoin="round"/>' +
      '<path class="pet-book-leaf" d="M100 146Q130 136 154 150L150 180Q124 170 100 180Z" fill="#fff" stroke="#222a4d" stroke-width="3.5" stroke-linejoin="round"/>' +
      '<path d="M100 146v34" stroke="#222a4d" stroke-width="3"/>' +
      '<path d="M58 158q18-6 36 0M58 166q18-6 36 0M106 158q18-6 36 0M106 166q18-6 36 0" stroke="#49b9f5" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '</g>';
    /* 两只小手捧住书的下缘两侧。 */
    const hands = '<g class="pet-hands">' +
      '<path d="M48 166q-12-2-14 8 0 10 12 10 10-2 14-10z" fill="#35d6a4" stroke="#222a4d" stroke-width="3.5"/>' +
      '<path d="M152 166q12-2 14 8 0 10-12 10-10-2-14-10z" fill="#35d6a4" stroke="#222a4d" stroke-width="3.5"/>' +
      '</g>';
    return '<svg viewBox="0 0 200 200" style="width:' + w + 'px;height:' + w + 'px" aria-hidden="true">' +
      /* 大头主体：大盘子脸占画面主体，圆润青绿 + 深色描边。 */
      '<ellipse data-pet-head="large" cx="100" cy="92" rx="72" ry="70" fill="#35d6a4" stroke="#222a4d" stroke-width="5"/>' +
      /* 左上柔和高光，增强圆润质感。 */
      '<path d="M52 62q14-26 44-30-26 8-38 34-8 12-12 4z" fill="#8ff0d0" opacity=".55"/>' +
      acc +
      /* 蓝色耳机：头梁跨过头顶 + 左右耳罩。 */
      '<path d="M28 90a72 66 0 0 1 144 0" fill="none" stroke="#222a4d" stroke-width="6" stroke-linecap="round"/>' +
      '<rect x="16" y="78" width="26" height="42" rx="13" fill="#49b9f5" stroke="#222a4d" stroke-width="5"/>' +
      '<rect x="158" y="78" width="26" height="42" rx="13" fill="#49b9f5" stroke="#222a4d" stroke-width="5"/>' +
      /* 黑豆眼 + 高光（cx=76 / 124）。 */
      '<circle cx="76" cy="94" r="9" fill="#222a4d"/><circle cx="124" cy="94" r="9" fill="#222a4d"/>' +
      '<circle cx="73" cy="91" r="3" fill="#fff"/><circle cx="121" cy="91" r="3" fill="#fff"/>' +
      /* 腮红 + 微笑。 */
      '<ellipse cx="56" cy="112" rx="10" ry="6" fill="#ff8fa3" opacity=".8"/><ellipse cx="144" cy="112" rx="10" ry="6" fill="#ff8fa3" opacity=".8"/>' +
      '<path d="M90 112q10 11 20 0" fill="none" stroke="#222a4d" stroke-width="3.5" stroke-linecap="round"/>' +
      book + hands +
      '</svg>';
  }
  function companionHTML() {
    const snap = snapshot();
    return '<button class="pet-close" data-action="pet-close" title="关闭小伙伴（Ctrl+M 可再唤起）" aria-label="关闭小伙伴">×</button>' +
      '<div class="pet-bubble"></div><div class="pet-face">' + petSVG(snap, 54) + '</div>' +
      '<div class="pet-caption">' + (snap ? escName(snap.name) + ' Lv.' + snap.level : '我的小伙伴') + '</div>';
  }
  function escName(name) {
    return String(name || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isHidden() { return read(HIDDEN_KEY, false) === true; }
  function setHidden(value) { write(HIDDEN_KEY, !!value); }
  function applyPosition(el) {
    if (!el.style) el.style = {};
    const p = read(POS_KEY, null);
    if (p && typeof p.x === 'number' && typeof p.y === 'number') {
      el.style.left = clamp(p.x, 0, Math.max(0, (window.innerWidth || 1024) - (el.offsetWidth || 104))) + 'px';
      el.style.top = clamp(p.y, 0, Math.max(0, (window.innerHeight || 768) - (el.offsetHeight || 90))) + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    } else {
      el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.bottom = '';
    }
  }
  function pointOf(e) {
    if (e.touches && e.touches[0]) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    if (e.changedTouches && e.changedTouches[0]) return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function onDragStart(e) {
    const el = e.currentTarget || document.getElementById('pet-companion');
    if (!el || (e.target && e.target.dataset && e.target.dataset.action === 'pet-close')) return;
    const p = pointOf(e);
    if (typeof p.x !== 'number' || typeof p.y !== 'number') return;
    if (e.preventDefault) e.preventDefault();
    suppressClick = false;
    drag = { el: el, x: p.x, y: p.y, left: el.offsetLeft || 0, top: el.offsetTop || 0, moved: false };
  }
  function onDragMove(e) {
    if (!drag) return;
    const p = pointOf(e);
    if (typeof p.x !== 'number' || typeof p.y !== 'number') return;
    const dx = p.x - drag.x, dy = p.y - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    drag.moved = true;
    drag.el.classList.add('dragging');
    const w = window.innerWidth || 1024, h = window.innerHeight || 768;
    const ew = drag.el.offsetWidth || 104, eh = drag.el.offsetHeight || 90;
    drag.left = clamp(drag.left + dx, 0, Math.max(0, w - ew));
    drag.top = clamp(drag.top + dy, 0, Math.max(0, h - eh));
    drag.el.style.left = drag.left + 'px';
    drag.el.style.top = drag.top + 'px';
    drag.el.style.right = 'auto';
    drag.el.style.bottom = 'auto';
    drag.x = p.x; drag.y = p.y;
    if (e.preventDefault) e.preventDefault();
  }
  function onDragEnd() {
    if (!drag) return;
    suppressClick = drag.moved;
    if (drag.moved) write(POS_KEY, { x: drag.left, y: drag.top });
    drag.el.classList.remove('dragging');
    drag = null;
    setTimeout(function () { suppressClick = false; }, 300);
  }
  function bindCompanion(el) {
    el.addEventListener('click', function (e) {
      const d = e.target && e.target.dataset;
      if (d && d.action === 'pet-close') {
        setHidden(true); el.classList.remove('visible'); return;
      }
      if (suppressClick) { suppressClick = false; return; }
      openTips();
    });
    el.addEventListener('mousedown', onDragStart);
    el.addEventListener('touchstart', onDragStart, { passive: false });
  }
  const dragBound = { value: false };
  function bindDragSurface() {
    if (dragBound.value || typeof document === 'undefined') return;
    dragBound.value = true;
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragEnd);
    document.addEventListener('touchmove', onDragMove, { passive: false });
    document.addEventListener('touchend', onDragEnd);
    document.addEventListener('keydown', function (e) {
      const keyM = String(e.key || '').toLowerCase() === 'm';
      if (keyM && ((e.ctrlKey && !e.altKey) || (e.altKey && !e.ctrlKey))) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        toggleCompanion();
        return;
      }
      if ((e.key === 'Escape' || e.key === 'Esc') && tipLayer) closeTips();
    });
  }
  function toggleCompanion() {
    setHidden(!isHidden());
    mountCompanion();
    if (!isHidden() && tipLayer) closeTips();
  }
  /* 浏览器可能拦截 Ctrl+M；隐藏时始终留一个可点的唤起入口。 */
  function ensureRestoreChip(hidden) {
    if (!hidden) {
      if (restoreChip) {
        try { if (typeof restoreChip.remove === 'function') restoreChip.remove(); else if (restoreChip.parentNode) restoreChip.parentNode.removeChild(restoreChip); } catch (e) {}
        restoreChip = null;
      }
      return;
    }
    const existing = document.getElementById('pet-restore');
    if (existing && existing.className === 'pet-restore') { restoreChip = existing; return; }
    const chip = document.createElement('div');
    chip.id = 'pet-restore';
    chip.className = 'pet-restore';
    chip.innerHTML = '<span>唤起小伙伴</span>';
    chip.addEventListener('click', function () { setHidden(false); mountCompanion(); });
    document.body.appendChild(chip);
    restoreChip = chip;
  }
  function mountCompanion(show) {
    const el = document.getElementById('pet-companion');
    if (!el) return;
    if (typeof show === 'boolean') setHidden(!show);
    const hidden = isHidden();
    el.classList.toggle('visible', !hidden);
    el.innerHTML = companionHTML();
    applyPosition(el);
    bindCompanion(el);
    bindDragSurface();
    ensureRestoreChip(hidden);
  }
  function react(kind) {
    const el = document.getElementById('pet-companion');
    if (!el) return;
    el.classList.remove('cheer', 'cheer-sad');
    void el.offsetWidth;
    const bubble = el.querySelector('.pet-bubble');
    if (bubble) {
      const good = ['太棒了！', '答对啦！', '你好厉害！', '继续保持！'];
      bubble.textContent = kind === 'good' ? good[Math.floor(Math.random() * good.length)] : '加油，再试一次！';
    }
    el.classList.add(kind === 'good' ? 'cheer' : 'cheer-sad');
    clearTimeout(animTimer);
    animTimer = setTimeout(function () {
      el.classList.remove('cheer', 'cheer-sad');
      if (bubble) bubble.textContent = '';
    }, 1400);
  }
  /* 点击伙伴就地弹出提示卡：默认中英鼓励语 + 学习小提示，不依赖 8002 宠物端。 */
  function tipsHTML() {
    const snap = snapshot();
    return '<div class="pet-tip-head"><span class="sticker coral">小伙伴提示</span><span class="spacer"></span>' +
      '<button class="icon-btn" data-action="pet-tip-close" aria-label="关闭提示卡">×</button></div>' +
      '<div class="pet-tip-main"><div class="pet-tip-zh">加油！</div><div class="pet-tip-en">Keep going!</div></div>' +
      '<div class="pet-tip-body"><div class="pet-mini">' + petSVG(snap, 84) + '</div>' +
      '<div><b>' + escName(snap && snap.name ? snap.name : '小伙伴') + '</b> 陪你一起学。' +
      '<div class="small muted mt-8">每天进步一点点，错题也会变简单。</div>' +
      '<div class="small muted mt-8">按 Ctrl+M 可以随时唤起或隐藏我。</div>' +
      '<div class="small muted mt-8">后面精彩功能会慢慢释放。</div></div></div>' +
      '<div class="row mt-16"><span class="spacer"></span>' +
      '<button class="btn btn-primary" data-action="pet-tip-close">知道啦</button></div>';
  }
  function closeTips() {
    if (!tipLayer) return;
    try {
      if (typeof tipLayer.remove === 'function') tipLayer.remove();
      else if (tipLayer.parentNode) tipLayer.parentNode.removeChild(tipLayer);
    } catch (e) {}
    tipLayer = null;
  }
  function openTips() {
    closeTips();
    const layer = document.createElement('div');
    layer.id = 'pet-tip-card';
    layer.className = 'modal-backdrop pet-tip-layer';
    layer.innerHTML = '<div class="modal">' + tipsHTML() + '</div>';
    layer.addEventListener('click', function (e) {
      const d = e.target && e.target.dataset;
      if (e.target === layer || (d && d.action === 'pet-tip-close')) closeTips();
    });
    document.body.appendChild(layer);
    tipLayer = layer;
    return layer;
  }
  function summaryHTML() {
    const snap = snapshot();
    if (!snap) return '<div class="empty"><p>还没有小伙伴，注册时选一只吧。</p></div>';
    return '<div class="row"><div class="pet-mini">' + petSVG(snap, 66) + '</div><div style="flex:1">' +
      '<h3 class="mb-0">' + escName(snap.name) + ' <span class="chip">' + (snap.kind === 'dog' ? '小狗' : '小猫') + ' Lv.' + snap.level + '</span></h3>' +
      '<div class="small muted mt-8">心情 ' + snap.mood + ' · 饱腹 ' + snap.hunger + ' · 积分 ' + snap.points + '</div>' +
      '<div class="progress mt-8"><div class="progress-bar" style="width:' + snap.mood + '%"></div></div></div>' +
      '<div class="row">' + btnHtml('打开提示卡', 'pet-open', 'btn-primary btn-sm') + '</div></div>';
  }
  function btnHtml(label, action, cls) {
    return '<button class="btn ' + cls + '" data-action="' + action + '">' + label + '</button>';
  }
  onSnapshot(function () { mountCompanion(); });

  window.PetBridge = {
    emit: emit, openPet: openPet, snapshot: snapshot, onSnapshot: onSnapshot,
    mountCompanion: mountCompanion, toggle: toggleCompanion,
    openTips: openTips, closeTips: closeTips,
    celebrate: function () { react('good'); },
    encourage: function () { react('sad'); }, petSVG: petSVG, summaryHTML: summaryHTML,
    flush: flush
  };
})();
