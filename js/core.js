/* 数据层：用户、教材、学习进度、错题、统计、复习计划，均保存在浏览器本地 */
(function () {
  const KEY = 'english_learner_state_v1';
  const INTERVALS = [0, 1, 4, 7, 15];
  const TYPES = ['word', 'phrase', 'sentence'];

  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function fmt(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function today() { return fmt(new Date()); }
  function parseDate(s) {
    const parts = String(s || today()).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }
  function addDays(dateStr, n) {
    const d = parseDate(dateStr);
    d.setDate(d.getDate() + n);
    return fmt(d);
  }
  function daysBetween(a, b) {
    return Math.round((parseDate(b) - parseDate(a)) / 86400000);
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function defaultSettings() {
    return {
      accent: 'US', gender: 'female', rate: 1, typingSound: true, resultSound: true,
      soundType: 'mechanical', volume: 0.4, keyboardSkin: 'sun', answerHold: 1800,
      /* 默写倒计时：enabled 总开关；seconds 超时时长；types 适用的默写方式（word/phrase/sentence）。 */
      dictTimer: { enabled: false, seconds: 30, types: ['word'] }
    };
  }
  function newUser(name, password) {
    return {
      id: uid('u'), name: name, password: password, createdAt: today(),
      settings: defaultSettings(), progress: {}, errors: [], stats: {}, exams: [], draft: null
    };
  }
  function defaultState() {
    return { textbooks: [], library: [], users: [], currentUserId: null };
  }

  let state;
  try {
    state = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (e) { state = null; }
  if (!state || typeof state !== 'object') state = defaultState();
  if (!Array.isArray(state.textbooks)) {
    if (state.textbooks && state.textbooks.units) state.textbooks = [state.textbooks];
    else state.textbooks = defaultState().textbooks;
  }
  if (!state.textbooks.length) state.textbooks = defaultState().textbooks;
  /* 教材库（服务端全部教材），与「我的教材（已导入）」分开存放 */
  if (!Array.isArray(state.library)) state.library = [];
  if (!Array.isArray(state.users)) state.users = [];
  /* 登录门：即使本地存有旧账号，也必须显式登录后才能进入学习页，不自动设为当前用户 */
  if (state.currentUserId && !state.users.some(function (u) { return u.id === state.currentUserId; })) {
    state.currentUserId = null;
  }
  /* 设置字段迁移：老用户补齐新增的音效开关 */
  state.users.forEach(function (u) {
    if (!u.settings) u.settings = defaultSettings();
    else {
      if (u.settings.resultSound === undefined) u.settings.resultSound = true;
      if (!u.settings.keyboardSkin) u.settings.keyboardSkin = 'sun';
      if (u.settings.answerHold === undefined) u.settings.answerHold = 1800;
      if (!u.settings.dictTimer) u.settings.dictTimer = { enabled: false, seconds: 30, types: ['word'] };
      else {
        if (!Array.isArray(u.settings.dictTimer.types)) u.settings.dictTimer.types = ['word'];
        if (u.settings.dictTimer.seconds === undefined) u.settings.dictTimer.seconds = 30;
      }
    }
  });

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 本地存储不可用时静默降级 */ }
  }
  function currentUser() {
    return state.users.find(function (u) { return u.id === state.currentUserId; }) || null;
  }
  function dayEntry(user, date) {
    const d = date || today();
    if (!user.stats[d]) user.stats[d] = { seconds: 0, practice: 0, correct: 0, wrong: 0, reviews: 0, exams: 0 };
    return user.stats[d];
  }

  function books() { return state.textbooks; }
  function book(id) {
    return state.textbooks.find(function (b) { return b.id === id; }) || state.textbooks[0] || null;
  }
  function allUnits() {
    const out = [];
    state.textbooks.forEach(function (b) {
      (b.units || []).forEach(function (u) { u._bookId = b.id; out.push(u); });
    });
    return out;
  }
  function allLessons() {
    const out = [];
    state.textbooks.forEach(function (b) {
      (b.units || []).forEach(function (u) {
        (u.lessons || []).forEach(function (l) { l._bookId = b.id; l._unitId = u.id; l._unitTitle = u.title; out.push(l); });
      });
    });
    return out;
  }
  function findBookByLesson(lessonId) {
    for (let i = 0; i < state.textbooks.length; i++) {
      const b = state.textbooks[i];
      for (let j = 0; j < (b.units || []).length; j++) {
        if ((b.units[j].lessons || []).some(function (l) { return l.id === lessonId; })) return b;
      }
    }
    return null;
  }
  function addBook(newBook) {
    if (!newBook || !newBook.title || !Array.isArray(newBook.units)) return null;
    const copy = clone(newBook);
    copy.id = uid('bk');
    (copy.units || []).forEach(function (u) {
      u.id = uid('unit');
      (u.lessons || []).forEach(function (l) {
        l.id = uid('lesson');
        [['words', 'w'], ['phrases', 'p'], ['sentences', 's'], ['texts', 't']].forEach(function (pair) {
          (l[pair[0]] || []).forEach(function (item) { item.id = uid(pair[1]); });
        });
      });
    });
    state.textbooks.push(copy);
    save();
    return copy;
  }
  function replaceBooks(newBooks) {
    if (!Array.isArray(newBooks) || !newBooks.length) return false;
    state.textbooks = newBooks.map(function (b) { b.id = b.id || uid('bk'); return b; });
    save();
    return true;
  }
  /* 教材库：服务端全部教材（可导入），与「我的教材」分开 */
  /* 清理本地教材：remove 模式按指定 ID 精确移除（云端标记撤销授权时用）；
     否则只保留在 allowedIds 里的。用于已登录会话恢复，避免误伤本地自建教材。 */
  function pruneBooks(ids, remove) {
    const targets = (ids || []).map(String);
    const next = remove
      ? state.textbooks.filter(function (b) { return targets.indexOf(String(b.id)) < 0; })
      : state.textbooks.filter(function (b) { return targets.indexOf(String(b.id)) >= 0; });
    if (next.length === state.textbooks.length) return false;
    state.textbooks = next;
    save();
    return true;
  }
  function libraryBooks() { return state.library; }
  function replaceLibrary(newBooks) {
    if (!Array.isArray(newBooks)) return false;
    state.library = newBooks.map(function (b) { b.id = b.id || uid('bk'); return b; });
    save();
    return true;
  }
  function isImported(bookId) {
    return state.textbooks.some(function (b) { return b.id === bookId; });
  }
  /* 从教材库导入一本到「我的教材」：保留服务端 id 以沿用学习进度，重复导入返回 false */
  function importBook(bookId) {
    const src = state.library.find(function (b) { return b.id === bookId; });
    if (!src || isImported(bookId)) return false;
    state.textbooks.push(clone(src));
    save();
    return true;
  }
  /* 从「我的教材」移除一本：仅按 ID 精确删除教材本身，保留学习进度/错题等按 itemId 存储的数据。
     复用 pruneBooks(ids, true) 的精确移除语义，不碰教材库与其他教材。 */
  function removeBook(bookId) {
    if (!bookId || !isImported(bookId)) return false;
    return pruneBooks([bookId], true);
  }

  function flattenItems() {
    const out = [];
    state.textbooks.forEach(function (book) {
      (book.units || []).forEach(function (unit) {
        (unit.lessons || []).forEach(function (lesson) {
          TYPES.forEach(function (type) {
            const key = type === 'word' ? 'words' : type === 'phrase' ? 'phrases' : 'sentences';
            (lesson[key] || []).forEach(function (item) {
              out.push({
                id: item.id, type: type, en: item.en, zh: item.zh,
                phonetic: item.phonetic || '', example: item.example || '', keywords: item.keywords || [],
                bookId: book.id, unitId: unit.id, lessonId: lesson.id,
                bookTitle: book.title, unitTitle: unit.title, lessonTitle: lesson.title
              });
            });
          });
        });
      });
    });
    return out;
  }
  function findContext(bookId, unitId, lessonId) {
    const book = state.textbooks.find(function (b) { return b.id === bookId; });
    if (!book) return null;
    const unit = (book.units || []).find(function (u) { return u.id === unitId; });
    if (!unit) return null;
    const lesson = (unit.lessons || []).find(function (l) { return l.id === lessonId; });
    if (!lesson) return null;
    return { book: book, unit: unit, lesson: lesson };
  }
  function itemKey(type, id) { return type + ':' + id; }
  function getProgress(user, key) {
    // 访客（未注册）只做只读学习展示：用临时对象返回默认进度，不写回、不保存。
    if (!user) return { level: 0, dueAt: today(), seen: 0, correct: 0, wrong: 0, streak: 0, mastered: false, lastAt: null };
    if (!user.progress[key]) {
      user.progress[key] = { level: 0, dueAt: today(), seen: 0, correct: 0, wrong: 0, streak: 0, mastered: false, lastAt: null };
    }
    return user.progress[key];
  }

  function addError(user, item, wrongAnswer) {
    const existing = user.errors.find(function (e) { return e.itemId === item.id && e.type === item.type; });
    if (existing) {
      existing.count += 1;
      existing.lastAt = today();
      existing.wrongAnswer = wrongAnswer || '';
      existing.correctAnswer = item.en;
      existing.mastered = false;
      existing.sourceLesson = item.lessonTitle || '';
    } else {
      user.errors.push({
        id: uid('err'), itemId: item.id, type: item.type, en: item.en, zh: item.zh,
        wrongAnswer: wrongAnswer || '', correctAnswer: item.en, count: 1,
        createdAt: today(), lastAt: today(), sourceLesson: item.lessonTitle || '', mastered: false
      });
    }
  }

  /* 学习时长按「距上次答题的间隔」累计，中途退出也保留；单段上限防止切后台虚高 */
  const MAX_ANSWER_GAP_SEC = 120;
  let lastAnswerAt = 0;
  function accrueAnswerTime(entry) {
    const now = Date.now();
    const gap = lastAnswerAt ? Math.round((now - lastAnswerAt) / 1000) : 0;
    lastAnswerAt = now;
    if (gap > 0) entry.seconds += Math.min(gap, MAX_ANSWER_GAP_SEC);
  }

  function recordAnswer(item, correct, wrongAnswer, isReview) {
    const user = currentUser();
    if (!user || !item) return null;
    const p = getProgress(user, itemKey(item.type, item.id));
    p.seen += 1;
    p.lastAt = today();
    if (correct) {
      p.correct += 1;
      p.streak += 1;
      p.level += 1;
      p.dueAt = addDays(today(), INTERVALS[Math.min(p.level - 1, INTERVALS.length - 1)]);
      if (p.streak >= 3) p.mastered = true;
      const err = user.errors.find(function (e) { return e.itemId === item.id && e.type === item.type; });
      if (err && p.streak >= 3) err.mastered = true;
    } else {
      p.wrong += 1;
      p.streak = 0;
      p.mastered = false;
      p.level = Math.max(0, p.level - 1);
      p.dueAt = addDays(today(), 1);
      addError(user, item, wrongAnswer);
    }
    const entry = dayEntry(user);
    accrueAnswerTime(entry);
    entry.practice += 1;
    if (correct) entry.correct += 1; else entry.wrong += 1;
    if (isReview) entry.reviews += 1;
    save();
    return p;
  }

  function logStudy(seconds, exams) {
    const user = currentUser();
    if (!user) return;
    const entry = dayEntry(user);
    /* 学习秒数已在每次答题时累计，这里只记考试次数，避免重复叠加 */
    if (exams) entry.exams += exams;
    save();
  }

  function dueItems() {
    const user = currentUser();
    if (!user) return [];
    return flattenItems().filter(function (item) {
      const p = user.progress[itemKey(item.type, item.id)];
      return p && !p.mastered && p.dueAt && p.dueAt <= today();
    });
  }
  function learnedCount() {
    const user = currentUser();
    return user ? Object.keys(user.progress).length : 0;
  }
  function accuracy() {
    const user = currentUser();
    if (!user) return 0;
    let c = 0, t = 0;
    Object.keys(user.stats).forEach(function (d) { c += user.stats[d].correct || 0; t += (user.stats[d].correct || 0) + (user.stats[d].wrong || 0); });
    return t ? Math.round(c / t * 100) : 0;
  }
  function totals() {
    const user = currentUser();
    const out = { minutes: 0, practice: 0, correct: 0, wrong: 0, exams: 0, reviews: 0, days: 0 };
    if (!user) return out;
    Object.keys(user.stats).forEach(function (d) {
      const e = user.stats[d];
      out.minutes += (e.seconds || 0) / 60;
      out.practice += e.practice || 0;
      out.correct += e.correct || 0;
      out.wrong += e.wrong || 0;
      out.exams += e.exams || 0;
      out.reviews += e.reviews || 0;
      if ((e.seconds || 0) > 0 || (e.practice || 0) > 0) out.days += 1;
    });
    out.minutes = Math.round(out.minutes);
    return out;
  }
  function recentDays(n) {
    const user = currentUser();
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = addDays(today(), -i);
      const e = user && user.stats[d] ? user.stats[d] : { seconds: 0, practice: 0, correct: 0, wrong: 0 };
      const attempts = (e.correct || 0) + (e.wrong || 0);
      out.push({ date: d, label: d.slice(5).replace('-', '/'), minutes: Math.round((e.seconds || 0) / 60), practice: e.practice || 0, accuracy: attempts ? Math.round(e.correct / attempts * 100) : 0 });
    }
    return out;
  }
  // 统一进度口径：learned = 学过(seen>0)，mastered = 已掌握；所有页面用同一套计数
  function progressOfItems(items) {
    const user = currentUser();
    let learned = 0, mastered = 0;
    (items || []).forEach(function (i) {
      const p = user && user.progress[itemKey(i.type, i.id)];
      if (p && p.seen > 0) learned += 1;
      if (p && p.mastered) mastered += 1;
    });
    const total = (items || []).length;
    return {
      total: total, learned: learned, mastered: mastered,
      learnedPct: total ? Math.round(learned / total * 100) : 0,
      masteryPct: total ? Math.round(mastered / total * 100) : 0
    };
  }
  function lessonProgress(lessonId) {
    return progressOfItems(flattenItems().filter(function (i) { return i.lessonId === lessonId; }));
  }
  function lessonMastery(lessonId) {
    const p = lessonProgress(lessonId);
    return { total: p.total, mastered: p.mastered, percent: p.masteryPct };
  }

  function lookup(en) {
    const word = String(en || '').replace(/[^A-Za-z'-]/g, '').toLowerCase();
    if (!word) return null;
    const found = flattenItems().find(function (i) { return i.en.toLowerCase() === word; });
    if (found) return { en: found.en, zh: found.zh, phonetic: found.phonetic };
    const phrase = flattenItems().find(function (i) { return i.type === 'phrase' && i.en.toLowerCase().indexOf(word) === 0; });
    return phrase ? { en: phrase.en, zh: phrase.zh, phonetic: '' } : null;
  }

  function login(name, password) {
    const user = state.users.find(function (u) { return u.name === name.trim(); });
    if (!user) return { ok: false, error: '用户名不存在，请先注册' };
    if (user.password !== password) return { ok: false, error: '密码不正确' };
    state.currentUserId = user.id;
    save();
    return { ok: true };
  }
  function register(name, password) {
    const clean = String(name || '').trim();
    if (!/^[A-Za-z0-9_]{2,32}$/.test(clean)) return { ok: false, error: '用户名须为 2–32 位字母、数字或下划线' };
    if (state.users.some(function (u) { return u.name === clean; })) return { ok: false, error: '该用户名已存在' };
    if (String(password || '').length < 6) return { ok: false, error: '密码至少 6 位' };
    const user = newUser(clean, String(password));
    state.users.push(user);
    state.currentUserId = user.id;
    save();
    return { ok: true };
  }
  /* 登出即清空本地教材：textbooks 是按浏览器全局共享的，不清会把上一账号导入的
   * 全量教材残留给访客/下一个账号（未登录进「我的教材」看到别人全部教材）。云端
   * imported_books 会在下次登录后恢复本账号自己的教材，因此这里清空是安全的。 */
  function logout() { state.currentUserId = null; state.textbooks = []; save(); }
  /* 本地账号唯一性检查，供注册表单失焦即时提示使用 */
  function userExists(name) {
    const clean = String(name || '').trim();
    return clean ? state.users.some(function (u) { return u.name === clean; }) : false;
  }
  /* 从用户管理台批量导入账号：以 username 匹配，已存在则更新密码/角色信息但保留学习进度；
     保留管理端 id 以便宠物端 userId 关联。返回统计。 */
  function importAccounts(accounts) {
    const result = { added: 0, updated: 0, skipped: 0 };
    if (!Array.isArray(accounts)) return result;
    accounts.forEach(function (a) {
      const name = String(a && (a.name || a.username) || '').trim();
      if (!name) { result.skipped += 1; return; }
      const existing = state.users.find(function (u) { return u.name === name; });
      if (existing) {
        if (a.password) existing.password = String(a.password);
        if (a.role) existing.role = a.role;
        if (a.className) existing.className = a.className;
        if (a.grade) existing.grade = a.grade;
        result.updated += 1;
      } else {
        if (!a.password) { result.skipped += 1; return; }
        const user = newUser(name, String(a.password));
        if (a.id) user.id = String(a.id);
        if (a.role) user.role = a.role;
        if (a.className) user.className = a.className;
        if (a.grade) user.grade = a.grade;
        state.users.push(user);
        result.added += 1;
      }
    });
    save();
    return result;
  }
  function updateSettings(patch) {
    const user = currentUser();
    if (!user) return;
    Object.assign(user.settings, patch);
    save();
  }
  function addExam(exam) {
    const user = currentUser();
    if (!user) return null;
    exam.id = uid('exam');
    exam.date = today();
    user.exams.unshift(exam);
    logStudy(0, 1);
    save();
    return exam;
  }
  function getExam(id) {
    const user = currentUser();
    return user ? user.exams.find(function (e) { return e.id === id; }) : null;
  }
  function setDraft(draft) {
    const user = currentUser();
    if (!user) return;
    user.draft = draft;
    save();
  }
  function getDraft() {
    const user = currentUser();
    return user ? user.draft : null;
  }
  function clearDraft() { setDraft(null); }
  function markErrorMastered(id) {
    const user = currentUser();
    const err = user && user.errors.find(function (e) { return e.id === id; });
    if (err) { err.mastered = true; save(); }
  }
  function resetProgress() {
    const user = currentUser();
    if (!user) return;
    user.progress = {}; user.errors = []; user.stats = {}; user.exams = []; user.draft = null;
    save();
  }
  /* 切换账号时清空「我的教材」本地残留：textbooks 全局共享，不清会把上一账号的
   * 私库教材带进新账号（afterAuth 再上传到云端造成串号）。云端 imported_books 会在
   * 随后 hydrate/getImportedBooks 里重新恢复本账号自己的教材，因此这里清空是安全的。 */
  function clearBooksForUserSwitch(nextId) {
    /* currentUserId 为空也要清：登出后本地仍残留上一账号教材，此时注册/登录新账号
     * 必须清掉，否则 afterAuth 会把残留教材补传成新账号私库（新账号继承全部教材）。
     * 同账号刷新（id 相同）不动，云端 imported_books 随后会恢复本账号自己的教材。 */
    const current = state.currentUserId ? String(state.currentUserId) : '';
    if (current !== String(nextId)) {
      state.textbooks = [];
    }
  }
  /* 服务端登录成功后确保本地有一个同 id 的用户，供 UI 与宠物事件继续使用 */
  function upsertRemoteUser(info) {
    if (!info) return null;
    const name = String(info.name || info.username || '').trim();
    if (!name) return null;
    let user = state.users.find(function (u) { return u.id === info.id || u.name === name; });
    if (!user) {
      user = newUser(name, '');
      state.users.push(user);
    }
    if (info.id) user.id = String(info.id);
    if (info.role) user.role = String(info.role);
    if (info.className) user.className = String(info.className);
    if (info.grade) user.grade = String(info.grade);
    if (info.email !== undefined) user.email = String(info.email || '');
    clearBooksForUserSwitch(user.id);
    state.currentUserId = user.id;
    save();
    return user;
  }
  /* 把服务端快照写回本地缓存，UI 仍走原有同步读取路径 */
  function applyRemoteSnapshot(snapshot) {
    const user = currentUser();
    if (!user || !snapshot) return false;
    /* 进度 itemId→type 映射：本地教材作为补充，服务端快照教材树作为权威。
       关键：登出/切换账号会清空本地 textbooks，且 applyRemoteSnapshot 早于
       restoreImportedBooks 执行。若只靠本地 flattenItems()，typeMap 为空，
       服务端进度会因找不到 type 被全部丢弃——表现为「登录后进度丢失」。 */
    const typeMap = {};
    flattenItems().forEach(function (i) { typeMap[i.id] = i.type; });
    (snapshot.books || []).forEach(function (book) {
      (book.units || []).forEach(function (unit) {
        (unit.lessons || []).forEach(function (lesson) {
          [['words', 'word'], ['phrases', 'phrase'], ['sentences', 'sentence']].forEach(function (pair) {
            (lesson[pair[0]] || []).forEach(function (item) { typeMap[item.id] = pair[1]; });
          });
        });
      });
    });
    user.progress = {};
    (snapshot.progress && snapshot.progress.items || []).forEach(function (p) {
      const type = typeMap[p.itemId];
      if (!type) return;
      user.progress[itemKey(type, p.itemId)] = {
        level: p.level || 0,
        dueAt: p.dueAt ? String(p.dueAt).slice(0, 10) : today(),
        seen: p.seen || 0, correct: p.correct || 0, wrong: p.wrong || 0,
        streak: p.streak || 0, mastered: !!p.mastered,
        lastAt: p.lastAt ? String(p.lastAt).slice(0, 10) : null
      };
    });
    user.errors = (snapshot.errors && snapshot.errors.items || []).map(function (e) {
      const last = e.lastAt ? String(e.lastAt).slice(0, 10) : today();
      return {
        id: e.id, itemId: e.itemId, type: typeMap[e.itemId] || null,
        en: e.en, zh: e.zh, wrongAnswer: e.wrongAnswer || '', correctAnswer: e.correctAnswer || '',
        count: e.count || 0, createdAt: last, lastAt: last,
        sourceLesson: e.sourceLesson || '', mastered: !!e.mastered
      };
    });
    user.stats = {};
    (snapshot.trend && snapshot.trend.items || []).forEach(function (d) {
      if (!d.practice && !d.minutes && !d.reviews && !d.exams) return;
      const correct = Math.round((d.practice || 0) * (d.accuracy || 0) / 100);
      user.stats[d.date] = {
        seconds: Math.round((d.minutes || 0) * 60), practice: d.practice || 0,
        correct: correct, wrong: (d.practice || 0) - correct,
        reviews: d.reviews || 0, exams: d.exams || 0
      };
    });
    user.exams = (snapshot.reports && snapshot.reports.items || []).map(function (r) {
      return {
        id: r.id, date: r.createdAt ? String(r.createdAt).slice(0, 10) : today(),
        score: r.score, pass: r.passLine || 60, total: r.total, correct: r.correct,
        durationSec: r.durationSeconds || 0, config: { scope: r.scope },
        results: [], byType: {}, weak: []
      };
    });
    save();
    return true;
  }

  window.Store = {
    INTERVALS: INTERVALS, uid: uid, today: today, addDays: addDays, daysBetween: daysBetween, clone: clone,
    get state() { return state; }, save: save, currentUser: currentUser,
    login: login, register: register, logout: logout, userExists: userExists, importAccounts: importAccounts,
    upsertRemoteUser: upsertRemoteUser, applyRemoteSnapshot: applyRemoteSnapshot,
    updateSettings: updateSettings,
    books: books, book: book, allUnits: allUnits, allLessons: allLessons, findBookByLesson: findBookByLesson,
    addBook: addBook, replaceBooks: replaceBooks, pruneBooks: pruneBooks,
    libraryBooks: libraryBooks, replaceLibrary: replaceLibrary, isImported: isImported, importBook: importBook,
    removeBook: removeBook,
    flattenItems: flattenItems, findContext: findContext, itemKey: itemKey, getProgress: getProgress,
    recordAnswer: recordAnswer, logStudy: logStudy, dueItems: dueItems, learnedCount: learnedCount,
    accuracy: accuracy, totals: totals, recentDays: recentDays,
    lessonMastery: lessonMastery, lessonProgress: lessonProgress, progressOfItems: progressOfItems, lookup: lookup,
    addExam: addExam, getExam: getExam, setDraft: setDraft, getDraft: getDraft, clearDraft: clearDraft,
    markErrorMastered: markErrorMastered, resetProgress: resetProgress
  };
})();
