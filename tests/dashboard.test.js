/*
 * 教材数据看板单测（Node，无浏览器依赖）。
 * 覆盖：树统计、多教材聚合、只读加载、渲染含统计与明细、空库与加载失败兜底。
 * 运行：node tests/dashboard.test.js
 */
const D = require('../admin/dashboard.js');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

function tree(units, lessons, counts) {
  return {
    id: 'b1', title: '教材A',
    units: Array.from({ length: units }, function (_, ui) {
      return {
        id: 'u' + ui, title: '单元' + ui,
        lessons: Array.from({ length: lessons }, function (_, li) {
          return {
            id: 'l' + ui + '_' + li, title: '课' + li,
            words: Array(counts.words).fill({ en: 'w' }),
            phrases: Array(counts.phrases).fill({ en: 'p' }),
            sentences: Array(counts.sentences).fill({ en: 's' }),
            texts: Array(counts.texts).fill({ title: 't', paragraphs: [{ en: 'para', zh: '段落' }] })
          };
        })
      };
    })
  };
}

const one = { words: 3, phrases: 2, sentences: 1, texts: 1 };

/* 1. countTree */
const c = D.countTree(tree(2, 3, one));
ok('统计单元数', c.units === 2);
ok('统计课程数', c.lessons === 6);
ok('统计单词数', c.words === 18);
ok('统计短语数', c.phrases === 12);
ok('统计句子数', c.sentences === 6);
ok('统计课文数', c.texts === 6);
ok('空树不报错', D.countTree(null).units === 0 && D.countTree(undefined).words === 0);

/* 2. aggregate */
const a = D.aggregate([{ id: 'b1', title: '教材A' }, { id: 'b2', title: '教材B', subtitle: '副标题' }],
  [tree(2, 3, one), tree(1, 2, one)]);
ok('聚合教材数', a.total.books === 2);
ok('聚合单元数', a.total.units === 3);
ok('聚合课程数', a.total.lessons === 8);
ok('聚合单词数', a.total.words === 24);
ok('聚合总条目', a.total.items === 24 + 16 + 8 + 8);
ok('明细行数', a.rows.length === 2);
ok('明细标题', a.rows[1].title === '教材B');
ok('明细副标题', a.rows[1].subtitle === '副标题');
ok('单本课程数', a.rows[1].lessons === 2);
const partial = D.aggregate([{ id: 'b1', title: 'A' }, { id: 'b2', title: 'B' }], [tree(1, 1, one), null]);
ok('树缺失标记 error', partial.rows[1].error === '树数据加载失败');
ok('树缺失计入教材数', partial.total.books === 2);

/* 3. load（走 AdminAuth.request） */
const calls = [];
const Auth = {
  request(path) {
    calls.push(path);
    if (path === '/textbooks') return Promise.resolve([{ id: 'b1', title: '教材A' }]);
    if (path === '/textbooks/b1/tree') return Promise.resolve(tree(1, 2, one));
    return Promise.reject(new Error('unexpected ' + path));
  }
};

/* 4. renderHTML */
const html = D.renderHTML(a);
ok('渲染已入库教材数', html.indexOf('2 本') >= 0);
ok('渲染教材明细', html.indexOf('教材明细') >= 0 && html.indexOf('教材A') >= 0 && html.indexOf('教材B') >= 0);
ok('渲染统计标签', html.indexOf('单词 / 短语') >= 0);
ok('HTML 转义', D.renderHTML(D.aggregate([{ id: 'x', title: '<script>' }], [null])).indexOf('&lt;script&gt;') >= 0);
ok('空库提示', D.renderHTML(D.aggregate([], [])).indexOf('暂无教材') >= 0);
ok('未传数据占位', D.renderHTML(null).indexOf('正在加载') >= 0);

/* 4b. 可见授权：聚合保留授权名单，看板渲染授权入口 */
const visData = D.aggregate([{ id: 'b1', title: '授权教材', visible_users: ['u1', 'u2'] },
  { id: 'b2', title: '未授权教材', visible_users: [] }], [null, null]);
