/*
 * favicon 单元测试：三个页面都引用图标，图标文件存在且为合法 SVG，
 * Nginx 静态挂载覆盖该图标。
 * 运行：node tests/favicon.test.js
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

console.log('\n=== favicon 单元测试 ===\n');

const icon = read('favicon.svg');
ok('favicon.svg 存在且是 SVG', /^<svg[\s>]/.test(icon.trim()) && /<\/svg>$/.test(icon.trim()));
ok('favicon 使用首页 logo 同款绿圆头+蓝耳机', /#35d6a4/i.test(icon) && /#49b9f5/i.test(icon));
/* 图形撑满画布：viewBox 收紧到图形边界（不再是 0 0 100 100 的大留白），标签页里显示更大。 */
const vb = (icon.match(/viewBox="[\d.\s-]+"/) || [''])[0];
const vbNums = vb.replace(/viewBox="|"/g, '').trim().split(/[\s]+/).map(Number);
ok('favicon 图形撑满画布（viewBox 宽高 <= 96，放大显示）', vbNums.length === 4 && vbNums[2] <= 96 && vbNums[3] <= 96, vb);

['index.html', 'admin/index.html', 'user-admin/index.html'].forEach(function (page) {
  const html = read(page);
  ok(page + ' 引用 favicon', /<link[^>]+rel=["']icon["'][^>]+favicon\.svg/.test(html) ||
    /<link[^>]+favicon\.svg[^"']*["'][^>]+rel=["']icon["']/.test(html));
});

const compose = read('docker-compose.yml');
ok('Nginx 挂载 favicon 到静态目录', /\.\/favicon\.svg:\/srv\/wordpal\/web\/favicon\.svg/.test(compose));
ok('Nginx 挂载 css 目录（主题皮肤层）', /\.\/css:\/srv\/wordpal\/web\/css/.test(compose));

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
