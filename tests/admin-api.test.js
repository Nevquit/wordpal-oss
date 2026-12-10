/*
 * 导入台服务端客户端单元测试：连接、管理员登录校验、教材入库 payload、错误处理。
 * 运行：node tests/admin-api.test.js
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
let importError = null;
function jsonResponse(body, status) {
  return { ok: status === undefined || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) };
}
function mockFetch(url, options) {
  calls.push({ url, options: options || {}, headers: (options && options.headers) || {} });
  if (url.endsWith('/health')) return Promise.resolve(jsonResponse({ status: 'ok' }));
  if (url.endsWith('/auth/login')) {
    return Promise.resolve(jsonResponse({ access_token: 'tok_admin', refresh_token: 'ref', user_id: 'u1', role: meRole }));
  }
  if (url.endsWith('/auth/me')) return Promise.resolve(jsonResponse({ id: 'u1', username: 'admin', name: '管理员', role: meRole }));
  if (url.endsWith('/textbooks/import')) {
    if (importError) return Promise.resolve(jsonResponse({ error: { message: importError } }, 403));
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ ok: true, data: { books: 1, units: 7, lessons: 7, items: 447 } })) });
  }
  if (url.endsWith('/textbooks')) return Promise.resolve(jsonResponse([{ id: 'bk1', title: '英语七上' }]));
  return Promise.resolve(jsonResponse({ ok: true }));
}

const context = {
  console, Date, Math, JSON, Promise,
  fetch: mockFetch,
  localStorage: {
    getItem(k) { return storage[k] || null; },
    setItem(k, v) { storage[k] = String(v); }
  }
};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'admin', 'api-client.js'), 'utf8'), context);
const api = context.AdminApi;

async function main() {
  ok('AdminApi 已挂载', !!api);
  ok('默认未启用', api.config().enabled === false);
  ok('默认 baseUrl 含 8080', api.config().baseUrl.indexOf('8080') >= 0);

  // 连接
  const conn = await api.connect('http://localhost:8080/api/v1');
  ok('连接成功', conn.ok === true);
  ok('连接后 enabled', api.config().enabled === true);

  // 未登录不能直接入库
  let rejected = false;
  try { await api.importBooks([{ title: 'T' }], 'append', 't'); } catch (e) { rejected = /管理员/.test(e.message); }
  ok('未登录入库被拒绝', rejected);

  // 管理员登录
  const login = await api.login('admin', 'pw123');
  ok('管理员登录成功', login.ok === true && login.role === 'admin');
  ok('登录后保存令牌', !!api.config().token);
  ok('登录后记录用户名', api.config().username === 'admin');

  // 入库 append
  const books = [{ title: '英语七上', units: [{ title: 'Unit 1', lessons: [{ title: 'L1', words: [{ en: 'hi', zh: '你好' }], phrases: [], sentences: [], texts: [] }] }] }];
  const result = await api.importBooks(books, 'append', '英语七上');
  ok('入库返回统计', result && result.data && result.data.books === 1);
  const importCall = calls.filter(c => c.url.endsWith('/textbooks/import')).pop();
  const body = JSON.parse(importCall.options.body);
  ok('payload 含 books', Array.isArray(body.books) && body.books.length === 1);
  ok('payload mode=append', body.mode === 'append');
  ok('payload 带 Bearer 令牌', importCall.headers.Authorization === 'Bearer tok_admin');

  // 入库 replace
  await api.importBooks(books, 'replace', '英语七上');
  const replaceBody = JSON.parse(calls.filter(c => c.url.endsWith('/textbooks/import')).pop().options.body);
  ok('payload mode=replace', replaceBody.mode === 'replace');

  // 非管理员登录被拒绝
  meRole = 'user';
  let roleErr = '';
  try { await api.login('someuser', 'pw'); } catch (e) { roleErr = e.message; }
  ok('非管理员登录被拒绝', /管理员/.test(roleErr));
  ok('非管理员令牌被清空', api.config().token === '');

  // 服务端返回错误时抛出
  meRole = 'admin';
  await api.login('admin', 'pw123');
  importError = '无权执行该操作';
  let importErr = '';
  try { await api.importBooks(books, 'append', 't'); } catch (e) { importErr = e.message; }
  ok('服务端错误被透传', importErr === '无权执行该操作');

  // listBooks
  const listed = await api.listBooks();
  ok('列出服务端教材', Array.isArray(listed) && listed.length === 1);

  // 断开
  api.disconnect();
  ok('断开后禁用', api.config().enabled === false && api.config().token === '');

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exitCode = fail ? 1 : 0;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
