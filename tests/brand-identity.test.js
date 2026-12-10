/*
 * 品牌视觉统一单测：
 * 1) favicon 换成首页 logo 同款「戴耳机小圆头」、透明无底色方块，弃用旧紫色猫头；
 * 2) 首页/管理端/用户端三处 favicon 版本号刷新，避免浏览器缓存旧图标；
 * 3) 学习端「我的小伙伴」换成同款戴耳机小圆头，并加一本正在读的书。
 * 运行：node tests/brand-identity.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 品牌视觉统一单测 ===\n');

const favicon = read('favicon.svg');

/* ---------- 1. favicon = 戴耳机小圆头，无底色 ---------- */
ok('favicon 用首页 logo 绿圆头 #35d6a4', /#35d6a4/i.test(favicon));
ok('favicon 有蓝色耳机 #49b9f5', /#49b9f5/i.test(favicon));
ok('favicon 有耳机耳罩 rect', /<rect[^>]*rx="7"/.test(favicon));
ok('favicon 无铺满底色方块（透明底）', !/<rect[^>]*width="(120|100|200)"[^>]*height="(120|100|200)"/.test(favicon) && !/#ece5ff/i.test(favicon));
ok('favicon 弃用旧紫色猫头', !/#a98bff|#b9a2ff/i.test(favicon) && !/#ffc98a|#e8b87d/i.test(favicon));

/* ---------- 2. 三处版本号刷新 ---------- */
['index.html', 'admin/index.html', 'user-admin/index.html'].forEach(function (page) {
  const html = read(page);
  const m = html.match(/favicon\.svg\?v=(\d+[a-z]?)/);
  ok(page + ' favicon 版本号 >= 20261204', !!m && parseInt(m[1], 10) >= 20261204, m ? m[1] : 'no version');
});

/* ---------- 3. 我的小伙伴 = 戴耳机小圆头 + 读书 ---------- */
const pet = read('js/pet-bridge.js');
ok('小伙伴换绿圆头 #35d6a4', /#35d6a4/i.test(pet));
ok('小伙伴有蓝耳机 #49b9f5', /#49b9f5/i.test(pet));
ok('小伙伴弃用猫狗旧形象', !/#ffc98a|#e8b87d/i.test(pet));
ok('小伙伴重新设计为大头整体造型（data-pet-head=large）', /data-pet-head="large"/.test(pet));
ok('小伙伴有正在读的书（pet-book 图层 + 双页展开）', /class="pet-book"/.test(pet) && (pet.match(/class="pet-book-leaf"/g) || []).length >= 2);
ok('小伙伴双手捧着书读（pet-hands 图层）', /class="pet-hands"/.test(pet) && /class="pet-book"/.test(pet));
ok('读书表情有眼睛高光与腮红', /#ff8fa3/.test(pet) && /cx="76"/.test(pet) && /cx="124"/.test(pet));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
