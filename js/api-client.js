/* 服务端 API 客户端：默认离线优先，开启后从 8080 拉取/回写学习数据。 */
(function () {
  const CKEY = 'wordpal_api_config_v1';
  /* 本地四端仍直连 8080；部署后同源走 /api/v1，避免把 8080 暴露到公网。 */
  const DEFAULT_BASE = (function () {
    if (typeof window !== 'undefined' && window.WORDPAL_API_BASE) return window.WORDPAL_API_BASE;
    try {
      const loc = typeof window !== 'undefined' ? window.location : null;
      const host = loc && String(loc.hostname || '').toLowerCase();
      if (host && host !== 'localhost' && host !== '127.0.0.1') return '/api/v1';
    } catch (e) {}
    return 'http://localhost:8080/api/v1';
  })();
  let syncTimer = null;
  let importedTimer = null;
  /* 后台同步进度回调：登录提速后 afterAuth 在后台跑，前端同步状态条订阅此回调获得反馈。 */
  let syncProgressHook = null;
  function setSyncProgressHook(fn) { syncProgressHook = fn; }
  function notifySyncProgress(state) { if (typeof syncProgressHook === 'function') syncProgressHook(state); }

  function defaultConfig() {
    return { enabled: false, baseUrl: DEFAULT_BASE, token: '' };
  }
  function readConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(CKEY) || 'null');
      return Object.assign(defaultConfig(), saved || {});
    } catch (e) { return defaultConfig(); }
  }
  function saveConfig(patch) {
    const cfg = Object.assign(readConfig(), patch || {});
    try { localStorage.setItem(CKEY, JSON.stringify(cfg)); } catch (e) {}
    return cfg;
  }
  function enabled() { return !!readConfig().enabled; }
  function store() { return window.Store || null; }

  function request(path, options, allowDisabled) {
    const cfg = readConfig();
    if (!cfg.enabled && !allowDisabled) return Promise.reject(new Error('服务端同步未开启'));
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    if (cfg.token) headers.Authorization = 'Bearer ' + cfg.token;
    const url = String(cfg.baseUrl || DEFAULT_BASE).replace(/\/+$/, '') + path;
    return fetch(url, Object.assign({}, options || {}, { headers: headers })).then(function (res) {
      return res.text().then(function (text) {
        let body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
        if (!res.ok) {
          const msg = body && body.error ? body.error.message : ('HTTP ' + res.status);
          throw new Error(msg);
        }
        return body;
      });
    });
  }

  function connect(baseUrl) {
    const cfg = saveConfig({ baseUrl: baseUrl || readConfig().baseUrl });
    return request('/health', {}, true).then(function () {
      saveConfig({ enabled: true });
      installWriteThrough();
      return { enabled: true, baseUrl: cfg.baseUrl };
    });
  }
  function disconnect() {
    saveConfig({ enabled: false, token: '' });
    return Promise.resolve({ enabled: false });
  }
  /* 只把本地学习状态上传到服务端数据库，建立本地 id → 服务端 id 映射；不做快照回写。
   * 可传入已拉取的 snapshot：登录链路里上传与 hydrate 共用同一份，避免重复拉快照（提速）。 */
  function uploadLocalSnapshot(snapshotGiven) {
    const s = store();
    const oldItems = flattenLocalBooks(s && s.books ? s.books() : []);
    const load = snapshotGiven ? Promise.resolve(snapshotGiven) : fetchSnapshot();
    return load.then(function (snapshot) {
      const map = buildMapping(oldItems, flattenLocalBooks(snapshot.books));
      const payload = buildImportPayload(s, map);
      if (!payload) return null;
      return request('/migration/local', { method: 'POST', body: JSON.stringify(payload) });
    });
  }
  /* ---------- 「我的教材」云端同步 ---------- */
  function getImportedBooks() {
    const cfg = readConfig();
    if (!cfg.enabled || !cfg.token) return Promise.resolve([]);
    return request('/me/imported-books', {}, true).then(function (body) {
      const data = (body && body.data) || {};
      const ids = data.book_ids;
      if (Array.isArray(data.revoked_ids) && data.revoked_ids.length) {
        /* 服务端明确标记被撤销授权的教材 ID：精确移除本地缓存，不动本地自建教材。 */
        const s = store();
        if (s && s.pruneBooks) s.pruneBooks(data.revoked_ids, true);
      }
      return Array.isArray(ids) ? ids.map(String) : [];
    }).catch(function () { return []; });
  }
  function saveImportedBooks(ids) {
    const cfg = readConfig();
    if (!cfg.enabled || !cfg.token) return Promise.resolve(null);
    const list = (ids || []).map(String).filter(function (id) { return !!id; });
    return request('/me/imported-books', {
      method: 'PUT', body: JSON.stringify({ book_ids: list })
    }, true);
  }
  /* 换电脑后用服务端 id 列表恢复「我的教材」：按 id 拉树、补进教材库、再导入。 */
  function restoreImportedBooks(ids) {
    const s = store();
    const wanted = (ids || []).map(String).filter(function (id) { return !!id; });
    if (!s || !wanted.length) return Promise.resolve([]);
    return Promise.all(wanted.map(function (id) {
      return request('/textbooks/' + encodeURIComponent(id) + '/tree', {}, true)
        .catch(function () { return null; });
    })).then(function (trees) {
      const books = booksFromTrees(trees.filter(Boolean));
      if (books.length && s.replaceLibrary) {
        const merged = (s.libraryBooks ? s.libraryBooks() : []).slice();
        books.forEach(function (b) {
          if (!merged.some(function (x) { return x.id === b.id; })) merged.push(b);
        });
        s.replaceLibrary(merged);
      }
      books.forEach(function (b) {
        if (s.importBook && (!s.isImported || !s.isImported(b.id))) s.importBook(b.id);
      });
      return books;
    });
  }
  /* 已登录会话刷新/换设备打开时调用：不依赖登录动作，幂等恢复云端的「我的教材」。 */
  function restoreSession() {
    const cfg = readConfig();
    const s = store();
    if (!cfg.enabled || !cfg.token || !s || !s.currentUser || !s.currentUser()) return Promise.resolve(null);
    /* 刷新用户信息：email 等字段决定设置入口红点，跨设备/刷新后必须取服务端最新值。
       撤销授权的教材已由 getImportedBooks 按 revoked_ids 精确清理，这里只做恢复。 */
    function align(ids) {
      return restoreImportedBooks(ids);
    }
    return request('/auth/me').then(function (me) {
      if (s && s.upsertRemoteUser && me) s.upsertRemoteUser(me);
      return getImportedBooks();
    }).then(align).catch(function () { return getImportedBooks().then(align); });
  }
  function scheduleImportedBooksPush() {
    if (!enabled()) return;
    if (importedTimer) clearTimeout(importedTimer);
    importedTimer = setTimeout(function () {
      importedTimer = null;
      const s = store();
      if (!s || !s.books) return;
      saveImportedBooks(s.books().map(function (b) { return b.id; })).catch(function () {});
    }, 30);
  }
  /* 登录/注册后先上传本地历史数据，再拉取服务端快照，避免本地进度被空快照覆盖。
   * isRegister=true（全新账号）时不把本地残留教材补传上去，防止串号到新账号。 */
  function afterAuth(me, isRegister) {
    const s = store();
    installWriteThrough();
    notifySyncProgress('syncing');
    /* 提速：上传与 hydrate 共用同一份服务端快照。原本各拉一次 fetchSnapshot（5+N 个请求 ×2）。
     * 快照拉取失败不能挡住教材恢复，故失败时两份都用 null 走各自兜底；
     * 但需记录失败，让状态条如实提示同步不完整（否则会误报「已同步」）。 */
    let snapshotOk = true;
    return fetchSnapshot().catch(function () { snapshotOk = false; return null; }).then(function (snapshot) {
      return uploadLocalSnapshot(snapshot)
        .catch(function () { return null; })
        /* 快照接口偶发失败不能挡住「我的教材」恢复，否则换设备会一直空着。 */
        .then(function () { return hydrate(snapshot).catch(function () { return null; }); })
        /* 统一走 getImportedBooks：其 revoked_ids 会精确清理本地已撤销授权的教材。 */
        .then(function () { return getImportedBooks().then(restoreImportedBooks); })
        .then(function () {
          /* 服务端还没有记录时，把本地已有的「我的教材」首次补传上去；
           * 全新注册账号跳过——本地残留可能属于上一账号，避免把别人的私库带过来。 */
          if (!isRegister && s && s.books && s.books().length) {
            return saveImportedBooks(s.books().map(function (b) { return b.id; })).catch(function () { return null; });
          }
          return null;
        });
    }).then(function (r) {
      notifySyncProgress(snapshotOk ? 'synced' : 'error');
      return r;
    }).catch(function (e) { notifySyncProgress('error'); throw e; });
  }
  /* 站内消息：收件箱、已读、全部已读、作者授权。数据源只在服务端，不落本地存储。 */
  function getInbox() {
    return request('/messages/inbox');
  }
  /* 申请者视角：自己发出的访问申请及处理结果（与作者收件箱互为镜像）。 */
  function getMyRequests() {
    return request('/textbooks/my-requests');
  }
  function markMessageRead(id) {
    return request('/messages/' + encodeURIComponent(id) + '/read', { method: 'POST' });
  }
  function markAllMessagesRead() {
    return request('/messages/read-all', { method: 'POST' });
  }
  function authorizeMessage(id) {
    return request('/messages/' + encodeURIComponent(id) + '/authorize', { method: 'POST' });
  }
  /* background=true 时认证完成即 resolve，afterAuth 在后台跑（登录提速）。
   * 默认 false 保持原契约：await login() 会等 afterAuth 完成，供迁移/测试等场景使用。 */
  function finishAuth(me, isRegister, background) {
    const s = store();
    if (s && s.upsertRemoteUser) s.upsertRemoteUser(me);
    const pending = afterAuth(me, isRegister);
    if (background) { pending.catch(function () {}); return me; }
    return pending;
  }
  function login(username, password, opts) {
    return request('/auth/login', {
      method: 'POST', body: JSON.stringify({ username: username, password: password })
    }).then(function (tokens) {
      saveConfig({ token: tokens.access_token });
      return request('/auth/me');
    }).then(function (me) {
      return finishAuth(me, false, !!(opts && opts.background));
    });
  }
  function register(username, password, extra, opts) {
    const payload = Object.assign({
      username: username, password: password, name: username, role: 'user'
    }, extra || {});
    return request('/auth/register', {
      method: 'POST', body: JSON.stringify(payload)
    }).then(function (tokens) {
      saveConfig({ token: tokens.access_token });
      return request('/auth/me');
    }).then(function (me) {
      /* 全新注册：不补传本地残留教材，避免串号 */
      return finishAuth(me, true, !!(opts && opts.background));
    });
  }

  /* 注册前用户名唯一性检查：服务端已连接时用接口，否则回退本地判断 */
  function checkUsername(username) {
    const name = String(username || '').trim();
    if (!/^[A-Za-z0-9_]{2,32}$/.test(name)) return Promise.resolve(null);
    if (!enabled()) {
      return Promise.resolve({ available: !(store() && store().userExists ? store().userExists(name) : false) });
    }
    return request('/auth/check-username?username=' + encodeURIComponent(name))
      .then(function (r) { return { available: !!(r && r.data && r.data.available) }; })
      .catch(function () { return { available: !(store() && store().userExists ? store().userExists(name) : false) }; });
  }

  /* ---------- 邮箱绑定 / 忘记密码 ---------- */
  function sendBindCode(email) {
    return request('/auth/email/bind/send', {
      method: 'POST', body: JSON.stringify({ email: email })
    });
  }
  function bindEmail(email, code) {
    return request('/auth/email/bind/confirm', {
      method: 'POST', body: JSON.stringify({ email: email, code: code })
    }).then(function (me) {
      const s = store();
      if (s && s.upsertRemoteUser) s.upsertRemoteUser(me);
      return me;
    });
  }
  function sendResetCode(email) {
    return request('/auth/password/forgot/send', {
      method: 'POST', body: JSON.stringify({ email: email })
    });
  }
  function resetPassword(email, code, password) {
    return request('/auth/password/forgot/reset', {
      method: 'POST', body: JSON.stringify({ email: email, code: code, password: password })
    });
  }

  function flattenLocalBooks(books) {
    const out = [];
    (books || []).forEach(function (book) {
      (book.units || []).forEach(function (unit) {
        (unit.lessons || []).forEach(function (lesson) {
          ['words', 'phrases', 'sentences'].forEach(function (key) {
            (lesson[key] || []).forEach(function (item) {
              out.push({ id: item.id, en: item.en, type: key });
            });
          });
        });
      });
    });
    return out;
  }
  function booksFromTrees(trees) {
    return (trees || []).map(function (tree) {
      return {
        id: tree.id, title: tree.title, subtitle: tree.subtitle || '',
        units: (tree.units || []).map(function (unit) {
          return {
            id: unit.id, title: unit.title,
            lessons: (unit.lessons || []).map(function (lesson) {
              const itemOut = function (i) {
                return { id: i.id, en: i.en, zh: i.zh || '', phonetic: i.phonetic || '', example: i.example || '' };
              };
              return {
                id: lesson.id, title: lesson.title,
                words: (lesson.words || []).map(itemOut),
                phrases: (lesson.phrases || []).map(itemOut),
                sentences: (lesson.sentences || []).map(itemOut),
                texts: (lesson.texts || []).map(function (t) {
                  return { id: t.id, title: t.title, paragraphs: t.paragraphs || [] };
                })
              };
            })
          };
        })
      };
    });
  }
  function fetchSnapshot() {
    return Promise.all([
      request('/textbooks'), request('/learning/progress'), request('/errors'),
      request('/stats/trend?days=90'), request('/exams/reports')
    ]).then(function (results) {
      const books = results[0] || [];
      return Promise.all(books.map(function (b) { return request('/textbooks/' + b.id + '/tree'); }))
        .then(function (trees) {
          return {
            books: booksFromTrees(trees),
            progress: results[1], errors: results[2], trend: results[3], reports: results[4]
          };
        });
    });
  }
  function hydrate(snapshotGiven) {
    /* 传入预取快照时复用，避免与上传各拉一遍（登录提速）。 */
    return (snapshotGiven ? Promise.resolve(snapshotGiven) : fetchSnapshot()).then(function (snapshot) {
      const s = store();
      if (!s) return snapshot;
      /* 无条件以服务端授权列表为准：服务端返回空时也要清空本地教材库，
         否则撤销授权后旧教材仍从 localStorage 显示。 */
      if (s.replaceLibrary) s.replaceLibrary(snapshot.books);
      if (s.applyRemoteSnapshot) s.applyRemoteSnapshot(snapshot);
      return snapshot;
    });
  }
  // 教材目录：展示全部教材（含未授权），带 owner/公私/可访问标记；不影响已有授权过滤与内容树。
  function catalogBooks() {
    return request('/textbooks/catalog', {}, true);
  }
  // 访客预览教材结构：公开只读接口，不要求登录令牌。
  function guestBookTree(bookId) {
    return request('/textbooks/' + encodeURIComponent(bookId) + '/tree', {}, true);
  }
  function requestAccess(bookId, reason) {
    return request('/textbooks/' + bookId + '/access-request', {
      method: 'POST', body: JSON.stringify({ reason: reason || '' })
    }, true);
  }
  // 只拉取教材，不动本地学习进度；学习端通过此接口主动获取后台入库内容。
  function pullTextbooks() {
    const cfg = readConfig();
    if (!cfg.token) return Promise.reject(new Error('请先使用服务端账号登录'));
    return request('/textbooks', {}, true).then(function (list) {
      return Promise.all((list || []).map(function (b) {
        return request('/textbooks/' + b.id + '/tree', {}, true);
      }));
    }).then(function (trees) {
      const books = booksFromTrees(trees);
      const s = store();
      if (books.length && s && s.replaceLibrary) s.replaceLibrary(books);
      return books;
    });
  }

  function buildMapping(oldItems, newItems) {
    const byEn = {};
    (newItems || []).forEach(function (i) { byEn[String(i.en || '').toLowerCase()] = i.id; });
    const map = {};
    (oldItems || []).forEach(function (i) {
      if (byEn[i.id]) map[i.id] = i.id;
      else if (byEn[String(i.en || '').toLowerCase()]) map[i.id] = byEn[String(i.en || '').toLowerCase()];
    });
    return map;
  }
  function mapId(map, id) { return map && map[id] ? map[id] : id; }
  function buildImportPayload(s, map) {
    const user = s && s.currentUser ? s.currentUser() : null;
    if (!user) return null;
    const payload = { progress: [], errors: [], stats: [], exams: [], draft: null };
    Object.keys(user.progress || {}).forEach(function (key) {
      const parts = key.split(':');
      const id = parts.length > 1 ? parts.slice(1).join(':') : key;
      const p = user.progress[key];
      payload.progress.push({
        itemId: mapId(map, id), level: p.level || 0, dueAt: p.dueAt, seen: p.seen || 0,
        correct: p.correct || 0, wrong: p.wrong || 0, streak: p.streak || 0,
        mastered: !!p.mastered, lastAt: p.lastAt
      });
    });
    (user.errors || []).forEach(function (e) {
      payload.errors.push({
        id: e.id, itemId: mapId(map, e.itemId), wrongAnswer: e.wrongAnswer || '',
        correctAnswer: e.correctAnswer || e.en || '', count: e.count || 1,
        lastAt: e.lastAt, sourceLesson: e.sourceLesson || '', mastered: !!e.mastered
      });
    });
    Object.keys(user.stats || {}).forEach(function (date) {
      const d = user.stats[date];
      payload.stats.push({
        date: date, seconds: d.seconds || 0, practice: d.practice || 0,
        correct: d.correct || 0, wrong: d.wrong || 0, reviews: d.reviews || 0, exams: d.exams || 0
      });
    });
    (user.exams || []).forEach(function (e) {
      const exam = JSON.parse(JSON.stringify(e));
      exam.config = exam.config || { scope: 'lesson' };
      exam.pass = exam.pass || 60;
      exam.durationSec = exam.durationSec || 0;
      payload.exams.push(exam);
    });
    if (user.draft) {
      const draft = JSON.parse(JSON.stringify(user.draft));
      (draft.questions || []).forEach(function (q) { q.itemId = mapId(map, q.itemId); });
      payload.draft = draft;
    }
    return payload;
  }

  function migrateLocal() {
    const s = store();
    if (!s || !s.currentUser || !s.currentUser()) return Promise.reject(new Error('请先登录后再迁移'));
    return uploadLocalSnapshot().then(function (result) {
      return hydrate().then(function () { return result; });
    });
  }
  function pushLocal() {
    const payload = buildImportPayload(store(), null);
    if (!payload) return Promise.resolve(null);
    return request('/migration/local', { method: 'POST', body: JSON.stringify(payload) });
  }
  function schedulePush() {
    if (!enabled()) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      syncTimer = null;
      pushLocal().catch(function () {});
    }, 700);
  }
  function installWriteThrough() {
    const s = store();
    if (!s || s.__wordpalApiWrapped) return;
    ['recordAnswer', 'addExam', 'logStudy', 'markErrorMastered', 'setDraft', 'importBook', 'removeBook'].forEach(function (name) {
      const original = s[name];
      if (typeof original !== 'function') return;
      s[name] = function () {
        const result = original.apply(s, arguments);
        // 导入/删除教材改变「我的教材」列表，需同步服务端 imported-books
        if (name === 'importBook' || name === 'removeBook') { if (result) scheduleImportedBooksPush(); }
        else schedulePush();
        return result;
      };
    });
    s.__wordpalApiWrapped = true;
  }

  window.ApiClient = {
    DEFAULT_BASE: DEFAULT_BASE,
    config: readConfig, enabled: enabled, request: request,
    connect: connect, disconnect: disconnect, login: login, register: register, checkUsername: checkUsername,
    setSyncProgressHook: setSyncProgressHook,
    sendBindCode: sendBindCode, bindEmail: bindEmail,
    sendResetCode: sendResetCode, resetPassword: resetPassword,
    hydrate: hydrate, pullTextbooks: pullTextbooks, fetchSnapshot: fetchSnapshot, booksFromTrees: booksFromTrees,
    catalogBooks: catalogBooks, guestBookTree: guestBookTree, requestAccess: requestAccess,
    getInbox: getInbox, getMyRequests: getMyRequests, markMessageRead: markMessageRead,
    markAllMessagesRead: markAllMessagesRead, authorizeMessage: authorizeMessage,
    getImportedBooks: getImportedBooks, saveImportedBooks: saveImportedBooks,
    restoreImportedBooks: restoreImportedBooks, restoreSession: restoreSession,
    buildMapping: buildMapping, buildImportPayload: buildImportPayload,
    migrateLocal: migrateLocal, pushLocal: pushLocal, installWriteThrough: installWriteThrough
  };
  if (typeof document !== 'undefined') installWriteThrough();
})();
