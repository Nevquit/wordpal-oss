/*
 * 统一管理后台鉴权 + 用户 API 数据层单元测试。
 * 覆盖：登录校验 admin、token 持久化、401/403 自动登出回调、账号/班级/审计 API、CSV 工具。
 * 运行：node tests/console-auth.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const storage = {};
const calls = [];
let meRole = 'admin';
let forceStatus = null;
function json(body, status) {
  return { ok: !status || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) };
}
function mockFetch(url, options) {
  calls.push({ url, options: options || {}, headers: (options && options.headers) || {} });
  if (forceStatus) return Promise.resolve(json({ error: { message: '失效' } }, forceStatus));
  if (url.endsWith('/auth/login')) {
    return Promise.resolve(json({ access_token: 'tok_admin', refresh_token: 'ref', role: meRole }));
  }
  if (url.endsWith('/auth/me')) {
    return Promise.resolve(json({ id: 'u1', username: 'admin', name: '管理员', role: meRole }));
  }
  if (url.endsWith('/users/classes/list')) {
    return Promise.resolve(json([{ id: 'c1', name: '七年级一班', grade: '七年级' }]));
  }
  if (url.endsWith('/users/classes') && (options || {}).method === 'POST') {
    return Promise.resolve(json({ id: 'c2', name: '新班', grade: '八年级' }, 201));
  }
  if (url.indexOf('/users/audit/logs') >= 0) {
    return Promise.resolve(json([{ id: 'l1', action: '创建账号', detail: 'u1', created_at: '2026-12-02T10:00:00' }]));
  }
  if (/\/users\/[^/]+\/reset-password$/.test(url)) {
    return Promise.resolve(json({ ok: true, data: { reset: 'u1' } }));
  }
  if (/\/users\/[^/]+$/.test(url) && (options || {}).method === 'PATCH') {
    return Promise.resolve(json({ id: 'u1', username: 'u1', name: 'u1', role: 'user', status: 'disabled', class_id: 'c1', grade: '七年级' }));
  }
  if (/\/users\/[^/]+$/.test(url) && (options || {}).method === 'DELETE') {
    return Promise.resolve(json({ ok: true, data: { deleted: 'u1' } }));
  }
  if (url.endsWith('/users') && (options || {}).method === 'POST') {
    return Promise.resolve(json({ id: 'u2', username: 'new', name: 'new', role: 'user', status: 'active' }, 201));
  }
  if (url.indexOf('/users?') >= 0 || url.endsWith('/users')) {
    return Promise.resolve(json([
      { id: 'u1', username: 'admin', name: '管理员', role: 'admin', status: 'active', class_id: 'c1', grade: '七年级', created_at: '2026-12-02T10:00:00' },
      { id: 'u2', username: 'demo', name: '体验', role: 'user', status: 'disabled', class_id: '', grade: '', created_at: '2026-12-01T10:00:00' }
    ]));
  }
  return Promise.resolve(json({ ok: true }));
}

const context = {
  console, Date, Math, JSON, Promise, encodeURIComponent,
  fetch: mockFetch,
  localStorage: {
    getItem(k) { return storage[k] || null; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
  }
};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'admin', 'auth.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'admin', 'user-core.js'), 'utf8'), context);
const Auth = context.AdminAuth;
const Users = context.ConsoleUsers;

async function main() {
  ok('AdminAuth 已挂载', !!Auth);
  ok('ConsoleUsers 已挂载', !!Users);
  ok('默认未登录', Auth.isAuthenticated() === false);

  let unauthorizedMsg = '';
  Auth.setUnauthorizedHandler(function (m) { unauthorizedMsg = m; });

  // 普通用户被拒
  meRole = 'user';
  let rejected = false;
  try { await Auth.login('demo', '123456'); } catch (e) { rejected = true; }
  ok('非 admin 登录被拒', rejected);
  ok('非 admin 不留会话', Auth.isAuthenticated() === false);

  // 管理员登录
  meRole = 'admin';
  const r = await Auth.login('admin', '123456', 'http://127.0.0.1:8080/api/v1');
  ok('管理员登录成功', r.ok && r.role === 'admin');
  ok('会话已保存', Auth.isAuthenticated() === true);
  ok('baseUrl 已更新', Auth.session().baseUrl.indexOf('127.0.0.1') >= 0);
  ok('token 写入 localStorage', !!storage[Auth.SKEY] && storage[Auth.SKEY].indexOf('tok_admin') >= 0);

  // 请求带 token
  calls.length = 0;
  await Auth.request('/health');
  ok('请求带 Bearer token', calls[0].headers.Authorization === 'Bearer tok_admin');

  // 用户列表映射
  const lr = await Users.listUsers();
  ok('用户列表成功', lr.ok && lr.data.length === 2);
  ok('字段映射 active', lr.data[0].active === true && lr.data[1].active === false);
  ok('字段映射 class_id', lr.data[0].classId === 'c1');
  ok('创建日期裁剪', lr.data[0].createdAt === '2026-12-02');

  // 筛选参数
  calls.length = 0;
  await Users.listUsers({ keyword: 'demo', role: 'user', status: 'disabled', classId: 'all' });
  const q = calls[0].url;
  ok('筛选 keyword', q.indexOf('keyword=demo') >= 0);
  ok('筛选 role', q.indexOf('role=user') >= 0);
  ok('筛选 status', q.indexOf('status=disabled') >= 0);
  ok('all 班级不带参数', q.indexOf('class_id') < 0);

  // 创建用户
  calls.length = 0;
  const cr = await Users.createUser({ username: 'new', password: '123456', role: 'user', classId: 'c1' });
  ok('创建用户成功', cr.ok && cr.data.id === 'u2');
  const cbody = JSON.parse(calls[0].options.body);
  ok('创建 payload 角色', cbody.role === 'user');
  ok('创建 payload class_id', cbody.class_id === 'c1');

  // 启停
  calls.length = 0;
  const tr = await Users.toggleActive('u1', true);
  ok('停用用户成功', tr.ok && tr.data.active === false);
  const tbody = JSON.parse(calls[0].options.body);
  ok('停用提交 status', tbody.status === 'disabled');

  // 班级与审计
  const clr = await Users.listClasses();
  ok('班级列表', clr.ok && clr.data.length === 1);
  const aur = await Users.listAudit(50);
  ok('审计列表', aur.ok && aur.data.length === 1);

  // CSV 工具
  const csv = Users.parseCSV('用户名,密码,角色,班级,年级\ntom,123,user,七年级一班,七年级');
  ok('CSV 解析', csv.rows.length === 1 && csv.rows[0].username === 'tom');
  ok('CSV 模板含角色', Users.csvTemplate().indexOf('角色') >= 0);
  const exported = Users.exportCSV(lr.data, clr.data);
  ok('CSV 导出不含密码表头', exported.indexOf('密码') < 0);
  ok('CSV 导出班级名', exported.indexOf('七年级一班') >= 0);

  // 401 自动登出
  forceStatus = 401;
  unauthorizedMsg = '';
  calls.length = 0;
  let expired = false;
  try { await Auth.request('/users'); } catch (e) { expired = true; }
  ok('401 抛错', expired);
  ok('401 触发登出回调', unauthorizedMsg.indexOf('失效') >= 0);
  ok('401 清空会话', Auth.isAuthenticated() === false);
  forceStatus = null;

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
