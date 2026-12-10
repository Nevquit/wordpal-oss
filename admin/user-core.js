/* 统一管理后台 · 用户数据层（后端 API 版）。
 * 所有账号/班级/审计读写都走 AdminAuth.request（自动带 admin token）。
 * 保持与旧 user-admin/core.js 相近的返回形状，便于 UI 迁移。
 * 浏览器挂 window.ConsoleUsers；Node vm 测试通过 context.ConsoleUsers 读取。
 */
(function (root) {
  'use strict';
  function auth() { return root.AdminAuth; }
  function ok(data) { return Promise.resolve({ ok: true, data: data }); }
  function fail(e) { return Promise.resolve({ ok: false, error: (e && e.message) || '请求失败' }); }
  function req(path, options) {
    const a = auth();
    if (!a) return fail(new Error('鉴权模块未加载'));
    return a.request(path, options).then(ok).catch(fail);
  }
  function body(o) { return JSON.stringify(o); }

  /* 后端 UserOut: id/username/name/role/status(active|disabled)/class_id/grade/... */
  function toView(u) {
    return {
      id: u.id,
      username: u.username,
      name: u.name || u.username,
      role: u.role,
      active: u.status !== 'disabled',
      status: u.status,
      classId: u.class_id || '',
      className: u.class_name || '',
      grade: u.grade || '',
      createdAt: (u.created_at || '').slice(0, 10),
      lastLoginAt: u.last_login_at || ''
    };
  }

  function listUsers(params) {
    const q = [];
    if (params && params.keyword) q.push('keyword=' + encodeURIComponent(params.keyword));
    if (params && params.role && params.role !== 'all') q.push('role=' + encodeURIComponent(params.role));
    if (params && params.status && params.status !== 'all') q.push('status=' + encodeURIComponent(params.status));
    if (params && params.classId && params.classId !== 'all') q.push('class_id=' + encodeURIComponent(params.classId));
    q.push('limit=200');
    return req('/users?' + q.join('&')).then(function (r) {
      if (!r.ok) return r;
      return ok((r.data || []).map(toView));
    });
  }
  function createUser(data) {
    return req('/users', {
      method: 'POST',
      body: body({
        username: String(data.username || '').trim(),
        password: String(data.password || ''),
        name: data.name || data.username,
        role: data.role === 'admin' ? 'admin' : 'user',
        grade: data.grade || null,
        class_id: data.classId || null
      })
    });
  }
  function updateUser(id, patch) {
    const p = {};
    if (patch.username !== undefined) p.name = patch.username;
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.role !== undefined) p.role = patch.role;
    if (patch.classId !== undefined) p.class_id = patch.classId || null;
    if (patch.grade !== undefined) p.grade = patch.grade || null;
    if (patch.active !== undefined) p.status = patch.active ? 'active' : 'disabled';
    return req('/users/' + encodeURIComponent(id), { method: 'PATCH', body: body(p) }).then(function (r) {
      if (!r.ok) return r;
      return ok(toView(r.data));
    });
  }
  function toggleActive(id, active) {
    return updateUser(id, { active: !active });
  }
  function deleteUser(id) {
    return req('/users/' + encodeURIComponent(id), { method: 'DELETE' });
  }
  function resetPassword(id, password) {
    return req('/users/' + encodeURIComponent(id) + '/reset-password', {
      method: 'POST', body: body({ password: String(password || '') })
    });
  }

  function listClasses() {
    return req('/users/classes/list');
  }
  function createClass(name, grade) {
    return req('/users/classes', { method: 'POST', body: body({ name: name, grade: grade || '' }) });
  }
  function deleteClass(id) {
    return req('/users/classes/' + encodeURIComponent(id), { method: 'DELETE' });
  }
  function listAudit(limit) {
    return req('/users/audit/logs?limit=' + (limit || 100));
  }

  /* CSV 工具：保留解析/模板/导出能力（纯本地，不写库） */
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
      '姓名': 'name', 'name': 'name',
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
    return '用户名,姓名,密码,角色,班级,年级\n';
  }
  function exportCSV(users, classes) {
    const esc = function (v) {
      const s = String(v == null ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const clsName = {};
    (classes || []).forEach(function (c) { clsName[c.id] = c.name; });
    const lines = ['用户名,姓名,角色,班级,年级,状态'];
    (users || []).forEach(function (u) {
      lines.push([u.username, u.name, u.role, clsName[u.classId] || u.className || '', u.grade,
        u.active ? '启用' : '停用'].map(esc).join(','));
    });
    return lines.join('\n');
  }
  /* 批量导入：逐条调后端创建，返回统计 */
  function importCSV(text, classes) {
    let parsed;
    try { parsed = parseCSV(text); } catch (e) { return Promise.resolve({ ok: false, error: e.message }); }
    const results = { total: parsed.rows.length, added: 0, skipped: 0, errors: [] };
    const clsByName = {};
    (classes || []).forEach(function (c) { clsByName[c.name] = c.id; });
    function next(i) {
      if (i >= parsed.rows.length) return Promise.resolve(results);
      const row = parsed.rows[i];
      if (!row.username) {
        results.skipped++; results.errors.push('第 ' + (i + 2) + ' 行：用户名为空');
        return next(i + 1);
      }
      return createUser({
        username: row.username, name: row.name || row.username, password: row.password || '',
        role: row.role === 'admin' ? 'admin' : 'user',
        classId: clsByName[row.className] || '', grade: row.grade || ''
      }).then(function (r) {
        if (r.ok) results.added++;
        else { results.skipped++; results.errors.push('第 ' + (i + 2) + ' 行：' + r.error); }
        return next(i + 1);
      });
    }
    return next(0);
  }

  const api = {
    listUsers: listUsers, createUser: createUser, updateUser: updateUser,
    toggleActive: toggleActive, deleteUser: deleteUser, resetPassword: resetPassword,
    listClasses: listClasses, createClass: createClass, deleteClass: deleteClass,
    listAudit: listAudit, parseCSV: parseCSV, csvTemplate: csvTemplate,
    exportCSV: exportCSV, importCSV: importCSV, toView: toView
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ConsoleUsers = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
