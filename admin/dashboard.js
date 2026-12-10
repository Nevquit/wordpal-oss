/* 统一管理后台 · 教材数据看板
 * 数据源：后端只读接口 GET /textbooks 与 GET /textbooks/{id}/tree。
 * 只做聚合展示，不写任何数据；权限沿用 AdminAuth 的 admin token。
 * 浏览器挂 window.TextbookDashboard；Node vm 测试通过 context.TextbookDashboard 读取。
 */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function emptyStats() {
    return { books: 0, units: 0, lessons: 0, words: 0, phrases: 0, sentences: 0, texts: 0 };
  }

  // 统计单本教材树：单元/课程/单词/短语/句子/课文
  function countTree(tree) {
    const out = { units: 0, lessons: 0, words: 0, phrases: 0, sentences: 0, texts: 0 };
    const units = (tree && tree.units) || [];
    out.units = units.length;
    units.forEach(function (u) {
      const lessons = (u && u.lessons) || [];
      out.lessons += lessons.length;
      lessons.forEach(function (l) {
        out.words += ((l && l.words) || []).length;
        out.phrases += ((l && l.phrases) || []).length;
        out.sentences += ((l && l.sentences) || []).length;
        out.texts += ((l && l.texts) || []).length;
      });
    });
    return out;
  }

  // 把 list + tree 列表聚合成看板数据
  function aggregate(books, trees) {
    const rows = (books || []).map(function (b, i) {
      const tree = (trees || [])[i];
      const c = countTree(tree);
      return {
        id: b.id,
        title: b.title || b.name || '未命名教材',
        subtitle: b.subtitle || '',
        visible_users: Array.isArray(b.visible_users) ? b.visible_users.slice() : [],
        owner_label: b.owner_label || '官方',
        visible_user_names: (b.visible_user_names && typeof b.visible_user_names === 'object') ? b.visible_user_names : {},
        units: c.units, lessons: c.lessons, words: c.words,
        phrases: c.phrases, sentences: c.sentences, texts: c.texts,
        items: c.words + c.phrases + c.sentences + c.texts,
        error: tree ? '' : '树数据加载失败'
      };
    });
    const total = emptyStats();
    total.books = rows.length;
    rows.forEach(function (r) {
      total.units += r.units; total.lessons += r.lessons;
      total.words += r.words; total.phrases += r.phrases;
      total.sentences += r.sentences; total.texts += r.texts;
    });
    total.items = total.words + total.phrases + total.sentences + total.texts;
    return { total: total, rows: rows };
  }

  // 通过鉴权层拉取数据（Auth = window.AdminAuth）
  function load(Auth) {
    if (!Auth || typeof Auth.request !== 'function') return Promise.reject(new Error('鉴权模块未加载'));
    return Auth.request('/textbooks').then(function (books) {
      const list = Array.isArray(books) ? books : ((books && books.data) || []);
      return Promise.all(list.map(function (b) {
        return Auth.request('/textbooks/' + encodeURIComponent(b.id) + '/tree')
          .catch(function () { return null; });
      })).then(function (trees) {
        const data = aggregate(list, trees);
        data.books = list;
        data.trees = trees;
        return data;
      });
    });
  }

  // 导出为导入台可重新解析的 JSON（textbooks = 后端原始树）
  function exportJSON(data) {
    const trees = ((data && data.trees) || []).filter(Boolean);
    if (!trees.length) return '';
    return JSON.stringify({ textbooks: trees }, null, 2);
  }

  // CSV 单元格转义：含逗号/引号/换行时加双引号，内部引号翻倍
  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  // 导出单本教材的可见学员名单（真实姓名），带 BOM 兼容 Excel
  function exportViewersCSV(row) {
    if (!row) return '\uFEFF';
    const users = Array.isArray(row.visible_users) ? row.visible_users : [];
    const names = (row.visible_user_names && typeof row.visible_user_names === 'object') ? row.visible_user_names : {};
    const lines = ['教材名称,学员姓名'];
    users.forEach(function (uid) {
      const name = uid === '*' ? '所有人' : (names[uid] || uid);
      lines.push([row.title, name].map(csvCell).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function btnHTML(label, action, bookId) {
    return '<button type="button" class="btn btn-soft btn-sm" data-action="' + esc(action) +
      '" data-book="' + esc(bookId) + '">' + esc(label) + '</button>';
  }

  function statBox(value, label, cls) {
    return '<div class="card stat-card"><span class="stat-icon ' + (cls || '') + '"><b style="font-size:18px">' +
      esc(String(label).slice(0, 1)) + '</b></span><div><div class="stat-value">' + esc(value) +
      '</div><div class="stat-label">' + esc(label) + '</div></div></div>';
  }

  function renderHTML(data) {
    if (!data) return '<div class="empty">正在加载已入库数据…</div>';
    const t = data.total || emptyStats();
    const rows = data.rows || [];
    const head = '<div class="grid grid-4">' +
      statBox(t.books + ' 本', '已入库教材', 'primary') +
      statBox(t.units + ' / ' + t.lessons, '单元 / 课程', 'green') +
      statBox(t.words + ' / ' + t.phrases, '单词 / 短语', 'orange') +
      statBox(t.sentences + ' / ' + t.texts, '句子 / 课文', 'red') + '</div>';
    if (!rows.length) {
      return head + '<div class="empty mt-16">服务端数据库暂无教材。上传模板解析后点「入库到服务端数据库」即可出现在这里。</div>';
    }
    const body = rows.map(function (r) {
      const users = r.visible_users || [];
      const isPublic = users.indexOf('*') >= 0;
      const visLabel = isPublic ? '所有人可见' : (users.length ? '可见 ' + users.length + ' 人' : '仅管理员可见');
      const ownerLabel = '来源：' + esc(r.owner_label || '官方');
      // 全员可见时授权学员已无意义：禁用该按钮；否则可一键授权全体。
      const visBtn = '<button type="button" class="btn btn-soft btn-sm" data-action="book-visibility" data-book="' +
        esc(r.id) + '"' + (isPublic ? ' disabled title="已全员可见，无需单独授权"' : '') + '>授权学员</button>';
      const publicBtn = isPublic ? '' : btnHTML('授权全体', 'book-public', r.id);
      return '<div class="batch-item"><div class="batch-main"><b>' + esc(r.title) + '</b>' +
        (r.subtitle ? '<small>' + esc(r.subtitle) + '</small>' : '') +
        (r.error ? '<small class="feedback wrong">' + esc(r.error) + '</small>' : '') +
        '</div><div class="small">' + esc('单元 ' + r.units + ' · 课程 ' + r.lessons +
          ' · 单词 ' + r.words + ' · 短语 ' + r.phrases + ' · 句子 ' + r.sentences +
          ' · 课文 ' + r.texts + ' · 合计 ' + r.items + ' 条') + '</div>' +
        '<div class="row gap-8 mt-8"><span class="chip">' + ownerLabel + '</span>' +
        '<button type="button" class="chip ' + (users.length ? 'green' : '') + '" style="cursor:pointer" ' +
        'data-action="book-viewers" data-book="' + esc(r.id) + '">' + visLabel + ' ›</button>' +
        visBtn + publicBtn + btnHTML('删除教材', 'book-delete', r.id) + '</div></div>';
    }).join('');
    return head + '<h3 class="mt-16">教材明细</h3><div class="batch-list">' + body + '</div>' +
      '<div class="admin-note mt-8">以上数据来自服务端数据库，与学员端看到的教材一致。</div>';
  }

  const api = {
    emptyStats: emptyStats,
    countTree: countTree,
    aggregate: aggregate,
    load: load,
    exportJSON: exportJSON,
    exportViewersCSV: exportViewersCSV,
    renderHTML: renderHTML
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TextbookDashboard = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
