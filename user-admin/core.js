/*
 * 用户管理台数据层：账号、班级、审计、CSV 导入导出。
 * 独立 localStorage 命名空间，与学习端/宠物端隔离。
 * 既能在浏览器挂到 window.UserAdminCore，也能在 Node vm 测试中通过 context 读取。
 */
(function (root) {
  'use strict';
  const KEY = 'el_user_admin_state_v1';

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function today() {
    const d = new Date();
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function defaultClasses() {
    return [
      { id: 'cls_1', name: '七年级一班', grade: '七年级' },
      { id: 'cls_2', name: '七年级二班', grade: '七年级' },
      { id: 'cls_3', name: '八年级一班', grade: '八年级' }
    ];
  }

  function defaultState() {
    return {
      users: [],
      classes: defaultClasses(),
      audit: [],
      target: 'http://localhost:8000/#/home'
    };
  }

  let storage = (root && root.localStorage) || null;
  function load() {
    let s = null;
    if (storage) {
      try { s = JSON.parse(storage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    }
    if (!s || typeof s !== 'object') s = defaultState();
    if (!Array.isArray(s.users)) s.users = [];
    if (!Array.isArray(s.classes) || !s.classes.length) s.classes = defaultClasses();
    if (!Array.isArray(s.audit)) s.audit = [];
    if (!s.target) s.target = defaultState().target;
    return s;
  }

  let state = load();

  function save() {
    if (storage) {
      try { storage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }
  }
  function log(action, detail) {
    state.audit.unshift({ id: uid('log'), at: new Date().toISOString(), action: action, detail: detail || '' });
    if (state.audit.length > 500) state.audit.length = 500;
  }

  /* 账号字段：id, username, password, role(user|admin), className, grade, active, createdAt */
  function addUser(data) {
    const username = String(data.username || '').trim();
    if (!username) return { ok: false, error: '用户名不能为空' };
    if (!data.password) return { ok: false, error: '密码不能为空' };
    if (state.users.some(function (u) { return u.username === username; })) return { ok: false, error: '用户名已存在' };
    const cls = state.classes.find(function (c) { return c.id === data.classId; });
    const user = {
      id: uid('u'),
      username: username,
      password: String(data.password),
      role: ['user', 'admin'].indexOf(data.role) >= 0 ? data.role : 'user',
      classId: cls ? cls.id : '',
      className: cls ? cls.name : '',
      grade: cls ? cls.grade : (data.grade || ''),
      active: data.active !== false,
      createdAt: today()
    };
    state.users.push(user);
    log('创建账号', username + '（' + user.role + '）');
    save();
    return { ok: true, user: user };
  }

  function updateUser(id, patch) {
    const u = state.users.find(function (x) { return x.id === id; });
    if (!u) return { ok: false, error: '账号不存在' };
    if (patch.username && patch.username.trim() !== u.username) {
      if (state.users.some(function (x) { return x.username === patch.username.trim() && x.id !== id; })) {
        return { ok: false, error: '用户名已存在' };
      }
    }
    const allowed = ['username', 'role', 'classId', 'grade', 'active'];
    allowed.forEach(function (k) { if (patch[k] !== undefined) u[k] = patch[k]; });
    if (patch.classId !== undefined) {
      const cls = state.classes.find(function (c) { return c.id === patch.classId; });
      u.className = cls ? cls.name : '';
      u.grade = cls ? cls.grade : u.grade;
    }
    log('编辑账号', u.username);
    save();
    return { ok: true, user: u };
  }

  function deleteUser(id) {
    const u = state.users.find(function (x) { return x.id === id; });
    if (!u) return { ok: false, error: '账号不存在' };
    state.users = state.users.filter(function (x) { return x.id !== id; });
    log('删除账号', u.username);
    save();
    return { ok: true };
  }

  function resetPassword(id, password) {
    const u = state.users.find(function (x) { return x.id === id; });
    if (!u) return { ok: false, error: '账号不存在' };
    if (!password) return { ok: false, error: '新密码不能为空' };
    u.password = password;
    log('重置密码', u.username);
    save();
    return { ok: true };
  }

  function toggleActive(id) {
    const u = state.users.find(function (x) { return x.id === id; });
    if (!u) return { ok: false, error: '账号不存在' };
    u.active = !u.active;
    log(u.active ? '启用账号' : '停用账号', u.username);
    save();
    return { ok: true, active: u.active };
  }

  function addClass(name, grade) {
    name = String(name || '').trim();
    if (!name) return { ok: false, error: '班级名称不能为空' };
    if (state.classes.some(function (c) { return c.name === name; })) return { ok: false, error: '班级已存在' };
    const cls = { id: uid('cls'), name: name, grade: grade || '' };
    state.classes.push(cls);
    log('新增班级', name);
    save();
    return { ok: true, cls: cls };
  }

  function find(id) {
    return state.users.find(function (u) { return u.id === id; }) || null;
  }

  function setTarget(url) {
    state.target = url;
    save();
  }

  /* CSV 导入：表头 username,password,role,className,grade 或中文表头 */
  function parseCSV(text) {
    const lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lines.length) throw new Error('文件为空');
    function split(line) {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (ch === ',' && !q) { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out.map(function (x) { return x.trim(); });
    }
    const alias = {
      '用户名': 'username', 'username': 'username', '账号': 'username',
      '密码': 'password', 'password': 'password',
      '角色': 'role', 'role': 'role',
      '班级': 'className', 'classname': 'className', '班级名称': 'className',
      '年级': 'grade', 'grade': 'grade'
    };
    const header = split(lines[0]).map(function (h) { return alias[h.toLowerCase()] || alias[h] || h; });
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = split(lines[i]);
      const obj = {};
      header.forEach(function (h, idx) { obj[h] = cells[idx] || ''; });
      rows.push(obj);
    }
    return { header: header, rows: rows };
  }

  function csvTemplate() {
    return '用户名,密码,角色,班级,年级\n';
  }

  function importCSV(text) {
    const parsed = parseCSV(text);
    const results = { total: parsed.rows.length, added: 0, skipped: 0, errors: [] };
    parsed.rows.forEach(function (row, i) {
      if (!row.username) { results.skipped++; results.errors.push('第 ' + (i + 2) + ' 行：用户名为空'); return; }
      let classId = '';
      if (row.className) {
        let cls = state.classes.find(function (c) { return c.name === row.className; });
        if (!cls) {
          const created = addClass(row.className, row.grade || '');
          if (created.ok) classId = created.cls.id;
        } else classId = cls.id;
      }
      const r = addUser({
        username: row.username, password: row.password || '',
        role: row.role || 'user', classId: classId, grade: row.grade || ''
      });
      if (r.ok) results.added++;
      else { results.skipped++; results.errors.push('第 ' + (i + 2) + ' 行：' + r.error); }
    });
    save();
    return results;
  }

  function exportCSV() {
    const esc = function (v) {
      const s = String(v == null ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = ['用户名,密码,角色,班级,年级,状态'];
    state.users.forEach(function (u) {
      lines.push([u.username, u.password, u.role, u.className, u.grade, u.active ? '启用' : '停用'].map(esc).join(','));
    });
    return lines.join('\n');
  }

  /* 推送给学习端的账号包：只含学习端需要的字段，不含角色/审计等管理数据 */
  function exportAccounts(ids) {
    const list = (ids && ids.length ? state.users.filter(function (u) { return ids.indexOf(u.id) >= 0; }) : state.users);
    return list.filter(function (u) { return u.active; }).map(function (u) {
      return {
        id: u.id,
        name: u.username,
        password: u.password,
        role: u.role,
        className: u.className,
        grade: u.grade
      };
    });
  }

  const api = {
    KEY: KEY,
    state: function () { return state; },
    users: function () { return state.users.slice(); },
    classes: function () { return state.classes.slice(); },
    audit: function () { return state.audit.slice(); },
    find: find,
    addUser: addUser,
    updateUser: updateUser,
    deleteUser: deleteUser,
    resetPassword: resetPassword,
    toggleActive: toggleActive,
    addClass: addClass,
    setTarget: setTarget,
    parseCSV: parseCSV,
    csvTemplate: csvTemplate,
    importCSV: importCSV,
    exportCSV: exportCSV,
    exportAccounts: exportAccounts,
    reset: function () { state = defaultState(); save(); return state; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.UserAdminCore = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
