/*
 * 部署同源 API 基址单元测试：
 * 本地开发（localhost/127.0.0.1）继续用 8080；部署域名/IP 自动走同源 /api/v1，
 * 无 location 的 Node 测试环境保持旧默认值。
 * 运行：node tests/deploy-api-base.test.js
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
function context(location) {
  const ctx = {
    console, Date, Math, JSON, Promise, setTimeout, clearTimeout,
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    fetch() { return Promise.reject(new Error('no network in test')); },
    document: { addEventListener() {} }
  };
  if (location) ctx.location = location;
  ctx.window = ctx;
  vm.createContext(ctx);
  return ctx;
}
function load(rel, location) {
  const ctx = context(location);
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
  return ctx;
}

console.log('\n=== 部署同源 API 基址单元测试 ===\n');

const LOCAL = 'http://localhost:8080/api/v1';
const deployed = load('js/api-client.js', { hostname: '49.233.87.61', port: '8000' });
ok('学习端部署 IP 使用同源 API', deployed.ApiClient.DEFAULT_BASE === '/api/v1', deployed.ApiClient.DEFAULT_BASE);
ok('学习端部署域名使用同源 API', load('js/api-client.js', { hostname: 'wordpal.cloud', port: '' }).ApiClient.DEFAULT_BASE === '/api/v1');
ok('学习端 localhost 保持本地 8080', load('js/api-client.js', { hostname: 'localhost', port: '8000' }).ApiClient.DEFAULT_BASE === LOCAL);
ok('学习端 127.0.0.1 保持本地 8080', load('js/api-client.js', { hostname: '127.0.0.1', port: '8001' }).ApiClient.DEFAULT_BASE === LOCAL);
ok('学习端无 location 时回退旧默认值', load('js/api-client.js', null).ApiClient.DEFAULT_BASE === LOCAL);

const adminDeployed = load('admin/config.js', { hostname: 'wordpal.cloud', port: '' });
ok('管理端部署域名使用同源 API', adminDeployed.WORDPAL_API_BASE === '/api/v1', adminDeployed.WORDPAL_API_BASE);
ok('管理端部署 IP 使用同源 API', load('admin/config.js', { hostname: '49.233.87.61', port: '8000' }).WORDPAL_API_BASE === '/api/v1');
ok('管理端 localhost 保持本地 8080', load('admin/config.js', { hostname: 'localhost', port: '8001' }).WORDPAL_API_BASE === LOCAL);
ok('管理端无 location 时回退旧默认值', load('admin/config.js', null).WORDPAL_API_BASE === LOCAL);

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