ok('聚合保留授权名单', JSON.stringify(visData.rows[0].visible_users) === '["u1","u2"]');
ok('聚合兼容缺失授权字段', Array.isArray(visData.rows[1].visible_users) && visData.rows[1].visible_users.length === 0);
const visHTML = D.renderHTML(visData);
ok('看板渲染授权按钮', visHTML.indexOf('data-action="book-visibility"') >= 0);
ok('授权按钮带教材 id', visHTML.indexOf('data-book="b1"') >= 0);
ok('显示可见人数', visHTML.indexOf('可见 2 人') >= 0);
ok('未授权教材显示仅管理员可见', visHTML.indexOf('仅管理员可见') >= 0);
ok('全员可见教材显示所有人可见标签', D.renderHTML(D.aggregate([{ id: 'b3', title: '公开教材', visible_users: ['*'] }], [null])).indexOf('所有人可见') >= 0);
ok('教材标题转义', D.renderHTML(D.aggregate([{ id: 'x', title: '<img>', visible_users: [] }], [null]))
  .indexOf('&lt;img&gt;') >= 0);

/* 4c. 来源标注 + 可见学员默认只显示人数 + 点击展开 + CSV 导出 */
const srcData = D.aggregate([
  { id: 's1', title: '官方教材S', owner_label: '官方', visible_users: ['u1', 'u2'],
    visible_user_names: { u1: '张三', u2: '李四' } },
  { id: 's2', title: '用户教材U', owner_label: 'alice', visible_users: ['u3'],
    visible_user_names: { u3: '王五' } },
  { id: 's3', title: '全员教材P', owner_label: '官方', visible_users: ['*'], visible_user_names: { '*': '所有人' } }
], [null, null, null]);
ok('聚合保留教材来源', srcData.rows[0].owner_label === '官方' && srcData.rows[1].owner_label === 'alice');
ok('聚合保留可见学员姓名映射', srcData.rows[0].visible_user_names.u2 === '李四');
const srcHTML = D.renderHTML(srcData);
ok('看板显示来源标签', srcHTML.indexOf('来源：官方') >= 0 && srcHTML.indexOf('来源：alice') >= 0);
ok('看板默认只显示可见人数（不暴露学员明细）', srcHTML.indexOf('可见 2 人') >= 0 && srcHTML.indexOf('张三') < 0);
ok('可见人数提供点击展开入口', srcHTML.indexOf('data-action="book-viewers"') >= 0);
ok('全员可见教材显示所有人可见', srcHTML.indexOf('所有人可见') >= 0);
ok('CSV 导出函数存在', typeof D.exportViewersCSV === 'function');
const csv = D.exportViewersCSV(srcData.rows[0]);
ok('CSV 含表头', csv.indexOf('教材名称') >= 0 && csv.indexOf('学员姓名') >= 0);
ok('CSV 含真实姓名而非 ID', csv.indexOf('张三') >= 0 && csv.indexOf('李四') >= 0 && csv.indexOf('u1') < 0);
ok('CSV 带 BOM 兼容 Excel', csv.charCodeAt(0) === 0xFEFF);
ok('CSV 转义特殊字符', D.exportViewersCSV({
  title: 'T,教材', visible_users: ['u1'], visible_user_names: { u1: '张,三' }
}).indexOf('"张,三"') >= 0);

async function main() {
  const loaded = await D.load(Auth);
  ok('load 先请求列表', calls[0] === '/textbooks');
  ok('load 再请求树', calls[1] === '/textbooks/b1/tree');
  ok('load 聚合结果', loaded.total.books === 1 && loaded.total.lessons === 2 && loaded.total.words === 6);

  /* 5. exportJSON：导出结构可被导入台重新解析 */
  const exported = D.exportJSON(loaded);
  ok('导出非空', !!exported);
  const parsed = JSON.parse(exported);
  ok('导出根节点为 textbooks', Array.isArray(parsed.textbooks) && parsed.textbooks.length === 1);
  ok('导出保留教材标题', parsed.textbooks[0].title === '教材A');
  ok('导出保留单元/课程', parsed.textbooks[0].units[0].lessons.length === 2);
  ok('导出保留单词字段', parsed.textbooks[0].units[0].lessons[0].words[0].en === 'w');
  ok('导出空数据返回空串', D.exportJSON(D.aggregate([], [])) === '' && D.exportJSON(null) === '');
  const importerPath = require('path').join(__dirname, '..', 'admin', 'importer.js');
  const vm = require('vm');
  const impCtx = { window: {}, console };
  vm.createContext(impCtx);
  vm.runInContext(require('fs').readFileSync(importerPath, 'utf8'), impCtx);
  const reparsed = impCtx.window.Importer.parse('export.json', exported);
  ok('导出可被导入台重新解析', reparsed.books.length === 1 && reparsed.stats.word === 6);
  ok('重新解析零警告', reparsed.warnings.length === 0, JSON.stringify(reparsed.warnings));

  console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
