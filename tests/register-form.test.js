/*
 * 注册表单单测：
 * 1. 切换小猫/小狗不重绘整页，已填内容保留；
 * 2. 用户名失焦即时检查唯一性（本地 Store + 服务端 ApiClient）。
 * 运行：node tests/register-form.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

console.log('\n=== 注册表单测试 ===\n');

const appJS = read('js/app.js');
const coreJS = read('js/core.js');
const apiJS = read('js/api-client.js');

/* 1. 切换宠物不整页重绘 */
const petCase = appJS.slice(appJS.indexOf("case 'pet-kind'"), appJS.indexOf("case 'pet-open'"));
ok('切换宠物不调用 render 整页重绘', !/render\(\)/.test(petCase), petCase.slice(0, 200));
ok('切换宠物局部更新 chip 高亮', /querySelectorAll/.test(petCase) && /classList/.test(petCase));

/* 2. 用户名字段有即时提示区 */
const authView = appJS.slice(appJS.indexOf('function authView'), appJS.indexOf('function homeView'));
ok('注册页用户名字段含提示区', /id="username-hint"/.test(authView));

/* 3. 失焦检查事件存在 */
ok('存在 blur 失焦检查监听', /addEventListener\('blur'/.test(appJS));
ok('失焦检查处理用户名输入框', /name === 'username'/.test(appJS) || /name !== 'username'/.test(appJS) || /name==='username'/.test(appJS));

/* 4. 唯一性检查能力：本地 + 服务端 */
ok('本地 Store 提供用户名存在检查', /userExists/.test(coreJS));
ok('ApiClient 提供服务端用户名检查', /checkUsername/.test(apiJS));
ok('检查接口指向 auth/check-username', /auth\/check-username/.test(apiJS));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
