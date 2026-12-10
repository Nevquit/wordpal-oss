/*
 * 历史栏目（独立 path）回归测试：
 * 1) 学习端侧栏有「历史」导航入口，指向独立 URL path /history/（真实跳转，非 hash 路由）；
 * 2) history/ 目录含栏目首页与 4 个历史资料页；
 * 3) 栏目首页列出全部资料、有返回词伴入口，并便于后续追加 HTML；
 * 4) 每个资料页保留原有 A4 打印结构，且带有返回栏目链接（打印时隐藏）；
 * 5) nginx 配置把 /history/ alias 到静态目录，compose 挂载 ./history。
 * 运行：node tests/history-section.test.js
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

console.log('\n=== 历史栏目独立页面回归测试 ===\n');

const app = read('js/app.js');

/* ---------- 1) 导航入口 ---------- */
const navLearn = (app.match(/const NAV_LEARN\s*=\s*\[[\s\S]*?\];/) || [''])[0];
ok('NAV_LEARN 含历史入口，指向独立 path /history/',
  /\{\s*key:\s*'history'[^\n]*label:\s*'历史'[^\n]*hash:\s*'\/history\/'/.test(navLearn),
  navLearn.slice(0, 400));
ok('历史入口 href 不以 # 开头（独立 path，非 SPA hash）',
  /hash:\s*'\/history\/'/.test(navLearn) && !/key:\s*'history'[^\n]*hash:\s*'#/.test(navLearn));
ok('历史入口使用独立图标 hourglass',
  /key:\s*'history'[^\n]*icon:\s*'hourglass'/.test(navLearn) && /hourglass:\s*'<path/.test(app));

/* ---------- 2) 文件存在 ---------- */
const pages = {
  'timeline.html': ['时间轴', '七年级上册中国历史时间轴'],
  'contents-notes.html': ['目录笔记', '七年级上册历史'],
  'lesson1-qa.html': ['第1课', '七年级上册历史'],
  'lesson2-qa.html': ['第2课', '七年级上册历史']
};
ok('history/index.html 栏目首页存在', exists('history/index.html'));
Object.keys(pages).forEach(function (name) {
  ok('history/' + name + ' 存在', exists('history/' + name));
});

/* ---------- 3) 文件原样保留 + 返回入口 ---------- */
Object.keys(pages).forEach(function (name) {
  if (!exists('history/' + name)) return;
  const html = read('history/' + name);
  ok(name + ' 仍是完整独立 HTML 且保留 A4 打印样式',
    /<!DOCTYPE html>/i.test(html) && /@page/.test(html) && /210mm/.test(html) && html.length > 5000,
    'len=' + html.length);
  ok(name + ' 有返回历史栏目链接 /history/',
    /href="\/history\/"[^>]*class="wp-back"/.test(html));
  ok(name + ' 的返回链接打印时隐藏，不破坏 A4 版面',
    /\.wp-back\s*\{[^}]*position:fixed/.test(html) && /@media\s+print\s*\{\s*\.wp-back\s*\{\s*display:none/.test(html));
  ok(name + ' 标题内容对应', html.indexOf(pages[name][0]) >= 0, pages[name][0]);
});

/* ---------- 4) 栏目首页可扩展 ---------- */
if (exists('history/index.html')) {
  const idx = read('history/index.html');
  Object.keys(pages).forEach(function (name) {
    ok('栏目首页列出 ' + name, idx.indexOf(name) >= 0);
  });
  ok('栏目首页有返回词伴主站入口', /href="\/"/.test(idx));
  ok('栏目首页含「更多内容」扩展位说明', /更多|后续|即将|陆续|扩展/.test(idx));
  ok('栏目首页提示可打印 A4', /打印|A4/.test(idx));
}

/* ---------- 5) nginx / compose ---------- */
const nginx = read('nginx-locations.conf');
ok('nginx 有 /history/ 独立 location',
  /location\s+\^~\s+\/history\/\s*\{[\s\S]*?alias\s+\/srv\/wordpal\/history\//.test(nginx),
  (nginx.match(/location[^\n]*history[\s\S]{0,200}/) || [''])[0]);
const compose = read('docker-compose.yml');
ok('compose 挂载 ./history 静态目录',
  /\.\/history:\/srv\/wordpal\/history:ro/.test(compose));

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
