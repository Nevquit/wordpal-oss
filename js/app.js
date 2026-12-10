/* 界面与交互：hash 路由 + 原生 DOM 渲染 */
(function () {
  /* 与 index.html 静态资源版本号保持一致，便于反馈问题时定位版本。 */
  const APP_VERSION = '20261209e';
  const CONTACT_QQ = '416449541';
  /* 主题系统：注册表驱动 + 平级皮肤层。切主题不改功能、路由与页面结构。
   * 积分解锁只预留钩子：list().price 与 canUse() 为将来接入点，本期全部免费放行。 */
  const THEME_KEY = 'wordpal_theme_v1';
  const THEME_UNLOCK_KEY = 'wordpal_theme_unlocks_v1';
  /* 注册表：新增主题只需加一项 + 一份 themes/<id>.css，业务代码不动。 */
  const THEME_REGISTRY = [
    { id: 'classic', label: '经典', desc: '奶油底色 · 粗描边贴纸感', price: 0,
      swatches: ['#fff9ef', '#ffc93c', '#35d6a4'] },
    { id: 'jade', label: '青玉', desc: '暖白底色 · 通透细边柔阴影', price: 0,
      swatches: ['#FAF9F6', '#3E9C86', '#4FB89E'] }
  ];
  const Theme = {
    list: function () { return THEME_REGISTRY.slice(); },
    find: function (id) { return THEME_REGISTRY.filter(function (t) { return t.id === id; })[0] || null; },
    current: function () {
      try { const v = localStorage.getItem(THEME_KEY); return this.find(v) ? v : 'classic'; }
      catch (e) { return 'classic'; }
    },
    label: function () { const t = this.find(this.current()); return t ? t.label : '经典'; },
    /* 解锁钩子：本期 price 全为 0，直接放行；将来接积分时改为校验已解锁列表与积分余额。 */
    canUse: function (id) { return !!this.find(id); },
    unlocked: function () {
      try { return JSON.parse(localStorage.getItem(THEME_UNLOCK_KEY) || '[]'); } catch (e) { return []; }
    },
    set: function (name) {
      if (!this.canUse(name)) return false;
      try { localStorage.setItem(THEME_KEY, name); } catch (e) {}
      try {
        document.documentElement.dataset.theme = name;
        document.documentElement.classList.toggle('theme-jade', name === 'jade');
      } catch (e) {}
      return true;
    },
    apply: function () { this.set(this.current()); }
  };
  window.WordPalTheme = Theme;
  Theme.apply();
  /* 侧栏折叠：状态本地持久化；切换只改 root class，不重绘整页、不改路由、不丢输入。
   * 折叠侧栏让默写页更沉浸（贴近参考稿的全屏体验）。 */
  const SIDEBAR_KEY = 'wordpal_sidebar_collapsed_v1';
  const Sidebar = {
    collapsed: function () {
      try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch (e) { return false; }
    },
    set: function (v) {
      try { localStorage.setItem(SIDEBAR_KEY, v ? '1' : '0'); } catch (e) {}
      try { document.documentElement.classList.toggle('sidebar-collapsed', !!v); } catch (e) {}
      return !!v;
    },
    toggle: function () { return this.set(!this.collapsed()); },
    apply: function () { this.set(this.collapsed()); }
  };
  window.WordPalSidebar = Sidebar;
  Sidebar.apply();
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const Speech = AudioEngine.Speech;
  const Sound = AudioEngine.Sound;
  const Recorder = AudioEngine.Recorder;
  const SOUND_TYPES = AudioEngine.SOUND_TYPES || [];
  const KEYBOARD_SKINS = [
    { id: 'sun', label: '奶油黄' }, { id: 'mint', label: '薄荷绿' },
    { id: 'sky', label: '天空蓝' }, { id: 'grape', label: '葡萄紫' }
  ];
  // 触屏设备用系统键盘输入：不渲染模拟键盘（样式里同时隐藏，双保险）。
  function isTouchLayout() {
    if (typeof window === 'undefined') return false;
    try {
      if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return true;
    } catch (e) {}
    const w = window.innerWidth;
    return typeof w === 'number' && w > 0 && w <= 1024;
  }
  function soundOption(t) {
    const cur = Store.currentUser() && Store.currentUser().settings.soundType;
    return '<option value="' + t.id + '" ' + (cur === t.id ? 'selected' : '') + '>' + t.label + '</option>';
  }
  let toastTimer = null;
  let AuthMode = 'login';
  let LessonTab = 'word';
  let Session = null;
  let ExamSession = null;
  let ExamTimer = null;
  let ExamConfig = { scope: 'lesson', target: 'l1', count: 10, duration: 15, pass: 60, retake: true, kinds: ['listen-word', 'zh-en', 'listen-sentence', 'choice'] };
  let TextViewState = null;
  let ShadowState = null;
  let ErrorFilter = { type: 'all', status: 'pending' };
  let StatsPeriod = 'week';
  let LastNonSettingsHash = '#/home';
  let PetDraft = { kind: 'cat', name: '' };
  let AuthBusy = false;   // 登录/注册提交进行中：按钮显示加载态并防重复提交
  let ManageState = { bookId: null, unitId: 'u1', lessonId: 'l1', tab: 'words' };
  /* 用户内容模块：null=未加载，undefined=加载中，其余=数据。避免 render 里重复触发请求。 */
  let UCData = { shared: null, mine: null, profile: null, profileId: null, report: null };
  /* 站内消息：登录后从服务端拉取，不写本地存储；定时轮询新消息并响铃提示。 */
  let inboxData = { items: [], unread: 0 };
  let inboxUnread = 0;
  /* 申请者视角：自己发出的访问申请；轮询对比状态变化，给申请人结果提示。 */
  let myRequestsData = { items: [] };
  let myReqFingerprint = '';
  let msgPollTimer = null;
  let msgSoundEnabled = true;
  let UCPreview = null;
  /* 教材目录：null=未加载，undefined=加载中，数组=全部教材（含未授权）。 */
  let CatalogData = null;
  /* 访客教材结构预览：null=未加载，undefined=加载中，对象=某本书的目录树。 */
  let GuestTreeData = null;
  /* 注册引导前的来源页：注册/登录成功后原路返回。 */
  let PendingHash = '';
  let AuthGateOpen = false;  // 访客点了受限入口后，当前路由也显示注册表单
  let bookQuery = '';      // 教材库搜索关键词
  let myBookQuery = '';    // 我的教材搜索关键词
  /* 虚拟键盘显隐：纯前端状态，默认收起（参考稿 kbdOpen=false），记在本地。 */
  const KBD_KEY = 'wordpal_kbd_visible_v1';
  let keyboardVisible = false;
  try { keyboardVisible = localStorage.getItem(KBD_KEY) === '1'; } catch (e) { keyboardVisible = false; }
  /* 键盘皮肤面板：默认收起，点「皮肤 ›」展开（静态图确认）。 */
  let skinPanelOpen = false;
  /* 听音倍速：向右弹出的直条选择器，默认 1x，档位与展开态都在本地记忆。 */
  const RATE_KEY = 'wordpal_dict_rate_v1';
  const RATE_OPTIONS = [0.6, 0.8, 1, 1.2, 1.5];
  let dictRate = 1;
  let rateFanOpen = false;
  try {
    const savedRate = Number(localStorage.getItem(RATE_KEY));
    if (RATE_OPTIONS.indexOf(savedRate) >= 0) dictRate = savedRate;
  } catch (e) { dictRate = 1; }

  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/>',
    book: '<path d="M4 4h9a3 3 0 0 1 3 3v14H7a3 3 0 0 1-3-3z"/><path d="M16 7h4v14H7"/>',
    scroll: '<path d="M6 4h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H8a4 4 0 0 1-4-4V6a2 2 0 0 1 2-2z"/><path d="M8 4a4 4 0 0 0-4 4"/><path d="M9 11h7M9 15h5"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21h-4v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.64 15a1.7 1.7 0 0 0-1.55-1H3v-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.64a1.7 1.7 0 0 0 1-1.55V3h4v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.36 9v.09a1.7 1.7 0 0 0 1.51 1H21v4h-.09a1.7 1.7 0 0 0-1.51 1z"/>',
    play: '<path d="m7 4 12 8-12 8z"/>',
    pause: '<path d="M7 4h4v16H7zM15 4h4v16h-4z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    next: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    clipboard: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V2h6v2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M7 3v6h8V3M7 21v-8h10v8"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    headphone: '<path d="M3 14v-3a9 9 0 0 1 18 0v3"/><rect x="2" y="13" width="5" height="8" rx="2"/><rect x="17" y="13" width="5" height="8" rx="2"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3-6.2 3.3L7 14.2 2 9.3l6.9-1z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4"/><path d="M12 17h.01"/>',
    alert: '<path d="M12 3 2 21h20z"/><path d="M12 9v5M12 17h.01"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    /* 单词背诵入口：喇叭造型，呼应「按读音分块」。 */
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9a4 4 0 0 1 0 6"/><path d="M19.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    /* 主题入口图标（侧栏 + 我的页）：太阳造型，代表外观/换肤。 */
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.4M12 19.6V22M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2 12h2.4M19.6 12H22M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7"/>',
    /* 历史栏目入口：沙漏造型，代表时间与历史。 */
    hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7 3c0 4.5 5 5.5 5 9s-5 4.5-5 9"/><path d="M17 3c0 4.5-5 5.5-5 9s5 4.5 5 9"/>',
    /* 站外市场入口：指南针造型，代表向外探索。 */
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }
  function mascot(size) {
    const cls = 'mascot mascot-' + size;
    const classic = '<svg class="' + cls + ' mascot-svg-classic" viewBox="0 0 100 100" aria-hidden="true">' +
      '<path d="M50 10c25 0 40 18 39 43-1 22-17 37-39 37S11 75 10 53C9 28 25 10 50 10Z" fill="#35d6a4" stroke="#222a4d" stroke-width="4"/>' +
      '<path d="M18 43c0-19 14-31 32-31s32 12 32 31" fill="none" stroke="#222a4d" stroke-width="4" stroke-linecap="round"/>' +
      '<rect x="9" y="39" width="15" height="23" rx="7" fill="#49b9f5" stroke="#222a4d" stroke-width="4"/>' +
      '<rect x="76" y="39" width="15" height="23" rx="7" fill="#49b9f5" stroke="#222a4d" stroke-width="4"/>' +
      '<circle cx="37" cy="53" r="8" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="63" cy="53" r="8" fill="#fff" stroke="#222a4d" stroke-width="3"/>' +
      '<circle cx="39" cy="54" r="3.5" fill="#222a4d"/><circle cx="65" cy="54" r="3.5" fill="#222a4d"/>' +
      '<circle cx="27" cy="68" r="5" fill="#ff6b7a" opacity=".75"/><circle cx="73" cy="68" r="5" fill="#ff6b7a" opacity=".75"/>' +
      '<path d="M42 70q8 9 16 0" fill="none" stroke="#222a4d" stroke-width="3.5" stroke-linecap="round"/>' +
      '</svg>';
    const jade = '<svg class="' + cls + ' mascot-svg-jade" viewBox="0 0 120 120" aria-hidden="true">' +
      '<path d="M22 58A38 38 0 0 1 98 58" fill="none" stroke="#3B82C4" stroke-width="7" stroke-linecap="round"/>' +
      '<circle cx="60" cy="63" r="35" fill="#5CC7AB"/>' +
      '<rect x="14" y="53" width="14" height="24" rx="7" fill="#3B82C4"/>' +
      '<rect x="92" y="53" width="14" height="24" rx="7" fill="#3B82C4"/>' +
      '<circle cx="47" cy="59" r="9" fill="#fff"/><circle cx="73" cy="59" r="9" fill="#fff"/>' +
      '<circle cx="48" cy="60" r="4.4" fill="#1F2D2A"/><circle cx="74" cy="60" r="4.4" fill="#1F2D2A"/>' +
      '<ellipse cx="33" cy="73" rx="7" ry="5" fill="#F2A9A0"/><ellipse cx="87" cy="73" rx="7" ry="5" fill="#F2A9A0"/>' +
      '<path d="M53 77q7 8 14 0" fill="none" stroke="#1F2D2A" stroke-width="2.4" stroke-linecap="round"/>' +
      '</svg>';
    return classic + jade;
  }
  function doodle(kind, style) {
    const art = {
      star: '<path d="M20 2 25 15 38 16 28 25 31 38 20 31 9 38 12 25 2 16 15 15Z" fill="#ffc93c" stroke="#222a4d" stroke-width="3" stroke-linejoin="round"/>',
      spark: '<path d="M20 3 23 16 36 20 23 24 20 37 17 24 4 20 17 16Z" fill="#ff6b7a" stroke="#222a4d" stroke-width="3" stroke-linejoin="round"/>',
      bubble: '<circle cx="20" cy="20" r="15" fill="#a98bff" stroke="#222a4d" stroke-width="3"/><circle cx="15" cy="15" r="4" fill="#fff" opacity=".8"/>'
    };
    return '<span class="doodle" style="' + style + '"><svg viewBox="0 0 40 40">' + (art[kind] || art.star) + '</svg></span>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  window.toast = function (msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  };
  function route() {
    const raw = (location.hash || '#/home').replace(/^#\/?/, '');
    const parts = raw.split('?');
    return { parts: parts[0].split('/').filter(Boolean), params: new URLSearchParams(parts[1] || '') };
  }
  function go(hash) {
    if (location.hash === hash) { cleanup(); render(); }
    else location.hash = hash;
  }
  /* 用户内容异步加载：render 同步渲染，这里只在首次进入某路由时拉一次数据。 */
  function ensureUC(key, loader) {
    if (UCData[key] !== null) return;
    UCData[key] = undefined;
    loader().then(function (d) { UCData[key] = d || {}; render(); })
      .catch(function (err) { UCData[key] = {}; toast(err.message || '加载失败'); render(); });
  }
  /* 教材目录异步加载：展示全部教材（含未授权），与内容树授权过滤分离。 */
  function loadCatalog(force) {
    if (!force && CatalogData !== null) return;
    if (!window.ApiClient || typeof ApiClient.catalogBooks !== 'function' || typeof fetch !== 'function') {
      CatalogData = []; return;
    }
    CatalogData = undefined;
    ApiClient.catalogBooks().then(function (rows) {
      CatalogData = Array.isArray(rows) ? rows : [];
      render();
    }).catch(function (err) { CatalogData = []; toast(err.message || '加载教材目录失败'); render(); });
  }
  /* 访客导入公开教材：用公开的 tree 接口拉取内容，转成可学习的本地教材。
   * 只处理 visibility=public 的目录项；私有教材仍走注册申请流程。 */
  function guestPublicBook(bookId) {
    const row = (Array.isArray(CatalogData) ? CatalogData : []).find(function (c) { return c.id === bookId; });
    return row && row.visibility === 'public' ? row : null;
  }
  function importGuestBook(bookId) {
    if (!window.ApiClient || typeof ApiClient.guestBookTree !== 'function' || typeof fetch !== 'function') {
      toast('无法获取教材内容'); return;
    }
    toast('正在获取教材内容…');
    ApiClient.guestBookTree(bookId).then(function (tree) {
      if (!tree || !tree.id) throw new Error('教材内容为空');
      const books = ApiClient.booksFromTrees ? ApiClient.booksFromTrees([tree]) : [];
      if (!books.length) throw new Error('教材内容解析失败');
      const existing = Store.libraryBooks().filter(function (b) { return b.id !== bookId; });
      Store.replaceLibrary(existing.concat(books));
      if (Store.importBook(bookId)) { toast('已导入到我的教材，可以开始学习了'); render(); }
      else toast('导入失败，可能已导入');
    }).catch(function (err) { toast((err && err.message) || '获取内容失败'); });
  }
  /* 访客教材结构：异步拉公开 tree，只渲染只读目录，不写本地学习数据。 */
  function loadGuestTree(bookId) {
    if (!window.ApiClient || typeof ApiClient.guestBookTree !== 'function') { GuestTreeData = {}; return; }
    if (GuestTreeData === undefined) return;
    if (GuestTreeData && GuestTreeData.id === bookId) return;
    GuestTreeData = undefined;
    ApiClient.guestBookTree(bookId).then(function (tree) {
      GuestTreeData = tree || {};
      render();
    }).catch(function (err) {
      GuestTreeData = {};
      toast(err.message || '加载教材结构失败');
      render();
    });
  }
  function ucRequire() {
    if (!window.UserContent) throw new Error('用户内容模块未加载');
    return window.UserContent;
  }
  function loadShared() { ensureUC('shared', function () { return ucRequire().sharedBooks(); }); }
  function loadMine() { ensureUC('mine', function () { return ucRequire().myBooks(); }); }
  function loadProfile(id) {
    if (UCData.profileId !== id) { UCData.profile = null; UCData.profileId = id; }
    ensureUC('profile', function () { return ucRequire().profile(id); });
  }
  function loadReport() { ensureUC('report', function () { return ucRequire().reportContact(); }); }

  function btn(label, action, extra, cls) {
    return '<button class="btn ' + (cls || '') + '" data-action="' + action + '" ' + (extra || '') + '>' + label + '</button>';
  }
  function iconBtn(name, action, extra, cls) {
    return '<button class="icon-btn ' + (cls || '') + '" data-action="' + action + '" ' + (extra || '') + ' title="' + name + '">' + icon(name) + '</button>';
  }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function cleanText(str, sentence, strict) {
    let v = String(str || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (!strict) {
      if (sentence) v = v.replace(/[.!?]+$/, '');
      else v = v.replace(/[.,!?;:]/g, '');
    }
    return v;
  }
  function sameAnswer(input, expected, sentence, strict) {
    return cleanText(input, sentence, strict) === cleanText(expected, sentence, strict);
  }
  function markedAnswer(input, expected, sentence, strict) {
    const a = cleanText(input, sentence, strict), b = cleanText(expected, sentence, strict);
    let out = '';
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] === b[i] && a[i] !== undefined) out += '<span class="char-good">' + esc(a[i]) + '</span>';
      else if (a[i] === undefined || b[i] === undefined || a[i] !== b[i]) out += '<span class="char-bad">' + esc(a[i] === undefined ? '·' : a[i]) + '</span>';
    }
    return out || '（空）';
  }

  /* ---------- 桌面左侧栏 / 手机底部导航 ---------- */
  /* 板块一：学习（含统计）；板块二：创作。两组之间只用视觉分隔，不写标题。 */
  const NAV_LEARN = [
    { key: 'home', label: '首页', hash: '#/home', icon: 'home' },
    { key: 'books', label: '教材库', hash: '#/books', icon: 'book' },
    { key: 'mybooks', label: '我的教材', hash: '#/mybooks', icon: 'layers' },
    { key: 'errors', label: '错题本', hash: '#/errors', icon: 'clipboard' },
    { key: 'review', label: '复习', hash: '#/review', icon: 'refresh' },
    { key: 'recite', label: '背诵', hash: '#/recite', icon: 'sound' },
    { key: 'exam', label: '测试', hash: '#/exam', icon: 'shield' },
    { key: 'stats', label: '统计', hash: '#/stats', icon: 'chart' },
    // 语文、历史是独立静态栏目，hash 字段直接放真实 path，非 SPA 路由。
    { key: 'chinese', label: '语文', hash: '/chinese/', icon: 'scroll' },
    { key: 'history', label: '历史', hash: '/history/', icon: 'hourglass' },
    // 站外学习市场：所有人可见（含访客），独立静态页。
    { key: 'market', label: '站外市场', hash: '/market/', icon: 'compass' }
  ];
  const NAV_CREATE = [
    { key: 'upload', label: '创作自己的教材', hash: '#/upload', icon: 'pen' },
    { key: 'mycontent', label: '我的发布', hash: '#/mycontent', icon: 'star' }
  ];
  const NAV = NAV_LEARN.concat(NAV_CREATE);
  /* 访客白名单：公开教材可导入并学习；个人学习数据（错题/复习/考试/统计）要求注册。 */
  const GUEST_ROUTES = ['home', 'books', 'book', 'lesson', 'dictation', 'practice',
    'text', 'shadow', 'recite', 'tutorial', 'agreement'];
  const GUEST_LOCKED = ['mybooks', 'errors', 'review', 'exam', 'stats',
    'upload', 'mycontent', 'messages', 'settings', 'me'];
  function sideLink(n, active, guest) {
    const cls = 'side-link' + (active === n.key ? ' active' : '');
    if (guest && GUEST_LOCKED.indexOf(n.key) >= 0) {
      // 不再显示锁图标：点击入口直接进注册表单，回归普通导航观感。
      return '<button class="' + cls + ' locked" data-action="require-auth" data-label="' + esc(n.label) +
        '" title="注册后可使用">' + icon(n.icon) + '<span>' + n.label + '</span></button>';
    }
    return '<a class="' + cls + '" href="' + n.hash + '">' +
      icon(n.icon) + '<span>' + n.label + '</span></a>';
  }
  function sidebar(user, active) {
    const guest = !user;
    const noEmail = !!(user && !user.email);
    const points = (window.PetBridge && PetBridge.snapshot()) ? PetBridge.snapshot().points : 0;
    const navLink = function (n) { return sideLink(n, active, guest); };
    const lockedLink = function (label, ico) {
      return '<button class="side-link locked" data-action="require-auth" data-label="' + esc(label) +
        '" title="注册后可使用">' + icon(ico || 'user') + '<span>' + esc(label) + '</span></button>';
    };
    return '<aside class="sidebar">' +
      '<div class="brand-row">' +
        '<a class="brand" href="#/home"><span class="brand-mark">' + mascot('brand') + '</span><span class="brand-text">词伴.WordPal</span></a>' +
        '<button class="side-collapse-btn" data-action="toggle-sidebar" title="' + (Sidebar.collapsed() ? '展开导航' : '收起导航') + '" aria-label="收起或展开导航">' +
          icon(Sidebar.collapsed() ? 'next' : 'back') + '</button></div>' +
      '<nav class="side-nav">' + NAV_LEARN.map(navLink).join('') + '</nav>' +
      '<div class="side-sep"></div>' +
      '<nav class="side-nav">' + NAV_CREATE.map(navLink).join('') + '</nav>' +
      '<div class="side-foot">' +
        /* 消息入口进状态栏：未读时显示数字红点；红点常驻渲染用 hidden 控制，轮询可直接更新。 */
        (guest ? lockedLink('消息', 'clock') :
          '<a class="side-link side-msg-link ' + (active === 'messages' ? 'active' : '') +
          '" href="#/messages" data-nav="messages" title="消息">' +
          icon('clock') + '<span>消息</span>' +
          '<span class="msg-badge' + (inboxUnread > 0 ? '' : ' hidden') + '" data-msg-badge>' + inboxUnread + '</span></a>') +
        '<button class="side-link theme-toggle" data-action="open-themes" title="选择主题（外观，不影响功能）">' +
          icon('sun') + '<span>主题</span><span class="theme-name" id="theme-label">' + Theme.label() + '</span></button>' +
        (guest ? lockedLink('设置', 'settings') :
          '<a class="side-link ' + (active === 'settings' ? 'active' : '') + (noEmail ? ' has-email-alert' : '') +
          '" href="#/settings" data-nav="settings" title="设置' + (noEmail ? ' · 邮箱未注册' : '') + '">' +
          icon('settings') + '<span>设置</span>' + (noEmail ? '<span class="email-dot"></span>' : '') + '</a>') +
        (guest ? lockedLink('联系方式', 'help') :
          '<a class="side-link ' + (active === 'contact' ? 'active' : '') +
          '" href="#/contact" data-nav="contact">' + icon('help') + '<span>联系方式</span></a>') +
        (guest
          ? '<button class="profile-entry guest-entry" data-action="require-auth" data-label="注册账号">' +
            '<span class="avatar">?</span><span class="profile-meta"><b>免费注册</b><small>解锁学习与复习</small></span></button>'
          : '<a class="profile-entry" href="#/me" data-nav="me">' +
            '<span class="avatar">' + esc(user.name.slice(0, 1).toUpperCase()) + '</span>' +
            '<span class="profile-meta"><b>' + esc(user.name) + '</b><small>我的主页</small></span>' +
            '<span class="side-points">' + points + '</span></a>') +
      '</div></aside>';
  }
  function bottomNav(active, guest) {
    // 手机/iPad 底栏只放高频快捷项；完整入口走「全部」抽屉，内容与桌面侧栏一致。
    const keys = guest ? ['home', 'books', 'mybooks', 'recite', 'stats'] : ['home', 'mybooks', 'review', 'exam', 'stats'];
    const current = (active === 'books' || active === 'book') ? 'mybooks' : active;
    const items = keys.map(function (k) { return NAV.find(function (n) { return n.key === k; }); }).filter(Boolean);
    const cls = function (n) { return (current === n.key ? 'active' : '') + (guest && GUEST_LOCKED.indexOf(n.key) >= 0 ? ' locked' : ''); };
    return '<nav class="bottom-nav">' + items.map(function (n) {
      if (guest && GUEST_LOCKED.indexOf(n.key) >= 0) {
        return '<button class="' + cls(n) + '" data-action="require-auth" data-label="' + esc(n.label) + '">' +
          icon(n.icon) + '<span>' + n.label + '</span></button>';
      }
      return '<a class="' + cls(n) + '" href="' + n.hash + '">' + icon(n.icon) + '<span>' + n.label + '</span></a>';
    }).join('') +
      '<button class="mobile-nav-trigger" data-action="toggle-mobile-nav" aria-label="全部功能">' +
      icon('grid') + '<span>全部</span></button></nav>';
  }
  // 移动/平板完整导航：直接复用桌面侧栏 HTML，保证入口内容完全一致；
  // 去掉折叠按钮，并用 mobile-drawer-side 类让抽屉内始终展开（不受桌面折叠偏好影响）。
  function mobileNavHTML(active, user) {
    const side = sidebar(user, active)
      .replace('class="sidebar"', 'class="sidebar mobile-drawer-side"')
      .replace(/<button class="side-collapse-btn"[\s\S]*?<\/button>/, '');
    return '<div class="mobile-nav" id="mobile-nav" aria-hidden="true">' +
      '<div class="mobile-nav-backdrop" data-action="close-mobile-nav"></div>' +
      '<div class="mobile-nav-panel">' +
        '<div class="mobile-nav-head"><b>全部功能</b>' +
          '<button class="mobile-nav-close" data-action="close-mobile-nav" aria-label="关闭导航">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="mobile-nav-body">' + side + '</div>' +
      '</div></div>';
  }
  function closeMobileNav() {
    const root = document.documentElement;
    if (root && root.classList && typeof root.classList.remove === 'function') root.classList.remove('mobile-nav-open');
    const nav = document.getElementById('mobile-nav');
    if (nav && nav.setAttribute) nav.setAttribute('aria-hidden', 'true');
  }

  /* ---------- 登录 ---------- */
  /* 登录/注册提交加载态：点击后立即锁按钮并显示 spinner，失败后恢复可重试。 */
  function authBusyHTML(reg) {
    return AuthBusy
      ? '<span class="btn-spinner"></span> ' + (reg ? '注册中…' : '登录中…')
      : (reg ? '注册并登录' : '登录');
  }
  function setAuthBusy(on) {
    AuthBusy = !!on;
    const btn = document.getElementById('auth-submit');
    if (btn) {
      btn.disabled = AuthBusy;
      btn.innerHTML = authBusyHTML(AuthMode === 'register');
    }
  }
  /* 注册表单校验：返回错误信息，null 表示通过。供提交链路与单测共用。 */
  function validateRegistration(username, password, password2) {
    if (!/^[A-Za-z0-9_]{2,32}$/.test(String(username || '').trim())) return '用户名须为 2–32 位字母、数字或下划线';
    if (String(password || '').length < 6) return '密码至少 6 位';
    if (String(password || '') !== String(password2 || '')) return '两次输入的密码不一致';
    return null;
  }
  /* 忘记密码：校验邮箱、6 位验证码、两次一致且至少 6 位的新密码。 */
  function validateReset(email, code, password, password2) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) return '请输入正确的邮箱地址';
    if (!/^\d{6}$/.test(String(code || '').trim())) return '验证码须为 6 位数字';
    if (String(password || '').length < 6) return '新密码至少 6 位';
    if (String(password || '') !== String(password2 || '')) return '两次输入的密码不一致';
    return null;
  }
  function forgotView() {
    return '<div class="auth-wrap"><div class="card auth-card">' +
      '<div class="auth-logo">' + mascot('lg') + '</div>' +
      '<div class="auth-title">找回密码</div>' +
      '<p class="auth-desc">输入注册时绑定的邮箱，我们会发送 6 位验证码</p>' +
      '<form id="forgot-form">' +
      '<div class="field"><label>邮箱</label><input class="input" name="email" type="email" autocomplete="email" placeholder="注册时绑定的邮箱"></div>' +
      '<div class="field"><label>验证码</label><div class="row"><input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="6 位数字">' +
      '<button class="btn btn-soft" type="button" data-action="forgot-send">发送验证码</button></div></div>' +
      '<div class="field"><label>新密码</label><input class="input" name="newpassword" type="password" autocomplete="new-password" placeholder="至少 6 位"></div>' +
      '<div class="field"><label>确认新密码</label><input class="input" name="newpassword2" type="password" autocomplete="new-password" placeholder="再输入一次"></div>' +
      '<button class="btn btn-primary btn-lg btn-block" type="submit">重置密码</button>' +
      '</form><div class="divider"></div>' +
      '<button class="btn btn-ghost btn-block" data-action="forgot-back">返回登录</button>' +
      '</div></div>';
  }
  function authView() {
    const reg = AuthMode === 'register';
    return '<div class="auth-wrap"><div class="card auth-card">' +
      '<div class="auth-logo">' + mascot('lg') + '</div>' +
      '<div class="auth-title">词伴.WordPal</div>' +
      '<p class="auth-desc">学 · 练 · 测 · 复习，一站式掌握教材内容</p>' +
      '<form id="auth-form">' +
      '<div class="field"><label>用户名</label><input class="input" name="username" autocomplete="username" placeholder="2–32 位，字母/数字/下划线">' +
      (reg ? '<div id="username-hint" class="small muted mt-4">2–32 位，可用字母、数字、下划线</div>' : '') + '</div>' +
      '<div class="field"><label>密码</label><input class="input" name="password" type="password" autocomplete="' + (reg ? 'new-password' : 'current-password') + '" placeholder="' + (reg ? '至少 6 位' : '请输入密码') + '">' +
      (reg ? '<div class="small muted mt-4">至少 6 位，建议使用字母加数字</div>' : '') + '</div>' +
      (reg ? '<div class="field"><label>确认密码</label><input class="input" name="password2" type="password" autocomplete="new-password" placeholder="再输入一次密码"></div>' +
        '<div class="field"><label>领养一只学习小伙伴</label><div class="row">' +
        [['cat', '小猫'], ['dog', '小狗']].map(function (p) {
          return '<span class="chip ' + (PetDraft.kind === p[0] ? 'primary' : '') + '" data-action="pet-kind" data-kind="' + p[0] + '" style="cursor:pointer">' + p[1] + '</span>';
        }).join('') + '</div><input id="pet-name" class="input mt-8" maxlength="12" placeholder="给它取个名字（可不填）"></div>' : '') +
      '<button id="auth-submit" class="btn btn-primary btn-lg btn-block" type="submit"' + (AuthBusy ? ' disabled' : '') + '>' + authBusyHTML(reg) + '</button>' +
      '</form>' +
      '<div class="divider"></div>' +
      '<div class="center small muted">首次使用请先注册；已有账号可直接登录。</div>' +
      '<button class="btn btn-ghost btn-block mt-12" data-action="toggle-auth">' + (reg ? '已有账号？去登录' : '没有账号？立即注册') + '</button>' +
      (reg ? '' : '<button class="btn btn-ghost btn-block mt-8" data-action="forgot-auth">忘记密码？</button>') +
      '</div></div>';
  }

  /* ---------- 访客首页 / 教材预览 ---------- */
  function guestHomeView() {
    const rows = Array.isArray(CatalogData) ? CatalogData.slice(0, 3) : [];
    return '<div class="guest-hero hero-deco">' + doodle('star', 'width:52px;height:52px;top:12px;right:18px;transform:rotate(14deg)') +
      '<div class="guest-hero-main"><span class="sticker mint">无需注册，先逛逛</span>' +
      '<h1>把单词真正记进脑子里</h1>' +
      '<p>看释义、听发音、动手敲拼写。词伴把「看过」变成「写过」，拼写错误当场就看得见。</p>' +
      '<div class="row wrap gap-8 mt-16">' +
      '<a class="btn btn-primary" href="#/books">浏览教材库</a>' +
      '<button class="btn btn-soft" data-action="require-auth" data-label="免费注册">免费注册，解锁学习</button>' +
      '</div></div></div>' +
      '<div class="grid grid-3 mt-16">' +
      '<div class="card"><span class="stat-icon primary">' + icon('pen') + '</span><h3>动手默写</h3><p class="small muted mb-0">跟读、拼写、句子默写，错误当场反馈。</p></div>' +
      '<div class="card"><span class="stat-icon green">' + icon('sound') + '</span><h3>按读音背诵</h3><p class="small muted mb-0">音节与音标同色分块，长单词拆开记。</p></div>' +
      '<div class="card"><span class="stat-icon orange">' + icon('sun') + '</span><h3>多款主题皮肤</h3><p class="small muted mb-0">换套键盘皮肤，背单词也有好心情。</p></div>' +
      '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3>教材库抢先看</h3><a class="small" href="#/books">查看全部 ›</a></div>' +
      (CatalogData === undefined ? '<p class="small muted">正在加载…</p>' :
        rows.length ? rows.map(function (b) {
          return '<div class="list-item"><div class="list-main"><div class="item-en">' + esc(b.title) + '</div>' +
            '<div class="item-zh">' + esc(b.owner_label || '官方') + '　·　' + (b.visibility === 'public' ? '公开' : '私有') + '</div></div>' +
            '<a class="btn btn-ghost btn-sm" href="#/book/' + encodeURIComponent(b.id) + '">查看</a></div>';
        }).join('') : emptyView('教材库暂无教材')) +
      '</div>' +
      '<div class="card mt-16 guest-note">' + icon('star') + '<div><b>公开教材免注册即可导入学习</b>' +
      '<p class="small muted mb-0">注册后可保存学习进度，并使用错题本、每日复习与学习统计。</p></div></div>';
  }
  function guestBookView(bookId) {
    const tree = GuestTreeData && GuestTreeData.id === bookId ? GuestTreeData : null;
    const isPublic = !!guestPublicBook(bookId);
    const imported = Store.isImported(bookId);
    const head = '<div class="page-head"><div>' + btn('返回教材库', 'books', '', 'btn-ghost btn-sm') +
      '<h1 class="mt-12">' + esc(tree && tree.title ? tree.title : '教材详情') + '</h1>' +
      '<p class="subtitle">' + (isPublic
        ? '公开教材可免费导入学习；注册后可保存进度并使用错题本、复习等功能。'
        : '私有教材仅展示只读目录，申请访问与学习需要注册。') + '</p></div>' +
      (isPublic
        ? btn(imported ? '进入学习' : '导入并学习', imported ? 'open-book' : 'guest-import', 'data-book="' + bookId + '"', 'btn-primary btn-sm')
        : btn('申请访问', 'require-auth', 'data-label="申请访问"', 'btn-primary btn-sm')) + '</div>';
    if (!tree) return head + ucLoading();
    return head + '<div class="card guest-notice">' +
      '<p class="small muted mb-0">' + (isPublic
        ? '导入后即可查看单词、听发音、默写与背诵；学习进度与错题在注册后保存。'
        : '以下是只读目录。导入教材、保存进度与复习都需要在注册后进行。') + '</p></div>' +
      ((tree.units || []).map(function (unit) {
        return '<div class="card"><div class="card-head"><h3>' + esc(unit.title) + '</h3>' +
          '<span class="chip">' + (unit.lessons || []).length + ' 课</span></div>' +
          ((unit.lessons || []).map(function (l) {
            const n = ((l.words || []).length) + ((l.phrases || []).length) +
              ((l.sentences || []).length) + ((l.texts || []).length);
            return '<div class="list-item"><div class="list-main"><div class="item-en">' + esc(l.title) + '</div>' +
              '<div class="item-zh">' + n + ' 条学习内容</div></div>' +
              (isPublic
                ? btn(imported ? '学习' : '导入学习', imported ? 'guest-learn' : 'guest-import',
                  'data-book="' + bookId + '" data-unit="' + unit.id + '" data-lesson="' + l.id + '"', 'btn-soft btn-sm')
                : btn('申请访问', 'require-auth', 'data-label="申请访问"', 'btn-soft btn-sm')) + '</div>';
          }).join('') || '<div class="empty">本课暂无内容</div>') + '</div>';
      }).join('') || '<div class="card empty">该教材暂无单元内容</div>');
  }

  /* ---------- 首页 ---------- */
  function homeView() {
    const user = Store.currentUser();
    const totals = Store.totals();
    const due = Store.dueItems();
    const errors = user.errors.filter(function (e) { return !e.mastered; });
    const days = Store.recentDays(7);
    const maxMin = Math.max.apply(null, days.map(function (d) { return d.minutes; }).concat([1]));
    const lessons = [];
    Store.allLessons().forEach(function (l) { lessons.push({ bookId: l._bookId, unitTitle: l._unitTitle, lesson: l }); });
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">你好，' + esc(user.name) + '</h1><span class="sticker mint">今日打卡</span></div><p class="subtitle mt-8">今天是 ' + Store.today() + '，继续保持每天一点点进步。</p></div>' +
      btn('查看学习报告', 'stats') + '</div>' +
      '<div class="grid grid-4">' +
      statCard('learned', '已学内容', Store.learnedCount() + ' 项', 'primary') +
      statCard('clock', '累计学习', totals.minutes + ' 分钟', 'green') +
      statCard('check', '正确率', Store.accuracy() + '%', 'orange') +
      statCard('alert', '待复习', due.length + ' 项', 'red') +
      '</div>' +
      '<div class="card mt-16" id="pet-summary-card">' + (window.PetBridge ? PetBridge.summaryHTML() : '') + '</div>' +
      '<div class="grid grid-2 mt-16">' +
      '<div class="card"><div class="card-head"><h3>今日学习计划</h3><span class="chip warning">错题 ' + errors.length + ' 条</span></div>' +
      '<p class="muted small">根据间隔复习计划（第 1、2、4、7、15 天），今天共有 <b>' + due.length + '</b> 项内容需要复习。</p>' +
      '<div class="row mt-16">' + btn('开始每日复习', 'home-review', '', 'btn-primary') + btn('练习错题', 'home-errors', '', 'btn-soft') + btn('参加模拟考试', 'exam') + '</div></div>' +
      '<div class="card"><div class="card-head"><h3>本周学习时长</h3><span class="small muted">单位：分钟</span></div>' +
      '<div class="bars">' + days.map(function (d) {
        return '<div class="bar-col"><div class="bar" style="height:' + Math.max(3, d.minutes / maxMin * 110) + 'px" title="' + d.minutes + ' 分钟"></div><span class="bar-label">' + d.label + '</span></div>';
      }).join('') + '</div></div></div>' +
      '<div class="card mt-16"><div class="card-head"><h3>继续学习</h3><span class="small muted">共 ' + lessons.length + ' 课</span></div>' +
      '<div class="grid grid-3">' + lessons.slice(0, 6).map(function (x) {
        const m = Store.lessonProgress(x.lesson.id);
        return '<div class="list-item mb-0"><div class="list-main"><div class="item-en">' + esc(x.lesson.title) + '</div><div class="item-zh">' + esc(x.unitTitle) + '</div>' +
          '<div class="progress mt-8"><div class="progress-bar" style="width:' + m.learnedPct + '%"></div></div><div class="tiny muted mt-8">已学 ' + m.learned + '/' + m.total + ' · 掌握 ' + m.mastered + '/' + m.total + '</div></div>' +
          iconBtn('next', 'open-lesson', 'data-book="' + x.bookId + '" data-unit="' + x.lesson._unitId + '" data-lesson="' + x.lesson.id + '"') + '</div>';
      }).join('') + '</div></div>';
  }
  function statCard(ico, label, value, cls) {
    return '<div class="card stat-card"><span class="stat-icon ' + (cls || '') + '">' + icon(ico) + '</span><div><div class="stat-value">' + esc(value) + '</div><div class="stat-label">' + label + '</div></div></div>';
  }

  /* ---------- 教材 / 课程 ---------- */
  function matchBook(row, q) {
    if (!q) return true;
    const s = (String(row.title || '') + ' ' + String(row.subtitle || '')).toLowerCase();
    return s.indexOf(q.toLowerCase().trim()) >= 0;
  }
  function searchBoxHTML(id, placeholder, value) {
    return '<div class="book-search"><span class="stat-icon">' + icon('search') + '</span>' +
      '<input id="' + id + '" class="input" data-action="' + id + '-input" type="search" ' +
      'placeholder="' + esc(placeholder) + '" value="' + esc(value || '') + '"></div>';
  }
  function booksView() {
    const guest = !Store.currentUser();
    const library = Store.libraryBooks();
    // 目录数据（全部教材，含未授权）优先；未加载时退回本地教材库，保证离线可用。
    const allRows = Array.isArray(CatalogData) && CatalogData.length
      ? CatalogData.map(function (c) {
        return { id: c.id, title: c.title, subtitle: c.subtitle || '', owner: c.owner_label || '官方',
          visibility: c.visibility || 'public', accessible: c.accessible !== false,
          local: library.find(function (b) { return b.id === c.id; }) || null };
      })
      : library.map(function (b) {
        return { id: b.id, title: b.title, subtitle: b.subtitle || '', owner: '官方',
          visibility: 'public', accessible: true, local: b };
      });
    const rows = allRows.filter(function (r) { return matchBook(r, bookQuery); });
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">教材库</h1><span class="sticker coral">官方 + 分享</span></div><p class="subtitle mt-8">' +
      (guest ? '公开教材可直接导入并开始学习（免注册）；私有教材可见，申请授权与保存学习进度需要注册。'
        : '这里展示全部教材（含官方与用户分享）。公开的教材可直接导入；私有的教材全员可见但仅作者可导入，需要的话可向作者申请授权') +
      '</p></div></div>' +
      searchBoxHTML('book-search', '搜索教材名称 / 副标题…', bookQuery) +
      (rows.length ? rows.map(function (row) {
        const local = row.local;
        const imported = local && Store.isImported(row.id);
        const unitCount = local ? (local.units || []).reduce(function (a, u) { return a + (u.lessons || []).length; }, 0) : 0;
        const unitText = local ? (local.units || []).length + ' 个单元 / ' + unitCount + ' 课' : (guest ? '点击查看详情' : '暂未获取内容');
        const visTag = '<span class="chip ' + (row.visibility === 'public' ? 'success' : '') + '">' + (row.visibility === 'public' ? '公开' : '私有 · 仅作者可导入') + '</span>';
        const ownerTag = '<span class="chip">' + esc(row.owner) + '</span>';
        let action;
        if (guest) {
          const isPublic = row.visibility === 'public';
          action = btn('查看详情', 'guest-book', 'data-book="' + row.id + '"', 'btn-soft btn-sm') +
            (isPublic
              ? btn(Store.isImported(row.id) ? '去学习' : '导入', Store.isImported(row.id) ? 'open-book' : 'guest-import', 'data-book="' + row.id + '"', 'btn-primary btn-sm')
              : btn('申请访问', 'require-auth', 'data-label="申请访问"', 'btn-primary btn-sm'));
        } else if (!row.accessible) action = btn('申请访问', 'request-access', 'data-book="' + row.id + '" title="向作者发送消息，作者登录后可查看"', 'btn-primary btn-sm');
        else if (imported) action = btn('已导入', 'mybooks', '', 'btn-soft btn-sm');
        else action = btn('导入', 'import-book', 'data-book="' + row.id + '"', 'btn-primary btn-sm');
        return '<div class="card"><div class="row"><span class="stat-icon">' + icon('book') + '</span><div style="flex:1">' +
          '<h3 class="mb-0">' + esc(row.title) + ' ' + visTag + ' ' + ownerTag + '</h3><div class="small muted">' + esc(row.subtitle || '') + '　·　' + unitText + '</div></div>' + action + '</div></div>';
      }).join('') : emptyView(bookQuery ? '没有找到匹配的教材，换个关键词试试' : '教材库暂无教材'));
  }
  function myBooksView() {
    const all = Store.flattenItems();
    const books = Store.books().filter(function (b) { return matchBook(b, myBookQuery); });
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">我的教材</h1><span class="sticker coral">系统学习</span></div><p class="subtitle mt-8">按教材 → 单元 → 课程系统学习，在这里继续你的学习进度</p></div>' +
      btn('去教材库导入', 'books', '', 'btn-soft btn-sm') + '</div>' +
      searchBoxHTML('mybook-search', '搜索我的教材…', myBookQuery) +
      (books.length ? books.map(function (book) {
        const items = all.filter(function (i) { return i.bookId === book.id; });
        const bp = Store.progressOfItems(items);
        const unitCount = (book.units || []).reduce(function (a, u) { return a + (u.lessons || []).length; }, 0);
        return '<div class="card"><div class="row"><span class="stat-icon">' + icon('book') + '</span><div style="flex:1">' +
          '<h3 class="mb-0">' + esc(book.title) + '</h3><div class="small muted">' + esc(book.subtitle || '') + '　·　' + (book.units || []).length + ' 个单元 / ' + unitCount + ' 课　·　' + items.length + ' 条内容</div></div>' +
          btn('进入教材', 'open-book', 'data-book="' + book.id + '"', 'btn-primary') +
          btn(icon('trash'), 'remove-book', 'data-book="' + book.id + '" title="删除已导入教材（保留学习进度）"', 'btn-soft btn-sm icon-btn-sm') + '</div>' +
          '<div class="progress mt-16"><div class="progress-bar" style="width:' + bp.learnedPct + '%"></div></div>' +
          '<div class="small muted mt-8">学习进度 ' + bp.learnedPct + '%（已学习 ' + bp.learned + ' / ' + bp.total + ' 项 · 已掌握 ' + bp.mastered + ' 项）</div></div>';
      }).join('') : emptyView(myBookQuery ? '没有找到匹配的教材，换个关键词试试' : '还没有导入教材，去教材库挑选一本吧'));
  }
  function bookView(bookId) {
    const book = Store.book(bookId);
    if (!book || book.id !== bookId) return emptyView('未找到该教材');
    // 教材详情页从「我的教材」进入，返回应原路回到我的教材，而非首页/教材仓库。
    return '<div class="page-head"><div>' + btn('返回', 'mybooks', '', 'btn-ghost btn-sm') + '<h1 class="mt-12">' + esc(book.title) + '</h1><p class="subtitle">' + esc(book.description || '') + '</p></div></div>' +
      (book.units || []).map(function (unit) {
        return '<div class="card"><div class="card-head"><h3>' + esc(unit.title) + '</h3><span class="chip">' + (unit.lessons || []).length + ' 课</span></div>' +
          (unit.lessons || []).map(function (lesson) {
            const m = Store.lessonProgress(lesson.id);
            return '<div class="list-item"><div class="list-main"><div class="item-en">' + esc(lesson.title) + '</div>' +
              '<div class="item-zh">' + (lesson.words || []).length + ' 单词 · ' + (lesson.phrases || []).length + ' 短语 · ' + (lesson.sentences || []).length + ' 句子 · ' + (lesson.texts || []).length + ' 课文</div>' +
              '<div class="progress mt-8"><div class="progress-bar" style="width:' + m.learnedPct + '%"></div></div>' +
              '<div class="tiny muted mt-8">已学 ' + m.learned + '/' + m.total + ' · 掌握 ' + m.mastered + '/' + m.total + '</div></div>' +
              '<span class="chip ' + (m.learnedPct >= 80 ? 'success' : '') + '">已学 ' + m.learnedPct + '%</span>' +
              btn('学习', 'open-lesson', 'data-book="' + book.id + '" data-unit="' + unit.id + '" data-lesson="' + lesson.id + '"', 'btn-primary btn-sm') + '</div>';
          }).join('') + '</div>';
      }).join('');
  }
  function lessonView(bookId, unitId, lessonId, params) {
    const ctx = Store.findContext(bookId, unitId, lessonId);
    if (!ctx) return emptyView('未找到该课程');
    const tab = ['word', 'phrase', 'sentence', 'text'].indexOf(params.get('tab')) >= 0 ? params.get('tab') : LessonTab;
    LessonTab = tab;
    const lesson = ctx.lesson;
    const items = Store.flattenItems().filter(function (i) { return i.lessonId === lessonId; });
    const m = Store.lessonProgress(lessonId);
    return '<div class="lesson-hero hero-deco">' + doodle('star', 'width:52px;height:52px;top:12px;right:18px;transform:rotate(14deg)') +
      '<div class="lesson-hero-main">' +
      '<button class="btn btn-sm btn-ghost" data-action="open-book" data-book="' + bookId + '">' + icon('back') + ' 返回单元</button>' +
      '<h1 class="mt-12">' + esc(lesson.title) + '</h1><p>' + esc(ctx.unit.title) + ' · 已学 ' + m.learnedPct + '%（' + m.learned + '/' + m.total + '）· 掌握 ' + m.masteryPct + '%（' + m.mastered + '/' + m.total + '）</p>' +
      '<div class="progress mt-12 lesson-mastery"><div class="progress-bar" style="width:' + m.learnedPct + '%"></div></div>' +
      '</div>' +
      '<div class="lesson-actions"><div class="action-hint">今天先来一轮？</div>' +
      '<div class="quick-actions">' +
      '<button class="quick-action" data-action="dictation-lesson" data-type="word" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '">' + icon('headphone') + '单词默写</button>' +
      '<button class="quick-action" data-action="dictation-lesson" data-type="phrase" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '">' + icon('pen') + '短语默写</button>' +
      '<button class="quick-action" data-action="dictation-lesson" data-type="sentence" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '">' + icon('book') + '句子默写</button>' +
      '<button class="quick-action" data-action="shadow-text" data-lesson="' + lessonId + '">' + icon('mic') + '课文跟读</button>' +
      '</div></div></div>' +
      '<div class="tabs">' +
      [['word', '单词 ' + (lesson.words || []).length], ['phrase', '短语 ' + (lesson.phrases || []).length], ['sentence', '句子 ' + (lesson.sentences || []).length], ['text', '课文 ' + (lesson.texts || []).length]].map(function (t) {
        return '<button class="tab ' + (tab === t[0] ? 'active' : '') + '" data-action="lesson-tab" data-tab="' + t[0] + '" data-book="' + bookId + '" data-unit="' + unitId + '" data-lesson="' + lessonId + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="card"><div class="card-head"><h3>' + ({ word: '单词学习', phrase: '短语学习', sentence: '句子学习', text: '课文学习' })[tab] + '</h3>' +
      (tab !== 'text' ? '<div class="row wrap gap-8">' +
        (tab === 'word' ? btn('按读音背诵', 'recite-lesson', 'data-lesson="' + lessonId + '"', 'btn-primary btn-sm') : '') +
        btn('单词默写', 'dictation-lesson', 'data-type="word" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '"', 'btn-soft btn-sm') +
        btn('短语默写', 'dictation-lesson', 'data-type="phrase" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '"', 'btn-soft btn-sm') +
        btn('句子默写', 'dictation-lesson', 'data-type="sentence" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '"', 'btn-soft btn-sm') +
        btn('三阶段连贯', 'dictation-lesson', 'data-type="all" data-lesson="' + lessonId + '" data-book="' + bookId + '" data-unit="' + unitId + '"', 'btn-primary btn-sm') +
        '</div>' : '') + '</div>' +
      (tab === 'text' ? ((lesson.texts || []).map(function (t, ti) {
        const slot = t.slot || ('课文' + (ti + 1));
        const section = t.section || (ti === 0 ? 'Understanding ideas' : 'Developing ideas');
        return '<div class="list-item"><div class="list-main"><div class="item-en">' + esc(t.title) + '</div><div class="item-zh">' + esc(slot) + ' · ' + esc(section) + ' · ' + (t.paragraphs || []).length + ' 段</div></div>' +
          btn('进入课文', 'open-text', 'data-lesson="' + lessonId + '" data-text="' + t.id + '"', 'btn-primary btn-sm') + '</div>';
      }).join('') || '<div class="empty">本课暂无课文</div>') :
        (tab === 'word' ? lesson.words : tab === 'phrase' ? lesson.phrases : lesson.sentences || []).map(function (item) {
          /* 访客没有登录用户：传只读的临时对象，兼容任何版本的 core.js（含线上旧缓存），
             避免 getProgress 在 user.progress 上抛 null 错误卡住整页渲染。 */
          const progress = Store.getProgress(Store.currentUser() || { progress: {} }, Store.itemKey(tab, item.id));
          return '<div class="list-item"><div class="list-main"><div class="item-en">' + esc(item.en) + (item.phonetic ? ' <span class="ipa">' + esc(item.phonetic) + '</span>' : '') + '</div>' +
            '<div class="item-zh">' + esc(item.zh) + '</div>' +
            (item.example ? '<div class="tiny muted mt-8">例：' + esc(item.example) + '</div>' : '') +
            '<div class="tiny ' + (progress.mastered ? 'chip success' : 'muted') + ' mt-8">' + (progress.mastered ? '已掌握' : '已练 ' + progress.seen + ' 次') + '</div></div>' +
            '<div class="item-actions">' + iconBtn('volume', 'speech-play', 'data-text="' + esc(item.en) + '"') +
            iconBtn('pen', 'practice-one', 'data-mode="dictation" data-type="' + tab + '" data-id="' + item.id + '"') +
            iconBtn('mic', 'shadow-one', 'data-type="' + tab + '" data-id="' + item.id + '"') + '</div></div>';
        }).join('') || '<div class="empty">本课暂无内容，可在教材管理中添加</div>') +
      '</div>';
  }
  function emptyView(msg) {
    return '<div class="card empty">' + mascot('sm') + '<p>' + esc(msg) + '</p>' + btn('返回首页', 'home', '', 'btn-soft') + '</div>';
  }

  /* ---------- 通用练习 ---------- */
  function itemsOfLesson(lessonId, type) {
    return Store.flattenItems().filter(function (i) { return i.lessonId === lessonId && (!type || i.type === type); });
  }
  // 提示方式统一为默写同款两种：audio（听音默写）/ zh（中文默写）。
  // 旧 method 值（zh-en/listen/copy/translate）做兼容映射，避免历史调用失效。
  function normalizeCue(v) {
    return (v === 'zh' || v === 'zh-en') ? 'zh' : 'audio';
  }
  function startSession(mode, type, items, options) {
    if (!items.length) { toast('暂无可练习的内容'); return; }
    // 记录进入练习前的来源页，关闭时原路返回；重练（已在练习页）沿用原来源不被覆盖
    const fromHash = route().parts[0] === 'practice' && Session && Session.fromHash
      ? Session.fromHash : location.hash;
    const opts = options || {};
    const cue = normalizeCue(opts.cue || opts.method || 'audio');
    Session = Object.assign({ mode: mode, type: type, items: items, index: 0, correct: 0, wrong: 0, cue: cue, spoken: false, selected: -1, startedAt: Date.now(),
      input: '', submitted: false, submittedCorrect: false, retyping: false, retrySpoken: false, locked: false, keyboardShift: false, spaceTimes: [], hint: false, showAnswer: false, scored: {}, fromHash: fromHash }, opts,
      { cue: cue, method: cue });
    go('#/practice');
  }
  // 三阶段连贯默写：单词 → 短语 → 句子；阶段顺序固定，空阶段跳过。
  const DICTATION_PHASES = [
    { type: 'word', label: '单词默写' },
    { type: 'phrase', label: '短语默写' },
    { type: 'sentence', label: '句子默写' }
  ];
  function buildDictationPhases(lessonId, types) {
    const phases = [];
    const only = (Array.isArray(types) && types.length) ? types : null;
    DICTATION_PHASES.forEach(function (p) {
      if (only && only.indexOf(p.type) < 0) return;
      const items = itemsOfLesson(lessonId, p.type);
      if (items.length) phases.push({ type: p.type, label: p.label, items: items });
    });
    return phases;
  }
  let Dictation = null;
  function startLessonDictation(lessonId, bookId, unitId, types) {
    const phases = buildDictationPhases(lessonId, types);
    if (!phases.length) { toast('本课暂无可默写的内容'); return; }
    const ref = Store.flattenItems().find(function (i) { return i.lessonId === lessonId; });
    Dictation = {
      lessonId: lessonId,
      bookId: bookId || (ref && ref.bookId) || '',
      unitId: unitId || (ref && ref.unitId) || '',
      phases: phases, phaseIndex: 0, index: 0, spoken: false, keyboardShift: false,
      cue: 'audio', input: '', slotValues: [], activeSlot: 0,
      submitted: false, submittedCorrect: false, retyping: false, retrySpoken: false,
      correct: 0, wrong: 0, startedAt: Date.now(),
      types: (Array.isArray(types) && types.length) ? types.slice() : DICTATION_PHASES.map(function (p) { return p.type; }),
      deadline: 0, timerOn: false
    };
    go('#/dictation');
  }
  /* 倒计时配置：总开关 + 当前阶段类型命中适用方式才启用，返回超时秒数（0 表示不启用）。 */
  function dictTimerSeconds() {
    if (!Dictation) return 0;
    const cfg = (Store.currentUser() && Store.currentUser().settings && Store.currentUser().settings.dictTimer) || {};
    if (!cfg.enabled) return 0;
    const type = Dictation.phases[Dictation.phaseIndex] && Dictation.phases[Dictation.phaseIndex].type;
    const types = Array.isArray(cfg.types) ? cfg.types : [];
    if (type && types.indexOf(type) < 0) return 0;
    return Math.max(5, Number(cfg.seconds) || 30);
  }
  function resetDictTimer() {
    if (!Dictation) return;
    const item = dictCurrent();
    const key = Dictation.phaseIndex + ':' + Dictation.index + ':' + (item && item.id || '');
    // 同一题重绘（反馈/提示/显示答案）不重置倒计时，只有换题才重新计时
    if (Dictation.timerKey === key && Dictation.deadline) return;
    Dictation.timerKey = key;
    const secs = dictTimerSeconds();
    Dictation.timerOn = secs > 0;
    Dictation.deadline = Dictation.timerOn ? Date.now() + secs * 1000 : 0;
  }
  function syncDictTimerView() {
    const el = document.getElementById('dict-timer');
    if (!el) return;
    if (!Dictation || !Dictation.timerOn) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    const left = Math.max(0, Math.ceil((Dictation.deadline - Date.now()) / 1000));
    el.textContent = '剩余 ' + String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
  }
  function clearDictTimer() {
    if (DictationTimer) { clearInterval(DictationTimer); DictationTimer = null; }
  }
  function tickDictation() {
    if (!Dictation || !Dictation.timerOn) return;
    if (Dictation.submitted && !Dictation.retyping) return;
    const left = Math.max(0, Math.ceil((Dictation.deadline - Date.now()) / 1000));
    const el = document.getElementById('dict-timer');
    if (el) {
      el.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
      el.className = 'chip ' + (left <= 5 ? 'danger' : 'warning');
    }
    if (left <= 0) {
      clearDictTimer();
      dictSubmitTimedOut();
      toast('时间到，本题按未作答计错');
    }
  }
  // 超时判错：按未作答处理（空答案也计错），写入错题并播报错误音
  function dictSubmitTimedOut() {
    if (!Dictation || Dictation.submitted) return;
    const item = dictCurrent();
    if (!item) return;
    const key = Dictation.phaseIndex + ':' + Dictation.index;
    Dictation.submitted = true; Dictation.submittedCorrect = false;
    Dictation.retyping = false; Dictation.retrySpoken = false;
    Dictation.locked = false;
    if (!Dictation.scored) Dictation.scored = {};
    if (!Dictation.scored[key]) {
      Dictation.scored[key] = true;
      Dictation.wrong += 1;
      Store.recordAnswer(item, false, '', false);
      if (window.PetBridge) PetBridge.emit('answer.submitted', { correct: false, mode: 'dictation', type: item.type, itemId: item.id });
    }
    Sound.result(false);
    renderDictationQuestion();
  }
  let DictationTimer = null;
  function dictationExit() {
    const d = Dictation;
    clearDictTimer();
    Dictation = null;
    if (d && d.bookId && d.unitId) go('#/lesson/' + d.bookId + '/' + d.unitId + '/' + d.lessonId);
    else go('#/books');
  }
  function focusDictationInput() {
    const input = document.getElementById('dict-input');
    if (input && !input.disabled && typeof input.focus === 'function') input.focus();
  }
  /* ---------- 通用书写引擎：默写与复习手写共用同一套书写线/虚拟键盘/逐字标色 ----------
   * WritingState 约定字段：input, submitted, submittedCorrect, retyping, locked,
   * keyboardShift, spaceTimes；宿主需提供 currentItem() 与 rerender()。
   */
  // 答错后第一次改动（输入/删除）自动重播当前题目读音，和默写页保持同一口径；
  // retrySpoken 保证同一轮重输只朗读一次，不会逐字触发 TTS。
  function wsWrongEdit(ws, item) {
    if (!ws || !ws.submitted || ws.submittedCorrect || ws.locked) return false;
    const firstEdit = !ws.retyping;
    ws.retyping = true;
    if (firstEdit && !ws.retrySpoken && item && ws.cue === 'audio') {
      ws.retrySpoken = true;
      Speech.speak(item.en);
    }
    return true;
  }
  function wsType(ws, ch, rerender, item) {
    if (!ws || ws.locked) return;
    wsWrongEdit(ws, item);
    ws.input = String(ws.input || '') + ch;
    if (ws.keyboardShift) ws.keyboardShift = false;
    Sound.key();
    rerender();
  }
  function wsBackspace(ws, rerender, item) {
    if (!ws || ws.locked || !ws.input) return;
    wsWrongEdit(ws, item);
    ws.input = ws.input.slice(0, -1);
    Sound.delete();
    rerender();
  }
  function wsClear(ws, rerender) {
    if (!ws || ws.locked) return false;
    ws.submitted = false; ws.submittedCorrect = false; ws.retyping = false;
    ws.input = ''; ws.spaceTimes = [];
    Sound.delete();
    rerender();
    return true;
  }
  // 书写线（一词一线）+ 光标：默写和复习手写共用
  function writingLinesHTML(ws, item) {
    const slots = dictationSlots(item.en, ws.input);
    const multi = slots.length > 1;
    const caret = dictCursorSlot(ws.input, slots.length);
    return slots.map(function (s, i) {
      const gap = multi && i > 0 ? ' dict-gap' : '';
      const mark = (!ws.submitted && i === caret) ? '<span class="dict-caret"></span>' : '';
      // 线宽用 ch 单位按字符数计算：1ch = 当前字号下一个字符宽，随主题字号自动缩放（静态图确认）。
      const width = 'calc(' + s.answer.length + 'ch + 3rem)';
      return '<span class="dict-slot' + gap + '">' +
        '<span class="dict-line' + dictLineState(s, ws) + '" style="width:' + width + '">' +
        '<span class="dict-word">' + esc(s.typed || '') + '</span>' + mark +
        '</span></span>';
    }).join('');
  }
  function focusReviewInput() {
    const input = document.getElementById('dict-input');
    if (input && !input.disabled && typeof input.focus === 'function') input.focus();
  }
  // 输入时局部刷新：只更新书写线与反馈标记，绝不重建 input 元素。
  // 关键：若在 input 事件里整块重绘（area.innerHTML=...）销毁正在编辑的 input，
  // 浏览器输入序列会中断，表现为每删一个字符就必须重新点一次输入框。
  function inputLiveRefresh() {
    const aw = activeWriting();
    if (!aw) return;
    const ws = aw.ws, item = aw.item();
    if (!ws || !item) return;
    const linesRoot = document.getElementById('dict-lines-root');
    const linesHTML = (ws === Dictation) ? dictLinesHTML(ws, item) : writingLinesHTML(ws, item);
    if (linesRoot) linesRoot.innerHTML = linesHTML;
    // 输入框元素不重建，必须手动同步 value，否则虚拟键盘删除后 value 仍是旧内容，
    // 再次输入会在旧值后追加，历史字符"复活"。仅在值不同时写，避免打断输入序列/光标。
    const liveInput = document.getElementById('dict-input');
    if (liveInput && !liveInput.disabled && liveInput.value !== (ws.input || '')) {
      liveInput.value = ws.input || '';
      if (liveInput.dataset) liveInput.dataset.len = String(liveInput.value.length);
    }
    if (ws.submitted && !ws.submittedCorrect) {
      const answerHTML = markedAnswer(ws.input || '', item.en, item.type === 'sentence', false);
      const answerLine = document.getElementById('dict-answer-line');
      if (answerLine) answerLine.innerHTML = answerHTML;
    }
    const isDict = (ws === Dictation);
    const showSubmit = !ws.submitted || (!ws.submittedCorrect && ws.retyping);
    const submitLabel = !ws.submitted ? '提交答案'
      : (showSubmit ? '重新提交' : '下一题');
    // 按钮区整块替换（不含输入框）：提交后按钮 data-action 已从 submit 变成 next，
    // 只改文案会导致点「重新提交」实际跳题，必须连同 action 一起刷新。
    const controls = document.getElementById(isDict ? 'dict-control-buttons' : 'review-control-buttons');
    if (controls) {
      const submitAction = isDict
        ? (showSubmit ? 'dictation-submit' : 'dictation-next')
        : (showSubmit ? 'submit-answer' : 'next-question');
      controls.innerHTML = (isDict ? btn('上一题', 'dictation-prev', '', 'btn-ghost btn-sm')
        : btn('上一题', 'writing-prev', '', 'btn-ghost btn-sm')) +
        btn(submitLabel, submitAction, '', 'btn-primary') +
        (isDict ? btn('跳过', 'dictation-skip', '', 'btn-ghost') : '');
    }
    const vkSubmit = document.querySelector('.vk-submit');
    if (vkSubmit) vkSubmit.innerHTML = submitLabel;
  }
  function writingClear() {
    const aw = activeWriting();
    if (!aw) return false;
    return wsClear(aw.ws, aw.rerender);
  }
  // 回车：未提交→提交；答对→下一题；答错且已改动→重新提交；答错未改动→清空重输
  function writingEnter() {
    const aw = activeWriting();
    if (!aw) return;
    const ws = aw.ws;
    if (ws === Dictation) {
      if (Dictation.submitted) {
        if (Dictation.submittedCorrect) dictNext();
        else if (Dictation.retyping) dictSubmit();
        else dictClearInput();
      } else dictSubmit();
      return;
    }
    // 复习手写
    if (ws.submitted) {
      if (ws.submittedCorrect) nextQuestion();
      else if (ws.retyping) submitAnswer();
      else writingClear();
    } else submitAnswer();
  }
  /* 默写答案按读音分色：与背诵页同款连续背景带，字母无空格、文字统一正文色。
     仅单词类且有音标可切时启用；句子/短语或切分失败时退回纯文本，避免破坏逐字标色。 */
  function coloredAnswerHTML(item) {
    if (!item || !item.en) return '';
    if (item.type === 'word' && item.phonetic && window.Syllables) {
      const parsed = Syllables.splitBySound(item.en, item.phonetic);
      const chunks = parsed && parsed.syllables && parsed.syllables.length > 1 ? parsed.syllables : null;
      if (chunks) {
        return '<span class="recite-word answer-word">' + chunks.map(function (s) {
          return '<span class="recite-tone syl-part" data-tone="' + s.tone + '">' + esc(s.letters) + '</span>';
        }).join('') + '</span>';
      }
    }
    return esc(item.en);
  }
  // 答案音标按读音分色：与 coloredAnswerHTML 的字母块同色对应，连续背景带、重音保留。
  function coloredIpaHTML(item) {
    if (!item || !item.phonetic || !window.Syllables) return esc(item && item.phonetic || '');
    const parsed = Syllables.splitBySound(item.en, item.phonetic);
    const chunks = (parsed && parsed.syllables || []).filter(function (s) { return s.ipa; });
    if (!chunks.length) return esc(item.phonetic);
    const stressed = Syllables.restoreStress
      ? Syllables.restoreStress(chunks.map(function (s) { return s.ipa; }), item.phonetic)
      : chunks.map(function (s) { return s.ipa; });
    const last = chunks.length - 1;
    return '<span class="recite-ipa answer-ipa">' + chunks.map(function (s, i) {
      return '<span class="recite-tone syl-ipa" data-tone="' + s.tone + '">' +
        (i === 0 ? '/' : '') + esc(stressed[i] || s.ipa) + (i === last ? '/' : '') + '</span>';
    }).join('') + '</span>';
  }
  // 正确答案详情：音标 / 例句 / 中文解释，默写与复习共用。
  function answerDetailHTML(item) {
    if (!item) return '';
    const phonetic = String(item.phonetic || '').replace(/^\/+|\/+$/g, '');
    let text = '';
    if (phonetic) text += '音标 ' + coloredIpaHTML(item) + '　';
    if (item.example) text += '例句：' + esc(item.example) + '<br>';
    text += '中文：' + esc(item.zh || '');
    return '<div class="answer-detail small mt-8">' + text + '</div>';
  }
  // 通用反馈：正确绿/错误红 + 逐字标色 + 清空重输（可选）
  function writingFeedbackHTML(ws, item, withClear) {
    if (!ws.submitted) return '';
    /* 反馈态推进按钮：与默写页一致——答对下一题；答错可重新提交/清空/下一题。 */
    const fbAction = ws.submittedCorrect
      ? btn('下一题', 'next-question', '', 'btn-primary btn-sm')
      : btn('重新提交', 'submit-answer', '', 'btn-primary btn-sm') +
        (withClear ? btn('清空重输', 'writing-clear', '', 'btn-ghost btn-sm') : '') +
        btn('下一题', 'next-question', '', 'btn-ghost btn-sm');
    return '<div class="feedback ' + (ws.submittedCorrect ? 'correct' : 'wrong') + '">' +
      '<div class="row" style="justify-content:space-between"><b>' +
      (ws.submittedCorrect ? '回答正确，继续保持！' : '答错了，红色为错误位置，可直接修改后重新提交') + '</b>' +
      fbAction + '</div>' +
      '<div class="answer-line" id="dict-answer-line">' + (ws.submittedCorrect ? coloredAnswerHTML(item) : markedAnswer(ws.input, item.en, item.type === 'sentence', false)) + '</div>' +
      (ws.submittedCorrect ? '' : '<div class="small mt-8">正确答案：<b>' + coloredAnswerHTML(item) + '</b></div>' + answerDetailHTML(item)) + '</div>';
  }
  // 复习页显示/隐藏答案（与默写 Ctrl+Enter 同款反馈块）
  function reviewAnswerHTML(ws, item) {
    if (!ws || ws.submitted || !ws.showAnswer || !item) return '';
    return '<div class="feedback"><div class="row" style="justify-content:space-between"><b>正确答案</b>' +
      btn('隐藏答案', 'writing-hide-answer', '', 'btn-ghost btn-sm') + '</div>' +
      '<div class="answer-line">' + coloredAnswerHTML(item) + '</div>' + answerDetailHTML(item) + '</div>';
  }
  function autoSpeakQuestion() {
    const d = Dictation, item = dictCurrent();
    if (!d || !item || d.spoken || d.submitted || d.showAnswer || d.hint || d.cue !== 'audio') return;
    d.spoken = true;
    Speech.speak(item.en, { rate: dictRate });
  }
  // 当前书写目标：默写页用 Dictation，复习手写页用 Session（含 input 态）。
  function activeWriting() {
    const key = route().parts[0];
    if (key === 'dictation' && Dictation) {
      return { ws: Dictation, item: dictCurrent, rerender: renderDictationQuestion };
    }
    if (key === 'practice' && Session && Session.input !== undefined) {
      return { ws: Session, item: function () { return Session.items[Session.index]; }, rerender: renderQuestion };
    }
    // 兜底：默写对象仍在但路由未落到 dictation（如单测桩），仍按默写处理
    if (Dictation) return { ws: Dictation, item: dictCurrent, rerender: renderDictationQuestion };
    return null;
  }
  /* 虚拟键盘按下反馈：点击按键会触发 wsType → rerender → renderVirtualKeyboard，
   * root.innerHTML 被整体重建。若只在旧 DOM 上加 class，按下变色会在重建瞬间丢失，
   * 青玉等主题看起来「点击没反应」。用模块级状态记住当前按下的键，
   * 让重建后的按键 HTML 自带 vk-pressed，再定时清除。 */
  let vkPressState = null; // { action: 'vk-key'|'vk-space'|..., key: 'a' }
  let vkPressTimer = null;
  function vkPressClass(action, key) {
    if (!vkPressState || vkPressState.action !== action) return '';
    if (key && String(vkPressState.key || '').toLowerCase() !== String(key).toLowerCase()) return '';
    return ' vk-pressed';
  }
  function clearVkPress() {
    vkPressState = null;
    vkPressTimer = null;
    const root = document.getElementById('virtual-keyboard');
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const pressed = root.querySelectorAll('.vk-pressed');
    for (let i = 0; i < pressed.length; i++) {
      if (pressed[i].classList && typeof pressed[i].classList.remove === 'function') pressed[i].classList.remove('vk-pressed');
    }
  }
  function markVkPress(action, key) {
    vkPressState = { action: action, key: key || '' };
    if (vkPressTimer && typeof clearTimeout === 'function') clearTimeout(vkPressTimer);
    if (typeof setTimeout === 'function') vkPressTimer = setTimeout(clearVkPress, 160);
  }
  function renderVirtualKeyboard() {
    const root = document.getElementById('virtual-keyboard');
    if (!root) return;
    if (isTouchLayout()) { root.innerHTML = ''; return; }
    const user = Store.currentUser();
    const skin = (user && user.settings.keyboardSkin) || 'sun';
    const aw = activeWriting();
    const ws = aw ? aw.ws : null;
    const shift = !!(ws && ws.keyboardShift);
    function keyCaps(chars) {
      return chars.split('').map(function (ch) {
        const label = shift ? ch.toUpperCase() : ch;
        return '<button class="vk-key' + vkPressClass('vk-key', ch) + '" data-action="vk-key" data-key="' + label + '">' + label + '</button>';
      }).join('');
    }
    function keyRow(chars) { return '<div class="vk-row">' + keyCaps(chars) + '</div>'; }
    root.className = 'virtual-keyboard vk-skin-' + skin + (keyboardVisible ? '' : ' kbd-hidden');
    /* 键盘头：隐藏键盘开关（切到 fab）+ 皮肤默认收起，点「皮肤 ›」展开。
     * 皮肤选择仍在，只是默认折叠，避免占空间（静态图确认）。 */
    const skinChips = KEYBOARD_SKINS.map(function (s) {
      return '<span class="chip ' + (skin === s.id ? 'primary' : '') + '" data-action="vk-skin" data-skin="' + s.id + '" style="cursor:pointer">' + s.label + '</span>';
    }).join('');
    root.innerHTML = '<div class="vk-head">' +
      '<button type="button" class="vk-hide" data-action="kbd-toggle" title="收起键盘">' +
        '<span class="vk-switch"></span>隐藏键盘</button><span class="spacer"></span>' +
      '<button type="button" class="vk-skin-toggle" data-action="vk-skin-toggle">皮肤 ›</button></div>' +
      '<div class="vk-skin-panel' + (skinPanelOpen ? ' open' : '') + '" id="vk-skin-panel">' +
        '<span class="small muted">皮肤</span>' + skinChips + '</div>' +
      keyRow('qwertyuiop') + keyRow('asdfghjkl') +
      '<div class="vk-row"><button class="vk-key vk-wide' + vkPressClass('vk-shift') + '" data-action="vk-shift">' + (shift ? '⇪ 大写' : '⇧ 小写') + '</button>' +
      keyCaps('zxcvbnm') +
      '<button class="vk-key vk-wide' + vkPressClass('vk-backspace') + '" data-action="vk-backspace">⌫ 删除</button></div>' +
      '<div class="vk-row"><button class="vk-key vk-space' + vkPressClass('vk-space') + '" data-action="vk-space">空格</button>' +
      '<button class="vk-key vk-submit' + vkPressClass('vk-enter') + '" data-action="vk-enter">' + (ws && ws.submitted ? (ws.retyping ? '重新提交' : '下一题') : '提交答案') + '</button></div>';
  }
  function vkType(ch) {
    const aw = activeWriting();
    if (!aw) return;
    wsType(aw.ws, ch, aw.rerender, aw.item());
  }
  // 统一删除入口：逐字删末字符，只局部刷新书写线与红框，绝不重建 input 元素；
  // 删完显式回焦，保证下一次退格/输入无需再用鼠标点输入框。
  function writingBackspace() {
    const aw = activeWriting();
    if (!aw || !aw.ws || aw.ws.locked) return false;
    const before = aw.ws.input;
    wsBackspace(aw.ws, inputLiveRefresh, aw.item());
    if (aw.ws.input === before) return false;
    const focus = (aw.ws === Dictation) ? focusDictationInput : focusReviewInput;
    focus();
    return true;
  }
  function vkBackspace() { writingBackspace(); }
  // 物理键盘按下 / 鼠标点击虚拟键：统一标记持久按下状态，跨键盘重建保留变色。
  function flashVirtualKey(key) {
    const root = document.getElementById('virtual-keyboard');
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    const k = String(key || '');
    let action = 'vk-key', want = k.toLowerCase();
    if (k === ' ' || k === 'Spacebar') { action = 'vk-space'; want = ''; }
    else if (k === 'Backspace') { action = 'vk-backspace'; want = ''; }
    else if (k === 'Enter') { action = 'vk-enter'; want = ''; }
    else if (!/^[a-z]$/i.test(k)) return null;
    markVkPress(action, want);
    const keys = root.querySelectorAll('[data-action="' + action + '"]');
    let target = null;
    for (let i = 0; i < keys.length; i++) {
      if (!want || (keys[i].dataset && String(keys[i].dataset.key || '').toLowerCase() === want)) { target = keys[i]; break; }
    }
    if (target && target.classList && typeof target.classList.add === 'function') {
      target.classList.add('vk-pressed');
    }
    return target || null;
  }
  function dictCurrent() {
    if (!Dictation) return null;
    const ph = Dictation.phases[Dictation.phaseIndex];
    return ph ? ph.items[Dictation.index] : null;
  }
  // 按答案单词数生成下划线格（一个单词一条线）
  function dictationSlots(answer, input) {
    const words = String(answer || '').trim().split(/\s+/).filter(Boolean);
    const typed = String(input || '').trim().split(/\s+/).filter(Boolean);
    return words.map(function (w, i) {
      return { answer: w, typed: typed[i] || '', done: (typed[i] || '').toLowerCase() === w.toLowerCase() };
    });
  }
  // 阶段推进：提交后进入下一题，阶段结束切下一阶段，全部结束返回 summary
  function advanceDictation(D) {
    if (!D || !D.submitted) return { changed: false };
    const ph = D.phases[D.phaseIndex];
    D.index += 1; D.input = ''; D.submitted = false; D.spoken = false;
    D.locked = false; D.showAnswer = false; D.hint = false; D.spaceTimes = [];
    if (D.index >= ph.items.length) {
      if (D.phaseIndex < D.phases.length - 1) {
        D.phaseIndex += 1; D.index = 0;
        return { changed: true, phaseChanged: true, summary: false, label: D.phases[D.phaseIndex].label };
      }
      return { changed: true, phaseChanged: false, summary: true };
    }
    return { changed: true, phaseChanged: false, summary: false };
  }
  // 直条倍速选择器：点击按钮向右弹出一条直线档位条，选中按该速率朗读。
  function ratePickerHTML() {
    const opts = RATE_OPTIONS.map(function (r) {
      return '<button type="button" class="rate-opt' + (Math.abs(r - dictRate) < 0.01 ? ' on' : '') +
        '" data-action="dict-rate-pick" data-rate="' + r + '">' +
        r.toFixed(1) + 'x</button>';
    }).join('');
    return '<span class="rate-picker">' +
      '<button type="button" class="rate-toggle" data-action="dict-rate-toggle">' +
        icon('repeat') + ' ' + dictRate.toFixed(1) + 'x 倍速</button>' +
      '<span class="rate-fan' + (rateFanOpen ? ' open' : '') + '" id="rate-fan">' + opts + '</span>' +
      '</span>';
  }
  function renderRatePicker() {
    const fan = document.getElementById('rate-fan');
    if (!fan) return;
    const picker = fan.parentElement;
    const toggle = picker && picker.querySelector ? picker.querySelector('.rate-toggle') : null;
    if (toggle) toggle.innerHTML = icon('repeat') + ' ' + dictRate.toFixed(1) + 'x 倍速';
    if (fan.querySelectorAll) {
      const opts = fan.querySelectorAll('.rate-opt') || [];
      for (let i = 0; i < opts.length; i++) {
        const el = opts[i];
        if (el.classList) el.classList.toggle('on', Number(el.dataset.rate) === dictRate);
      }
    }
  }
  function writingShortcutsHTML() {
    /* 键盘收起后的小图标放在快捷键行首：常驻渲染 + hidden 控制显隐。
     * 放这里（页面级）而非逐题区，切题不重建，FAB 始终可被 kbd-toggle 找回。 */
    const kbdFab = '<button type="button" class="kbd-fab' + (keyboardVisible ? ' hidden' : '') + '" data-action="kbd-toggle" title="展开键盘">' +
      '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/>' +
      '<path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/></svg></button>';
    return '<div class="dict-shortcuts">' + kbdFab +
      '<span><b>Ctrl</b> 播放发音</span><span><b>Enter</b> 提交</span>' +
      '<span><b>Ctrl+Enter</b> 显示/隐藏答案</span><span><b>空格×3</b> 提示</span>' +
      '<span><b>Ctrl+9</b> 跳过</span><span><b>Ctrl+Shift</b> 切换提示</span></div>';
  }
  function dictationView() {
    if (!Dictation) return emptyView('请先从课程开始默写');
    const d = Dictation, ph = d.phases[d.phaseIndex];
    const total = d.phases.reduce(function (n, p) { return n + p.items.length; }, 0);
    const done = d.phases.slice(0, d.phaseIndex).reduce(function (n, p) { return n + p.items.length; }, 0) + d.index;
    return '<div class="practice-wrap"><div class="practice-head">' +
      iconBtn('close', 'dictation-exit') +
      '<div class="practice-progress"><h3 class="mb-0">' + esc(ph.label) + '</h3>' +
      '<div class="small muted" id="dict-meta">第 ' + (d.index + 1) + ' / ' + ph.items.length + ' 题 · 总进度 ' + done + '/' + total + '</div></div>' +
      '<span class="chip primary">' + ({ word: '单词', phrase: '短语', sentence: '句子' })[ph.type] + '</span></div>' +
      '<div class="progress mb-16"><div class="progress-bar" style="width:' + pct(done, total) + '%"></div></div>' +
      '<div id="dict-timer" class="chip warning" hidden></div>' +
      '<div id="dict-area"></div>' +
      '<div id="virtual-keyboard" class="virtual-keyboard"></div>' + writingShortcutsHTML() + '</div>';
  }
  // 提交后每条书写线的颜色：正确绿、错误红；未提交时按当前词匹配状态着色
  function dictLineState(s, d) {
    if (!d.submitted) return s.done ? ' done' : '';
    if (d.submittedCorrect) return ' correct';
    return s.done ? ' correct' : ' wrong';
  }
  // 输入的词直接落在对应书写线上；光标只在按下空格后前进到下一格，
  // 不会因为某个词「拼对」而自动跳格（否则两个词没按空格会粘在第一格）
  function dictCursorSlot(rawInput, slotCount) {
    const s = String(rawInput || '');
    // 用原始输入按空白切分：末尾是否有空格决定是否进入下一格
    const parts = s.split(/\s+/);
    let idx = 0;
    for (let i = 0; i < parts.length - 1; i++) idx += 1; // 每个已输入的空格前进一格
    if (idx >= slotCount) idx = slotCount - 1;
    return idx < 0 ? 0 : idx;
  }
  // 输入的词直接落在对应书写线上，光标跟随当前正在输入的那一格
  function dictLinesHTML(d, item) {
    const slots = dictationSlots(item.en, d.input);
    const multi = slots.length > 1;
    const caret = dictCursorSlot(d.input, slots.length);
    return slots.map(function (s, i) {
      const gap = multi && i > 0 ? ' dict-gap' : '';
      const mark = (!d.submitted && i === caret) ? '<span class="dict-caret"></span>' : '';
      // 线宽用 ch 单位按字符数计算：1ch = 当前字号下一个字符宽，随主题字号自动缩放（静态图确认）。
      const width = 'calc(' + s.answer.length + 'ch + 3rem)';
      return '<span class="dict-slot' + gap + '">' +
        '<span class="dict-line' + dictLineState(s, d) + '" style="width:' + width + '">' +
        '<span class="dict-word">' + esc(s.typed || '') + '</span>' + mark +
        '</span></span>';
    }).join('');
  }
  function renderDictationQuestion() {
    const area = document.getElementById('dict-area');
    if (!area || !Dictation) return;
    const d = Dictation, item = dictCurrent();
    if (!item) { renderDictationSummary(); return; }
    autoSpeakQuestion();
    resetDictTimer();
    syncDictTimerView();
    /* 播放控制条：⏮ 上一题 / ▶ 播放 / ⏭ 跳过 / 倍速 同一排（静态图确认布局）。
     * 听音与中文两种提示方式都显示 transport，保证位置一致。 */
    const transportHTML = '<div class="dict-transport">' +
      '<button type="button" class="transport-btn" data-action="dictation-prev" title="上一题">⏮</button>' +
      '<button type="button" class="transport-btn transport-play" data-action="dictation-play" title="播放">' + icon('play') + '</button>' +
      '<button type="button" class="transport-btn" data-action="dictation-skip" title="跳过">⏭</button>' +
      ratePickerHTML() + '</div>';
    /* 视觉精修：删除提示引导文案，工具栏绝对定位左上角；
     * 中文默写仍保留中文词条 .dict-prompt，听音默写只留左上角工具栏。 */
    const cueHTML = d.cue === 'audio'
      ? transportHTML
      : '<div class="dict-prompt">' + esc(item.zh) + '</div>' + transportHTML;
    let feedback = '';
    if (d.submitted) {
      /* 反馈态的推进按钮：答对→下一题；答错且正在重输→重新提交，否则清空重输。
       * 这些是判分后的必要操作，与「删掉初始态提交大按钮」不冲突。 */
      const fbAction = d.submittedCorrect
        ? btn('下一题', 'dictation-next', '', 'btn-primary btn-sm')
        : btn('重新提交', 'dictation-submit', '', 'btn-primary btn-sm') +
          btn('清空重输', 'dictation-clear', '', 'btn-ghost btn-sm') +
          btn('下一题', 'dictation-next', '', 'btn-ghost btn-sm');
      feedback = '<div class="feedback ' + (d.submittedCorrect ? 'correct' : 'wrong') + '">' +
        '<div class="row" style="justify-content:space-between"><b>' +
        (d.submittedCorrect ? '回答正确，继续下一题…' : '答错了，红色为错误位置，可直接修改后重新提交') + '</b>' +
        fbAction + '</div>' +
        '<div class="answer-line" id="dict-answer-line">' + (d.submittedCorrect ? coloredAnswerHTML(item) : markedAnswer(d.input, item.en, item.type === 'sentence', false)) + '</div>' +
        (d.submittedCorrect ? '' : '<div class="small mt-8">正确答案：<b>' + coloredAnswerHTML(item) + '</b></div>' + answerDetailHTML(item)) + '</div>';
    } else if (d.showAnswer) {
      feedback = '<div class="feedback"><div class="row" style="justify-content:space-between"><b>正确答案</b>' +
        btn('隐藏答案', 'dictation-hide-answer', '', 'btn-ghost btn-sm') + '</div>' +
        '<div class="answer-line">' + coloredAnswerHTML(item) + '</div>' + answerDetailHTML(item) + '</div>';
    } else if (d.hint) {
      feedback = '<div class="feedback"><b>提示：' + esc(item.zh) + '</b>' +
        (item.phonetic ? '<div class="small mt-8">读音 /' + esc(item.phonetic) + '/</div>' : '') + '</div>';
    }
    /* 提示方式移到卡片右上角；提交/上一题/跳过已并入 transport 或交给回车，
     * 卡片内只保留书写线，去掉大按钮（静态图确认）。feedback 里仍保留清空重输等必要按钮。 */
    area.innerHTML = '<div class="card question-card dict-card">' + doodle('bubble', 'width:44px;height:44px;top:10px;right:14px;opacity:.55') +
      '<div class="dict-cue-top">' +
        '<span class="chip ' + (d.cue === 'audio' ? 'primary' : '') + '" data-action="dictation-cue" data-cue="audio">听音默写</span>' +
        '<span class="chip ' + (d.cue === 'zh' ? 'primary' : '') + '" data-action="dictation-cue" data-cue="zh">中文默写</span></div>' +
      cueHTML +
      '<div class="dict-writing" data-action="dict-writing">' +
        '<input id="dict-input" class="dict-input" autocomplete="off" autocapitalize="off" spellcheck="false" ' +
          'placeholder="输入英文" value="' + esc(d.input) + '"' + (d.submitted && d.submittedCorrect ? ' disabled' : '') + '>' +
        '<div class="dict-lines" id="dict-lines-root">' + dictLinesHTML(d, item) + '</div>' +
      '</div>' +
      feedback +
      '</div>';
    renderVirtualKeyboard();
    const liveInput = document.getElementById('dict-input');
    if (liveInput && liveInput.value !== d.input) liveInput.value = d.input;
    focusDictationInput();
  }
  function renderDictationLines(root) {
    const item = dictCurrent();
    if (!item || !root || !Dictation) return;
    root.innerHTML = dictLinesHTML(Dictation, item);
  }
  let dictAdvanceTimer = null;
  // 答错后清除判分态，用于「清空重输」和显示答案：红框消失、恢复可编辑
  function dictResumeEditing() {
    if (!Dictation || !Dictation.submitted || Dictation.submittedCorrect) return false;
    Dictation.submitted = false; Dictation.submittedCorrect = false;
    Dictation.retyping = false;
    return true;
  }
  // 答错后逐字修改：保留红框供对照，标记进入「重输态」，错误标记随当前输入更新
  function dictWrongEdit() {
    if (!Dictation || !Dictation.submitted || Dictation.submittedCorrect || Dictation.locked) return false;
    Dictation.retyping = true;
    return true;
  }
  // 答错后回车等同「清空重输」：留在当前题，清空输入并恢复可编辑
  function dictClearInput() {
    if (!Dictation || Dictation.locked) return false;
    dictResumeEditing();
    Dictation.input = '';
    Dictation.spaceTimes = [];
    Sound.delete();
    renderDictationQuestion();
    focusDictationInput();
    return true;
  }
  function dictSubmit() {
    if (!Dictation || Dictation.locked) return;
    const item = dictCurrent();
    if (!item) return;
    const ans = String(Dictation.input || '').trim();
    if (!ans) { toast('请先输入答案'); return; }
    const correct = sameAnswer(ans, item.en, item.type === 'sentence', false);
    const key = Dictation.phaseIndex + ':' + Dictation.index;
    Dictation.submitted = true; Dictation.submittedCorrect = correct;
    Dictation.retyping = false; Dictation.retrySpoken = false;
    Dictation.locked = correct;
    if (!Dictation.scored) Dictation.scored = {};
    if (!Dictation.scored[key]) {
      Dictation.scored[key] = true;
      if (correct) Dictation.correct += 1; else Dictation.wrong += 1;
      Store.recordAnswer(item, correct, ans, false);
      if (window.PetBridge) {
        PetBridge.emit('answer.submitted', { correct: correct, mode: 'dictation', type: item.type, itemId: item.id });
        if (correct) PetBridge.celebrate(); else PetBridge.encourage();
      }
    }
    Sound.result(correct);
    if (correct) { Sound.complete(); Speech.speak(item.en); }
    renderDictationQuestion();
    // 整块重绘销毁了旧输入框；答错时延迟一拍回焦，避开浏览器在按键事件末尾的焦点恢复
    if (!correct && typeof setTimeout === 'function') setTimeout(focusDictationInput, 0);
    if (correct) {
      const user = Store.currentUser();
      const hold = Math.max(600, Math.min(5000, Number(user && user.settings && user.settings.answerHold) || 1800));
      dictAdvanceTimer = setTimeout(function () { dictAdvanceTimer = null; dictNext(); }, hold);
    }
  }
  // 三次空格：给提示（中文 + 读音）；Ctrl+Enter：显示/隐藏正确答案
  function dictHint() {
    if (!Dictation || Dictation.locked) return;
    const item = dictCurrent();
    if (!item) return;
    Dictation.hint = true;
    renderDictationQuestion();
    Speech.speak(item.en);
  }
  function dictShowAnswer() {
    if (!Dictation || Dictation.locked) return;
    const item = dictCurrent();
    if (!item) return;
    const hide = !!Dictation.showAnswer;
    Dictation.showAnswer = !hide;
    Dictation.hint = false;
    dictResumeEditing();
    renderDictationQuestion();
    if (!hide) Speech.speak(item.en);
  }
  // 提示方式切换：默写与复习共用一份状态重置逻辑（快捷键与页面 chip 都走这里）。
  function setWritingCue(cue) {
    const aw = activeWriting();
    if (!aw || !aw.ws) return;
    const ws = aw.ws;
    ws.cue = cue;
    ws.spoken = false; ws.hint = false; ws.showAnswer = false;
    ws.input = ''; ws.submitted = false; ws.submittedCorrect = false;
    ws.retyping = false; ws.retrySpoken = false; ws.locked = false; ws.spaceTimes = [];
    aw.rerender();
  }
  // 与默写 Ctrl+Enter 对齐：默写走 dictShowAnswer，复习手写走同一套反馈块。
  function writingShowAnswer() {
    const aw = activeWriting();
    if (!aw || !aw.ws || aw.ws.locked) return;
    if (aw.ws === Dictation) { dictShowAnswer(); return; }
    const ws = aw.ws, item = aw.item();
    if (!item) return;
    const hide = !!ws.showAnswer;
    ws.showAnswer = !hide;
    ws.hint = false;
    ws.submitted = false; ws.submittedCorrect = false; ws.retyping = false;
    aw.rerender();
    if (!hide) Speech.speak(item.en);
  }
  function dictNext() {
    if (!Dictation || !Dictation.submitted) return;
    const res = advanceDictation(Dictation);
    if (res.summary) { renderDictationSummary(); return; }
    if (res.phaseChanged) toast('进入' + res.label + '（' + Dictation.phases[Dictation.phaseIndex].items.length + ' 题）');
    render();
  }
  // 回退到上一题：同阶段退一题，阶段开头则退到上一阶段最后一题；开头不越界
  function dictPrev() {
    if (!Dictation) return false;
    if (dictAdvanceTimer) { clearTimeout(dictAdvanceTimer); dictAdvanceTimer = null; }
    const d = Dictation;
    if (d.index > 0) d.index -= 1;
    else if (d.phaseIndex > 0) {
      d.phaseIndex -= 1;
      d.index = d.phases[d.phaseIndex].items.length - 1;
    } else return false;
    d.input = ''; d.submitted = false; d.submittedCorrect = false;
    d.locked = false; d.spoken = false; d.showAnswer = false; d.hint = false;
    d.spaceTimes = []; d.keyboardShift = false;
    render();
    return true;
  }
  function dictSkip() {
    if (!Dictation) return;
    Dictation.submitted = false; Dictation.input = ''; Dictation.spoken = false;
    const res = advanceDictation(Object.assign({}, Dictation, { submitted: true }));
    Dictation.index = res.phaseChanged ? 0 : Dictation.index + 1;
    Dictation.input = ''; Dictation.submitted = false; Dictation.spoken = false;
    Dictation.locked = false; Dictation.showAnswer = false; Dictation.hint = false;
    if (res.phaseChanged) Dictation.phaseIndex += 1;
    if (res.summary) { renderDictationSummary(); return; }
    render();
  }
  function playDictationCue(rate) {
    const item = dictCurrent();
    if (!item) return;
    Speech.speak(item.en, rate ? { rate: rate } : undefined);
  }
  function renderDictationSummary() {
    const d = Dictation;
    if (!d) return;
    const total = d.correct + d.wrong;
    const area = document.getElementById('dict-area');
    if (!area) return;
    if (window.PetBridge) {
      PetBridge.emit('session.completed', { correct: d.correct, wrong: d.wrong, mode: 'dictation' });
    }
    area.innerHTML = '<div class="card question-card">' +
      '<div class="score-ring" style="--pct:' + pct(d.correct, total) + '%"><div class="score-ring-inner">' +
      '<div class="score-ring-value">' + pct(d.correct, total) + '%</div><div class="tiny muted">正确率</div></div></div>' +
      '<h3 class="mt-16">默写完成</h3><p class="muted">单词 → 短语 → 句子三阶段共 ' + total + ' 题，答对 ' + d.correct + ' 题。错误内容已加入错题本。</p>' +
      '<div class="row" style="justify-content:center">' +
      btn('再练一次', 'dictation-retry', '', 'btn-primary') +
      btn('返回课程', 'dictation-back', '', 'btn-ghost') + '</div></div>';
  }
  function practiceView() {
    if (!Session) return emptyView('练习已结束');
    const s = Session;
    const name = s.mode === 'review' ? '复习模式' : '默写模式';
    return '<div class="practice-wrap"><div class="practice-head">' +
      iconBtn('close', 'practice-exit') + '<div class="practice-progress"><h3 class="mb-0">' + name + '</h3>' +
      '<div class="small muted" id="practice-meta">第 ' + (s.index + 1) + ' / ' + s.items.length + ' 题　正确 ' + s.correct + '　错误 ' + s.wrong + '</div></div>' +
      '<span class="chip primary">' + ({ word: '单词', phrase: '短语', sentence: '句子' })[s.type] + '</span></div>' +
      '<div class="progress mb-16"><div class="progress-bar" style="width:' + pct(s.index, s.items.length) + '%"></div></div>' +
      '<div id="question-area"></div>' +
      '<div id="virtual-keyboard" class="virtual-keyboard"></div>' + writingShortcutsHTML() + '</div>';
  }
  function choiceOptions(item) {
    const others = Store.flattenItems().filter(function (i) { return i.type === item.type && i.id !== item.id && i.zh !== item.zh; });
    const pool = others.sort(function () { return Math.random() - 0.5; }).slice(0, 3).map(function (i) { return i.zh; });
    const list = pool.concat([item.zh]).sort(function () { return Math.random() - 0.5; });
    return list;
  }
  function renderQuestion() {
    const area = document.getElementById('question-area');
    if (!area || !Session) return;
    const s = Session;
    const item = s.items[s.index];
    const meta = document.getElementById('practice-meta');
    if (meta) meta.textContent = '第 ' + (s.index + 1) + ' / ' + s.items.length + ' 题　正确 ' + s.correct + '　错误 ' + s.wrong;
    if (!item) { renderSummary(); return; }
    // 与默写页彻底对齐：只有听音默写/中文默写两种，都走同一套书写线 + 虚拟键盘 + 逐字标色。
    const isAudio = s.cue === 'audio';
    s.choices = null;
    if (isAudio && !s.spoken && !s.submitted && !s.showAnswer && !s.hint) {
      s.spoken = true;
      Speech.speak(item.en);
    }
    /* 与默写页一致：⏮/播放/⏭/倍速 一排；提示方式右上角；初始态无提交大按钮。 */
    const transportHTML = '<div class="dict-transport">' +
      '<button type="button" class="transport-btn" data-action="writing-prev" title="上一题">⏮</button>' +
      '<button type="button" class="transport-btn transport-play" data-action="speech-play" data-text="' + esc(item.en) + '" title="播放">' + icon('play') + '</button>' +
      '<button type="button" class="transport-btn" data-action="next-question" title="跳过">⏭</button>' +
      ratePickerHTML() + '</div>';
    /* 视觉精修：与默写页一致，删除提示文案；中文默写保留中文词条。 */
    const prompt = isAudio
      ? transportHTML
      : '<div class="dict-prompt">' + esc(item.zh) + '</div>' + transportHTML;
    area.innerHTML = '<div class="card question-card dict-card">' + doodle('bubble', 'width:44px;height:44px;top:10px;right:14px;opacity:.55') +
      '<div class="dict-cue-top">' +
        '<span class="chip ' + (s.cue === 'audio' ? 'primary' : '') + '" data-action="set-cue" data-cue="audio">听音默写</span>' +
        '<span class="chip ' + (s.cue === 'zh' ? 'primary' : '') + '" data-action="set-cue" data-cue="zh">中文默写</span></div>' +
      prompt +
      '<div class="dict-writing" data-action="dict-writing">' +
        '<input id="dict-input" class="dict-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文" value="' + esc(s.input || '') + '"' + (s.submitted && s.submittedCorrect ? ' disabled' : '') + '>' +
        '<div class="dict-lines" id="dict-lines-root">' + writingLinesHTML(s, item) + '</div>' +
      '</div>' +
      (writingFeedbackHTML(s, item, true) || reviewAnswerHTML(s, item)) +
      '</div>';
    renderVirtualKeyboard();
    const live = document.getElementById('dict-input');
    if (live && live.value !== (s.input || '')) live.value = s.input || '';
    focusReviewInput();
  }
  function renderSummary() {
    const s = Session;
    const total = s.correct + s.wrong;
    if (window.PetBridge) {
      if (s.mode === 'review') PetBridge.emit('review.completed', { count: s.items.length, mode: s.mode });
      PetBridge.emit('session.completed', { correct: s.correct, wrong: s.wrong, mode: s.mode });
    }
    document.getElementById('question-area').innerHTML = '<div class="card question-card">' +
      '<div class="score-ring" style="--pct:' + pct(s.correct, total) + '%"><div class="score-ring-inner"><div class="score-ring-value">' + pct(s.correct, total) + '%</div><div class="tiny muted">正确率</div></div></div>' +
      '<h3 class="mt-16">本轮练习完成</h3><p class="muted">共 ' + total + ' 题，答对 ' + s.correct + ' 题，答错 ' + s.wrong + ' 题。错误内容已自动加入错题本。</p>' +
      '<div class="row" style="justify-content:center">' + btn('再练一次', 'practice-again', '', 'btn-primary') + btn('返回课程', 'books', '', 'btn-ghost') + '</div></div>';
  }
  function submitAnswer() {
    if (!Session) return;
    const s = Session;
    const item = s.items[s.index];
    // 与默写一致：纯手写判分，统一用 sameAnswer 的非严格模式
    const userAnswer = String(s.input || '').trim();
    if (!userAnswer) { toast('请先输入答案'); return; }
    const correct = sameAnswer(userAnswer, item.en, item.type === 'sentence', false);
    const key = s.index + ':' + item.id;
    if (!s.scored) s.scored = {};
    const firstTime = !s.scored[key];
    if (firstTime) {
      s.scored[key] = true;
      Store.recordAnswer(item, correct, userAnswer, s.mode === 'review');
      if (correct) s.correct += 1; else s.wrong += 1;
      if (window.PetBridge) {
        PetBridge.emit('answer.submitted', { correct: correct, mode: s.mode, type: item.type, itemId: item.id });
        if (correct) PetBridge.celebrate(); else PetBridge.encourage();
      }
    }
    Sound.result(correct);
    if (correct) Sound.complete();
    // 手写模式：与默写一致的判错态，书写线与反馈整块重绘（保留红框、可改错重交）
    s.submitted = true; s.submittedCorrect = correct; s.retyping = false; s.retrySpoken = false;
    s.locked = correct;
    renderQuestion();
    // 同上：答错整块重绘后延迟回焦，保证可直接退格改错
    if (!correct && typeof setTimeout === 'function') setTimeout(focusReviewInput, 0);
    if (correct) {
      const user = Store.currentUser();
      const hold = Math.max(600, Math.min(5000, Number(user && user.settings && user.settings.answerHold) || 1800));
      if (typeof setTimeout === 'function') setTimeout(function () {
        if (Session === s && s.submitted && s.submittedCorrect) nextQuestion();
      }, hold);
    }
  }
  function nextQuestion() {
    if (!Session) return;
    Session.index += 1;
    Session.selected = -1;
    Session.firstAnswer = undefined;
    Session.input = ''; Session.submitted = false; Session.submittedCorrect = false;
    Session.retyping = false; Session.locked = false; Session.keyboardShift = false; Session.spaceTimes = [];
    Session.spoken = false; Session.hint = false; Session.showAnswer = false;
    renderQuestion();
  }
  function prevQuestion() {
    if (!Session || Session.index <= 0) return false;
    Session.index -= 1;
    Session.selected = -1; Session.firstAnswer = undefined;
    Session.input = ''; Session.submitted = false; Session.submittedCorrect = false;
    Session.retyping = false; Session.locked = false; Session.keyboardShift = false; Session.spaceTimes = [];
    Session.spoken = false; Session.hint = false; Session.showAnswer = false;
    renderQuestion();
    return true;
  }

  /* ---------- 课文学习 ---------- */
  function splitSentences(text) {
    return String(text).match(/[^.!?。！？]+[.!?。！？]*/g) || [text];
  }
  function openText(lessonId, textId, mode) {
    const book = Store.findBookByLesson(lessonId);
    const ref = Store.allLessons().find(function (l) { return l.id === lessonId; });
    let text = null;
    if (ref) text = (ref.texts || []).find(function (t) { return t.id === textId; });
    if (!book || !text) { toast('未找到课文'); return; }
    const keepMode = TextViewState && TextViewState.textId === textId ? TextViewState.mode : 'both';
    TextViewState = { bookId: book.id, unitId: ref._unitId, lessonId: lessonId, textId: textId, mode: mode || keepMode, active: -1, loop: false };
    go('#/text');
  }
  function textView() {
    if (!TextViewState) return emptyView('请先从课程中打开课文');
    const ref = Store.allLessons().find(function (l) { return l.id === TextViewState.lessonId; });
    const text = ref && (ref.texts || []).find(function (t) { return t.id === TextViewState.textId; });
    const lesson = ref;
    if (!text) return emptyView('未找到课文');
    const v = TextViewState;
    const paras = text.paragraphs || [];
    return '<div class="page-head"><div>' + btn('返回课程', 'open-lesson', 'data-book="' + v.bookId + '" data-unit="' + v.unitId + '" data-lesson="' + v.lessonId + '"', 'btn-ghost btn-sm') +
      '<h1 class="mt-12">' + esc(text.title) + '</h1><p class="subtitle">' + esc(lesson ? lesson.title : '') + ' · 点击英文单词可查询释义</p></div></div>' +
      '<div class="card"><div class="card-head"><div class="tabs mb-0">' +
      [['both', '中英对照'], ['en', '仅英文'], ['zh', '仅中文']].map(function (t) {
        return '<button class="tab ' + (v.mode === t[0] ? 'active' : '') + '" data-action="text-mode" data-mode="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="row">' + btn(icon('play') + ' 全文播放', 'text-play-all') + btn('单句播放', 'text-play-one') +
      btn(icon('repeat') + ' 逐句循环' + (v.loop ? '（开）' : ''), 'text-loop', '', v.loop ? 'btn-soft' : 'btn-ghost') +
      btn(icon('stop') + ' 停止', 'speech-stop', '', 'btn-ghost') + '</div>' +
      '<div class="speed-row">' + [0.7, 1, 1.3].map(function (r) {
        const u = Store.currentUser();
        const cur = (u && u.settings && Number(u.settings.rate)) || 1;
        return '<span class="chip ' + (Math.abs(cur - r) < 0.05 ? 'primary' : '') + '" data-action="text-rate" data-rate="' + r + '">' + r + 'x</span>';
      }).join('') + '</div><div id="word-tip" class="small muted mt-8"></div>' +
      '<div class="mt-16">' + paras.map(function (p, i) {
        return '<div class="text-para ' + (v.active === i ? 'active' : '') + '" id="para-' + i + '">' +
          (v.mode !== 'zh' ? '<div class="text-body">' + p.en.split(/\s+/).map(function (w) {
            const clean = w.replace(/[^A-Za-z'-]/g, '');
            return '<span class="word-token" data-action="lookup" data-word="' + esc(clean) + '">' + esc(w) + '</span>';
          }).join(' ') + '</div>' : '') +
          (v.mode !== 'en' ? '<div class="text-zh">' + esc(p.zh || '（暂无中文译文）') + '</div>' : '') +
          '<div class="row mt-8">' + btn('朗读本段', 'text-play-para', 'data-index="' + i + '"', 'btn-sm btn-soft') + '</div></div>';
      }).join('') + '</div></div>';
  }
  function playTextParagraph(i) {
    const ref = Store.allLessons().find(function (l) { return l.id === TextViewState.lessonId; });
    const text = ref && (ref.texts || []).find(function (t) { return t.id === TextViewState.textId; });
    if (!text || !text.paragraphs[i]) return;
    TextViewState.active = i;
    const el = document.getElementById('para-' + i);
    document.querySelectorAll('.text-para').forEach(function (p) { p.classList.remove('active'); });
    if (el) el.classList.add('active');
    Speech.speak(text.paragraphs[i].en, { onend: function () {
      if (TextViewState && TextViewState.loop) setTimeout(function () { playTextParagraph(i); }, 500);
    } });
  }

  /* ---------- 跟读 ---------- */
  function shadowItems(type, lessonId, id) {
    if (id) {
      const item = Store.flattenItems().find(function (i) { return i.id === id; });
      return item ? [item] : [];
    }
    return itemsOfLesson(lessonId, type);
  }
  function speechWords(text) {
    return String(text || '').match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[^\s]/g) || [];
  }
  function shadowTokens(text) {
    return speechWords(text).map(function (w, i) {
      return '<span class="word-token" data-w="' + i + '">' + esc(w) + '</span>';
    }).join(' ');
  }
  function highlightShadowWord(index) {
    document.querySelectorAll('#shadow-text .word-token').forEach(function (el, i) {
      if (i === index) el.classList.add('speaking'); else el.classList.remove('speaking');
    });
  }
  function playShadow(rate) {
    const s = ShadowState;
    if (!s || !s.items[s.index]) return;
    const item = s.items[s.index];
    /* 整句连贯朗读，不逐词蹦读；用语音引擎的词边界事件做逐词高亮 */
    const text = String(item.en || '');
    const words = speechWords(text);
    const offsets = [];
    let from = 0;
    words.forEach(function (w) {
      const at = text.indexOf(w, from);
      offsets.push(at >= 0 ? at : from);
      from = at >= 0 ? at + w.length : from;
    });
    Speech.speak(text, {
      rate: rate || (Store.currentUser() && Store.currentUser().settings.rate) || 1,
      onBoundary: function (e) {
        const at = e && typeof e.charIndex === 'number' ? e.charIndex : -1;
        let idx = -1;
        for (let i = offsets.length - 1; i >= 0; i--) { if (offsets[i] <= at) { idx = i; break; } }
        highlightShadowWord(idx);
      },
      onend: function () { highlightShadowWord(-1); }
    });
  }
  function adjustSpeechRate(delta) {
    const u = Store.currentUser();
    if (!u) return;
    const cur = Number(u.settings.rate) || 1;
    const next = Math.min(1.5, Math.max(0.5, Math.round((cur + delta) * 10) / 10));
    if (next === cur) return;
    Store.updateSettings({ rate: next });
    const label = document.getElementById('shadow-rate'); if (label) label.textContent = next.toFixed(1) + 'x';
    toast('语速已调整为 ' + next.toFixed(1) + 'x');
  }
  function shadowView() {
    if (!ShadowState) return emptyView('请先从课程中选择跟读内容');
    const s = ShadowState;
    const rate = Number((Store.currentUser() && Store.currentUser().settings.rate) || 1);
    return '<div class="page-head"><div>' + btn('返回课程', 'books', '', 'btn-ghost btn-sm') + '<h1 class="mt-12">跟读练习</h1>' +
      '<p class="subtitle">先听标准发音，再录音跟读并回放对比。AI 发音评分将在第二阶段接入。</p></div></div>' +
      '<div class="practice-wrap"><div class="card question-card">' +
      '<div class="prompt-label">第 ' + (s.index + 1) + ' / ' + s.items.length + ' 条</div>' +
      '<div class="prompt-main" id="shadow-text">' + shadowTokens(s.items[s.index].en) + '</div>' +
      '<div class="muted mt-8">' + esc(s.items[s.index].zh) + '</div>' +
      '<div class="row mt-8" style="justify-content:center">' +
      btn('− 慢一点', 'rate-down', '', 'btn-soft btn-sm') +
      '<span class="chip primary" id="shadow-rate">' + rate.toFixed(1) + 'x</span>' +
      btn('快一点 +', 'rate-up', '', 'btn-soft btn-sm') +
      '<span class="small muted">快捷键 [ / ] 调语速</span></div>' +
      '<div class="tool-row">' + btn(icon('play') + ' 播放', 'shadow-play', '', 'btn-primary') +
      btn(icon('repeat') + ' 慢速', 'shadow-slow', '', 'btn-soft') +
      btn(icon('stop') + ' 停止', 'speech-stop', '', 'btn-ghost') + '</div>' +
      '<div class="divider"></div>' +
      '<div class="row" style="justify-content:center">' +
      btn(icon('mic') + ' 开始录音', 'record-start', '', 'btn-danger') +
      btn(icon('stop') + ' 停止录音', 'record-stop', '', 'btn-ghost') +
      '<span id="record-state" class="chip">' + (Recorder.recording ? '<span class="recording-dot"></span> 录音中' : '未录音') + '</span></div>' +
      '<div id="record-player"></div>' +
      '<div class="row mt-16" style="justify-content:center">' + btn('上一条', 'shadow-prev', '', 'btn-ghost') + btn('下一条', 'shadow-next', '', 'btn-primary') + '</div>' +
      '</div></div>';
  }
  function renderRecording() {
    const box = document.getElementById('record-player');
    const state = document.getElementById('record-state');
    if (state) state.innerHTML = Recorder.recording ? '<span class="recording-dot"></span> 录音中' : (Recorder.lastBlob ? '已录音' : '未录音');
    if (box && Recorder.lastBlob && !Recorder.recording) {
      const url = Recorder.url();
      box.innerHTML = '<audio class="audio-player" controls src="' + url + '"></audio>';
    }
  }

  /* ---------- 错题本 ---------- */
  function errorsView() {
    const user = Store.currentUser();
    let list = user.errors.slice().sort(function (a, b) { return b.lastAt.localeCompare(a.lastAt); });
    if (ErrorFilter.type !== 'all') list = list.filter(function (e) { return e.type === ErrorFilter.type; });
    if (ErrorFilter.status === 'pending') list = list.filter(function (e) { return !e.mastered; });
    if (ErrorFilter.status === 'mastered') list = list.filter(function (e) { return e.mastered; });
    return '<div class="page-head"><div><h1>错题本</h1><p class="subtitle">错误自动记录，连续答对 3 次后移出待复习列表，历史永久保留</p></div>' +
      btn('练习当前列表', 'practice-errors', '', 'btn-primary') + '</div>' +
      '<div class="tabs">' + [['all', '全部'], ['word', '单词'], ['phrase', '短语'], ['sentence', '句子']].map(function (t) {
        return '<button class="tab ' + (ErrorFilter.type === t[0] ? 'active' : '') + '" data-action="error-filter-type" data-value="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="row mb-16">' + [['pending', '待复习'], ['mastered', '已掌握'], ['all', '全部状态']].map(function (t) {
        return '<span class="chip ' + (ErrorFilter.status === t[0] ? 'primary' : '') + '" data-action="error-filter-status" data-value="' + t[0] + '" style="cursor:pointer">' + t[1] + '</span>';
      }).join('') + '<span class="spacer"></span><span class="chip">共 ' + list.length + ' 条</span></div>' +
      (list.length ? list.map(function (e) {
        return '<div class="card"><div class="card-head"><div><span class="chip ' + (e.mastered ? 'success' : 'danger') + '">' + (e.mastered ? '已掌握' : '待复习') + '</span> ' +
          '<span class="chip">' + ({ word: '单词', phrase: '短语', sentence: '句子' })[e.type] + '</span></div><span class="small muted">错误 ' + e.count + ' 次 · 最近 ' + e.lastAt + '</span></div>' +
          '<div class="item-en">' + esc(e.en) + '</div><div class="item-zh">' + esc(e.zh) + '</div>' +
          '<div class="small muted mt-8">你的答案：<span class="char-bad">' + esc(e.wrongAnswer || '（未填写）') + '</span>　来源：' + esc(e.sourceLesson || '未记录') + '</div>' +
          '<div class="row mt-12">' + btn('再练一次', 'practice-one', 'data-mode="dictation" data-type="' + e.type + '" data-id="' + e.itemId + '"', 'btn-soft btn-sm') +
          (e.mastered ? '' : btn('标记已掌握', 'error-master', 'data-id="' + e.id + '"', 'btn-ghost btn-sm')) + '</div></div>';
      }).join('') : '<div class="empty">' + icon('check') + '<p>当前筛选条件下没有错题，继续保持！</p></div>');
  }

  /* ---------- 复习 ---------- */
  function reviewView() {
    const due = Store.dueItems();
    const user = Store.currentUser();
    const pendingErrors = user.errors.filter(function (e) { return !e.mastered; }).length;
    const byType = { word: 0, phrase: 0, sentence: 0 };
    due.forEach(function (i) { byType[i.type] += 1; });
    return '<div class="page-head"><div><h1>每日复习</h1><p class="subtitle">按遗忘曲线安排：当天、第 2、4、7、15 天；答错会缩短间隔</p></div></div>' +
      '<div class="grid grid-4">' + statCard('refresh', '今日待复习', due.length + ' 项', 'primary') +
      statCard('clipboard', '历史错题', pendingErrors + ' 条', 'red') +
      statCard('check', '今日已完成', (user.stats[Store.today()] ? user.stats[Store.today()].reviews : 0) + ' 项', 'green') +
      statCard('star', '总正确率', Store.accuracy() + '%', 'orange') + '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3>开始今日复习</h3></div>' +
      '<div class="row mb-16">' + [['word', '单词 ' + byType.word], ['phrase', '短语 ' + byType.phrase], ['sentence', '句子 ' + byType.sentence]].map(function (t) {
        return '<span class="chip ' + (ReviewType === t[0] ? 'primary' : '') + '" data-action="review-type" data-value="' + t[0] + '" style="cursor:pointer">' + t[1] + '</span>';
      }).join('') + '</div>' +
      '<div class="field"><label>提示方式</label><select id="review-method" class="select">' +
      [['audio', '听音默写'], ['zh', '中文默写']].map(function (m) {
        return '<option value="' + m[0] + '" ' + (ReviewMethod === m[0] ? 'selected' : '') + '>' + m[1] + '</option>';
      }).join('') + '</select></div>' +
      btn('开始复习', 'review-start', '', 'btn-primary btn-lg') +
      (due.length ? '' : '<p class="small muted mt-12">今日复习任务已完成。你仍可以自由选择上方类型进行额外练习。</p>') + '</div>';
  }
  let ReviewType = 'word';
  let ReviewMethod = 'audio';

  /* ---------- 单词背诵：按读音分块，音标用同色标注 ---------- */
  let ReciteState = { scope: 'all', index: 0, showZh: true };
  function reciteItems() {
    const words = Store.flattenItems().filter(function (i) { return i.type === 'word' && i.en && i.phonetic; });
    if (ReciteState.scope === 'all') return words;
    if (ReciteState.scope.indexOf('lesson:') === 0) {
      const lessonId = ReciteState.scope.slice(7);
      return words.filter(function (i) { return i.lessonId === lessonId; });
    }
    return words.filter(function (i) { return i.bookId === ReciteState.scope || i.unitId === ReciteState.scope; });
  }
  function reciteScopeOptions() {
    const words = Store.flattenItems().filter(function (i) { return i.type === 'word' && i.phonetic; });
    const opts = [{ id: 'all', label: '全部单词' }];
    Store.books().forEach(function (b) {
      const count = words.filter(function (i) { return i.bookId === b.id; }).length;
      if (count) opts.push({ id: b.id, label: b.title + ' · ' + count });
    });
    /* 从「单词学习」页进来时按本课筛选：把当前课放到第一个，且不被重置为 all。 */
    if (ReciteState.scope.indexOf('lesson:') === 0) {
      const lid = ReciteState.scope.slice(7);
      const lesson = Store.allLessons().find(function (l) { return l.id === lid; });
      const count = words.filter(function (i) { return i.lessonId === lid; }).length;
      if (lesson && count) opts.unshift({ id: ReciteState.scope, label: '本课 · ' + lesson.title + ' · ' + count });
      else ReciteState.scope = 'all';
    } else if (!opts.some(function (o) { return o.id === ReciteState.scope; })) ReciteState.scope = 'all';
    return opts;
  }
  function reciteView() {
    const opts = reciteScopeOptions();
    const list = reciteItems();
    const head = '<div class="page-head"><div><h1>单词背诵</h1>' +
      '<p class="subtitle">按读音把单词拆成彩色音节，音标用同一种颜色对应标注</p></div>' +
      (list.length ? '<span class="chip">第 ' + (ReciteState.index + 1) + ' / ' + list.length + ' 个</span>' : '') + '</div>';
    if (!list.length) {
      return head + '<div class="empty">' + icon('sound') +
        '<p>还没有带音标的单词。导入教材后就能按读音分块背诵了。</p></div>';
    }
    if (ReciteState.index < 0 || ReciteState.index >= list.length) ReciteState.index = 0;
    const item = list[ReciteState.index];
    const parsed = window.Syllables
      ? window.Syllables.splitBySound(item.en, item.phonetic)
      : { syllables: [{ letters: item.en, ipa: item.phonetic, tone: 1 }] };
    const chunks = parsed.syllables || [];
    const wordHTML = chunks.map(function (s) {
      return '<span class="recite-tone syl-part" data-tone="' + s.tone + '">' + esc(s.letters) + '</span>';
    }).join('');
    const ipaChunks = chunks.filter(function (s) { return s.ipa; });
    const ipaWithStress = window.Syllables && Syllables.restoreStress
      ? Syllables.restoreStress(ipaChunks.map(function (s) { return s.ipa; }), item.phonetic)
      : ipaChunks.map(function (s) { return s.ipa; });
    const ipaHTML = ipaChunks.map(function (s, i) {
      const lead = i === 0 ? '/' : '';
      const tail = i === ipaChunks.length - 1 ? '/' : '';
      return '<span class="recite-tone syl-ipa" data-tone="' + s.tone + '">' + lead + esc(ipaWithStress[i] || s.ipa) + tail + '</span>';
    }).join('');
    const legendHTML = chunks.map(function (s, i) {
      return '<span class="recite-legend-item"><i class="recite-tone recite-dot" data-tone="' + s.tone + '"></i>' +
        '<b>' + (i + 1) + '. ' + esc(s.letters) + '</b><span>' + (s.ipa ? '/' + esc(s.ipa) + '/' : '—') + '</span></span>';
    }).join('');
    return head +
      '<div class="recite-scopes">' + opts.map(function (o) {
        return '<span class="chip ' + (ReciteState.scope === o.id ? 'primary' : '') +
          '" data-action="recite-scope" data-value="' + esc(o.id) + '" style="cursor:pointer">' + esc(o.label) + '</span>';
      }).join('') + '</div>' +
      '<div class="card recite-card">' +
        '<div class="recite-word">' + wordHTML + '</div>' +
        (ipaHTML ? '<div class="recite-ipa">' + ipaHTML + '</div>' : '<p class="recite-hint">这个词暂无音标，已整词显示</p>') +
        (ReciteState.showZh ? '<div class="recite-zh">' + esc(item.zh || '') + '</div>' : '') +
        '<div class="recite-legend"><div class="recite-legend-head">音标 → 颜色对照（同色表示同一读音）</div>' +
          '<div class="recite-legend-list">' + legendHTML + '</div></div>' +
        '<div class="recite-controls">' +
          btn('上一个', 'recite-prev', '', 'btn-ghost') +
          btn(ReciteState.showZh ? '隐藏释义' : '显示释义', 'recite-toggle-zh', '', 'btn-soft') +
          btn('听发音', 'recite-speak', 'data-text="' + esc(item.en) + '"', 'btn-soft') +
          btn('记住了', 'recite-known', '', 'btn-primary') +
          btn('下一个', 'recite-next', '', 'btn-ghost') +
        '</div></div>' +
      '<p class="small muted mt-12">配色随主题切换；每个字母块与相同颜色的音标块一一对应。</p>';
  }
  function reciteStep(step) {
    const list = reciteItems();
    if (!list.length) return;
    ReciteState.index = (ReciteState.index + step + list.length) % list.length;
    render();
  }

  /* ---------- 考试 ---------- */
  const KIND_LABELS = {
    'listen-word': '听音写单词', 'zh-en': '中文默写英文', 'listen-phrase': '短语默写',
    'listen-sentence': '句子默写', 'choice': '中英互译（选择）', 'spell': '单词拼写'
  };
  function scopeOptions() {
    if (ExamConfig.scope === 'lesson') {
      return Store.allLessons().map(function (l) {
        return { id: l.id, label: Store.book(l._bookId).title + ' / ' + l._unitTitle + ' / ' + l.title };
      });
    }
    if (ExamConfig.scope === 'unit') return Store.allUnits().map(function (u) {
      return { id: u.id, label: Store.book(u._bookId).title + ' / ' + u.title };
    });
    if (ExamConfig.scope === 'book') return Store.books().map(function (b) { return { id: b.id, label: b.title }; });
    return [{ id: 'errors', label: '全部历史错题' }];
  }
  function examSetupView() {
    const opts = scopeOptions();
    if (!opts.some(function (o) { return o.id === ExamConfig.target; })) ExamConfig.target = opts.length ? opts[0].id : '';
    return '<div class="page-head"><div><h1>模拟考试</h1><p class="subtitle">随机组卷 · 隐藏答案 · 倒计时 · 自动评分与错题回流</p></div></div>' +
      '<div class="grid grid-2"><div class="card"><h3>考试范围</h3>' +
      '<div class="field"><label>范围类型</label><select id="exam-scope" class="select">' +
      [['lesson', '指定课程'], ['unit', '指定单元'], ['book', '整本教材'], ['errors', '错题专项']].map(function (s) {
        return '<option value="' + s[0] + '" ' + (ExamConfig.scope === s[0] ? 'selected' : '') + '>' + s[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>选择内容</label><select id="exam-target" class="select">' + opts.map(function (o) {
        return '<option value="' + o.id + '" ' + (ExamConfig.target === o.id ? 'selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field-row"><div class="field"><label>题目数量</label><input id="exam-count" class="input" type="number" min="1" max="60" value="' + ExamConfig.count + '"></div>' +
      '<div class="field"><label>考试时间（分钟）</label><input id="exam-duration" class="input" type="number" min="1" max="120" value="' + ExamConfig.duration + '"></div></div>' +
      '<div class="field"><label>及格分数</label><input id="exam-pass" class="input" type="number" min="1" max="100" value="' + ExamConfig.pass + '"></div>' +
      '<label class="small"><input type="checkbox" id="exam-retake" ' + (ExamConfig.retake ? 'checked' : '') + '> 允许重做</label>' +
      '</div><div class="card"><h3>题型设置</h3><p class="small muted">系统根据题型与内容类型自动匹配，随机抽取。</p>' +
      Object.keys(KIND_LABELS).map(function (k) {
        return '<label class="small" style="display:block;padding:6px 0"><input type="checkbox" class="exam-kind" value="' + k + '" ' + (ExamConfig.kinds.indexOf(k) >= 0 ? 'checked' : '') + '> ' + KIND_LABELS[k] + '</label>';
      }).join('') +
      '<button class="btn btn-primary btn-lg btn-block mt-16" data-action="exam-start">开始考试</button>' +
      (Store.getDraft() ? btn('继续上次未完成的考试', 'exam-resume', '', 'btn-ghost btn-block mt-8') : '') +
      '</div></div>';
  }
  function examPool() {
    if (ExamConfig.scope === 'lesson') return itemsOfLesson(ExamConfig.target);
    if (ExamConfig.scope === 'unit') return Store.flattenItems().filter(function (i) { return i.unitId === ExamConfig.target; });
    if (ExamConfig.scope === 'book') return Store.flattenItems().filter(function (i) { return i.bookId === ExamConfig.target; });
    const ids = (Store.currentUser().errors || []).filter(function (e) { return !e.mastered; }).map(function (e) { return e.itemId + '|' + e.type; });
    return Store.flattenItems().filter(function (i) { return ids.indexOf(i.id + '|' + i.type) >= 0; });
  }
  function kindForItem(item, kinds) {
    const map = {
      word: ['listen-word', 'zh-en', 'spell', 'choice'],
      phrase: ['zh-en', 'choice'],
      sentence: ['listen-sentence', 'choice']
    };
    const allowed = (map[item.type] || []).filter(function (k) { return kinds.indexOf(k) >= 0; });
    return allowed.length ? allowed[Math.floor(Math.random() * allowed.length)] : null;
  }
  function buildExam(config) {
    const pool = examPool();
    if (!pool.length) { toast('该范围内暂无可用题目'); return null; }
    const kinds = config.kinds.length ? config.kinds : Object.keys(KIND_LABELS);
    const shuffled = pool.slice().sort(function () { return Math.random() - 0.5; });
    const questions = [];
    for (let i = 0; i < config.count; i++) {
      let found = null;
      for (let j = 0; j < shuffled.length; j++) {
        const candidate = shuffled[j];
        const kind = kindForItem(candidate, kinds);
        if (kind && !questions.some(function (q) { return q.itemId === candidate.id; })) { found = { item: candidate, kind: kind }; break; }
      }
      if (!found) {
        const candidate = shuffled[i % shuffled.length];
        const kind = kindForItem(candidate, kinds) || 'choice';
        found = { item: candidate, kind: kind };
      }
      const item = found.item;
      questions.push({
        id: 'q' + i, itemId: item.id, kind: found.kind, type: item.type,
        answer: found.kind === 'choice' ? item.zh : item.en,
        options: found.kind === 'choice' ? choiceOptions(item) : null,
        item: item
      });
    }
    return { config: config, questions: questions, answers: {}, index: 0, deadline: Date.now() + config.duration * 60000, startedAt: Date.now() };
  }
  function examView() {
    if (!ExamSession) {
      const draft = Store.getDraft();
      if (draft && draft.questions) ExamSession = draft;
      else { go('#/exam'); return ''; }
    }
    return '<div class="practice-wrap"><div class="practice-head">' + iconBtn('close', 'exam-exit') +
      '<div class="practice-progress"><h3 class="mb-0">模拟考试</h3><div class="small muted">考试期间不显示答案与提示</div></div>' +
      '<span class="chip danger" id="timer">--:--</span></div>' +
      '<div class="card"><div class="card-head"><h3 id="exam-q-title"></h3><span class="small muted" id="exam-q-count"></span></div>' +
      '<div id="exam-area"></div><div class="divider"></div>' +
      '<div class="row"><span class="small muted">答题卡：</span><div id="exam-nav" class="row" style="gap:5px"></div></div>' +
      '<div class="row row-end mt-16">' + btn('上一题', 'exam-prev', '', 'btn-ghost') + btn('下一题', 'exam-next', '', 'btn-soft') +
      btn('提交试卷', 'exam-submit', '', 'btn-primary') + '</div></div></div>';
  }
  // 选项索引 0 是合法答案，不能用 !!value 判断（0 会被当成未答）。
  function examAnsweredCount(s) {
    return Object.keys(s.answers || {}).filter(function (k) {
      const v = s.answers[k];
      return v !== undefined && v !== null && v !== '';
    }).length;
  }
  function renderExamQuestion() {
    if (!ExamSession) return;
    const s = ExamSession;
    const q = s.questions[s.index];
    if (!q) return;
    const title = document.getElementById('exam-q-title');
    const count = document.getElementById('exam-q-count');
    if (title) title.textContent = '第 ' + (s.index + 1) + ' 题 · ' + KIND_LABELS[q.kind];
    if (count) count.textContent = '已答 ' + examAnsweredCount(s) + ' / ' + s.questions.length;
    const nav = document.getElementById('exam-nav');
    if (nav) nav.innerHTML = s.questions.map(function (x, i) {
      return '<button class="btn btn-sm ' + (i === s.index ? 'btn-primary' : s.answers[x.id] ? 'btn-soft' : 'btn-ghost') + '" data-action="exam-goto" data-index="' + i + '" style="min-width:34px;padding:5px">' + (i + 1) + '</button>';
    }).join('');
    const area = document.getElementById('exam-area');
    const ans = (s.answers[q.id] === undefined || s.answers[q.id] === null) ? '' : s.answers[q.id];
    let body;
    if (q.kind === 'choice') {
      body = '<div class="prompt-label">选择与英文对应的中文意思</div><div class="prompt-main small-text">' + esc(q.item.en) + '</div>' +
        '<div class="grid grid-2 mt-16">' + q.options.map(function (o, i) {
          return '<button class="btn ' + (String(ans) === String(i) ? 'btn-primary' : 'btn-ghost') + '" data-action="exam-choice" data-index="' + i + '">' + esc(o) + '</button>';
        }).join('') + '</div>';
    } else {
      const isAudio = q.kind.indexOf('listen') === 0;
      body = '<div class="prompt-label">' + (isAudio ? '听发音，写出英文' : q.kind === 'zh-en' || q.kind === 'spell' ? '根据中文提示写出英文' : '请默写英文句子') + '</div>' +
        (isAudio ? '<div class="tool-row">' + btn(icon('play') + ' 播放', 'speech-play', 'data-text="' + esc(q.item.en) + '"', 'btn-primary') +
          ratePickerHTML() + '</div>' :
          '<div class="prompt-main small-text">' + esc(q.item.zh) + (q.kind === 'spell' ? '　首字母：' + esc(q.item.en.charAt(0)) : '') + '</div>') +
        '<div class="field mt-16"><input id="exam-answer" class="input answer-input" autocomplete="off" spellcheck="false" placeholder="输入英文答案" value="' + esc(ans) + '"></div>';
    }
    area.innerHTML = body;
  }
  function tickExam() {
    if (!ExamSession) return;
    const left = Math.max(0, Math.floor((ExamSession.deadline - Date.now()) / 1000));
    const el = document.getElementById('timer');
    if (el) {
      el.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
      el.className = 'chip ' + (left < 60 ? 'danger' : 'warning');
    }
    if (left <= 0) { toast('考试时间到，已自动提交'); submitExam(); }
  }
  function submitExam() {
    if (!ExamSession) return;
    const s = ExamSession;
    if (examAnsweredCount(s) < s.questions.length && !window.confirm('还有未作答的题目，确定提交吗？')) return;
    const results = s.questions.map(function (q) {
      const ans = (s.answers[q.id] === undefined || s.answers[q.id] === null) ? '' : s.answers[q.id];
      let ok;
      if (q.kind === 'choice') ok = String(ans) === String(q.options.indexOf(q.answer));
      else ok = sameAnswer(ans, q.answer, q.type === 'sentence', false);
      Store.recordAnswer(q.item, ok, ans, false);
      return { id: q.id, kind: q.kind, type: q.type, prompt: q.item.en, zh: q.item.zh, answer: q.answer, userAnswer: ans, correct: ok };
    });
    const correct = results.filter(function (r) { return r.correct; }).length;
    const byType = {};
    results.forEach(function (r) {
      if (!byType[r.kind]) byType[r.kind] = { total: 0, correct: 0 };
      byType[r.kind].total += 1;
      if (r.correct) byType[r.kind].correct += 1;
    });
    const weak = Object.keys(byType).map(function (k) { return { kind: k, rate: pct(byType[k].correct, byType[k].total) }; }).sort(function (a, b) { return a.rate - b.rate; }).slice(0, 3);
    const report = {
      config: s.config, total: s.questions.length, correct: correct,
      score: pct(correct, s.questions.length), pass: s.config.pass, retake: s.config.retake,
      durationSec: Math.round((Date.now() - s.startedAt) / 1000), results: results,
      byType: byType, weak: weak
    };
    const saved = Store.addExam(report);
    if (window.PetBridge) {
      PetBridge.emit('exam.submitted', { score: report.score, pass: report.score >= report.pass, passLine: report.pass, total: report.total, correct: correct });
      if (report.score >= report.pass) PetBridge.celebrate(); else PetBridge.encourage();
    }
    Store.clearDraft();
    if (ExamTimer) { clearInterval(ExamTimer); ExamTimer = null; }
    ExamSession = null;
    go('#/result?id=' + saved.id);
  }
  function resultView(id) {
    const r = Store.getExam(id);
    if (!r) return emptyView('未找到考试报告');
    return '<div class="page-head"><div>' + btn('返回首页', 'home', '', 'btn-ghost btn-sm') + '<h1 class="mt-12">考试报告</h1><p class="subtitle">' + r.date + ' · 共 ' + r.total + ' 题 · 用时 ' + Math.round(r.durationSec / 60) + ' 分钟</p></div>' +
      btn('再考一次', 'exam') + '</div>' +
      '<div class="grid grid-2"><div class="card center"><div class="score-ring" style="--pct:' + r.score + '%"><div class="score-ring-inner"><div class="score-ring-value">' + r.score + '</div><div class="tiny muted">得分</div></div></div>' +
      '<h3 class="mt-16 ' + (r.score >= r.pass ? 'chip success' : 'chip danger') + '" style="display:inline-block">' + (r.score >= r.pass ? '恭喜通过' : '继续努力') + '</h3>' +
      '<p class="muted mt-8">答对 ' + r.correct + ' 题 / 答错 ' + (r.total - r.correct) + ' 题 · 及格线 ' + r.pass + ' 分</p></div>' +
      '<div class="card"><h3>各题型得分</h3>' + Object.keys(r.byType).map(function (k) {
        const b = r.byType[k];
        return '<div class="mb-16"><div class="row"><span class="small">' + KIND_LABELS[k] + '</span><span class="spacer"></span><span class="small muted">' + b.correct + '/' + b.total + '</span></div>' +
          '<div class="progress mt-8"><div class="progress-bar" style="width:' + pct(b.correct, b.total) + '%"></div></div></div>';
      }).join('') +
      '<h3 class="mt-16">薄弱知识点</h3><div class="row">' + (r.weak.length ? r.weak.map(function (w) { return '<span class="chip warning">' + KIND_LABELS[w.kind] + ' ' + w.rate + '%</span>'; }).join('') : '<span class="small muted">暂无</span>') + '</div></div></div>' +
      '<div class="card mt-16"><div class="card-head"><h3>答题明细（错题已自动加入错题本）</h3></div><div class="exam-question-list">' +
      r.results.map(function (x, i) {
        return '<div class="exam-q ' + (x.correct ? 'correct' : 'wrong') + '"><div class="row"><b>' + (i + 1) + '. ' + esc(x.prompt) + '</b><span class="spacer"></span><span class="chip ' + (x.correct ? 'success' : 'danger') + '">' + (x.correct ? '正确' : '错误') + '</span></div>' +
          '<div class="small muted mt-8">' + KIND_LABELS[x.kind] + ' · 你的答案：' + esc(x.userAnswer || '（未作答）') + (x.correct ? '' : ' · 正确答案：<b>' + esc(x.answer) + '</b>') + '</div></div>';
      }).join('') + '</div></div>';
  }

  /* ---------- 学习统计 ---------- */
  function statsView() {
    const t = Store.totals();
    const days = Store.recentDays(StatsPeriod === 'month' ? 30 : 7);
    const maxMin = Math.max.apply(null, days.map(function (d) { return d.minutes; }).concat([1]));
    const user = Store.currentUser();
    const lessons = Store.allLessons();
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">学习统计</h1><span class="sticker sky">成长记录</span></div><p class="subtitle mt-8">记录每一次练习与考试，看到自己的进步</p></div>' +
      '<div class="tabs mb-0">' + [['week', '近 7 天'], ['month', '近 30 天']].map(function (p) {
        return '<button class="tab ' + (StatsPeriod === p[0] ? 'active' : '') + '" data-action="stats-period" data-value="' + p[0] + '">' + p[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="grid grid-4">' + statCard('clock', '总学习时长', t.minutes + ' 分钟', 'primary') +
      statCard('pen', '练习次数', t.practice + ' 次', 'green') +
      statCard('check', '总正确率', Store.accuracy() + '%', 'orange') +
      statCard('shield', '参加考试', t.exams + ' 次', 'red') + '</div>' +
      '<div class="grid grid-2 mt-16"><div class="card"><div class="card-head"><h3>学习时长趋势</h3><span class="small muted">分钟</span></div>' +
      '<div class="bars">' + days.map(function (d) {
        return '<div class="bar-col"><div class="bar" style="height:' + Math.max(3, d.minutes / maxMin * 110) + 'px" title="' + d.date + ' ' + d.minutes + ' 分钟"></div>' +
          (StatsPeriod === 'week' ? '<span class="bar-label">' + d.label + '</span>' : '') + '</div>';
      }).join('') + '</div></div>' +
      '<div class="card"><h3>阶段汇总</h3><p class="small muted">' + (StatsPeriod === 'week' ? '近 7 天' : '近 30 天') + '累计</p>' +
      '<div class="row"><span class="chip primary">练习 ' + days.reduce(function (a, b) { return a + b.practice; }, 0) + ' 次</span>' +
      '<span class="chip success">复习任务 ' + days.reduce(function (a, b) { return a + (b.accuracy ? 1 : 0); }, 0) + ' 天</span>' +
      '<span class="chip warning">学习 ' + days.filter(function (d) { return d.minutes > 0; }).length + ' 天</span></div>' +
      '<div class="divider"></div><h3>每日学习记录</h3><div class="small muted" style="max-height:150px;overflow:auto">' +
      days.slice().reverse().slice(0, 10).map(function (d) { return '<div>' + d.date + '　' + d.minutes + ' 分钟　练习 ' + d.practice + ' 次</div>'; }).join('') + '</div></div></div>' +
      '<div class="card mt-16"><div class="card-head"><h3>课程学习情况</h3></div>' + lessons.map(function (l) {
        const m = Store.lessonProgress(l.id);
        return '<div class="mb-16"><div class="row"><span class="small">' + esc(l.title) + '</span><span class="spacer"></span><span class="small muted">已学 ' + m.learned + '/' + m.total + '（' + m.learnedPct + '%）· 掌握 ' + m.mastered + '/' + m.total + '</span></div>' +
          '<div class="progress mt-8"><div class="progress-bar" style="width:' + m.learnedPct + '%"></div></div></div>';
      }).join('') + '</div>' +
      '<div class="card mt-16"><div class="card-head"><h3>考试历史</h3></div>' + (user.exams.length ? user.exams.map(function (e) {
        return '<div class="list-item"><div class="list-main"><div class="item-en">' + e.date + '　' + e.score + ' 分</div><div class="item-zh">' + e.correct + '/' + e.total + ' 题正确 · 及格线 ' + e.pass + '</div></div>' +
          btn('查看报告', 'view-result', 'data-id="' + e.id + '"', 'btn-sm btn-soft') + '</div>';
      }).join('') : '<div class="empty small">还没有考试记录</div>') + '</div>';
  }

  /* ---------- 设置 ---------- */
  function settingsView() {
    const s = Store.currentUser().settings;
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">个人设置</h1><span class="sticker mint">调一调更顺手</span></div>' +
      '<p class="subtitle mt-8">朗读语音、键盘音效与学习数据</p></div>' +
      btn(icon('back') + ' 返回', 'settings-back', '', 'btn-ghost btn-sm') + '</div>' +
      '<div class="grid grid-2"><div class="card"><h3>英语朗读</h3>' +
      '<div class="field"><label>口音</label><select class="select" data-setting="accent"><option value="US" ' + (s.accent === 'US' ? 'selected' : '') + '>美式英语</option><option value="UK" ' + (s.accent === 'UK' ? 'selected' : '') + '>英式英语</option></select></div>' +
      '<div class="field"><label>声音</label><select class="select" data-setting="gender"><option value="female" ' + (s.gender === 'female' ? 'selected' : '') + '>女声</option><option value="male" ' + (s.gender === 'male' ? 'selected' : '') + '>男声</option></select></div>' +
      '<div class="field"><label>语速 <span id="rate-label">' + s.rate + 'x</span></label><input type="range" min="0.5" max="1.5" step="0.1" value="' + s.rate + '" data-setting="rate" style="width:100%"></div>' +
      '<div class="field"><label>答对后停留 <span id="hold-label">' + (Number(s.answerHold || 1800) / 1000).toFixed(1) + 's</span></label><input type="range" min="600" max="5000" step="200" value="' + (Number(s.answerHold) || 1800) + '" data-setting="answerHold" style="width:100%"><div class="small muted">答对后正确答案展示的时间，可自行调节</div></div>' +
      btn(icon('play') + ' 试听', 'speech-play', 'data-text="Welcome to English learning. Let us study together."', 'btn-soft') + '</div>' +
      '<div class="card"><h3>默写倒计时</h3>' +
      '<label class="small"><input type="checkbox" data-setting="dictTimerEnabled" ' + (s.dictTimer && s.dictTimer.enabled ? 'checked' : '') + '> 启用默写倒计时</label>' +
      '<div class="field mt-8"><label>超时时长（秒）<span id="dict-timer-label">' + ((s.dictTimer && s.dictTimer.seconds) || 30) + 's</span></label>' +
      '<input type="range" min="5" max="120" step="5" value="' + ((s.dictTimer && s.dictTimer.seconds) || 30) + '" data-setting="dictTimerSeconds" style="width:100%">' +
      '<div class="small muted">倒计时归零后，本题按未作答计错并进入下一题</div></div>' +
      '<div class="field"><label>适用默写方式</label><div class="row wrap gap-8">' +
      [['word', '单词'], ['phrase', '短语'], ['sentence', '句子']].map(function (t) {
        const on = !!(s.dictTimer && Array.isArray(s.dictTimer.types) && s.dictTimer.types.indexOf(t[0]) >= 0);
        return '<label class="small"><input type="checkbox" data-setting="dictTimerTypes" value="' + t[0] + '" ' + (on ? 'checked' : '') + '> ' + t[1] + '</label>';
      }).join('') + '</div><div class="small muted">仅对勾选的默写方式启用倒计时</div></div></div>' +
      '<div class="card"><h3>键盘打字音效</h3>' +
      '<label class="small"><input type="checkbox" data-setting="typingSound" ' + (s.typingSound ? 'checked' : '') + '> 输入时播放按键音</label>' +
      '<label class="small mt-8"><input type="checkbox" data-setting="resultSound" ' + (s.resultSound !== false ? 'checked' : '') + '> 答题正确/错误时播放提示音</label>' +
      '<div class="field mt-16"><label>音色选择</label><select class="select" data-setting="soundType">' +
      '<optgroup label="经典键盘">' + SOUND_TYPES.filter(function (t) { return t.group === 'keys'; }).map(soundOption).join('') + '</optgroup>' +
      '<optgroup label="趣味音效">' + SOUND_TYPES.filter(function (t) { return t.group === 'fun'; }).map(soundOption).join('') + '</optgroup>' +
      '</select></div>' +
      '<div class="field"><label>音量 <span id="volume-label">' + Math.round(s.volume * 100) + '%</span></label><input type="range" min="0" max="1" step="0.05" value="' + s.volume + '" data-setting="volume" style="width:100%"></div>' +
      '<div class="row wrap gap-8">' + btn('试听按键音', 'test-sound', '', 'btn-soft') + btn('试听通过音', 'test-pass', '', 'btn-soft') + btn('试听告警音', 'test-fail', '', 'btn-soft') + '</div></div></div>' +
      '<div class="card mt-16"><h3>学习数据</h3>' +
      '<p class="small muted">学习记录、错题和考试报告保存在当前浏览器。登录服务端账号后会自动上传到服务端数据库，也可手动上传。</p>' +
      (window.ApiClient && ApiClient.config().token
        ? '<div class="small" style="color:#2e7d32">已连接服务端数据库</div>'
        : '<div class="small muted">当前未连接服务端，数据仅存本地</div>') +
      '<div class="row wrap gap-8 mt-8">' +
      btn('上传到服务端数据库', 'api-sync', '', 'btn-soft') +
      btn(icon('repeat') + ' 全部迁移', 'api-migrate', '', 'btn-soft') +
      btn('清除学习进度与记录', 'reset-progress', '', 'btn-danger') + '</div></div>' +
      emailBindCard() +
      '<div class="card mt-16"><h3>版本信息</h3>' +
      '<div class="small">当前版本：v' + APP_VERSION + '</div>' +
      '<div class="small mt-8">联系方式：见侧栏「联系方式」入口</div>' +
      '<p class="small muted mt-8">反馈问题或建议时，欢迎附上版本信息。</p></div>' +
      '<div class="row row-end mt-16">' + btn(icon('check') + ' 保存设置', 'save-settings', '', 'btn-primary btn-lg') + '</div>';
  }

  /* ---------- 站内消息：作者收件箱 ---------- */
  function playMessageSound() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const now = ctx.currentTime;
      [0, 0.16].forEach(function (offset, i) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i ? 880 : 660, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.13);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.14);
      });
    } catch (e) {}
  }
  function messagesView(data) {
    const inbox = data || inboxData;
    const items = inbox.items || [];
    const head = '<div class="page-head"><div><div class="row"><h1 class="mb-0">消息</h1>' +
      '<span class="sticker coral">' + (inbox.unread || 0) + ' 条未读</span></div>' +
      '<p class="subtitle mt-8">教材访问申请会显示在这里；作为作者，你可以直接同意授权。</p></div></div>';
    if (!items.length) return head + '<div class="card"><p class="muted">暂无消息</p></div>' + myRequestsHTML();
    const list = items.map(function (m) {
      const unread = !m.is_read;
      const status = m.status === 'approved' ? '已授权' : (m.status === 'rejected' ? '已驳回' : '待处理');
      return '<div class="card msg-item' + (unread ? ' unread' : '') + '">' +
        '<div class="msg-top"><b>' + esc(m.sender_name || '') + '</b>' +
          '<span class="badge">' + status + '</span>' + (unread ? '<span class="msg-new">新</span>' : '') + '</div>' +
        '<div class="msg-line">申请导入：<b>' + esc(m.book_title || '') + '</b></div>' +
        '<div class="msg-reason">' + esc(m.reason || '（未填写理由）') + '</div>' +
        '<div class="msg-meta">' + esc(String(m.created_at || '').slice(0, 16).replace('T', ' ')) + '</div>' +
        '<div class="row row-end mt-8">' +
          (unread ? btn('标为已读', 'msg-read', 'data-id="' + esc(m.id) + '"', 'btn-soft btn-sm') : '') +
          (m.status === 'pending' ? btn('同意授权', 'msg-authorize', 'data-id="' + esc(m.id) + '"', 'btn-primary btn-sm') : '') +
        '</div></div>';
    }).join('');
    return head + '<div class="msg-list">' + list + '</div>' +
      '<div class="row row-end mt-16">' + btn('全部标为已读', 'msg-read-all', '', 'btn-soft') + '</div>' +
      myRequestsHTML();
  }
  /* 申请者视角：显示自己发出的访问申请及处理结果，与作者收件箱同页分区呈现。 */
  function myRequestsHTML() {
    const items = (myRequestsData && myRequestsData.items) || [];
    const section = '<div class="card-head mt-24"><h3>我的申请</h3>' +
      '<span class="chip">' + items.length + ' 条</span></div>';
    if (!items.length) return section + '<div class="card"><p class="muted small">你还没有向作者申请过教材。在「教材库」找到私有教材可发起申请。</p></div>';
    const rows = items.map(function (r) {
      const approved = r.status === 'approved';
      const rejected = r.status === 'rejected';
      const status = approved ? '已同意' : (rejected ? '已驳回' : '待处理');
      const cls = approved ? 'success' : (rejected ? 'danger' : 'warning');
      return '<div class="list-item"><div class="list-main">' +
        '<div class="item-en">' + esc(r.book_title || '教材') + ' <span class="chip ' + cls + '">' + status + '</span></div>' +
        '<div class="item-zh">申请对象：' + esc(r.author_name || '作者') + '　·　' + esc(String(r.created_at || '').slice(0, 16).replace('T', ' ')) + '</div>' +
        (r.reason ? '<div class="tiny muted mt-8">理由：' + esc(r.reason) + '</div>' : '') +
        (approved ? '<div class="tiny mt-8">作者已同意，你可以到「教材库」导入学习。</div>' : '') +
        '</div></div>';
    }).join('');
    return section + '<div class="msg-list">' + rows + '</div>';
  }
  /* 消息数据指纹：仅当列表项/状态/未读数真正变化时才重绘，避免 render↔pollInbox 无限循环。 */
  function inboxFingerprint(data) {
    const items = (data && data.items) || [];
    return (data && data.unread) + '|' + items.map(function (m) {
      return [m.id, m.is_read ? 1 : 0, m.status || ''].join(':');
    }).join(',');
  }
  /* 申请状态指纹：只在状态真正变化时提示，避免每轮轮询重复弹 toast。 */
  function myReqStateFingerprint(list) {
    return (list || []).map(function (r) { return r.id + ':' + (r.status || 'pending'); }).join(',');
  }
  async function pollInbox(notify) {
    if (!window.ApiClient || !ApiClient.config().enabled || !ApiClient.config().token) return;
    try {
      const prevFingerprint = inboxFingerprint(inboxData);
      const prevMyReq = myReqStateFingerprint((myRequestsData && myRequestsData.items) || []);
      /* 作者收件箱与申请者状态并行拉取，互不阻塞。 */
      const settled = await Promise.all([
        ApiClient.getInbox().catch(function () { return null; }),
        (ApiClient.getMyRequests ? ApiClient.getMyRequests().catch(function () { return null; }) : Promise.resolve(null))
      ]);
      const data = settled[0];
      const myData = settled[1];
      let unread = inboxUnread;
      if (data) {
        unread = (data && data.unread) || 0;
        if (notify && msgSoundEnabled && unread > inboxUnread) playMessageSound();
        inboxData = data || { items: [], unread: 0 };
        inboxUnread = unread;
      }
      let myChanged = false;
      if (myData && Array.isArray(myData.items)) {
        const nextMyReq = myReqStateFingerprint(myData.items);
        const firstLoad = !prevMyReq && !myReqFingerprint;
        myChanged = firstLoad || nextMyReq !== prevMyReq;
        myRequestsData = myData;
        myReqFingerprint = nextMyReq;
        if (myChanged && notify) {
          /* 只提示本次由待处理变成已同意的申请，避免把历史状态当新消息。 */
          const previous = prevMyReq ? prevMyReq.split(',') : [];
          const justDone = myData.items.find(function (r) {
            if (r.status !== 'approved') return false;
            const was = previous.find(function (x) { return x.indexOf(r.id + ':') === 0; });
            return !!was && was.indexOf(':pending') >= 0;
          });
          if (justDone) toast('你申请导入的《' + (justDone.book_title || '教材') + '》已获作者同意');
        }
      }
      const nextFingerprint = inboxFingerprint(inboxData);
      if ((route().parts[0] || 'home') === 'messages') {
        if (nextFingerprint !== prevFingerprint || myChanged) render();
      } else {
        /* 状态栏与我的页两处红点都常驻，统一同步数字与 hidden 显隐。 */
        document.querySelectorAll('[data-msg-badge]').forEach(function (badge) {
          badge.textContent = String(unread);
          badge.classList.toggle('hidden', unread <= 0);
        });
      }
    } catch (e) {}
  }
  function startMessagePolling() {
    if (msgPollTimer) clearInterval(msgPollTimer);
    pollInbox(false);
    msgPollTimer = setInterval(function () { pollInbox(true); }, 15000);
  }

  /* ---------- 教材云端同步状态（右上角） ----------
   * 登录会话 hydrate + restoreSession 拉取教材期间显示「同步中」，
   * 完成显示「已同步」短暂后淡出，失败显示「同步失败」并可点击重试。
   * 独立于 #app 渲染，避免被 render() 重建覆盖。 */
  let syncBannerEl = null;
  let syncHideTimer = null;
  let syncState = 'idle';   // idle | syncing | synced | error
  function syncBannerRoot() {
    if (syncBannerEl && syncBannerEl.parentNode) return syncBannerEl;
    syncBannerEl = document.getElementById('sync-banner');
    if (!syncBannerEl) {
      syncBannerEl = document.createElement('div');
      syncBannerEl.id = 'sync-banner';
      syncBannerEl.setAttribute('role', 'status');
      syncBannerEl.setAttribute('aria-live', 'polite');
      (document.body || document.documentElement).appendChild(syncBannerEl);
    }
    return syncBannerEl;
  }
  function setSyncBanner(state, text) {
    const el = syncBannerRoot();
    if (syncHideTimer) { clearTimeout(syncHideTimer); syncHideTimer = null; }
    syncState = state;
    el.className = 'sync-banner' + (state === 'idle' ? '' : ' show') +
      (state === 'synced' ? ' sync-ok' : state === 'error' ? ' sync-error' : '');
    if (state === 'idle') { el.innerHTML = ''; return; }
    let inner = '';
    if (state === 'syncing') inner = '<span class="btn-spinner" aria-hidden="true"></span>';
    else if (state === 'synced') inner = '<span class="sync-banner-mark" aria-hidden="true">✓</span>';
    else if (state === 'error') inner = '<span class="sync-banner-mark" aria-hidden="true">!</span>';
    inner += '<span class="sync-banner-text">' + esc(text || '') + '</span>';
    if (state === 'error') inner += '<button type="button" class="sync-banner-retry" data-action="sync-retry">重试</button>';
    el.innerHTML = inner;
    if (state === 'synced') {
      syncHideTimer = setTimeout(function () { setSyncBanner('idle'); }, 2200);
    }
  }
  /* 云端教材同步：启动刷新与「重试」共用同一入口，保证幂等。 */
  /* 后台同步（登录提速后 afterAuth 在后台跑）通过钩子驱动同一条状态条。 */
  if (window.ApiClient && typeof ApiClient.setSyncProgressHook === 'function') {
    ApiClient.setSyncProgressHook(function (state) {
      if (state === 'syncing') setSyncBanner('syncing', '正在同步我的教材…');
      else if (state === 'synced') setSyncBanner('synced', '教材已同步');
      else if (state === 'error') setSyncBanner('error', '同步失败，请检查网络');
    });
  }
  function syncCloudBooks() {
    if (!Store.currentUser() || !window.ApiClient || typeof fetch !== 'function' || !ApiClient.config().token) return;
    setSyncBanner('syncing', '正在同步我的教材…');
    ApiClient.hydrate().catch(function () { return null; })
      .then(function () { return ApiClient.restoreSession ? ApiClient.restoreSession() : null; })
      .then(function () { setSyncBanner('synced', '教材已同步'); render(); })
      .catch(function () { setSyncBanner('error', '同步失败，请检查网络'); });
  }

  /* 桌面侧栏头像进入的个人主页：上半个人面板 + 分区列表（发布列表在「我的发布」页）。 */
  function meView() {
    const user = Store.currentUser() || {};
    const points = (window.PetBridge && PetBridge.snapshot()) ? PetBridge.snapshot().points : 0;
    const row = function (icoName, label, extra, action, href) {
      const tag = href ? 'a href="' + href + '"' : 'button data-action="' + (action || 'soon') + '"';
      return '<' + tag + ' class="me-row">' + icon(icoName) + '<span>' + label + '</span>' + (extra || '') + '</' + (href ? 'a' : 'button') + '>';
    };
    const chevron = '<span class="me-chev">›</span>';
    const soon = function (label) { return '<span class="me-soon">' + label + ' · 占位</span>'; };
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">我的主页</h1><span class="sticker grape">个人中心</span></div>' +
      '<p class="subtitle mt-8">个人设置、反馈入口都在这里；发布的教材请到「我的发布」</p></div></div>' +
      '<div class="card me-card">' +
        '<div class="me-hero"><span class="avatar me-avatar">' + esc((user.name || '?').slice(0, 1).toUpperCase()) + '</span>' +
          '<div><h3 class="mb-0">' + esc(user.name || '') + '</h3><span class="badge">学习者</span></div>' +
          '<span class="me-points">' + points + ' 积分</span></div>' +
        '<div class="me-section">我的内容</div>' +
        row('chart', '统计', chevron, '', '#/stats') +
        row('pen', '创作自己的教材', chevron, '', '#/upload') +
        '<div class="me-section">账户与偏好</div>' +
        row('user', '我的账户', chevron, '', '#/settings') +
        row('clock', '消息', '<span class="msg-badge' + (inboxUnread > 0 ? '' : ' hidden') + '" data-msg-badge>' + inboxUnread + '</span>', '', '#/messages') +
        row('book', '语言', soon('简体中文')) +
        row('sun', '主题', '<span class="me-soon" data-theme-label>' + Theme.label() + '</span>', 'open-themes') +
        row('star', '隐藏宠物', soon('开关')) +
        row('settings', '设置', chevron, '', '#/settings') +
        '<div class="me-section">帮助与反馈</div>' +
        row('book', '使用教程', chevron, '', '#/tutorial') +
        row('book', '用户协议', chevron, 'show-agreement') +
        row('help', '举报问题', chevron, '', '#/contact') +
        '<button class="me-logout" data-action="logout">退出登录</button>' +
      '</div>';
  }

  function contactView() {
    const c = UCData.report || { email: '416449541@qq.com', qq: '416449541' };
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">联系方式</h1><span class="sticker sun">QQ:416449541</span></div>' +
      '<p class="subtitle mt-8">建议、反馈、版权举报都可以联系</p></div></div>' +
      '<div class="card"><h3>联系我们</h3>' +
      '<p>QQ：<b>416449541</b></p>' +
      '<p class="small muted">举报邮箱：' + esc(c.email || '416449541@qq.com') + '</p>' +
      '<p class="small muted mt-8">提建议、问题反馈、版权举报都可以用以上方式联系。</p>' +
      '<div class="row mt-16"><a class="btn btn-primary" href="#/contact">举报问题</a>' +
      '<a class="btn btn-ghost" href="#/home">返回首页</a></div></div>';
  }

  function tutorialView() {
    const step = function (n, title, body) {
      return '<div class="card guide-step">' +
        '<div class="row"><span class="guide-num">' + n + '</span><h3 class="mb-0">' + title + '</h3></div>' +
        '<p class="small muted">' + body + '</p></div>';
    };
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">使用教程</h1><span class="sticker grape">三步上手</span></div>' +
      '<p class="subtitle mt-8">从空白模板到自己的教材，照着做即可。所有教材内容都由你自己准备，平台不预置任何教材。</p></div>' +
      '<a class="btn btn-ghost" href="#/upload">去上传教材</a></div>' +
      step('1', '下载 JSON 模板', '在上传页点「下载 JSON 模板」，会得到一份按七年级上册教材结构生成的空白模板：7 个单元、单元名和课程名已就位，内容数组是空的。') +
      step('2', '填写教材内容', '按模板里的字段把单词、短语、句子、课文填进对应课程的 words / phrases / sentences / texts。用不到的课程可以删掉，id 留空也能导入（工具会自动补全）。') +
      '<div class="card guide-ai"><div class="row"><span class="stat-icon">' + icon('star') + '</span><h3 class="mb-0">偷懒小技巧 · 让 AI 帮你填</h3></div>' +
      '<p>把模板和教材一起丢给 AI，它会帮你完成填写；生成的文件最后用两个 AI 校验一遍，确认内容无误再导入。</p>' +
      '<p class="small muted">AI 生成的内容请务必自行核对，教材版权与内容准确性由上传者负责。</p></div>' +
      step('3', '导入并上传', '填好后回到上传页选择这个 JSON 文件，填写教材名称、选公开或私有（公开教材所有人可导入；私有教材全员可见但仅作者可导入），勾选用户协议后提交。审核通过就能在「教材库」或「我的发布」看到，导入「我的教材」后开始学习。') +
      '<div class="row mt-16"><a class="btn btn-primary" href="#/upload">开始制作教材</a>' +
      '<a class="btn btn-ghost" href="#/home">返回首页</a></div>';
  }

  function emailBindCard() {
    const me = Store.currentUser();
    const email = me && me.email ? me.email : '';
    const logged = !!(window.ApiClient && ApiClient.config().token);
    return '<div class="card mt-16"><h3>绑定邮箱 · 找回密码</h3>' +
      (email
        ? '<div class="small" style="color:#2e7d32">已绑定：' + esc(email) + '</div><p class="small muted">忘记密码时可用该邮箱接收验证码。</p>'
        : '<div class="small" style="color:#d32f2f;font-weight:700">邮箱未注册</div>' +
          '<p class="small muted">绑定邮箱后可用「忘记密码」自助重置。' + (logged ? '' : '需先用服务端账号登录。') + '</p>' +
          '<div class="row"><input id="bind-email" class="input" type="email" placeholder="你的邮箱">' +
          '<button class="btn btn-soft" data-action="bind-send">发送验证码</button></div>' +
          '<div class="row mt-8"><input id="bind-code" class="input" inputmode="numeric" maxlength="6" placeholder="6 位验证码">' +
          '<button class="btn btn-primary" data-action="bind-confirm">确认绑定</button></div>') +
      '</div>';
  }

  /* ---------- 教材管理 ---------- */
  function locateItem(type, id) {
    for (const u of Store.allUnits()) for (const l of u.lessons || []) {
      const key = type === 'word' ? 'words' : type === 'phrase' ? 'phrases' : type === 'sentence' ? 'sentences' : 'texts';
      const list = l[key] || [];
      const index = list.findIndex(function (x) { return x.id === id; });
      if (index >= 0) return { unit: u, lesson: l, list: list, index: index, item: list[index], key: key };
    }
    return null;
  }
  function manageView() {
    let book = Store.book(ManageState.bookId) || Store.books()[0];
    /* 空教材保护：新账号/换账号后未导入教材时不崩溃，给出去教材库的引导。 */
    if (!book) return '<div class="page-head"><div>' + btn('返回我的教材', 'mybooks', '', 'btn-ghost btn-sm') + '<h1 class="mt-12">教材内容查看</h1></div></div>' +
      '<div class="card empty">我的教材暂无内容，请先到「教材库」导入一本教材后再查看。</div>';
    ManageState.bookId = book.id;
    const unit = (book.units || []).find(function (u) { return u.id === ManageState.unitId; }) || (book.units || [])[0];
    if (unit) ManageState.unitId = unit.id;
    const lesson = unit && (unit.lessons || []).find(function (l) { return l.id === ManageState.lessonId; });
    if (lesson) ManageState.lessonId = lesson.id;
    return '<div class="page-head"><div>' + btn('返回我的教材', 'mybooks', '', 'btn-ghost btn-sm') + '<h1 class="mt-12">教材内容查看</h1><p class="subtitle">查看教材的单元与内容，在这里快速了解课程安排</p></div>' +
      '</div>' +
      '<div class="card mb-16"><div class="row"><span class="small muted">当前教材：</span>' + Store.books().map(function (b) {
        return '<span class="chip ' + (b.id === ManageState.bookId ? 'primary' : '') + '" data-action="select-book" data-book="' + b.id + '" style="cursor:pointer">' + esc(b.title) + '</span>';
      }).join('') + '</div></div>' +
      '<div class="grid grid-2"><div class="card"><div class="card-head"><h3>单元与课程</h3></div>' +
      (book.units || []).map(function (u) {
        return '<div class="mb-16"><div class="row"><b>' + esc(u.title) + '</b><span class="spacer"></span>' +
          '<span class="small muted">' + (u.lessons || []).length + ' 课</span></div>' +
          (u.lessons || []).map(function (l) {
            return '<div class="list-item ' + (ManageState.lessonId === l.id ? 'chip primary' : '') + '"><span class="list-main" data-action="select-lesson" data-unit="' + u.id + '" data-lesson="' + l.id + '" style="cursor:pointer">' + esc(l.title) + '</span></div>';
          }).join('') + '</div>';
      }).join('') + '</div>' +
      '<div class="card"><div class="card-head"><h3>' + (lesson ? esc(lesson.title) : '请选择课程') + '</h3></div>' +
      (lesson ? '<div class="tabs">' + [['words', '单词'], ['phrases', '短语'], ['sentences', '句子'], ['texts', '课文']].map(function (t) {
        return '<button class="tab ' + (ManageState.tab === t[0] ? 'active' : '') + '" data-action="manage-tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' + manageItemList(lesson) : '<div class="empty small">请在左侧选择课程查看内容</div>') + '</div></div>';
  }
  function manageItemList(lesson) {
    const tab = ManageState.tab;
    const list = lesson[tab] || [];
    return list.map(function (item) {
      const title = tab === 'texts' ? item.title : item.en;
      const sub = tab === 'texts' ? (item.paragraphs || []).length + ' 段' : item.zh;
      return '<div class="list-item"><span class="list-main"><b>' + esc(title) + '</b><div class="item-zh">' + esc(sub) + '</div></span></div>';
    }).join('') || '<div class="empty small">本课暂无' + ({ words: '单词', phrases: '短语', sentences: '句子', texts: '课文' })[tab] + '内容</div>';
  }
  function openModal(title, body, onSave) {
    closeModal();
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.id = 'modal-root';
    back.innerHTML = '<div class="modal"><div class="card-head"><h3>' + esc(title) + '</h3>' + iconBtn('close', 'modal-close') + '</div>' +
      '<div id="modal-body">' + body + '</div><div class="row row-end mt-16">' +
      btn('取消', 'modal-close', '', 'btn-ghost') + btn('保存', 'modal-save', '', 'btn-primary') + '</div></div>';
    document.body.appendChild(back);
    back.querySelector('[data-action="modal-save"]').addEventListener('click', function () {
      const result = onSave(back);
      if (result && typeof result.then === 'function') {
        result.then(function (value) { if (value !== false) { closeModal(); render(); } })
          .catch(function (err) { toast(err.message || '操作失败'); });
      } else if (result !== false) { closeModal(); render(); }
    });
  }
  function closeModal() { const m = document.getElementById('modal-root'); if (m) m.remove(); }
  function itemFormFields(type, item) {
    item = item || {};
    if (type === 'text') {
      return '<div class="field"><label>课文标题</label><input id="f-title" class="input" value="' + esc(item.title || '') + '"></div>' +
        '<div class="field"><label>段落（每行一段，格式：英文|中文）</label><textarea id="f-paras" class="textarea" rows="6">' +
        esc((item.paragraphs || []).map(function (p) { return p.en + '|' + p.zh; }).join('\n')) + '</textarea></div>';
    }
    return '<div class="field"><label>英文' + (type === 'sentence' ? '句子' : type === 'phrase' ? '短语' : '单词') + '</label><input id="f-en" class="input" value="' + esc(item.en || '') + '"></div>' +
      '<div class="field"><label>中文释义 / 翻译</label><input id="f-zh" class="input" value="' + esc(item.zh || '') + '"></div>' +
      (type === 'word' ? '<div class="field"><label>音标（可选）</label><input id="f-phonetic" class="input" value="' + esc(item.phonetic || '') + '"></div>' : '') +
      (type === 'sentence' ? '<div class="field"><label>重点单词（用逗号分隔）</label><input id="f-keywords" class="input" value="' + esc((item.keywords || []).join(', ')) + '"></div>' : '') +
      '<div class="field"><label>例句（可选）</label><input id="f-example" class="input" value="' + esc(item.example || '') + '"></div>';
  }
  function readItemForm(root, type, base) {
    const item = base || { id: Store.uid('it') };
    if (type === 'text') {
      item.title = root.querySelector('#f-title').value.trim();
      item.paragraphs = root.querySelector('#f-paras').value.split('\n').map(function (line) {
        const parts = line.split('|');
        return { en: (parts[0] || '').trim(), zh: (parts[1] || '').trim() };
      }).filter(function (p) { return p.en; });
    } else {
      item.en = root.querySelector('#f-en').value.trim();
      item.zh = root.querySelector('#f-zh').value.trim();
      const ph = root.querySelector('#f-phonetic'); if (ph) item.phonetic = ph.value.trim();
      const ex = root.querySelector('#f-example'); if (ex) item.example = ex.value.trim();
      const kw = root.querySelector('#f-keywords'); if (kw) item.keywords = kw.value.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
    }
    if (!item.en && !item.title) { toast('请填写必填内容'); return null; }
    return item;
  }
  function findLessonByItem(type, id) { return locateItem(type, id); }

  /* ---------- 用户内容：上传 / 分享 / 主页 ---------- */
  function downloadText(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }
  function downloadTemplate(format) {
    if (!window.Importer) { toast('模板组件未加载'); return; }
    if (format === 'json') downloadText('WordPal教材模板.json', Importer.jsonTemplate(), 'application/json;charset=utf-8');
    else downloadText('WordPal教材模板.csv', Importer.csvTemplate(), 'text/csv;charset=utf-8');
  }
  function parseUploadFile(file) {
    if (!file || !window.Importer) return Promise.reject(new Error('解析器未加载'));
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        try { resolve(Importer.parse(file.name, reader.result)); }
        catch (err) { reject(new Error('解析失败：' + (err.message || '格式错误'))); }
      };
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.readAsText(file, 'utf-8');
    });
  }
  async function uploadSubmit() {
    const titleEl = document.getElementById('upload-title');
    const fileEl = document.getElementById('upload-file');
    const agreeEl = document.getElementById('upload-agree');
    const visEl = document.querySelector('input[name="upload-visibility"]:checked');
    const visibility = visEl && visEl.value === 'private' ? 'private' : 'public';
    if (!agreeEl || !agreeEl.checked) { toast('请先阅读并勾选同意用户协议'); return; }
    if (!fileEl || !fileEl.files || !fileEl.files[0]) { toast('请先选择教材文件'); return; }
    if (!window.UserContent) { toast('用户内容模块未加载'); return; }
    let parsed;
    try { parsed = await parseUploadFile(fileEl.files[0]); }
    catch (err) { toast(err.message); return; }
    const book = (parsed.books || [])[0];
    if (!book) { toast('文件中没有可导入的教材'); return; }
    const title = (titleEl && titleEl.value.trim()) || book.title || fileEl.files[0].name;
    const payload = Object.assign({}, book, { title: title });
    try {
      await UserContent.submitBook(title, payload, undefined, visibility);
      toast(visibility === 'public'
        ? '已提交审核，通过后所有学员可在教材库看到'
        : '已提交审核，通过后仅自己可见');
      UCPreview = null; UCData.mine = null; go('#/mycontent');
    } catch (err) { toast('提交失败：' + (err.message || '网络错误')); }
  }
  async function sharedImport(bookId) {
    if (!window.UserContent || !window.Store) { toast('模块未加载'); return; }
    try {
      const result = await UserContent.importFlow(bookId);
      const book = UserContent.reidPayload(result.payload, result.book_id);
      Store.addBook(book);
      toast('已导入「' + result.title + '」，可在「我的教材」中使用');
      go('#/mybooks');
    } catch (err) { toast('导入失败：' + (err.message || '网络错误')); }
  }
  async function toggleMineVisibility(bookId, next) {
    if (!window.UserContent) { toast('用户内容模块未加载'); return; }
    try {
      await UserContent.patchBook(bookId, { visibility: next });
      toast(next === 'public' ? '已设为公开' : '已设为私有');
      UCData.mine = null; render();
    } catch (err) { toast('修改失败：' + (err.message || '网络错误')); }
  }

  /* ---------- 事件分发 ---------- */
  function handleAction(action, el) {
    const d = el.dataset;
    switch (action) {
      case 'require-auth': {
        if (!Store.currentUser()) PendingHash = location.hash || '#/home';
        AuthMode = 'register';
        AuthGateOpen = true;
        render();
        break;
      }
      case 'guest-book': go('#/book/' + d.book); break;
      case 'guest-import': importGuestBook(d.book); break;
      case 'toggle-auth': AuthMode = AuthMode === 'login' ? 'register' : 'login'; render(); break;
      case 'forgot-auth': AuthMode = 'forgot'; render(); break;
      case 'forgot-back': AuthMode = 'login'; render(); break;
      case 'forgot-send': forgotSend(); break;
      case 'bind-send': bindEmailSend(); break;
      case 'bind-confirm': bindEmailConfirm(); break;
      case 'pet-kind': {
        PetDraft.kind = d.kind;
        /* 只切换高亮，不整页重绘：否则已填的用户名/密码/宠物名会全部丢失 */
        document.querySelectorAll('[data-action="pet-kind"]').forEach(function (chip) {
          chip.classList.toggle('primary', chip.dataset.kind === d.kind);
        });
        break;
      }
      case 'pet-open': if (window.PetBridge) PetBridge.openTips(); break;
      case 'toggle-sidebar': {
        /* 只切 root class + 写偏好，不重绘整页、不改路由，正在输入的内容不丢。 */
        const collapsed = Sidebar.toggle();
        if (el && el.setAttribute) {
          el.title = collapsed ? '展开导航' : '收起导航';
          el.innerHTML = icon(collapsed ? 'next' : 'back');
        }
        break;
      }
      case 'toggle-mobile-nav': {
        /* 移动/平板：开合完整导航抽屉，只切 class 不重绘整页。 */
        const root = document.documentElement;
        const nav = document.getElementById('mobile-nav');
        if (!root || !root.classList || typeof root.classList.toggle !== 'function') break;
        const open = root.classList.toggle('mobile-nav-open');
        if (nav && nav.setAttribute) nav.setAttribute('aria-hidden', open ? 'false' : 'true');
        break;
      }
      case 'close-mobile-nav': closeMobileNav(); break;
      case 'open-themes': {
        /* 注册表驱动的主题选择面板：列出名称、说明、色板，本期全部免费。 */
        const current = Theme.current();
        const body = Theme.list().map(function (t) {
          const sw = t.swatches.map(function (c) {
            return '<i style="background:' + c + '"></i>';
          }).join('');
          const on = t.id === current;
          return '<div class="theme-pick' + (on ? ' on' : '') + '" data-select-theme="' + t.id +
            '" data-action="select-theme" data-theme="' + t.id + '" style="cursor:pointer">' +
            '<span class="theme-pick-dot"><span class="theme-sw">' + sw + '</span></span>' +
            '<span class="theme-pick-meta"><b>' + esc(t.label) + (on ? ' · 当前' : '') + '</b>' +
            '<small>' + esc(t.desc) + '</small></span>' +
            '<span class="theme-pick-price">' + (t.price === 0 ? '免费' : t.price + ' 积分') + '</span></div>';
        }).join('');
        openModal('选择主题', '<p class="small muted">仅改变外观，不影响功能与学习数据。</p>' + body,
          function () { return true; });
        break;
      }
      case 'select-theme': {
        /* 只换外观：写偏好 + 换 data-theme + 更新标签，不重绘整页、不改 hash，输入内容不丢。 */
        const id = d.theme;
        if (!Theme.canUse(id)) { window.toast('该主题尚未解锁'); break; }
        Theme.set(id);
        closeModal();
        const label = document.getElementById('theme-label');
        if (label) label.textContent = Theme.label();
        try {
          document.querySelectorAll('[data-theme-label]').forEach(function (n) { n.textContent = Theme.label(); });
        } catch (e) {}
        window.toast('已切换到' + Theme.label() + '主题');
        break;
      }
      case 'show-agreement':
        // 跳转到协议全文页（含全部条款与有效链接），而非简短弹窗
        go('#/agreement');
        break;
      case 'home': go('#/home'); break;
      case 'books': Session = null; go('#/books'); break;
      case 'mybooks': Session = null; go('#/mybooks'); break;
      case 'import-book': {
        // 访客走公开 tree 导入，不依赖登录令牌。
        if (!Store.currentUser()) { importGuestBook(d.book); break; }
        // 目录里可访问的教材可能尚未拉取到本地，先自动拉取内容再导入。
        const doImport = function () {
          if (Store.importBook(d.book)) { toast('已导入到我的教材'); render(); }
          else toast('导入失败，可能已导入');
        };
        if (Store.libraryBooks().some(function (b) { return b.id === d.book; })) { doImport(); break; }
        if (window.ApiClient && ApiClient.config().token && typeof fetch === 'function') {
          toast('正在获取教材内容…');
          ApiClient.pullTextbooks().then(doImport).catch(function (err) { toast((err && err.message) || '获取内容失败'); });
        } else doImport();
        break;
      }
      case 'stats': go('#/stats'); break;
      /* 访客导入公开教材后直达课程：先确保教材已在本地，再进入课程。 */
      case 'guest-learn': {
        const target = '#/lesson/' + d.book + '/' + d.unit + '/' + d.lesson;
        if (Store.isImported(d.book)) { go(target); break; }
        const row = guestPublicBook(d.book);
        if (!row) { toast('该教材需要注册后学习'); break; }
        toast('正在获取教材内容…');
        ApiClient.guestBookTree(d.book).then(function (tree) {
          const books = ApiClient.booksFromTrees ? ApiClient.booksFromTrees([tree]) : [];
          const existing = Store.libraryBooks().filter(function (b) { return b.id !== d.book; });
          Store.replaceLibrary(existing.concat(books));
          Store.importBook(d.book);
          go(target);
        }).catch(function (err) { toast((err && err.message) || '获取内容失败'); });
        break;
      }
      /* 单词背诵：按读音分块，音标同色对照 */
      case 'recite-lesson':
        ReciteState.scope = 'lesson:' + (d.lesson || ''); ReciteState.index = 0; go('#/recite'); break;
      case 'recite-scope': ReciteState.scope = d.value || 'all'; ReciteState.index = 0; render(); break;
      case 'recite-prev': reciteStep(-1); break;
      case 'recite-next': reciteStep(1); break;
      case 'recite-toggle-zh': ReciteState.showZh = !ReciteState.showZh; render(); break;
      case 'recite-speak': Speech.speak(d.text || ''); break;
      case 'recite-known': {
        const item = reciteItems()[ReciteState.index];
        if (item) Store.recordAnswer(item, true, '', false);
        toast('已记下，继续下一个');
        reciteStep(1);
        break;
      }
      case 'exam': go('#/exam'); break;
      case 'settings': go('#/settings'); break;
      case 'logout': Store.logout(); AuthMode = 'login'; go('#/home'); render(); break;
      case 'manage': go('#/manage'); break;
      case 'open-book': go('#/book/' + d.book); break;
      case 'remove-book': {
        const bookId = d.book;
        const book = Store.book(bookId);
        if (!book) break;
        openModal('删除已导入教材',
          '<p class="small">确定从「我的教材」移除《' + esc(book.title) + '》吗？</p>' +
          '<p class="small muted">仅移除这本教材，学习进度与错题会保留；以后可在教材库重新导入继续学习。</p>',
          function () {
            if (Store.removeBook(bookId)) { toast('已从我的教材移除《' + book.title + '》'); return true; }
            toast('删除失败'); return false;
          });
        break;
      }
      case 'open-lesson': go('#/lesson/' + d.book + '/' + (d.unit || '') + '/' + d.lesson); break;
      case 'lesson-tab': go('#/lesson/' + d.book + '/' + d.unit + '/' + d.lesson + '?tab=' + d.tab); break;
      case 'speech-play': Speech.speak(d.text, { rate: dictRate }); break;
      case 'speech-stop': Speech.stop(); highlightShadowWord(-1); break;
      case 'dict-rate-toggle': {
        rateFanOpen = !rateFanOpen;
        const fan = document.getElementById('rate-fan');
        if (fan) fan.classList.toggle('open', rateFanOpen);
        break;
      }
      case 'dict-rate-pick': {
        const picked = Number(d.rate);
        if (RATE_OPTIONS.indexOf(picked) >= 0) {
          dictRate = picked;
          try { localStorage.setItem(RATE_KEY, String(dictRate)); } catch (e) {}
          rateFanOpen = false;
          const openFan = document.getElementById('rate-fan');
          if (openFan) openFan.classList.remove('open');
          renderRatePicker();
          // 选中后立即用新速率重播当前题的发音（若有）
          const cueText = d.text || (dictCurrent() && dictCurrent().en) || '';
          if (cueText) Speech.speak(cueText, { rate: dictRate });
        }
        break;
      }
      case 'rate-down': adjustSpeechRate(-0.1); break;
      case 'rate-up': adjustSpeechRate(0.1); break;
      case 'dictation-lesson': {
        const t = d.type || 'all';
        const types = (t === 'all') ? null : [t];
        startLessonDictation(d.lesson, d.book, d.unit, types);
        break;
      }
      case 'dictation-exit': dictationExit(); break;
      case 'dictation-cue': setWritingCue(d.cue); break;
      case 'vk-key': flashVirtualKey(d.key); vkType(d.key); break;
      case 'vk-space': flashVirtualKey(' '); vkType(' '); break;
      case 'vk-backspace': flashVirtualKey('Backspace'); vkBackspace(); break;
      case 'vk-enter': flashVirtualKey('Enter'); writingEnter(); break;
      case 'vk-shift': {
        markVkPress('vk-shift', '');
        const aw = activeWriting();
        if (aw) { aw.ws.keyboardShift = !aw.ws.keyboardShift; renderVirtualKeyboard(); (aw.ws === Dictation ? focusDictationInput() : focusReviewInput()); }
        break;
      }
      case 'vk-skin': Store.updateSettings({ keyboardSkin: d.skin }); renderVirtualKeyboard(); break;
      case 'dictation-play': playDictationCue(dictRate); break;
      case 'dictation-hide-answer': dictShowAnswer(); break;
      case 'dictation-writing': focusDictationInput(); break;
      case 'dictation-submit': dictSubmit(); break;
      case 'dictation-clear': dictClearInput(); break;
      case 'writing-clear': writingClear(); break;
      case 'writing-hide-answer': writingShowAnswer(); break;
      case 'dictation-next': dictNext(); break;
      case 'dictation-prev': dictPrev(); break;
      case 'dictation-skip': dictSkip(); break;
      case 'dictation-retry': {
        const old = Dictation;
        const lid = old && old.lessonId;
        if (lid) startLessonDictation(lid, old.bookId, old.unitId, old.types); break;
      }
      case 'dictation-back': dictationExit(); break;
      case 'practice-lesson': startSession(d.mode, d.type, itemsOfLesson(d.lesson, d.type)); break;
      case 'practice-one': {
        const item = Store.flattenItems().find(function (i) { return i.id === d.id; });
        if (item) startSession(d.mode, item.type, [item]);
        break;
      }
      case 'practice-errors': {
        const items = Store.currentUser().errors.filter(function (e) { return !e.mastered && (ErrorFilter.type === 'all' || e.type === ErrorFilter.type); }).map(function (e) {
          return Store.flattenItems().find(function (i) { return i.id === e.itemId; });
        }).filter(Boolean);
        startSession('dictation', ErrorFilter.type === 'all' ? 'word' : ErrorFilter.type, items);
        break;
      }
      case 'practice-again': {
        const s = Session;
        if (s) startSession(s.mode, s.type, s.items, { cue: s.cue, method: s.method });
        break;
      }
      case 'practice-exit': {
        const back = Session && Session.fromHash ? Session.fromHash : '#/review';
        Session = null;
        go(back);
        break;
      }
      case 'set-cue': setWritingCue(d.cue); break;
      case 'choice': Session.selected = Number(d.index); document.querySelectorAll('.choice-btn').forEach(function (b) { b.classList.remove('btn-primary'); }); el.classList.add('btn-primary'); break;
      case 'submit-answer': submitAnswer(); break;
      case 'writing-prev': prevQuestion(); break;
      case 'retry-answer': {
        const input = document.getElementById('answer-input');
        if (input) { input.value = ''; input.focus(); }
        const fb = document.getElementById('feedback'); if (fb) fb.innerHTML = '';
        const submit = document.querySelector('[data-action="submit-answer"]'); if (submit) submit.disabled = false;
        Sound.delete();
        break;
      }
      case 'next-question': nextQuestion(); break;
      case 'home-review': {
        const due = Store.dueItems();
        startSession('review', 'word', due.length ? due : Store.flattenItems().filter(function (i) { return i.type === 'word'; }).slice(0, 10), { cue: 'audio' });
        break;
      }
      case 'home-errors': go('#/errors'); break;
      case 'review-type': ReviewType = d.value; render(); break;
      case 'review-start': {
        const method = document.getElementById('review-method') ? document.getElementById('review-method').value : 'audio';
        ReviewMethod = method;
        let items = Store.dueItems().filter(function (i) { return i.type === ReviewType; });
        if (!items.length) items = Store.flattenItems().filter(function (i) { return i.type === ReviewType; }).slice(0, 10);
        startSession('review', ReviewType, items, { method: method });
        break;
      }
      case 'error-filter-type': ErrorFilter.type = d.value; render(); break;
      case 'error-filter-status': ErrorFilter.status = d.value; render(); break;
      case 'error-master': Store.markErrorMastered(d.id); if (window.PetBridge) PetBridge.emit('error.mastered', { itemId: d.id }); toast('已标记为掌握'); render(); break;
      case 'open-text': openText(d.lesson, d.text); break;
      case 'text-mode': TextViewState.mode = d.mode; render(); break;
      case 'text-rate': Store.updateSettings({ rate: Number(d.rate) }); render(); break;
      case 'text-play-all': {
        const ref = Store.allLessons().find(function (l) { return l.id === TextViewState.lessonId; });
        const text = ref && (ref.texts || []).find(function (t) { return t.id === TextViewState.textId; });
        if (!text) break;
        let i = 0;
        const paragraphs = text.paragraphs || [];
        function playNext() {
          if (i >= paragraphs.length) { TextViewState.active = -1; return; }
          TextViewState.active = i;
          document.querySelectorAll('.text-para').forEach(function (p) { p.classList.remove('active'); });
          const node = document.getElementById('para-' + i); if (node) node.classList.add('active');
          Speech.speak(paragraphs[i].en, { onend: function () { i += 1; setTimeout(playNext, 350); } });
        }
        playNext();
        break;
      }
      case 'text-play-one': {
        const text = TextViewState;
        if (text) playTextParagraph(Math.max(0, text.active));
        break;
      }
      case 'text-play-para': playTextParagraph(Number(d.index)); break;
      case 'text-loop': TextViewState.loop = !TextViewState.loop; render(); toast(TextViewState.loop ? '已开启逐句循环' : '已关闭逐句循环'); break;
      case 'lookup': {
        const found = Store.lookup(d.word);
        const tip = document.getElementById('word-tip');
        if (tip) tip.innerHTML = found ? '<b>' + esc(found.en) + '</b> ' + esc(found.phonetic) + '：' + esc(found.zh) : '「' + esc(d.word) + '」未在示例词典中找到';
        document.querySelectorAll('.word-token').forEach(function (w) { w.classList.remove('looked'); });
        el.classList.add('looked');
        break;
      }
      case 'shadow-text': {
        const ref = Store.allLessons().find(function (l) { return l.id === d.lesson; });
        const paras = [];
        (ref && ref.texts || []).forEach(function (t) {
          (t.paragraphs || []).forEach(function (p) {
            if (p && p.en) paras.push({ id: t.id + '_' + paras.length, type: 'text', en: p.en, zh: p.zh || '', title: t.title });
          });
        });
        if (!paras.length) { toast('本课暂无课文可跟读'); break; }
        ShadowState = { items: paras, index: 0, textMode: true };
        go('#/shadow');
        break;
      }
      case 'shadow': ShadowState = { items: itemsOfLesson(d.lesson, d.type), index: 0 }; if (!ShadowState.items.length) { toast('暂无跟读内容'); break; } go('#/shadow'); break;
      case 'shadow-one': {
        const item = Store.flattenItems().find(function (i) { return i.id === d.id; });
        ShadowState = { items: item ? [item] : [], index: 0 };
        go('#/shadow');
        break;
      }
      case 'shadow-play': playShadow(); break;
      case 'shadow-slow': playShadow(0.65); break;
      case 'shadow-prev': ShadowState.index = Math.max(0, ShadowState.index - 1); render(); break;
      case 'shadow-next': ShadowState.index = Math.min(ShadowState.items.length - 1, ShadowState.index + 1); render(); break;
      case 'record-start': {
        Recorder.start().then(function () { renderRecording(); }).catch(function (err) { toast('无法录音：' + err.message); });
        break;
      }
      case 'record-stop': Recorder.stop().then(function () { renderRecording(); }); break;
      case 'exam-start': {
        const kinds = Array.prototype.slice.call(document.querySelectorAll('.exam-kind:checked')).map(function (c) { return c.value; });
        ExamConfig = {
          scope: document.getElementById('exam-scope').value,
          target: document.getElementById('exam-target').value,
          count: Math.max(1, Math.min(60, Number(document.getElementById('exam-count').value) || 10)),
          duration: Math.max(1, Number(document.getElementById('exam-duration').value) || 15),
          pass: Math.max(1, Math.min(100, Number(document.getElementById('exam-pass').value) || 60)),
          retake: document.getElementById('exam-retake').checked, kinds: kinds
        };
        const built = buildExam(ExamConfig);
        if (!built) break;
        ExamSession = built;
        Store.setDraft(ExamSession);
        go('#/exam?run=1');
        break;
      }
      case 'exam-resume': { const draft = Store.getDraft(); if (draft) { ExamSession = draft; go('#/exam?run=1'); } break; }
      case 'exam-exit': Store.setDraft(ExamSession); ExamSession = null; if (ExamTimer) { clearInterval(ExamTimer); ExamTimer = null; } go('#/exam'); break;
      case 'exam-prev': ExamSession.index = Math.max(0, ExamSession.index - 1); renderExamQuestion(); break;
      case 'exam-next': ExamSession.index = Math.min(ExamSession.questions.length - 1, ExamSession.index + 1); renderExamQuestion(); break;
      case 'exam-goto': ExamSession.index = Number(d.index); renderExamQuestion(); break;
      case 'exam-choice': ExamSession.answers[ExamSession.questions[ExamSession.index].id] = Number(d.index); Store.setDraft(ExamSession); renderExamQuestion(); break;
      case 'exam-submit': submitExam(); break;
      case 'view-result': go('#/result?id=' + d.id); break;
      case 'stats-period': StatsPeriod = d.value; render(); break;
      case 'test-sound': Sound.key(); setTimeout(function () { Sound.delete(); }, 180); setTimeout(function () { Sound.result(true); }, 360); break;
      case 'test-pass': Sound.result(true); toast('这是通过音'); break;
      case 'test-fail': Sound.result(false); toast('这是告警音'); break;
      case 'save-settings': {
        const cur = Store.currentUser();
        const root = app.querySelector('.page');
        if (root) {
          /* 默写倒计时是嵌套对象：先单独归集，避免被通用循环写成顶层键。 */
          const timerCfg = Object.assign({ enabled: false, seconds: 30, types: [] }, cur.settings.dictTimer || {});
          root.querySelectorAll('[data-setting^="dictTimer"]').forEach(function (el) {
            const key = el.dataset.setting;
            if (key === 'dictTimerEnabled') timerCfg.enabled = el.checked;
            else if (key === 'dictTimerSeconds') timerCfg.seconds = Number(el.value) || 30;
            else if (key === 'dictTimerTypes') {
              if (el.checked && timerCfg.types.indexOf(el.value) < 0) timerCfg.types.push(el.value);
              if (!el.checked) timerCfg.types = timerCfg.types.filter(function (v) { return v !== el.value; });
            }
          });
          cur.settings.dictTimer = timerCfg;
          root.querySelectorAll('[data-setting]').forEach(function (el) {
            const key = el.dataset.setting;
            if (key.indexOf('dictTimer') === 0) return; // 已归集到 dictTimer
            let value = el.type === 'checkbox' ? el.checked : el.value;
            if (key === 'rate' || key === 'volume') value = Number(value);
            cur.settings[key] = value;
          });
        }
        Store.updateSettings(cur.settings);
        toast('设置已保存');
        go(LastNonSettingsHash === '#/settings' ? '#/home' : (LastNonSettingsHash || '#/home'));
        break;
      }
      case 'settings-back': go(LastNonSettingsHash === '#/settings' ? '#/home' : (LastNonSettingsHash || '#/home')); break;
      case 'reset-progress': if (window.confirm('确定清除所有学习进度、错题和考试记录吗？此操作不可恢复。')) { Store.resetProgress(); toast('已清除'); render(); } break;
      case 'api-connect': {
        const input = document.getElementById('api-base');
        const base = input && input.value.trim();
        if (!window.ApiClient) { toast('服务端客户端未加载'); break; }
        ApiClient.connect(base).then(function () { return ApiClient.hydrate(); })
          .then(function () { toast('已连接服务端'); render(); })
          .catch(function (err) { toast('连接失败：' + err.message); });
        break;
      }
      case 'api-migrate':
        if (!window.ApiClient) { toast('服务端客户端未加载'); break; }
        ApiClient.migrateLocal().then(function (r) {
          toast('已上传：进度 ' + r.progressImported + ' · 错题 ' + r.errorsImported + ' · 考试 ' + r.examsImported);
          render();
        }).catch(function (err) { toast('上传失败：' + err.message); });
        break;
      case 'sync-retry': syncCloudBooks(); break;
      case 'api-sync':
        if (!window.ApiClient) { toast('服务端客户端未加载'); break; }
        if (!ApiClient.config().token) { toast('请先用服务端账号登录后再上传'); break; }
        ApiClient.pushLocal().then(function () { toast('已上传到服务端数据库'); })
          .catch(function (err) { toast('上传失败：' + err.message); });
        break;
      case 'api-off':
        if (!window.ApiClient) { toast('服务端客户端未加载'); break; }
        ApiClient.disconnect().then(function () { toast('已关闭服务端同步'); render(); });
        break;
      case 'kbd-toggle': {
        keyboardVisible = !keyboardVisible;
        try { localStorage.setItem(KBD_KEY, keyboardVisible ? '1' : '0'); } catch (e) {}
        renderVirtualKeyboard();
        /* 同步默写框内键盘小图标：收起时显示、展开时移除。 */
        const fab = document.querySelector('.kbd-fab');
        if (fab && fab.classList) fab.classList.toggle('hidden', keyboardVisible);
        const toggleEl = document.querySelector('.kbd-toggle');
        if (toggleEl) toggleEl.textContent = keyboardVisible ? '收起键盘 ⌨' : '显示键盘 ⌨';
        break;
      }
      case 'vk-skin-toggle': {
        skinPanelOpen = !skinPanelOpen;
        const panel = document.getElementById('vk-skin-panel');
        if (panel && panel.classList) panel.classList.toggle('open', skinPanelOpen);
        break;
      }
      case 'msg-read': {
        const id = el && el.dataset ? el.dataset.id : '';
        if (!id) break;
        if (!window.ApiClient) { toast('服务端客户端不可用'); break; }
        ApiClient.markMessageRead(id).then(function () {
          const item = (inboxData.items || []).find(function (m) { return m.id === id; });
          if (item) item.is_read = true;
          inboxUnread = Math.max(0, inboxUnread - 1);
          render();
        }).catch(function (err) { toast((err && err.message) || '操作失败'); });
        break;
      }
      case 'msg-read-all': {
        if (!window.ApiClient) { toast('服务端客户端不可用'); break; }
        ApiClient.markAllMessagesRead().then(function () {
          (inboxData.items || []).forEach(function (m) { m.is_read = true; });
          inboxUnread = 0;
          render();
          toast('已全部标为已读');
        }).catch(function (err) { toast((err && err.message) || '操作失败'); });
        break;
      }
      case 'msg-authorize': {
        const id = el && el.dataset ? el.dataset.id : '';
        if (!id) break;
        if (!window.ApiClient) { toast('服务端客户端不可用'); break; }
        ApiClient.authorizeMessage(id).then(function () {
          const item = (inboxData.items || []).find(function (m) { return m.id === id; });
          if (item) { item.status = 'approved'; item.is_read = true; }
          inboxUnread = Math.max(0, inboxUnread - 1);
          render();
          toast('已授权，申请人现在可以导入该教材');
        }).catch(function (err) { toast((err && err.message) || '操作失败'); });
        break;
      }
      case 'request-access': {
        const bookId = d.book;
        if (!bookId) break;
        openModal('申请访问教材',
          '<p class="small muted">提交后会向教材作者发送一条消息，作者登录后可查看并决定是否授权你导入学习。</p>' +
          '<div class="field"><label>申请理由（可选）</label><input id="access-reason" class="input" placeholder="例如：课程学习需要"></div>',
          function (root) {
            const reason = (root.querySelector('#access-reason').value || '').trim();
            if (!window.ApiClient) { toast('服务端客户端不可用'); return false; }
            return ApiClient.requestAccess(bookId, reason).then(function () {
              toast('申请已发送给作者，作者登录后可查看');
              return true;
            }).catch(function (err) { toast((err && err.message) || '申请失败'); return false; });
          });
        break;
      }
      case 'modal-close': closeModal(); break;
      case 'select-lesson': ManageState.unitId = d.unit; ManageState.lessonId = d.lesson; render(); break;
      case 'manage-tab': ManageState.tab = d.tab; render(); break;
      case 'select-book': ManageState.bookId = d.book; ManageState.unitId = null; ManageState.lessonId = null; render(); break;
      case 'add-unit': openModal('新增单元', '<div class="field"><label>单元名称</label><input id="f-name" class="input" placeholder="例如 Unit 4  My Day"></div>', function (root) {
        const name = root.querySelector('#f-name').value.trim(); if (!name) return false;
        Store.book(ManageState.bookId).units.push({ id: Store.uid('unit'), title: name, lessons: [] }); Store.save();
      }); break;
      case 'edit-unit': {
        const unit = (Store.book(ManageState.bookId).units || []).find(function (u) { return u.id === d.id; });
        openModal('编辑单元', '<div class="field"><label>单元名称</label><input id="f-name" class="input" value="' + esc(unit.title) + '"></div>', function (root) {
          unit.title = root.querySelector('#f-name').value.trim() || unit.title; Store.save();
        }); break;
      }
      case 'delete-unit': if (window.confirm('删除该单元及其全部课程？')) { const b = Store.book(ManageState.bookId); b.units = (b.units || []).filter(function (u) { return u.id !== d.id; }); Store.save(); render(); } break;
      case 'add-lesson': openModal('新增课程', '<div class="field"><label>课程名称</label><input id="f-name" class="input" placeholder="例如 Lesson 7  My Day"></div>', function (root) {
        const name = root.querySelector('#f-name').value.trim(); if (!name) return false;
        const unit = (Store.book(ManageState.bookId).units || []).find(function (u) { return u.id === d.unit; });
        const lesson = { id: Store.uid('lesson'), title: name, words: [], phrases: [], sentences: [], texts: [] };
        unit.lessons.push(lesson); ManageState.unitId = unit.id; ManageState.lessonId = lesson.id; Store.save();
      }); break;
      case 'edit-lesson': {
        const loc = findLesson(d.id);
        openModal('编辑课程', '<div class="field"><label>课程名称</label><input id="f-name" class="input" value="' + esc(loc.lesson.title) + '"></div>', function (root) {
          loc.lesson.title = root.querySelector('#f-name').value.trim() || loc.lesson.title; Store.save();
        }); break;
      }
      case 'delete-lesson': if (window.confirm('删除该课程及其全部内容？')) {
        (Store.book(ManageState.bookId).units || []).forEach(function (u) { u.lessons = (u.lessons || []).filter(function (l) { return l.id !== d.id; }); });
        Store.save(); render(); break;
      }
      case 'add-item': {
        const type = ManageState.tab === 'words' ? 'word' : ManageState.tab === 'phrases' ? 'phrase' : ManageState.tab === 'sentences' ? 'sentence' : 'text';
        openModal('新增' + ({ word: '单词', phrase: '短语', sentence: '句子', text: '课文' })[type], itemFormFields(type), function (root) {
          const item = readItemForm(root, type); if (!item) return false;
          const loc = findLesson(d.lesson); const key = ManageState.tab;
          if (!loc.lesson[key]) loc.lesson[key] = [];
          loc.lesson[key].push(item); Store.save();
        }); break;
      }
      case 'edit-item': {
        const loc = locateItem(d.type, d.id);
        openModal('编辑内容', itemFormFields(d.type, loc.item), function (root) {
          const item = readItemForm(root, d.type, loc.item); if (!item) return false;
          Object.assign(loc.item, item); Store.save();
        }); break;
      }
      case 'delete-item': if (window.confirm('确定删除这条内容？')) { const loc = locateItem(d.type, d.id); loc.list.splice(loc.index, 1); Store.save(); render(); } break;
      case 'move-item': {
        const loc = locateItem(d.type, d.id);
        const target = loc.index + Number(d.dir);
        if (target < 0 || target >= loc.list.length) break;
        const tmp = loc.list[loc.index]; loc.list[loc.index] = loc.list[target]; loc.list[target] = tmp;
        Store.save(); render(); break;
      }
      case 'download-template': downloadTemplate(d.format); break;
      case 'upload-submit': uploadSubmit(); break;
      case 'shared-import': sharedImport(d.book); break;
      case 'toggle-mine-visibility': toggleMineVisibility(d.book, d.next); break;
    }
  }
  function findLesson(id) {
    for (const u of Store.allUnits()) for (const l of u.lessons || []) if (l.id === id) return { unit: u, lesson: l };
    return null;
  }

  /* ---------- 全局事件 ---------- */
  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-action]');
    // 抽屉内的导航链接（纯 href）点完自动收起，避免遮住新页面。
    const navLink = e.target.closest && e.target.closest('#mobile-nav a[href]');
    if (navLink && !el) closeMobileNav();
    // 只命中带 data-action 的操作元素；导航链接用纯 href / data-nav，本就不会命中。
    // 不能因 tagName==='A' 跳过，否则 <a href="#" data-action> 的下载类按钮会被浏览器当锚点跳回主页。
    if (!el) return;
    e.preventDefault();
    handleAction(el.dataset.action, el);
  });
  // 默写/复习手写页：点击页面上任意非输入区域后，让光标回到输入框，
  // 保证可直接继续打字/退格，无需再用鼠标点一次输入框。
  document.addEventListener('click', function (e) {
    const key = route().parts[0];
    if (key !== 'dictation' && !(key === 'practice' && Session && Session.input !== undefined)) return;
    const t = e.target;
    // 点输入框本身、禁用控件、链接、模态框内容时不干预
    if (t && (t.id === 'dict-input' || t.tagName === 'A' || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (t && typeof t.closest === 'function' && t.closest('.modal, #modal-root, .settings-page')) return;
    const aw = activeWriting();
    if (!aw || !aw.ws || aw.ws.locked) return;
    const focus = (aw.ws === Dictation) ? focusDictationInput : focusReviewInput;
    focus();
  });
  /* 忘记密码：发送验证码（验证码只通过邮件送达）。 */
  async function forgotSend() {
    const form = document.getElementById('forgot-form');
    if (!form) return;
    const email = String((form.querySelector('[name="email"]') || {}).value || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('请先输入正确的邮箱地址'); return; }
    try {
      await ApiClient.connect(ApiClient.DEFAULT_BASE);
      await ApiClient.sendResetCode(email);
      toast('验证码已发送到邮箱，请查收');
    } catch (err) {
      toast(err.message || '验证码发送失败，请确认已连接服务端');
    }
  }
  async function bindEmailSend() {
    const input = document.getElementById('bind-email');
    const email = input ? String(input.value || '').trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('请输入正确的邮箱地址'); return; }
    try {
      await ApiClient.sendBindCode(email);
      toast('验证码已发送到邮箱，请查收');
    } catch (err) { toast(err.message || '发送失败，请确认已连接服务端'); }
  }
  async function bindEmailConfirm() {
    const emailInput = document.getElementById('bind-email');
    const codeInput = document.getElementById('bind-code');
    const email = emailInput ? String(emailInput.value || '').trim() : '';
    const code = codeInput ? String(codeInput.value || '').trim() : '';
    if (!/^\d{6}$/.test(code)) { toast('请输入 6 位验证码'); return; }
    try {
      const me = await ApiClient.bindEmail(email, code);
      const s = Store.currentUser();
      if (s && me && me.email) s.email = me.email;
      toast('邮箱绑定成功');
      render();
    } catch (err) { toast(err.message || '绑定失败'); }
  }
  document.addEventListener('submit', async function (e) {
    if (e.target && e.target.id === 'forgot-form') {
      e.preventDefault();
      const data = new FormData(e.target);
      const email = String(data.get('email') || '').trim();
      const code = String(data.get('code') || '').trim();
      const password = String(data.get('newpassword') || '');
      const err = validateReset(email, code, password, data.get('newpassword2'));
      if (err) { toast(err); return; }
      try {
        await ApiClient.connect(ApiClient.DEFAULT_BASE);
        await ApiClient.resetPassword(email, code, password);
        AuthMode = 'login';
        toast('密码已重置，请用新密码登录');
        render();
      } catch (e2) {
        toast(e2.message || '重置失败');
      }
      return;
    }
    if (e.target.id !== 'auth-form') return;
    e.preventDefault();
    const data = new FormData(e.target);
    const wasRegister = AuthMode === 'register';
    const nameInput = document.getElementById('pet-name');
    PetDraft.name = nameInput ? String(nameInput.value || '').trim() : '';
    const username = String(data.get('username') || '').trim();
    const password = String(data.get('password') || '');
    if (wasRegister) {
      const err = validateRegistration(username, password, data.get('password2'));
      if (err) { toast(err); return; }
    }
    setAuthBusy(true);
    let result;
    try {
      let serverReady = false;
      /* 曾连过服务端时，本地账号是服务端账号的空密码副本；网络失败若退回本地登录会误报「密码不正确」。 */
      const apiWasConnected = !!(
        window.ApiClient && typeof ApiClient.config === 'function' && ApiClient.config().enabled
      );
      if (window.ApiClient && typeof fetch === 'function') {
        try { await ApiClient.connect(ApiClient.DEFAULT_BASE); serverReady = true; } catch (err) { serverReady = false; }
      }
      if (serverReady) {
        /* background:true：认证完成即返回，教材/进度同步在后台跑（右上角状态条反馈），
           不再让十余次网络往返阻塞跳转。后台进度由 setSyncProgressHook 驱动状态条。 */
        result = wasRegister
          ? await ApiClient.register(username, password, { pet_kind: PetDraft.kind, pet_name: PetDraft.name }, { background: true })
          : await ApiClient.login(username, password, { background: true });
      } else {
        if (apiWasConnected) throw new Error('网络连接失败，请检查网络后重试');
        result = wasRegister ? Store.register(username, password) : Store.login(username, password);
        toast('服务端未连接，已使用本地账号');
      }
    } catch (err) {
      setAuthBusy(false);
      const message = String((err && err.message) || '');
      const networkIssue = /network|fetch|timeout|timed out|ECONN|abort|offline|网络|连接|Failed to/i.test(message);
      toast(networkIssue ? '网络连接失败，请检查网络后重试' : (message || '登录失败'));
      return;
    }
    if (result && result.ok === false) { setAuthBusy(false); toast(result.error); return; }
    if (window.PetBridge) {
      if (wasRegister) PetBridge.emit('account.created', { userName: username, kind: PetDraft.kind, petName: PetDraft.name });
      PetBridge.emit('user.login', {});
    }
    setAuthBusy(false);
    const backHash = PendingHash;
    PendingHash = ''; AuthGateOpen = false;
    go(backHash || '#/home'); render();
    if (window.ApiClient && ApiClient.config().enabled) startMessagePolling();
  });
  /* 注册页用户名失焦即时检查唯一性：不等到提交才发现重名 */
  document.addEventListener('blur', function (e) {
    const t = e.target;
    if (!t || t.name !== 'username' || AuthMode !== 'register') return;
    const name = String(t.value || '').trim();
    const hint = document.getElementById('username-hint');
    if (!hint) return;
    if (!/^[A-Za-z0-9_]{2,32}$/.test(name)) {
      hint.textContent = '2–32 位，可用字母、数字、下划线';
      hint.style.color = '';
      return;
    }
    const check = window.ApiClient && ApiClient.checkUsername
      ? ApiClient.checkUsername(name)
      : Promise.resolve({ available: !Store.userExists(name) });
    check.then(function (r) {
      if (!r) return;
      hint.textContent = r.available ? '用户名可用' : '该用户名已注册，请换一个';
      hint.style.color = r.available ? '#2e7d32' : '#d32f2f';
    }).catch(function () {});
  }, true);
  document.addEventListener('input', function (e) {
    const t = e.target;
    if (t.id === 'book-search' || t.id === 'mybook-search') {
      const isBook = t.id === 'book-search';
      const val = t.value || '';
      if (isBook) bookQuery = val; else myBookQuery = val;
      render();
      // 整页渲染会重建输入框，恢复焦点与光标位置，保证连续输入不中断
      const next = document.getElementById(t.id);
      if (next) { next.focus(); if (next.setSelectionRange) { try { next.setSelectionRange(val.length, val.length); } catch (e) {} } }
      return;
    }
    if (t.id === 'dict-input') {
      const len = Number(t.dataset.len || 0);
      if (t.value.length > len) Sound.key();
      else if (t.value.length < len) Sound.delete();
      t.dataset.len = t.value.length;
      const aw = activeWriting();
      if (aw) {
        wsWrongEdit(aw.ws, aw.item());
        aw.ws.input = t.value;
        // 局部刷新：只更新书写线与逐字红框，绝不重建正在编辑的 input（否则每删一个字符都要重新点输入框）
        inputLiveRefresh();
      }
    } else if (t.id === 'answer-input') {
      const len = Number(t.dataset.len || 0);
      if (t.value.length > len) Sound.key();
      else if (t.value.length < len) Sound.delete();
      t.dataset.len = t.value.length;
    } else if (t.id === 'exam-answer') {
      const key = ExamSession && ExamSession.questions[ExamSession.index].id;
      if (ExamSession && key) { ExamSession.answers[key] = t.value; Store.setDraft(ExamSession); }
    } else if (t.dataset.setting) {
      const key = t.dataset.setting;
      let value = t.type === 'checkbox' ? t.checked : t.value;
      if (key === 'rate' || key === 'volume' || key === 'answerHold') value = Number(value);
      if (key === 'dictTimerSeconds') {
        const l = document.getElementById('dict-timer-label');
        if (l) l.textContent = Number(value) + 's';
        // 倒计时配置在保存设置时统一归集，这里只更新标签
        return;
      }
      if (key.indexOf('dictTimer') === 0) return;
      Store.updateSettings((function () { const o = {}; o[key] = value; return o; })());
      if (key === 'volume') Sound.setVolume(value);
      if (key === 'rate') { const l = document.getElementById('rate-label'); if (l) l.textContent = Number(value).toFixed(1) + 'x'; }
      if (key === 'answerHold') { const l = document.getElementById('hold-label'); if (l) l.textContent = (Number(value) / 1000).toFixed(1) + 's'; }
      if (key === 'volume') { const l = document.getElementById('volume-label'); if (l) l.textContent = Math.round(value * 100) + '%'; }
    }
  });
  document.addEventListener('keydown', function (e) {
    // 书写页（默写/复习手写）：物理退格/删除键统一接管，无论焦点在输入框、虚拟键盘按钮还是页面空白处。
    // 只做局部刷新 + 显式回焦，杜绝"删一个字符就要重新点一次输入框"。
    if ((route().parts[0] === 'dictation' || route().parts[0] === 'practice') &&
        !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing &&
        (e.key === 'Backspace' || e.key === 'Delete')) {
      const aw0 = activeWriting();
      if (aw0 && aw0.ws && !aw0.ws.locked) { e.preventDefault(); writingBackspace(); }
      return;
    }
    if (route().parts[0] === 'shadow' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === '[' || e.key === ';' ) { e.preventDefault(); adjustSpeechRate(-0.1); return; }
      if (e.key === ']' || e.key === '=' || e.key === '+') { e.preventDefault(); adjustSpeechRate(0.1); return; }
    }
    if (e.target.id === 'dict-input') {
      const aw = activeWriting();
      const isDict = !!(aw && aw.ws === Dictation);
      if (!e.ctrlKey && !e.metaKey && !e.altKey) flashVirtualKey(e.key);
      if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); writingShowAnswer(); return; }
      if (e.key === 'Enter') { e.preventDefault(); writingEnter(); return; }
      if (e.ctrlKey && !e.shiftKey && e.key === '9') { e.preventDefault(); if (isDict) dictSkip(); else nextQuestion(); return; }
      if (e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        const nextCue = (aw && aw.ws && aw.ws.cue === 'audio') ? 'zh' : 'audio';
        setWritingCue(nextCue);
        return;
      }
      if (e.ctrlKey) {
        e.preventDefault();
        const cueItem = aw && aw.item ? aw.item() : null;
        if (cueItem) Speech.speak(cueItem.en);
        return;
      }
      if (aw && (e.key === ' ' || e.key === 'Spacebar')) {
        const now = Date.now();
        aw.ws.spaceTimes = (aw.ws.spaceTimes || []).filter(function (t) { return now - t < 1200; });
        aw.ws.spaceTimes.push(now);
        if (aw.ws.spaceTimes.length >= 3) { aw.ws.spaceTimes = []; e.preventDefault(); if (isDict) dictHint(); else { aw.ws.hint = true; aw.rerender(); } }
      }
    }
    if (e.target.id === 'answer-input' && e.key === 'Enter') { e.preventDefault(); submitAnswer(); }
    if (e.target.id === 'exam-answer' && e.key === 'Enter') { e.preventDefault(); if (ExamSession.index < ExamSession.questions.length - 1) { ExamSession.index += 1; renderExamQuestion(); } }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'exam-scope') {
      ExamConfig.scope = e.target.value;
      const opts = scopeOptions();
      ExamConfig.target = opts[0] ? opts[0].id : '';
      const sel = document.getElementById('exam-target');
      if (sel) sel.innerHTML = opts.map(function (o) { return '<option value="' + o.id + '">' + esc(o.label) + '</option>'; }).join('');
    }
    if (e.target.id === 'upload-file' && e.target.files && e.target.files[0]) {
      const target = e.target;
      parseUploadFile(target.files[0]).then(function (parsed) {
        UCPreview = parsed;
        const box = document.getElementById('upload-preview');
        if (box) box.innerHTML = window.UserContent.previewHTML(parsed);
        const titleEl = document.getElementById('upload-title');
        if (titleEl && !titleEl.value.trim() && parsed.books && parsed.books[0]) titleEl.value = parsed.books[0].title || '';
      }).catch(function (err) { toast(err.message); });
    }
  });
  window.addEventListener('hashchange', function () {
    cleanup();
    AuthGateOpen = false;
    render();
    /* 进入消息页补拉一次最新数据；异步执行避免 render 内同步重入导致循环。 */
    if ((route().parts[0] || 'home') === 'messages') setTimeout(function () { pollInbox(false); }, 0);
    window.scrollTo(0, 0);
  });
  function cleanup() {
    if (ExamTimer) { clearInterval(ExamTimer); ExamTimer = null; }
    if (dictAdvanceTimer) { clearTimeout(dictAdvanceTimer); dictAdvanceTimer = null; }
    Speech.stop();
  }
  function ucLoading() { return '<section class="card"><p class="small muted">正在加载…</p></section>'; }
  function render() {
    const r = route();
    const user = Store.currentUser();
    const key = r.parts[0] || 'home';
    const guest = !user;
    if (!guest) { AuthGateOpen = false; }
    // 受限入口直达注册/登录表单，不再渲染「大锁 + 说明」的拦截页。
    if (guest && (AuthGateOpen || GUEST_ROUTES.indexOf(key) < 0)) {
      app.innerHTML = AuthMode === 'forgot' ? forgotView() : authView();
      return;
    }
    if (key !== 'settings') LastNonSettingsHash = location.hash || '#/home';
    let body = '';
    switch (key) {
      case 'home': body = guest ? guestHomeView() : homeView(); break;
      case 'books': loadCatalog(); body = booksView(); break;
      case 'mybooks': body = myBooksView(); break;
      case 'book': body = guest && !Store.isImported(r.parts[1]) ? guestBookView(r.parts[1]) : bookView(r.parts[1]); break;
      case 'lesson': body = lessonView(r.parts[1], r.parts[2], r.parts[3], r.params); break;
      case 'dictation': body = dictationView(); break;
      case 'practice': body = practiceView(); break;
      case 'text': body = textView(); break;
      case 'shadow': body = shadowView(); break;
      case 'errors': body = errorsView(); break;
      case 'review': body = reviewView(); break;
      case 'recite': body = reciteView(); break;
      case 'exam': body = r.params.get('run') === '1' ? examView() : examSetupView(); break;
      case 'result': body = resultView(r.params.get('id')); break;
      case 'stats': body = statsView(); break;
      case 'settings': body = settingsView(); break;
      case 'me': body = meView(); break;
      case 'messages': body = messagesView(); break;
      case 'tutorial': body = tutorialView(); break;
      case 'agreement': body = ucRequire().agreementFullView(); break;
      case 'contact': loadReport(); body = contactView(); break;
      case 'manage': body = manageView(); break;
      case 'upload': body = ucRequire().uploadView(); break;
      case 'shared': loadShared(); body = UCData.shared === undefined ? ucLoading() : ucRequire().sharedView(UCData.shared && UCData.shared.items); break;
      case 'mycontent': loadMine(); body = UCData.mine === undefined ? ucLoading() : ucRequire().myContentHome(UCData.mine && UCData.mine.items); break;
      case 'u': loadProfile(r.parts[1]); body = UCData.profile === undefined ? ucLoading() : ucRequire().profileView(UCData.profile); break;
      case 'report': loadReport(); body = UCData.report === undefined ? ucLoading() : ucRequire().reportView(UCData.report); break;
      default: body = guest ? guestHomeView() : homeView();
    }
    if (guest) {
      if (key === 'home' || key === 'books' || key === 'book') loadCatalog();
      if (key === 'book' && !Store.isImported(r.parts[1])) loadGuestTree(r.parts[1]);
    }
    const touch = isTouchLayout();
    // 触屏：侧栏换成完整导航抽屉（内容同源），底栏保留快捷项；桌面维持原侧栏。
    const sideHTML = touch ? mobileNavHTML(key, user) : sidebar(user, key);
    app.innerHTML = '<div class="app-shell">' + sideHTML + '<main class="page">' + body + '</main>' + bottomNav(key, guest) +
      '<div id="pet-companion" class="pet-companion"></div></div>';
    /* 访客也能真正学习公开教材：默写/练习题目区、虚拟键盘正常渲染，只是不保存进度。
       只跳过依赖登录用户设置的音量、考试与宠物挂件；不能整体 return，否则练习页是空白。 */
    if (!guest) Sound.setVolume(user.settings.volume);
    if (key === 'practice') renderQuestion();
    if (key === 'dictation') {
      renderDictationQuestion();
      // 倒计时是登录用户的设置项；访客只做不存进度的练习，不启用定时器。
      if (!guest && !DictationTimer) DictationTimer = setInterval(tickDictation, 1000);
      if (!guest) tickDictation();
    } else if (DictationTimer) clearDictTimer();
    if (!guest && key === 'exam' && r.params.get('run') === '1' && ExamSession) {
      renderExamQuestion();
      if (!ExamTimer) ExamTimer = setInterval(tickExam, 1000);
      tickExam();
    }
    if (!guest && window.PetBridge) PetBridge.mountCompanion();
  }
  /* ---------- 接收独立管理端推送的教材（不同端口，同源主机名） ---------- */
  window.addEventListener('message', function (e) {
    const d = e.data || {};
    let sameHost = false;
    try { sameHost = new URL(e.origin).hostname === location.hostname; } catch (err) {}
    if (!sameHost) return;
    if (d.type === 'EL_IMPORT_TEXTBOOKS') {
      if (!Array.isArray(d.books) || !d.books.length) return;
      if (!Store.currentUser()) { toast('请先登录学习端，再接收管理端教材'); return; }
      if (d.mode === 'replace') {
        if (!window.confirm('管理端请求替换全部教材，确定继续吗？学习记录会保留。')) return;
        Store.replaceBooks(d.books);
      } else {
        d.books.forEach(function (b) { Store.addBook(b); });
      }
      toast('已接收管理端教材：' + d.books.length + ' 本');
      go('#/books');
      render();
      return;
    }
    if (d.type === 'EL_USER_IMPORT') {
      if (!Array.isArray(d.accounts) || !d.accounts.length) return;
      const r = Store.importAccounts(d.accounts);
      toast('已接收账号：新增 ' + r.added + ' 个，更新 ' + r.updated + ' 个');
      render();
      return;
    }
  });
  try {
    if (window.opener && !window.opener.closed) window.opener.postMessage({ type: 'EL_LEARN_READY' }, '*');
  } catch (e) {}
  window.DictationEngine = {
    buildPhases: buildDictationPhases,
    slots: dictationSlots,
    advance: advanceDictation,
    start: startLessonDictation,
    state: function () { return Dictation; },
    tick: tickDictation,
    timerSeconds: dictTimerSeconds,
    timedOut: dictSubmitTimedOut,
    submit: dictSubmit,
    prev: dictPrev,
    exit: dictationExit,
    keyboard: renderVirtualKeyboard,
    typeKey: vkType,
    backspace: vkBackspace,
    focus: focusDictationInput,
    hint: dictHint,
    showAnswer: dictShowAnswer,
    hideAnswer: dictShowAnswer,
    flashKey: flashVirtualKey,
    linesHTML: function () { const item = dictCurrent(); return item ? dictLinesHTML(Dictation, item) : ''; },
    inputLiveRefresh: inputLiveRefresh,
    view: dictationView,
    renderQuestion: renderDictationQuestion
  };
  window.ReviewEngine = {
    start: function (method, items) { startSession('review', (items && items[0] && items[0].type) || 'word', items || [], { cue: method }); },
    state: function () { return Session; },
    renderQuestion: renderQuestion,
    view: practiceView,
    typeKey: vkType,
    backspace: vkBackspace,
    submit: submitAnswer,
    next: nextQuestion,
    prev: prevQuestion,
    reviewView: reviewView,
    enter: writingEnter,
    linesHTML: function () { const item = Session && Session.items[Session.index]; return item ? writingLinesHTML(Session, item) : ''; },
    inputLiveRefresh: inputLiveRefresh,
    keyboard: renderVirtualKeyboard
  };
  window.ExamEngine = {
    start: function (config) { ExamConfig = Object.assign({}, config); ExamSession = buildExam(ExamConfig); return ExamSession; },
    state: function () { return ExamSession; },
    view: examView, render: renderExamQuestion, submit: submitExam
  };
  window.ShadowEngine = {
    view: shadowView, play: playShadow, rate: adjustSpeechRate,
    highlight: highlightShadowWord, words: speechWords
  };
  window.AppViews = {
    messages: messagesView,
    pollMessages: function () { return pollInbox(true); },
    syncBanner: {
      set: function (state, text) { return setSyncBanner(state, text); },
      sync: function () { return syncCloudBooks(); },
      state: function () { return syncState; },
      html: function () { return syncBannerEl ? String(syncBannerEl.innerHTML) : ''; }
    },
    settings: settingsView,
    manage: manageView,
    books: booksView,
    mybooks: myBooksView,
    lesson: lessonView,
    validateRegistration: validateRegistration,
    forgotView: forgotView,
    validateReset: validateReset,
    hash: function (h) { location.hash = h; render(); },
    uploadSubmit: uploadSubmit, sharedImport: sharedImport, downloadTemplate: downloadTemplate,
    ucState: function () { return UCData; },
    kbdVisible: function () { return keyboardVisible; },
    renderKeyboard: renderVirtualKeyboard,
    rateState: function () { return dictRate; },
    renderRatePicker: renderRatePicker,
    setBookQuery: function (q) { bookQuery = q || ''; render(); },
    setMyBookQuery: function (q) { myBookQuery = q || ''; render(); },
    setAuthBusy: setAuthBusy,
    authBusyHTML: authBusyHTML
  };
  render();
  /* 只有真正登录的会话才做云端同步：登出后 ApiClient 的 token 可能残留，
     访客刷新若仍请求 inbox 会产生 CORS/连接错误，也不该拉云端教材覆盖本地。 */
  if (Store.currentUser() && window.ApiClient && typeof fetch === 'function' && ApiClient.config().token) {
    /* 已登录会话刷新/换设备打开：同步学习数据，并恢复云端的「我的教材」。 */
    startMessagePolling();
    syncCloudBooks();
  }
})();
