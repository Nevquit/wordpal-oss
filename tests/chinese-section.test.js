/*
 * 语文栏目（独立 path）回归测试：
 * 1) 学习端侧栏有「语文」导航入口，指向独立 URL path /chinese/（真实跳转，非 hash 路由）；
 * 2) chinese/ 目录含栏目首页 index.html 与西游记知识点页 xiyouji-knowledge.html；
 * 3) 栏目首页列出各知识点、有返回词伴入口，且便于后续追加更多 HTML；
 * 4) 西游记知识点页自带「返回语文栏目」链接；
 * 5) nginx 配置把 /chinese/ alias 到静态目录，compose 挂载 ./chinese。
 * 运行：node tests/chinese-section.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = f => fs.existsSync(path.join(ROOT, f));

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 语文栏目独立页面回归测试 ===\n');

const app = read('js/app.js');

/* ---------- 1) 导航入口 ---------- */
const navLearn = (app.match(/const NAV_LEARN\s*=\s*\[[\s\S]*?\];/) || [''])[0];
ok('NAV_LEARN 含语文入口，指向独立 path /chinese/',
  /\{\s*key:\s*'chinese'[^\n]*label:\s*'语文'[^\n]*hash:\s*'\/chinese\/'/.test(navLearn),
  navLearn.slice(0, 400));
ok('语文入口 href 不以 # 开头（独立 path，非 SPA hash）',
  /hash:\s*'\/chinese\/'/.test(navLearn) && !/key:\s*'chinese'[^\n]*hash:\s*'#/.test(navLearn));

/* ---------- 2) 文件存在 ---------- */
ok('chinese/index.html 栏目首页存在', exists('chinese/index.html'));
ok('chinese/xiyouji-knowledge.html 西游记页存在', exists('chinese/xiyouji-knowledge.html'));
if (exists('chinese/xiyouji-knowledge.html')) {
  const xiyouji = read('chinese/xiyouji-knowledge.html');
  ok('西游记页是完整独立 HTML（含 DOCTYPE 与标题）',
    /<!DOCTYPE html>/i.test(xiyouji) && /西游记/.test(xiyouji) && xiyouji.length > 50000,
    'len=' + xiyouji.length);
  ok('西游记页有返回语文栏目链接 /chinese/',
    /href="\/chinese\/"/.test(xiyouji));
}

/* ---------- 3) 栏目首页可扩展 ---------- */
if (exists('chinese/index.html')) {
  const idx = read('chinese/index.html');
  ok('栏目首页列出西游记知识点页', /xiyouji-knowledge\.html/.test(idx));
  ok('栏目首页有返回词伴主站入口', /href="\/"/.test(idx));
  ok('栏目首页含「更多内容」扩展位说明', /更多|后续|即将|陆续|扩展/.test(idx));
}

/* ---------- 5) nginx / compose ---------- */
const nginx = read('nginx-locations.conf');
ok('nginx 有 /chinese/ 独立 location',
  /location\s+\^~\s+\/chinese\/\s*\{[\s\S]*?alias\s+\/srv\/wordpal\/chinese\//.test(nginx),
  (nginx.match(/location[^\n]*chinese[\s\S]{0,200}/) || [''])[0]);
const compose = read('docker-compose.yml');
ok('compose 挂载 ./chinese 静态目录',
  /\.\/chinese:\/srv\/wordpal\/chinese:ro/.test(compose));

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
