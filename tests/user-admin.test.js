/*
 * 用户管理台单元测试（Node，纯逻辑，无浏览器依赖）
 * 覆盖：账号 CRUD、班级分配、密码重置、启停、CSV 模板/解析/导入/导出、审计、推送数据过滤。
 * 运行：node tests/user-admin.test.js
 */
const Core = require('../user-admin/core.js');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 用户管理台单元测试 ===\n');

/* 1. 初始化与默认数据 */
Core.reset();
ok('初始账号列表为空', Core.users().length === 0);
ok('内置默认班级', Core.classes().length >= 3);
ok('默认推送目标为 8000', /localhost:8000/.test(Core.state().target));

/* 2. 新增账号 + 校验 */
{
  const cls = Core.classes()[0];
  const r = Core.addUser({ username: 'xiaoming', password: '111', role: 'user', classId: cls.id });
  ok('新增账号成功', r.ok && !!r.user.id);
  ok('班级信息正确写入', r.user.className === cls.name && r.user.grade === cls.grade);
  const dup = Core.addUser({ username: 'xiaoming', password: '222' });
  ok('重复用户名被拒绝', !dup.ok && /已存在/.test(dup.error));
  const empty = Core.addUser({ username: '   ' });
  ok('空用户名被拒绝', !empty.ok);
  const noPwd = Core.addUser({ username: 'noname', role: 'hacker' });
  ok('缺少密码的账号被拒绝', !noPwd.ok && /密码/.test(noPwd.error));
  const def = Core.addUser({ username: 'noname', password: 'pw', role: 'hacker' });
  ok('非法角色回落为 user', def.ok && def.user.role === 'user');
}

/* 3. 编辑账号与班级联动 */
{
  const u = Core.users()[0];
  const otherCls = Core.classes().find(function (c) { return c.id !== u.classId; });
  const r = Core.updateUser(u.id, { username: 'xiaoming2', classId: otherCls.id, role: 'admin' });
  ok('编辑账号成功', r.ok);
  const after = Core.find(u.id);
  ok('用户名已更新', after.username === 'xiaoming2');
  ok('角色已更新', after.role === 'admin');
  ok('班级联动更新', after.className === otherCls.name && after.grade === otherCls.grade);
}

/* 4. 密码重置与启停 */
{
  const u = Core.users()[0];
  ok('重置密码成功', Core.resetPassword(u.id, 'newpass').ok && Core.find(u.id).password === 'newpass');
  ok('空密码被拒绝', !Core.resetPassword(u.id, '').ok);
  const before = Core.find(u.id).active;
  const t = Core.toggleActive(u.id);
  ok('启停切换生效', t.ok && Core.find(u.id).active === !before);
}

/* 5. 删除账号 */
{
  const u = Core.users()[0];
  ok('删除账号成功', Core.deleteUser(u.id).ok && !Core.find(u.id));
  ok('删除不存在账号失败', !Core.deleteUser('not_exist').ok);
}

/* 6. CSV 模板与解析 */
{
  const tpl = Core.csvTemplate();
  ok('CSV 模板含表头', /用户名,密码,角色,班级,年级/.test(tpl));
  const parsed = Core.parseCSV(tpl);
  ok('模板仅含表头，无演示账号', parsed.rows.length === 0, 'rows=' + parsed.rows.length);
  ok('中文表头映射为 username', parsed.header.indexOf('username') >= 0);
  const quoted = Core.parseCSV('用户名,密码\n"zhang, san",123\n');
  ok('引号内逗号正确解析', quoted.rows[0].username === 'zhang, san');
}

/* 7. CSV 批量导入 */
{
  Core.reset();
  const csv = '用户名,密码,角色,班级,年级\na1,111,user,测试班,七年级\na2,222,admin,,八年级\n,333,user,,\na1,444,user,,\n';
  const r = Core.importCSV(csv);
  ok('导入总数正确', r.total === 4, 'total=' + r.total);
  ok('成功新增 2 个', r.added === 2, 'added=' + r.added);
  ok('跳过 2 个（空用户名+重复）', r.skipped === 2, 'skipped=' + r.skipped);
  ok('错误提示含行号', r.errors.some(function (e) { return /第 4 行/.test(e); }), JSON.stringify(r.errors));
  ok('自动创建班级', Core.classes().some(function (c) { return c.name === '测试班'; }));
}

/* 8. CSV 导出 */
{
  const csv = Core.exportCSV();
  ok('导出含表头', /用户名,密码,角色/.test(csv));
  ok('导出含账号 a1', /a1/.test(csv));
}

/* 9. 推送数据过滤 */
{
  Core.reset();
  Core.addUser({ username: 'u_active', password: 'p1', role: 'user' });
  const disabled = Core.addUser({ username: 'u_disabled', password: 'p2', role: 'user' });
  Core.toggleActive(disabled.user.id);
  Core.addClass('班级X', '九年级');
  const withClass = Core.addUser({ username: 'u_class', password: 'p3', role: 'admin', classId: Core.classes().find(function (c) { return c.name === '班级X'; }).id });
  const accounts = Core.exportAccounts();
  ok('停用账号不推送', !accounts.some(function (a) { return a.name === 'u_disabled'; }));
  ok('启用账号推送', accounts.some(function (a) { return a.name === 'u_active'; }));
  ok('推送字段精简（仅学习端所需）', accounts[0].id && accounts[0].name && accounts[0].password !== undefined);
  ok('推送含班级年级', accounts.some(function (a) { return a.className === '班级X' && a.grade === '九年级'; }));
  const one = Core.exportAccounts([withClass.user.id]);
  ok('按 ID 定向推送', one.length === 1 && one[0].name === 'u_class');
}

/* 10. 审计记录 */
{
  Core.reset();
  Core.addUser({ username: 'audit_me', password: 'x' });
  const logs = Core.audit();
  ok('操作写入审计', logs.length >= 1 && /创建账号/.test(logs[0].action));
  Core.resetPassword(Core.users()[0].id, 'y');
  ok('密码重置写入审计', Core.audit().some(function (l) { return /重置密码/.test(l.action); }));
}

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
