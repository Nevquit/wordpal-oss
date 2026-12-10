/*
 * 单词背诵模块测试：离线音节表 + 按读音分块 + 音标同色对照。
 * 1) 表级：真实 js/syllables-data.js 覆盖教材/大词库，textbook 校正为 text/book；
 * 2) 算法级：真实 js/recite.js 查表、回退、音标按段数切分、颜色一一对应；
 * 3) 源码级：路由 / 导航 / 单词学习页入口 / 主题令牌 / 资源版本接线完整；
 * 4) 行为级：注入真实 reciteView，断言渲染出的分块与图例。
 * 运行：node tests/recite-syllable.test.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing function ' + name);
  let i = src.indexOf('{', start), depth = 0, str = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (str) { if (c === '\\') { i++; continue; } if (c === str) str = null; continue; }
    if (c === '"' || c === "'" || c === '`') { str = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced function ' + name);
}

console.log('\n=== 单词背诵：离线音节表 + 读音分块 + 音标颜色对照 ===\n');

const reciteSrc = read('js/recite.js');
const tableSrc = read('js/syllables-data.js');
const patchSrc = read('js/ipa-patch-data.js');
const patchBuildSrc = read('scripts/build_ipa_patch.py');
const app = read('js/app.js');
const baseCss = read('css/base.css');
const classicCss = read('css/themes/classic.css');
const jadeCss = read('css/themes/jade.css');
const indexHtml = read('index.html');
const buildSrc = read('scripts/build_syllables.py');

/* ---------- 表级：加载真实离线音节表 ---------- */
const sctx = { console };
sctx.window = sctx;
vm.createContext(sctx);
vm.runInContext(tableSrc, sctx, { filename: 'js/syllables-data.js' });
vm.runInContext(patchSrc, sctx, { filename: 'js/ipa-patch-data.js' });
vm.runInContext(reciteSrc, sctx, { filename: 'js/recite.js' });
const T = sctx.SyllableTable;
const S = sctx.Syllables;

ok('离线音节表已生成且规模合理', T && Object.keys(T).length > 3000, T && String(Object.keys(T).length));
ok('textbook 校正为 text/book 而非 tex/tbook',
  JSON.stringify(T.textbook) === JSON.stringify(['text', 'book']), JSON.stringify(T.textbook));
ok('computer/computer 音节正确', JSON.stringify(T.computer) === JSON.stringify(['com', 'puter']), JSON.stringify(T.computer));
ok('about 整词不切（首尾单字母不孤立）',
  !T.about || JSON.stringify(T.about) === JSON.stringify(['about']), JSON.stringify(T.about));
ok('表里所有分块拼回原词', Object.keys(T).every(w => T[w].join('') === w));
ok('生成脚本使用 TeX 规则 + max 合并 + onset 校正',
  /hyph_en_US\.dic/.test(buildSrc) && /values\[i \+ j\] = max/.test(buildSrc) && /ONSET2/.test(buildSrc));

/* ---------- 算法级：查表优先、音标按段数切、颜色一一对应 ---------- */
function parts(word, phonetic) {
  return S.splitBySound(word, phonetic).syllables.map(s => s.letters);
}
function tones(word, phonetic) {
  return S.splitBySound(word, phonetic).syllables.map(s => s.tone);
}
function ipas(word, phonetic) {
  return S.splitBySound(word, phonetic).syllables.map(s => s.ipa).filter(Boolean);
}

ok('模块导出 splitBySound', !!(S && typeof S.splitBySound === 'function'));
ok('查表词 textbook：字母 text/book、音标两段同色',
  JSON.stringify(parts('textbook', 'ˈtekstbʊk')) === JSON.stringify(['text', 'book']) &&
  ipas('textbook', 'ˈtekstbʊk').length === 2 &&
  S.splitBySound('textbook', 'ˈtekstbʊk').syllables[0].tone === 1 &&
  S.splitBySound('textbook', 'ˈtekstbʊk').syllables[1].tone === 2,
  parts('textbook', 'ˈtekstbʊk').join('|') + ' / ' + ipas('textbook', 'ˈtekstbʊk').join('|'));
ok('音标按字母段数切（textbook 音标不自行切成 3 段）',
  ipas('textbook', 'ˈtekstbʊk').every(function (p, i) { return i < 2; }) &&
  ipas('textbook', 'ˈtekstbʊk').join('') === 'tekstbʊk',
  ipas('textbook', 'ˈtekstbʊk').join('|'));
