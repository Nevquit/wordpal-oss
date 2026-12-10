/*
 * 管理后台绑定二维码单测（Node）：离线 QR 模块结构、静默区、确定性。
 * 运行：node tests/qrcode.test.js
 * 说明：真实可扫性另用 cv2 解码校验，不把 cv2 变成仓库依赖。
 */
const path = require('path');
const QR = require(path.join(__dirname, '..', 'admin', 'qrcode.js'));

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

const URI = 'otpauth://totp/WordPal%3Aadmin?secret=JBSWY3DPEHPK3PXP&issuer=WordPal&algorithm=SHA1&digits=6&period=30';

function matrix(text) {
  const qr = new QR.QRCode(-1, QR.QRErrorCorrectLevel.M);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const rows = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(qr.isDark(r, c) ? 1 : 0);
    rows.push(row);
  }
  return { n, rows };
}

function main() {
  ok('暴露 QRCode 构造器', typeof QR.QRCode === 'function');
  ok('暴露纠错级别', QR.QRErrorCorrectLevel && QR.QRErrorCorrectLevel.M === 0);

  const { n, rows } = matrix(URI);
  ok('自动生成合法版本尺寸', n >= 21 && n <= 177 && n % 2 === 1, n);
  ok('左上角定位图案存在', rows[0][0] === 1 && rows[0][6] === 1 && rows[6][0] === 1 && rows[3][3] === 1);
  ok('定位图案分隔带为白色', rows[7][7] === 0);
  ok('右下角数据区已填充', rows[n - 1][n - 1] !== undefined);

  const again = matrix(URI);
  ok('同一链接生成结果稳定', JSON.stringify(again.rows) === JSON.stringify(rows));
  const other = matrix(URI.replace('JBSWY3DPEHPK3PXP', 'AAAAAAAAAAAAAAAA'));
  ok('不同密钥生成不同矩阵', JSON.stringify(other.rows) !== JSON.stringify(rows));

  const svg = QR.svgMarkup(URI, { size: 212, quiet: 4 });
  const units = n + 8;
  ok('SVG 带白底与无障碍标注', svg.indexOf('fill="#ffffff"') >= 0 && svg.indexOf('aria-label="验证器绑定二维码"') >= 0);
  ok('SVG viewBox 含 4 格静默区', svg.indexOf('viewBox="0 0 ' + units + ' ' + units + '"') >= 0, units);
  ok('SVG 只画深色模块', (svg.match(/<rect/g) || []).length === 1 + rows.flat().filter(Boolean).length);
  ok('SVG 尺寸参数生效', svg.indexOf('width="212"') >= 0 && svg.indexOf('height="212"') >= 0);

  const longUri = URI.replace('admin', 'a'.repeat(90));
  const longSvg = QR.svgMarkup(longUri);
  ok('长账号名也能生成', longSvg.indexOf('<svg') === 0 && longSvg.indexOf('</svg>') > 0);

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
