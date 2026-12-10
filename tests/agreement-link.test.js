/*
 * 用户协议有效跳转单测（Node + vm）。
 *  - 上传页勾选行的《用户协议》可点击跳转到协议全文页
 *  - 协议全文页展示 docs/用户协议.md 的全部九章与生效信息
 *  - 设置页 show-agreement 也指向协议全文
 * 运行：node tests/agreement-link.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const app = read('js/app.js');
const uc = read('js/user-content.js');
const md = read('docs/用户协议.md');

console.log('\n=== 用户协议有效跳转单测 ===\n');

/* ---------- 1. 源码接线 ---------- */
ok('上传页协议《用户协议》为可点击链接', /agreementHTML\(\)[\s\S]{0,400}href="#\/agreement"/.test(uc) ||
  /《用户协议》[\s\S]{0,60}href="#\/agreement"/.test(uc));
ok('用户内容模块暴露协议全文视图', /agreementFullView/.test(uc) && /agreementFullView:\s*agreementFullView/.test(uc));
ok('app 增加协议路由', /case 'agreement'/.test(app));
ok('show-agreement 指向协议全文页', /case 'show-agreement'[\s\S]{0,300}#\/agreement/.test(app));

/* ---------- 2. vm 运行时视图 ---------- */
const storage = {};
const ctx = {
  console, setTimeout, clearTimeout,
  localStorage: {
    getItem(k) { return storage[k] === undefined ? null : storage[k]; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
  },
  location: { hostname: 'localhost', hash: '#/home' },
  fetch() { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ data: {} })) }); }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('js/api-client.js'), ctx);
vm.runInContext(uc, ctx);
const UC = ctx.UserContent;

const up = UC.uploadView();
ok('上传视图协议行含可点击协议链接', /href="#\/agreement"[^>]*>《用户协议》/.test(up) || /《用户协议》<\/a>/.test(up));
ok('协议链接带跳转文案', up.indexOf('#/agreement') >= 0 && up.indexOf('《用户协议》') >= 0);

const full = UC.agreementFullView();
const chapters = ['一、适用范围', '二、服务性质', '三、你对上传内容的责任', '四、分享与导入',
  '五、个人主页', '六、版权投诉与删除', '七、免责声明', '八、协议的变更', '九、其他'];
chapters.forEach(function (c) {
  ok('协议全文含章节：' + c, full.indexOf(c) >= 0);
});
ok('协议全文含版本号', full.indexOf(UC.AGREEMENT_VERSION) >= 0);
ok('协议全文含生效日期', full.indexOf('2026-12-04') >= 0);
ok('协议全文含举报邮箱', full.indexOf('416449541@qq.com') >= 0);
ok('协议全文与 md 关键条款一致', full.indexOf('不创作、不提供') >= 0);
ok('协议全文含返回入口', /href="#\/(home|upload)"/.test(full));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
