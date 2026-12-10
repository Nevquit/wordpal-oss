/* 宠物端界面：主页、商店、衣柜与积分流水 */
(function () {
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const LEARN_URL = 'http://localhost:8000/#/home';
  const params = new URLSearchParams(location.search || '');
  let userId = params.get('userId') || window.PetCore.lastUser() || '';
  let userName = params.get('name') || '';
  let tab = 'shop';
  let category = 'clothes';
  let timer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(timer); timer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  }
  function btn(label, action, extra, cls) {
    return '<button class="btn ' + (cls || '') + '" data-action="' + action + '" ' + (extra || '') + '>' + label + '</button>';
  }
  function petSVG(equipped, kind, size) {
    const eq = equipped || {};
    const cat = kind !== 'dog';
    const w = size || 160;
    let head = cat
      ? '<path d="M52 60 46 24 82 45M148 60l6-36-36 21" fill="' + (cat ? '#ffb56b' : '#d9a36b') + '" stroke="#222a4d" stroke-width="4" stroke-linejoin="round"/>' +
        '<ellipse cx="100" cy="92" rx="52" ry="47" fill="' + (cat ? '#ffc98a' : '#e8b87d') + '" stroke="#222a4d" stroke-width="4"/>'
      : '<ellipse cx="52" cy="96" rx="18" ry="34" fill="#a9754d" stroke="#222a4d" stroke-width="4"/><ellipse cx="148" cy="96" rx="18" ry="34" fill="#a9754d" stroke="#222a4d" stroke-width="4"/>' +
        '<ellipse cx="100" cy="92" rx="52" ry="47" fill="#e8b87d" stroke="#222a4d" stroke-width="4"/>';
    const eyes = '<circle cx="82" cy="88" r="7" fill="#fff" stroke="#222a4d" stroke-width="3"/><circle cx="118" cy="88" r="7" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="84" cy="89" r="3.4" fill="#222a4d"/><circle cx="120" cy="89" r="3.4" fill="#222a4d"/>';
    const face = cat
      ? '<path d="M96 104q4 5 8 0" stroke="#222a4d" stroke-width="3" fill="none"/><path d="M62 102 34 96M62 108 36 112M138 102l28-6M138 108l26 4" stroke="#222a4d" stroke-width="2.5" stroke-linecap="round"/>'
      : '<ellipse cx="100" cy="108" rx="17" ry="12" fill="#f6dcae" stroke="#222a4d" stroke-width="3"/><circle cx="100" cy="104" r="5" fill="#222a4d"/><path d="M100 109v6" stroke="#222a4d" stroke-width="2.5"/>';
    const body = '<path d="M62 152q38-28 76 0v26H62z" fill="' + (cat ? '#ffc98a' : '#e8b87d') + '" stroke="#222a4d" stroke-width="4" stroke-linejoin="round"/>';
    let acc = '';
    if (eq.hat === 'hat_red') acc += '<path d="M60 62q40-30 80 0l-8 10H68z" fill="#ff6b7a" stroke="#222a4d" stroke-width="4" stroke-linejoin="round"/><path d="M56 70h88" stroke="#222a4d" stroke-width="4" stroke-linecap="round"/>';
    if (eq.hat === 'bow_blue') acc += '<path d="M100 44 76 32v26zM100 44l24-12v26z" fill="#49b9f5" stroke="#222a4d" stroke-width="3.5"/><circle cx="100" cy="44" r="6" fill="#ffc93c" stroke="#222a4d" stroke-width="3"/>';
    if (eq.hat === 'crown_gold') acc += '<path d="M64 58 70 32l16 14 14-20 14 20 16-14 6 26z" fill="#ffc93c" stroke="#222a4d" stroke-width="4" stroke-linejoin="round"/>';
    if (eq.scarf === 'scarf_sun') acc += '<path d="M64 142q36 20 72 0v14q-36 20-72 0z" fill="#ffc93c" stroke="#222a4d" stroke-width="3.5"/><path d="M132 150l14 30-14 6-12-26z" fill="#ffc93c" stroke="#222a4d" stroke-width="3.5"/>';
    if (eq.outfit === 'cape_star') acc += '<path d="M58 142 28 190q72 24 144 0l-30-48z" fill="#a98bff" stroke="#222a4d" stroke-width="4" stroke-linejoin="round"/><path d="m100 166 5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1z" fill="#ffc93c" stroke="#222a4d" stroke-width="2.5"/>';
    return '<svg viewBox="0 0 200 200" style="width:' + w + 'px;height:' + w + 'px" aria-hidden="true">' +
      (eq.outfit === 'cape_star' ? acc : '') + body + head + eyes + face +
      (eq.outfit === 'cape_star' ? '' : acc) + '</svg>';
  }
  function itemThumb(goods) {
    if (goods.category === 'clothes') {
      const eq = {}; eq[goods.part] = goods.sku;
      return petSVG(eq, 'cat', 76);
    }
    const art = {
      fish: '<path d="M20 40q20-18 40 0-20 18-40 0z" fill="#49b9f5" stroke="#222a4d" stroke-width="3"/><path d="M20 40 6 30v20z" fill="#49b9f5" stroke="#222a4d" stroke-width="3"/><circle cx="50" cy="37" r="2.5" fill="#222a4d"/>',
      bone: '<path d="M22 32a8 8 0 1 1 8-8l20 20a8 8 0 1 1-8 8z" fill="#fff" stroke="#222a4d" stroke-width="3"/><circle cx="54" cy="52" r="10" fill="#fff" stroke="#222a4d" stroke-width="3"/>',
      milk: '<path d="M28 20h24l-4 40H32z" fill="#fff" stroke="#222a4d" stroke-width="3"/><path d="M28 20q12-14 24 0" fill="#49b9f5" stroke="#222a4d" stroke-width="3"/>',
      cake: '<path d="M18 44h44v14H18z" fill="#ffc93c" stroke="#222a4d" stroke-width="3"/><path d="M18 44q4-14 22-14t22 14" fill="#fff" stroke="#222a4d" stroke-width="3"/><path d="M40 30V18" stroke="#222a4d" stroke-width="3"/>',
      salmon: '<path d="M12 40q24-20 52 0-28 20-52 0z" fill="#ff8f73" stroke="#222a4d" stroke-width="3"/><path d="m12 40-8-12v24z" fill="#ff8f73" stroke="#222a4d" stroke-width="3"/>'
    };
    return '<svg viewBox="0 0 80 80" style="width:76px;height:76px">' + (art[goods.sku] || art.fish) + '</svg>';
  }
  function quote(snap) {
    if (!snap) return '';
    if (snap.hunger < 30) return '肚子咕咕叫啦，想吃好吃的…';
    if (snap.mood < 30) return '有点无聊，陪我玩一会儿嘛。';
    if (snap.mood > 85) return '今天心情超好！一起加油吧！';
    return '我在这里陪你学习，慢慢来。';
  }
  function heroHTML(snap) {
    return '<div class="pet-hero"><div class="pet-stage">' + petSVG(snap.equipped, snap.kind, 160) + '</div>' +
      '<div class="pet-info"><span class="pet-tag">' + (snap.kind === 'dog' ? '小狗' : '小猫') + ' · Lv.' + snap.level + '</span>' +
      '<h1>' + esc(snap.name) + '</h1>' +
      '<div class="pet-quote">' + esc(quote(snap)) + '</div>' +
      '<div class="pet-bars">' +
      '<div class="pet-bar-row"><span>心情</span><div class="progress"><div class="progress-bar" style="width:' + snap.mood + '%"></div></div><span>' + snap.mood + '</span></div>' +
      '<div class="pet-bar-row"><span>饱腹</span><div class="progress"><div class="progress-bar" style="width:' + snap.hunger + '%"></div></div><span>' + snap.hunger + '</span></div>' +
      '</div><div class="row">' + btn('陪它玩一会儿', 'pet-play', '', 'btn-soft') + btn('去商店买吃的', 'tab-shop', '', 'btn-primary') + '</div></div></div>';
  }
  function shopHTML(snap) {
    const list = window.PetCore.SHOP[category];
    return '<div class="pet-tabs">' +
      [['clothes', '漂亮衣服'], ['foods', '美味食物']].map(function (c) {
        return '<span class="chip ' + (category === c[0] ? 'primary' : '') + '" data-action="pet-category" data-value="' + c[0] + '" style="cursor:pointer">' + c[1] + '</span>';
      }).join('') + '</div>' +
      '<div class="shop-grid">' + list.map(function (g) {
        const owned = snap.inventory.find(function (x) { return x.sku === g.sku; });
        return '<div class="shop-item"><div class="thumb">' + itemThumb(g) + '</div><b>' + esc(g.name) + '</b><small>' + esc(g.desc) + '</small>' +
          '<div class="row"><span class="price">' + g.price + ' 分</span><span class="spacer"></span>' +
          btn(owned ? '已拥有 ' + owned.count : '购买', 'pet-buy', 'data-sku="' + g.sku + '"', 'btn-primary btn-sm') + '</div></div>';
      }).join('') + '</div>';
  }
  function wardrobeHTML(snap) {
    if (!snap.inventory.length) return '<div class="empty"><p>衣柜还是空的，去商店挑一件吧。</p></div>';
    return '<div class="shop-grid">' + snap.inventory.map(function (own) {
      const g = window.PetCore.item(own.sku);
      if (!g) return '';
      const isCloth = g.category === 'clothes';
      const wearing = isCloth && snap.equipped[g.part] === g.sku;
      return '<div class="shop-item"><div class="thumb">' + itemThumb(g) + '</div><b>' + esc(g.name) + '</b><small>拥有 ' + own.count + ' 件</small>' +
        '<div class="row">' + btn(isCloth ? (wearing ? '脱下' : '穿上') : '喂给它', isCloth ? 'pet-equip' : 'pet-feed', 'data-sku="' + g.sku + '"', wearing ? 'btn-soft btn-sm' : 'btn-primary btn-sm') + '</div></div>';
    }).join('') + '</div>';
  }
  function ledgerHTML(rows) {
    if (!rows.length) return '<div class="empty"><p>还没有积分记录，去学习赚取第一笔积分吧。</p></div>';
    return rows.map(function (r) {
      return '<div class="ledger-row"><span>' + esc(r.reason) + '</span><span class="spacer"></span><small class="muted">' + esc((r.at || '').slice(5, 16).replace('T', ' ')) + '</small>' +
        '<span class="amount ' + (r.amount >= 0 ? 'plus' : 'minus') + '">' + (r.amount >= 0 ? '+' : '') + r.amount + '</span></div>';
    }).join('');
  }
  function render() {
    if (!userId) {
      app.innerHTML = '<div class="pet-empty card"><h2>还没有领养小伙伴</h2><p class="muted">从学习端注册账号并选一只猫或狗，它就会在这里等你。</p>' +
        '<a class="btn btn-primary" href="' + LEARN_URL + '">回到学习端</a></div>';
      return;
    }
    window.PetCore.setLastUser(userId);
    const snap = window.PetCore.snapshot(userId);
    if (!snap) {
      window.PetCore.ensurePet(userId, userName, 'cat', '小可爱');
      return render();
    }
    app.innerHTML = '<div class="pet-top"><div class="row"><span class="stat-icon">' + petSVG(snap.equipped, snap.kind, 40) + '</span><div><h1 class="mb-0">我的学习小伙伴</h1><div class="small muted">学习赚积分，给它买衣服和食物</div></div></div>' +
      '<div class="pet-points"><span class="coin"></span>' + snap.points + ' 积分</div></div>' +
      heroHTML(snap) +
      '<div class="pet-tabs">' + [['shop', '商店'], ['wardrobe', '衣柜 / 食物'], ['ledger', '积分记录']].map(function (t) {
        return '<span class="chip ' + (tab === t[0] ? 'primary' : '') + '" data-action="pet-tab" data-value="' + t[0] + '" style="cursor:pointer">' + t[1] + '</span>';
      }).join('') + '</div><div class="card">' +
      (tab === 'shop' ? shopHTML(snap) : tab === 'wardrobe' ? wardrobeHTML(snap) : ledgerHTML(window.PetCore.ledger(userId))) + '</div>' +
      '<div class="admin-note">积分由学习行为自动送来：答对 +2、完成练习 +3、复习 +3、考试及格 +15、每日打卡 +5。这里不修改任何学习数据。</div>';
  }
  document.addEventListener('click', function (e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    const a = el.dataset.action, sku = el.dataset.sku, value = el.dataset.value;
    if (a === 'pet-tab') { tab = value; render(); return; }
    if (a === 'pet-category') { category = value; render(); return; }
    if (a === 'pet-buy') {
      const r = window.PetCore.buy(userId, sku);
      toast(r.ok ? '买到啦！' : r.reason);
      render(); broadcast(); return;
    }
    if (a === 'pet-feed') {
      const r = window.PetCore.feed(userId, sku);
      toast(r.ok ? '吃得真香！' : r.reason);
      render(); broadcast(); return;
    }
    if (a === 'pet-equip') {
      const r = window.PetCore.equip(userId, sku);
      toast(r.ok ? (r.equipped ? '穿好啦！' : '已经脱下') : r.reason);
      render(); broadcast(); return;
    }
    if (a === 'pet-play') {
      const r = window.PetCore.play(userId);
      toast(r.ok ? '它开心地转了个圈！' : r.reason);
      render(); broadcast(); return;
    }
  });
  function broadcast() { if (window.PetBridgeServer) window.PetBridgeServer.broadcast(userId); }
  window.PetUI = { refresh: render, petSVG: petSVG };
  render();
})();
