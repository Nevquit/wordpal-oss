/*
 * 用户内容模块单测：访问策略、可见性、视图渲染、导入重编号、协议留痕。
 * 运行：node tests/user-content.test.js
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
function jsonResponse(body, status) {
  return { ok: status === undefined || status < 400, status: status || 200, text: () => Promise.resolve(JSON.stringify(body)) };
}

const storage = {};
const calls = [];
const ctx = {
  console: console,
  setTimeout: setTimeout, clearTimeout: clearTimeout,
  localStorage: {
    getItem: function (k) { return storage[k] === undefined ? null : storage[k]; },
    setItem: function (k, v) { storage[k] = String(v); },
    removeItem: function (k) { delete storage[k]; }
  },
  location: { hostname: 'localhost', hash: '#/home' },
  fetch: function (url, options) {
    calls.push({ url: url, options: options || {} });
    if (url.indexOf('/user-content/shared') >= 0) {
      return Promise.resolve(jsonResponse({ data: { items: [
        { id: 'ub1', title: '公开教材', owner_id: 'u2', subtitle: 'S', price: 0, visibility: 'public', status: 'published', downloads: 2 },
        { id: 'ub2', title: '私有教材', owner_id: 'u2', price: 0, visibility: 'private', status: 'published', downloads: 0 },
        { id: 'ub3', title: '付费教材', owner_id: 'u2', price: 10, visibility: 'public', status: 'published', downloads: 0 }
      ] } }));
    }
    if (url.indexOf('/user-content/report-contact') >= 0) {
      return Promise.resolve(jsonResponse({ data: { email: 'a@b.com', qq: '123' } }));
    }
    if (url.indexOf('/user-content/books/ub1/import') >= 0) {
      return Promise.resolve(jsonResponse({ data: { book_id: 'bk_x', title: 'T', price: 0, payload: {
        title: 'T', units: [{ id: 'same_u', title: 'U', lessons: [{ id: 'same_l', title: 'L', words: [
          { id: 'same_w', en: 'hi', zh: '嗨' } ], phrases: [], sentences: [], texts: [] }] }]
      } } }));
    }
    if (url.indexOf('/user-content/submissions') >= 0 && (!options || options.method === 'POST')) {
      return Promise.resolve(jsonResponse({ data: { id: 'sub1', status: 'pending', agreement_version: 'v1.0' } }, 201));
    }
    return Promise.resolve(jsonResponse({ data: {} }));
  }
};
ctx.window = ctx;

vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'api-client.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'user-content.js'), 'utf8'), ctx);

const UC = ctx.UserContent;
const cfgKey = Object.keys(storage).find(function (k) { return k.indexOf('wordpal') >= 0 && k.indexOf('config') >= 0; });
storage['wordpal_api_config'] = JSON.stringify({ enabled: true, baseUrl: 'http://localhost:8080/api/v1', token: 'tok' });
// api-client 用自身配置键；直接调 connect 保证配置写入其约定的 key
ctx.ApiClient.connect('http://localhost:8080/api/v1').then(function () {
  return ctx.ApiClient.login('stu', 'pw');
}).then(function () {
  console.log('用户内容模块单测：');

  // 1. 协议版本与文案
  ok('协议版本 v1.0', UC.AGREEMENT_VERSION === 'v1.0');
  ok('协议含举报邮箱与QQ', UC.agreementText().indexOf('416449541@qq.com') >= 0 && UC.agreementText().indexOf('416449541') >= 0);

  // 2. 分享列表纯过滤
  ok('公开免费已发布教材可见', UC.canShowInShared({ status: 'published', visibility: 'public', price: 0 }));
  ok('私有教材不可见', !UC.canShowInShared({ status: 'published', visibility: 'private', price: 0 }));
  ok('付费教材不可见', !UC.canShowInShared({ status: 'published', visibility: 'public', price: 10 }));

  // 3. 视图渲染
  const sv = UC.sharedView([
    { id: 'ub1', title: '公开教材', owner_id: 'u2', subtitle: 'S', price: 0, visibility: 'public', status: 'published', downloads: 2 },
    { id: 'ub2', title: '私有教材', owner_id: 'u2', price: 0, visibility: 'private', status: 'published', downloads: 0 }
  ]);
  ok('分享视图只显示公开教材', sv.indexOf('公开教材') >= 0 && sv.indexOf('私有教材') < 0);
  ok('分享视图含导入按钮', sv.indexOf('data-action="shared-import"') >= 0);
  ok('上传视图含模板下载', UC.uploadView().indexOf('download-template') >= 0 && UC.uploadView().indexOf('upload-agree') >= 0);
  ok('上传视图含可见性单选（公开/私有）', (function () {
    const uv = UC.uploadView();
    return uv.indexOf('name="upload-visibility"') >= 0 && uv.indexOf('value="public"') >= 0 && uv.indexOf('value="private"') >= 0;
  })());
  ok('上传视图可见性文案含公开所有人可见与仅自己可见', (function () {
    const uv = UC.uploadView();
    return uv.indexOf('所有人可见') >= 0 && uv.indexOf('仅自己可见') >= 0;
  })());
  ok('上传只支持 JSON 模板（无 CSV 模板入口）', (function () {
    const uv = UC.uploadView();
    return uv.indexOf('data-format="json"') >= 0 && uv.indexOf('data-format="csv"') < 0 && uv.indexOf('CSV 模板') < 0;
  })());
  ok('上传文件选择只接受 .json', /accept=["'][^"']*\.json[^"']*["']/.test(UC.uploadView()) && UC.uploadView().indexOf('.csv') < 0);
  ok('举报视图含联系方式', UC.reportView({ email: 'a@b.com', qq: '123' }).indexOf('a@b.com') >= 0);

  // 4. 导入重编号：不同教材同 ID 互不覆盖
  const src = { title: 'T', units: [{ id: 'same_u', title: 'U', lessons: [{ id: 'same_l', title: 'L', words: [
    { id: 'same_w', en: 'hi', zh: '嗨' } ], phrases: [], sentences: [], texts: [] }] }] };
  const a = UC.reidPayload(src, 'bk_a'), b = UC.reidPayload(src, 'bk_b');
  ok('重编号后教材ID不同', a.id === 'bk_a' && b.id === 'bk_b');
  ok('重编号后词条ID不同', a.units[0].lessons[0].words[0].id !== b.units[0].lessons[0].words[0].id);
  ok('重编号不改原对象', src.units[0].id === 'same_u');

  // 5. API 走统一检查点并带协议版本
  UC.submitBook('T', src, 'v1.0', 'private').then(function (d) {
    ok('提交上传返回 pending', d.status === 'pending');
    const last = calls[calls.length - 1];
    ok('提交带协议版本', JSON.parse(last.options.body).agreement_version === 'v1.0');
    ok('提交携带选择的可见范围 private', JSON.parse(last.options.body).visibility === 'private');
    return UC.importFlow('ub1');
  }).then(function (result) {
    ok('导入走统一检查点返回 payload', result.payload && result.payload.units.length === 1);
    const importCall = calls.find(function (c) { return c.url.indexOf('/books/ub1/import') >= 0; });
    ok('导入使用 POST 且无旁路', !!importCall && importCall.options.method === 'POST');
    return UC.reportContact();
  }).then(function (contact) {
    ok('举报联系方式来自服务端', contact.email === 'a@b.com' && contact.qq === '123');
    console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
    if (fail) process.exit(1);
  }).catch(function (err) {
    console.log('  FAIL  异步流程 -> ' + err.message);
    process.exit(1);
  });
}).catch(function (err) {
  console.log('初始化失败：' + err.message);
  process.exit(1);
});
