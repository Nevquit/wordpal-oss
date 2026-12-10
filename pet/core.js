/* 宠物领域核心：状态、钱包、库存、商店，独立于学习系统 */
(function () {
  const KEY = 'pet_state_v1';
  const SHOP = {
    clothes: [
      { sku: 'hat_red', category: 'clothes', name: '红色小帽', price: 30, part: 'hat', desc: '精神又可爱' },
      { sku: 'bow_blue', category: 'clothes', name: '蓝色蝴蝶结', price: 40, part: 'hat', desc: '乖巧满分' },
      { sku: 'scarf_sun', category: 'clothes', name: '阳光围巾', price: 50, part: 'scarf', desc: '暖乎乎的' },
      { sku: 'cape_star', category: 'clothes', name: '星星披风', price: 90, part: 'outfit', desc: '像小英雄' },
      { sku: 'crown_gold', category: 'clothes', name: '金色王冠', price: 150, part: 'hat', desc: '今天你是主角' }
    ],
    foods: [
      { sku: 'fish', category: 'foods', name: '小鱼干', price: 10, mood: 10, hunger: 15, desc: '香香脆脆' },
      { sku: 'bone', category: 'foods', name: '骨头饼干', price: 12, mood: 8, hunger: 18, desc: '咔嚓咔嚓' },
      { sku: 'milk', category: 'foods', name: '暖牛奶', price: 15, mood: 12, hunger: 12, desc: '睡前最爱' },
      { sku: 'cake', category: 'foods', name: '生日蛋糕', price: 40, mood: 25, hunger: 25, desc: '大大的惊喜' },
      { sku: 'salmon', category: 'foods', name: '三文鱼大餐', price: 60, mood: 35, hunger: 35, desc: '超级豪华' }
    ]
  };

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  let state = load();
  if (!state || typeof state !== 'object') state = {};
  if (!Array.isArray(state.pets)) state.pets = [];
  if (!state.wallets || typeof state.wallets !== 'object') state.wallets = {};
  if (!Array.isArray(state.processed)) state.processed = [];
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function uid(prefix) { return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, Number(v) || 0)); }
  function dayKey(dateLike) {
    const d = dateLike ? new Date(dateLike) : new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function daysBetween(a, b) {
    const pa = String(a || dayKey()).split('-').map(Number);
    const pb = String(b || dayKey()).split('-').map(Number);
    const da = new Date(pa[0], (pa[1] || 1) - 1, pa[2] || 1);
    const db = new Date(pb[0], (pb[1] || 1) - 1, pb[2] || 1);
    return Math.round((db - da) / 86400000);
  }
  function wallet(userId) {
    if (!state.wallets[userId]) state.wallets[userId] = { points: 0, totalEarned: 0, ledger: [] };
    return state.wallets[userId];
  }
  function pet(userId) {
    return state.pets.find(function (p) { return p.userId === userId; }) || null;
  }
  function ensurePet(userId, userName, kind, petName) {
    if (!userId) return null;
    let p = pet(userId);
    if (p) return p;
    p = {
      id: uid('pet'), userId: userId, name: petName || '小可爱',
      kind: kind === 'dog' ? 'dog' : 'cat',
      mood: 80, hunger: 75, equipped: { hat: '', scarf: '', outfit: '' },
      inventory: [], createdAt: dayKey(), lastDecayAt: dayKey(),
      lastPlayAt: '', owner: userName || ''
    };
    state.pets.push(p);
    save();
    return p;
  }
  function decay(p) {
    if (!p) return;
    const days = Math.max(0, daysBetween(p.lastDecayAt, dayKey()));
    if (days > 0) {
      p.mood = clamp(p.mood - days * 8, 0, 100);
      p.hunger = clamp(p.hunger - days * 12, 0, 100);
      p.lastDecayAt = dayKey();
      save();
    }
  }
  function addPoints(userId, amount, reason, eventId) {
    const w = wallet(userId);
    w.points += amount;
    w.totalEarned += amount;
    w.ledger.unshift({ id: uid('led'), amount: amount, reason: reason, eventId: eventId || '', at: new Date().toISOString() });
    if (w.ledger.length > 200) w.ledger.length = 200;
    return w;
  }
  function applyEvent(ev) {
    if (!ev || !ev.id || !ev.userId) return { ok: false, reason: '事件格式错误' };
    if (state.processed.indexOf(ev.id) >= 0) return { ok: false, reason: '重复事件', duplicate: true };
    state.processed.push(ev.id);
    if (state.processed.length > 1000) state.processed = state.processed.slice(-1000);
    const awards = window.PetRules ? window.PetRules.normalizeAwards(ev.type, ev.data) : [];
    if (ev.type === 'account.created') {
      const info = ev.data || {};
      const created = ensurePet(ev.userId, info.userName, info.kind, info.petName);
      if (created) {
        if (info.kind) created.kind = info.kind === 'dog' ? 'dog' : 'cat';
        if (info.petName) created.name = info.petName;
        save();
      }
    }
    if (ev.type === 'user.login') {
      const w = wallet(ev.userId);
      const todayLogged = w.ledger.some(function (l) { return l.reason === '今日打卡' && dayKey(l.at) === dayKey(ev.at); });
      if (todayLogged) awards.length = 0;
    }
    let gained = 0;
    awards.forEach(function (a) { addPoints(ev.userId, a.points, a.reason, ev.id); gained += a.points; });
    save();
    const p = pet(ev.userId);
    if (p) decay(p);
    return { ok: true, gained: gained, awards: awards };
  }
  function item(sku) {
    return SHOP.clothes.concat(SHOP.foods).find(function (x) { return x.sku === sku; }) || null;
  }
  function buy(userId, sku) {
    const p = pet(userId), w = wallet(userId), goods = item(sku);
    if (!p || !goods) return { ok: false, reason: '商品不存在' };
    if (w.points < goods.price) return { ok: false, reason: '积分不够，再学习一会儿吧' };
    w.points -= goods.price;
    const found = p.inventory.find(function (x) { return x.sku === sku; });
    if (found) found.count += 1;
    else p.inventory.push({ sku: sku, count: 1 });
    w.ledger.unshift({ id: uid('led'), amount: -goods.price, reason: '购买' + goods.name, eventId: '', at: new Date().toISOString() });
    save();
    return { ok: true, goods: goods };
  }
  function feed(userId, sku) {
    const p = pet(userId), goods = item(sku);
    if (!p || !goods || goods.category === 'clothes') return { ok: false, reason: '这不是食物' };
    const owned = p.inventory.find(function (x) { return x.sku === sku && x.count > 0; });
    if (!owned) return { ok: false, reason: '先去商店买一份吧' };
    owned.count -= 1;
    if (owned.count <= 0) p.inventory = p.inventory.filter(function (x) { return x.sku !== sku; });
    p.mood = clamp(p.mood + goods.mood, 0, 100);
    p.hunger = clamp(p.hunger + goods.hunger, 0, 100);
    save();
    return { ok: true, goods: goods };
  }
  function play(userId) {
    const p = pet(userId);
    if (!p) return { ok: false };
    const last = p.lastPlayAt ? new Date(p.lastPlayAt).getTime() : 0;
    if (Date.now() - last < 30000) return { ok: false, reason: '刚玩过，让它休息一下' };
    p.mood = clamp(p.mood + 8, 0, 100);
    p.lastPlayAt = new Date().toISOString();
    save();
    return { ok: true };
  }
  function equip(userId, sku) {
    const p = pet(userId), goods = item(sku);
    if (!p || !goods || goods.category !== 'clothes') return { ok: false, reason: '这件不能穿' };
    const owned = p.inventory.find(function (x) { return x.sku === sku && x.count > 0; });
    if (!owned) return { ok: false, reason: '先去商店买一件吧' };
    const already = p.equipped[goods.part] === sku;
    p.equipped[goods.part] = already ? '' : sku;
    save();
    return { ok: true, equipped: !already };
  }
  function levelOf(w) { return 1 + Math.floor((w.totalEarned || 0) / 60); }
  function snapshot(userId) {
    const p = pet(userId), w = wallet(userId);
    if (!p) return null;
    decay(p);
    return {
      userId: userId, id: p.id, name: p.name, kind: p.kind,
      mood: Math.round(p.mood), hunger: Math.round(p.hunger),
      level: levelOf(w), points: w.points, totalEarned: w.totalEarned,
      equipped: Object.assign({}, p.equipped), inventory: p.inventory.map(function (x) { return Object.assign({}, x); })
    };
  }
  function setLastUser(userId) { state.lastUser = userId || null; save(); }
  function lastUser() { return state.lastUser || null; }
  function ledger(userId) { return wallet(userId).ledger.slice(0, 30); }

  window.PetCore = {
    SHOP: SHOP, item: item, pet: pet, wallet: wallet, ensurePet: ensurePet, decay: decay,
    applyEvent: applyEvent, buy: buy, feed: feed, play: play, equip: equip,
    snapshot: snapshot, ledger: ledger, setLastUser: setLastUser, lastUser: lastUser,
    levelOf: levelOf, dayKey: dayKey
  };
  save();
})();