ok('带点音标仍按点切且数量对齐',
  ipas('abbreviation', '/əˌbɹiː.viˈeɪ.ʃən/').length === parts('abbreviation', '/əˌbɹiː.viˈeɪ.ʃən/').length,
  ipas('abbreviation', '/əˌbɹiː.viˈeɪ.ʃən/').join('|'));
ok('双元音后紧跟元音要分核：biology 切成 4 段而非 3 段',
  JSON.stringify(ipas('biology', '/baiˈɔlədʒi/')) === JSON.stringify(['bai', 'ɔ', 'lə', 'dʒi']) &&
  JSON.stringify(parts('biology', '/baiˈɔlədʒi/')) === JSON.stringify(['bi', 'o', 'lo', 'gy']),
  parts('biology', '/baiˈɔlədʒi/').join('|') + ' / ' + ipas('biology', '/baiˈɔlədʒi/').join('|'));
ok('IPA 塞擦音 dʒ 不拆开（不出现 /ləd/ + /ʒi/）',
  ipas('biology', '/baiˈɔlədʒi/').indexOf('ləd') < 0 &&
  ipas('biology', '/baiˈɔlədʒi/').indexOf('ʒi') < 0);
ok('IPA 起音 pj 整体归后：computer 切成 kəm / pjuː / tə',
  JSON.stringify(ipas('computer', '/kəmˈpjuːtə/')) === JSON.stringify(['kəm', 'pjuː', 'tə']),
  ipas('computer', '/kəmˈpjuːtə/').join('|'));

/* ---------- Wiktionary/Kaikki 离线补丁：成音节辅音对齐 ---------- */
ok('IPA 元音表含成音节符号 ɚ/ɝ/ɫ 与 U+0329',
  /ɚɝɫ/.test(reciteSrc) && /0329/.test(reciteSrc));
ok('补丁表已生成且由 Wiktionary 脚本产出',
  !!sctx.IpaPatch && Object.keys(sctx.IpaPatch.ipa || {}).length > 40 &&
  /wiktionary-ipa\.json/.test(patchBuildSrc) && /kaikki/i.test(patchSrc));
ok('补丁音标段数与拼写表一致（保证颜色块一一对应）',
  Object.keys(sctx.IpaPatch.ipa).every(function (w) {
    const raw = sctx.IpaPatch.ipa[w].replace(/^\/+|\/+$/g, '').replace(/[ˈˌ()]/g, '');
    const dots = raw.split('.').filter(Boolean);
    return T[w] && (dots.length === T[w].length || dots.length === 1);
  }));
ok('ankle 用 Wiktionary 带点音标切成 ank/æŋ + le/kəl',
  JSON.stringify(ipas('ankle', '/ˈæŋkl/')) === JSON.stringify(['æŋ', 'kəl']) &&
  S.splitBySound('ankle', '/ˈæŋkl/').patched === true,
  ipas('ankle', '/ˈæŋkl/').join('|'));
ok('battle 成音节辅音修好：batt/bæ + le/tl̩（第二块不再空音标）',
  JSON.stringify(ipas('battle', '/ˈbætl/')) === JSON.stringify(['bæ', 'tl̩']),
  ipas('battle', '/ˈbætl/').join('|'));
ok('cutter /ɚ/ 儿化音切成 cut/kʌ + ter/tɚ',
  JSON.stringify(ipas('cutter', '/ˈkʌtɚ/')) === JSON.stringify(['kʌ', 'tɚ']),
  ipas('cutter', '/ˈkʌtɚ/').join('|'));
ok('realm 单音节误切修正为整词一块',
  S.splitBySound('realm', '/ˈrelm/').syllables.length === 1 &&
  parts('realm', '/ˈrelm/')[0] === 'realm');
ok('补丁表所有词字母块拼回原词',
  Object.keys(sctx.IpaPatch.ipa).concat(sctx.IpaPatch.whole || []).every(function (w) {
    return parts(w, '/ˈzɜːd/').join('') === w;
  }));
ok('index.html 引入 ipa-patch-data.js 且早于 recite.js',
  indexHtml.indexOf('js/ipa-patch-data.js') > 0 &&
  indexHtml.indexOf('js/ipa-patch-data.js') < indexHtml.indexOf('js/recite.js'));
