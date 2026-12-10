/*
 * 手机 / iPad 响应式 UI 单测（静态样式断言）。
 * 运行：node tests/responsive-ui.test.js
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
function block(css, query) {
  const start = css.indexOf(query);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(open + 1, i); }
  }
  return '';
}

console.log('\n=== 手机 / iPad 响应式 UI 测试 ===\n');

const css = read('styles.css');
const html = read('index.html');

ok('viewport 包含 viewport-fit=cover', /viewport-fit=cover/.test(html));

const phone = block(css, '@media (max-width: 480px)');
ok('存在 480px 手机断点', !!phone);
if (phone) {
  ok('手机虚拟键盘按键触摸高度 44px', /\.vk-key[\s\S]{0,160}height:\s*44px/.test(phone));
  ok('手机输入框 16px 防 iOS 自动缩放', /\.input[\s\S]{0,200}font-size:\s*16px/.test(phone));
  ok('手机底部导航触摸目标不小于 44px', /\.bottom-nav a[\s\S]{0,160}min-height:\s*44px/.test(phone));
  ok('手机提示条避开底部导航', /\.toast[\s\S]{0,160}bottom:\s*calc\(/.test(phone));
  ok('手机页面底部留出安全区', /\.page[\s\S]{0,160}env\(safe-area-inset-bottom\)/.test(phone));
  ok('手机长句提示字号收敛', /\.prompt-main[\s\S]{0,120}font-size:\s*2[0-4]px/.test(phone));
}

const widePhone = block(css, '@media (max-width: 720px)');
ok('大屏手机键盘按键触摸高度 44px', /\.vk-key[\s\S]{0,160}height:\s*44px/.test(widePhone));
ok('大屏手机提示条避开底部导航', /\.toast[\s\S]{0,160}bottom:\s*calc\(/.test(widePhone));
ok('大屏手机页面留出安全区', /\.page[\s\S]{0,160}env\(safe-area-inset-bottom\)/.test(widePhone));

const ipad = block(css, '@media (min-width: 721px) and (max-width: 1024px)');
ok('存在 iPad 专用断点', !!ipad);
if (ipad) {
  ok('iPad 顶部导航不换行', /\.topnav[\s\S]{0,120}flex-wrap:\s*nowrap/.test(ipad));
  ok('iPad 四列网格降为两列', /\.grid-4[\s\S]{0,120}grid-template-columns:\s*repeat\(2/.test(ipad));
  ok('iPad 练习区加宽利用横屏', /\.practice-wrap[\s\S]{0,120}max-width:\s*8[0-9][0-9]px/.test(ipad));
  ok('iPad 不使用虚拟键盘（触屏断点统一隐藏）', /\.virtual-keyboard[\s\S]{0,120}display:\s*none/.test(block(css, '@media (max-width: 1024px), (pointer: coarse)')));
}

const landscape = block(css, '@media (max-height: 500px) and (orientation: landscape)');
ok('存在手机横屏断点', !!landscape);
if (landscape) {
  ok('横屏隐藏虚拟键盘释放高度', /\.virtual-keyboard[\s\S]{0,80}display:\s*none/.test(landscape));
  ok('横屏缩小顶部留白', /\.page[\s\S]{0,120}padding-top:\s*10px/.test(landscape));
}

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
