/*
 * 红点归位回归测试（红灯）：
 * 1. 消息入口无未读时不显示红点（msg-badge hidden）——保持原逻辑；
 * 2. 「邮箱未注册」提示点 email-dot 必须相对「设置」链接定位，不得浮到消息入口上方；
 * 3. 不能再用 .side-foot .email-dot { left/top } 把它钉在 side-foot 顶部（第一项=消息）。
 * 运行：node tests/email-dot-not-on-messages.test.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const app = read('js/app.js');
const base = read('css/base.css');
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = stripComments(base);

// 消息未读角标仍有 hidden 控制（无消息不显红点）
ok('消息角标无未读时带 hidden（保持原逻辑）',
  /msg-badge' \+ \(inboxUnread > 0 \? '' : ' hidden'\)/.test(app));
ok('轮询同步隐藏消息角标',
  /querySelectorAll\('\[data-msg-badge\]'\)[\s\S]{0,200}classList\.toggle\('hidden', unread <= 0\)/.test(app));

// email-dot 归属设置链接
ok('设置链接带 has-email-alert 定位上下文',
  /\.side-link\.has-email-alert\s*\{[^}]*position:\s*relative/.test(css),
  (css.match(/\.side-link\.has-email-alert\s*\{[^}]*\}/) || [''])[0]);
ok('email-dot 基础样式相对父元素右上角定位',
  /\.email-dot\s*\{[^}]*position:\s*absolute[^}]*top:\s*4px[^}]*right:\s*4px/.test(css),
  (css.match(/\.email-dot\s*\{[^}]*\}/) || [''])[0]);

// 关键：不得再钉在 side-foot 顶部（那正是消息入口上方）
const pinnedToFoot = /\.side-foot\s+\.email-dot\s*\{[^}]*left:/.test(css);
ok('email-dot 不再用 .side-foot .email-dot 钉在顶部', !pinnedToFoot,
  (css.match(/\.side-foot\s+\.email-dot\s*\{[^}]*\}/) || [''])[0]);
const pinnedCollapsed = /sidebar-collapsed[\s\S]{0,400}\.side-foot\s+\.email-dot\s*\{[^}]*left:/.test(css);
ok('折叠态 email-dot 也不再钉在 side-foot 顶部', !pinnedCollapsed);

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