ok('单音节词整词一块', S.splitBySound('board', '/bɔːd/').syllables.length === 1);
ok('无音标时整词一块、不产生音标块',
  S.splitBySound('ghost', '').syllables.length === 1 && ipas('ghost', '').length === 0);
ok('表外词回退可用且字母完整',
  ['zzqword', 'qxtpl'].every(w => parts(w, '/ˈzɜːd/').join('') === w));
ok('每块字母非空',
  ['textbook', 'abandon', 'absolute', 'abbreviation'].every(w =>
    S.splitBySound(w, '/əˈbændən/').syllables.every(s => s.letters.length > 0)));
ok('颜色按 1..6 循环标注',
  tones('characteristic', '/ˌkærəktəˈrɪstɪk/').every((t, i) => t === (i % 6) + 1),
  tones('characteristic', '/ˌkærəktəˈrɪstɪk/').join(','));
ok('字母块与音标块数量一一对应',
  [['textbook', 'ˈtekstbʊk'], ['abandon', '/əˈbændən/'], ['absolute', '/ˈæbsəluːt/'], ['board', '/bɔːd/']]
    .every(p => {
      const r = S.splitBySound(p[0], p[1]);
      return r.syllables.every(s => !!s.ipa) || p[1] === '';
    }));

/* ---------- 源码级：接线 ---------- */
ok('app.js 注册 #/recite 路由', /case 'recite':\s*body = reciteView\(\); break;/.test(app));
ok('NAV_LEARN 含背诵入口', /\{ key: 'recite', label: '背诵', hash: '#\/recite', icon: 'sound' \}/.test(app));
ok('单词学习页有「按读音背诵」按钮',
  /tab === 'word' \? btn\('按读音背诵', 'recite-lesson'/.test(app));
ok('本课筛选动作与 lesson scope',
  /case 'recite-lesson':/.test(app) && /scope = 'lesson:' \+ \(d\.lesson/.test(app) &&
  /scope\.indexOf\('lesson:'\)/.test(app));
ok('背诵动作齐全',
  ['recite-lesson', 'recite-scope', 'recite-prev', 'recite-next', 'recite-toggle-zh', 'recite-speak', 'recite-known']
    .every(a => app.indexOf("case '" + a + "'") >= 0));
ok('页面含音标→颜色图例文案', app.indexOf('音标 → 颜色对照') >= 0);
ok('共享层定义六色令牌映射且颜色只走 var()', (function () {
  for (let i = 1; i <= 6; i++) {
    if (!new RegExp('\\.recite-tone\\[data-tone="' + i + '"\\]').test(baseCss)) return false;
  }
  return !/--syl-1-bg:\s*#/.test(baseCss);
})());
ok('经典主题与青玉主题各自定义全套 6 组颜色', [classicCss, jadeCss].every(css => {
  for (let i = 1; i <= 6; i++) {
    if (!new RegExp('--syl-' + i + '-bg:').test(css)) return false;
    if (!new RegExp('--syl-' + i + '-fg:').test(css)) return false;
  }
  return true;
}));
ok('两套主题分块色值不同（主题解耦）',
  /--syl-1-bg:\s*#fff2cb/.test(classicCss) && /--syl-1-bg:\s*#F5EEDC/.test(jadeCss));
ok('index.html 先加载音节表、再加载 recite.js、最后 app.js',
  indexHtml.indexOf('js/syllables-data.js') < indexHtml.indexOf('js/recite.js') &&
  indexHtml.indexOf('js/recite.js') < indexHtml.indexOf('js/app.js'));
ok('静态资源版本统一升级到 20261209e',
  ['base.css?v=20261209e', 'classic.css?v=20261209e', 'jade.css?v=20261209e', 'app.js?v=20261209e']
    .every(s => indexHtml.indexOf(s) >= 0));
ok('二合字母 ph 不被拆开：geography 切成 ge/og/ra/phy',
  JSON.stringify(T.geography) === JSON.stringify(['ge', 'og', 'ra', 'phy']),
  JSON.stringify(T.geography));
ok('geography 字母与音标一一对应',
  JSON.stringify(ipas('geography', '/dʒiˈɔgrəfi/')) === JSON.stringify(['dʒi', 'ɔg', 'rə', 'fi']),
  ipas('geography', '/dʒiˈɔgrəfi/').join('|'));
ok('二合字母词 alpha/alphabet/atmosphere 不被拆成 p|h',
  JSON.stringify(T.alpha) === JSON.stringify(['al', 'pha']) &&
  JSON.stringify(T.atmosphere) === JSON.stringify(['at', 'mos', 'phere']));

/* ---------- 行为级：真实 reciteView 渲染 ---------- */
try {
  const words = [
    { id: 'w1', type: 'word', en: 'textbook', zh: 'n.教科书', phonetic: 'ˈtekstbʊk', bookId: 'b1', lessonId: 'l1' },
    { id: 'w2', type: 'word', en: 'absolute', zh: 'a.绝对的', phonetic: '/ˈæbsəluːt/', bookId: 'b1', lessonId: 'l1' },
    { id: 'w3', type: 'phrase', en: 'a basin of', zh: '一脸盆', phonetic: '', bookId: 'b1', lessonId: 'l1' }
  ];
  const code = [
    'let ReciteState = { scope: "all", index: 0, showZh: true };',
    extractFunction(app, 'btn'),
    extractFunction(app, 'reciteItems'),
    extractFunction(app, 'reciteScopeOptions'),
    extractFunction(app, 'reciteView'),
    'globalThis.__render = function(){ return reciteView(); };',
    'globalThis.__state = function(){ return ReciteState; };'
  ].join('\n');
  const ctx = {
    console,
    Store: {
      flattenItems: () => words,
      books: () => [{ id: 'b1', title: 'CET4 词汇' }],
      allLessons: () => [{ id: 'l1', title: 'Unit 1 A' }]
    },
    icon: () => '<svg></svg>',
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    Syllables: S,
    window: null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'app.js#recite' });
  const html = ctx.__render();

  const partsHTML = html.match(/class="recite-tone syl-part" data-tone="(\d)">([^<]*)</g) || [];
  const ipaChips = html.match(/class="recite-tone syl-ipa" data-tone="(\d)">([^<]*)</g) || [];
  const dots = html.match(/class="recite-tone recite-dot" data-tone="(\d)"/g) || [];

  ok('渲染出单词背诵页', html.indexOf('单词背诵') >= 0 && html.indexOf('recite-card') >= 0);
  ok('textbook 渲染为 text / book 两块',
    partsHTML.length === 2 && html.indexOf('>text</span>') >= 0 && html.indexOf('>book</span>') >= 0,
    partsHTML.join(' | '));
  ok('音标块数量为 2', ipaChips.length === 2, String(ipaChips.length));
  ok('颜色图例数量为 2', dots.length === 2, String(dots.length));
  ok('字母块与音标块颜色顺序一致',
    partsHTML.map(s => s.match(/data-tone="(\d)"/)[1]).join(',') ===
    ipaChips.map(s => s.match(/data-tone="(\d)"/)[1]).join(','));
  ok('图例色点与单词块颜色一致',
    dots.map(s => s.match(/data-tone="(\d)"/)[1]).join(',') ===
    partsHTML.map(s => s.match(/data-tone="(\d)"/)[1]).join(','));
  ok('音标按读音分段并着色标出',
    ipaChips.some(s => s.indexOf('>/ˈtekst') >= 0) && ipaChips.some(s => s.indexOf('>bʊk/') >= 0),
    ipaChips.join(' | '));
  ok('音标整条只有首尾一对斜杠，段间无空格',
    html.indexOf('syl-ipa" data-tone="1">/ˈtekst</span><span class="recite-tone syl-ipa" data-tone="2">bʊk/<') >= 0);
  ok('音标保留重音符号（第一音节带 ˈ）',
    html.indexOf('/ˈtekst</span>') >= 0,
    ipaChips.join(' | '));
  ok('含音标颜色对照说明', html.indexOf('音标 → 颜色对照') >= 0);
  ok('导航动作按钮齐全',
    ['recite-prev', 'recite-next', 'recite-known', 'recite-toggle-zh', 'recite-speak']
      .every(a => html.indexOf('data-action="' + a + '"') >= 0));

  ctx.__state().showZh = false;
  ok('隐藏释义后不显示中文', ctx.__render().indexOf('n.教科书') < 0);
  ctx.__state().showZh = true;
  ctx.__state().scope = 'lesson:l1';
  ok('本课筛选只显示本课词', ctx.__render().indexOf('本课 · Unit 1 A') >= 0);
  const saved = words.slice();
  words.length = 0;
  ok('无词时给出导入提示', ctx.__render().indexOf('还没有带音标的单词') >= 0);
  words.push.apply(words, saved);
} catch (e) {
  ok('行为级测试可执行', false, String(e && e.stack || e));
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
