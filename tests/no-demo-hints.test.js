/*
 * 登录页 demo 提示清理单测（Node + vm，无浏览器依赖）。
 * 覆盖：登录页不再展示 demo/123456 演示账号、连接弹窗不再有 demo 示例占位。
 * 运行：node tests/no-demo-hints.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

console.log('\n=== 登录页 demo 提示清理单测 ===\n');

// 定位 authView 函数体
const start = appSrc.indexOf('function authView()');
ok('authView 函数存在', start >= 0);
const nextFn = appSrc.indexOf('\n  function ', start + 10);
const authBody = appSrc.slice(start, nextFn > 0 ? nextFn : appSrc.length);

ok('登录页不含"演示账号"字样', authBody.indexOf('演示账号') < 0);
ok('登录页不含 demo 账号密码', !/demo\s*\/\s*123456/.test(authBody));
ok('登录页不含"服务端演示"', authBody.indexOf('服务端演示') < 0);
ok('登录页保留注册登录切换按钮', authBody.indexOf('toggle-auth') >= 0);
ok('登录页保留忘记密码按钮', authBody.indexOf('forgot-auth') >= 0);

// 连接弹窗占位符
ok('连接弹窗不含"例如 demo"占位符', appSrc.indexOf('placeholder="例如 demo"') < 0);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
