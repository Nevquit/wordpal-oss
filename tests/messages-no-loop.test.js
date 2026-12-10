/*
 * 消息页无限渲染循环回归测试（红灯）：
 * 进入消息页后页面卡死、点击无响应，根因是 render()→pollInbox()→render() 无限递归。
 * 修复约束：
 * 1. render() 的 messages 分支不再直接调 pollInbox；
 * 2. pollInbox 仅在消息数据指纹变化时重绘，数据无变化不 render；
 * 3. 进入消息页（hashchange）时主动拉取一次，保证列表新鲜。
 * 运行：node tests/messages-no-loop.test.js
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

console.log('\n=== 消息页渲染循环回归测试 ===\n');

const app = read('js/app.js');

/* ---------- 1. 断开 render → pollInbox 递归源头 ---------- */
ok('render 消息分支不直接调用 pollInbox', !/case 'messages':\s*pollInbox\([^)]*\);\s*body/.test(app));
ok('render 消息分支仅渲染视图', /case 'messages':\s*body = messagesView\(\);\s*break;/.test(app));

/* ---------- 2. pollInbox 仅数据变化时重绘 ---------- */
ok('存在消息数据指纹函数', /function inboxFingerprint\s*\(/.test(app));
ok('pollInbox 比较新旧指纹', /inboxFingerprint\([^)]*\)/.test(app) && /!==\s*prevFingerprint|prevFingerprint\s*!==/.test(app));
ok('pollInbox 仅指纹变化时才 render',
  /if \(nextFingerprint\s*!==\s*prevFingerprint(\s*\|\|\s*myChanged)?\)\s*render\(\)/.test(app));

/* ---------- 3. 进入消息页主动拉取一次 ---------- */
ok('hashchange 进入消息页拉取一次', /hashchange[\s\S]{0,400}pollInbox\(false\)/.test(app));

/* ---------- 4. 轮询定时器仍在 ---------- */
ok('仍保留定时轮询', /setInterval\(function \(\) \{ pollInbox\(true\); \}, 15000\)/.test(app));

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
