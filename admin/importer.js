/* 教材导入：CSV / JSON 模板解析与校验，数据落入本地数据库 */
(function () {
  const HEADERS = ['教材名称', '教材简介', '单元名称', '课程名称', '类型', '英文', '中文', '音标', '例句/重点词', '段落序号', '英文段落', '中文段落'];
  const TYPE_ALIAS = {
    '单词': 'word', 'word': 'word', '词汇': 'word',
    '短语': 'phrase', 'phrase': 'phrase',
    '句子': 'sentence', 'sentence': 'sentence',
    '课文': 'text', 'text': 'text', '文章': 'text'
  };
  const TYPE_KEY = { word: 'words', phrase: 'phrases', sentence: 'sentences', text: 'texts' };

  function uid(prefix) { return window.Store ? Store.uid(prefix) : prefix + '_' + Date.now() + Math.random().toString(36).slice(2); }

  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', i = 0, quoted = false;
    while (i < text.length) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
        if (c === '"') { quoted = false; i += 1; continue; }
        field += c; i += 1; continue;
      }
      if (c === '"') { quoted = true; i += 1; continue; }
      if (c === ',') { row.push(field); field = ''; i += 1; continue; }
      if (c === '\r') { i += 1; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i += 1; continue; }
      field += c; i += 1;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (v) { return String(v || '').trim(); }); });
  }
  function csvEscape(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function statsForBooks(books) {
    const s = { books: books.length, units: 0, lessons: 0, word: 0, phrase: 0, sentence: 0, text: 0 };
    books.forEach(function (b) {
      s.units += (b.units || []).length;
      (b.units || []).forEach(function (u) {
        s.lessons += (u.lessons || []).length;
        (u.lessons || []).forEach(function (l) {
          s.word += (l.words || []).length;
          s.phrase += (l.phrases || []).length;
          s.sentence += (l.sentences || []).length;
          s.text += (l.texts || []).length;
        });
      });
    });
    return s;
  }

  function ensureLesson(book, unitTitle, lessonTitle) {
    let unit = (book.units || []).find(function (u) { return u.title === unitTitle; });
    if (!unit) { unit = { id: uid('unit'), title: unitTitle, lessons: [] }; book.units.push(unit); }
    let lesson = (unit.lessons || []).find(function (l) { return l.title === lessonTitle; });
    if (!lesson) {
      lesson = { id: uid('lesson'), title: lessonTitle, words: [], phrases: [], sentences: [], texts: [] };
      unit.lessons.push(lesson);
    }
    return lesson;
  }
  function normalizeType(raw) { return TYPE_ALIAS[String(raw || '').trim().toLowerCase()] || null; }

  function buildFromCSV(text) {
    const rows = parseCSV(text);
    const warnings = [];
    if (rows.length < 2) throw new Error('模板为空，至少需要表头和一行内容');
    const header = rows[0].map(function (h) { return String(h).replace(/^\uFEFF/, '').trim(); });
    const required = ['教材名称', '单元名称', '课程名称', '类型', '英文'];
    const missing = required.filter(function (h) { return header.indexOf(h) < 0; });
    if (missing.length) throw new Error('缺少必需列：' + missing.join('、'));
    function col(row, name) {
      const i = header.indexOf(name);
      return i < 0 ? '' : String(row[i] == null ? '' : row[i]).trim();
    }
    const booksMap = {};
    let carried = { 教材名称: '', 教材简介: '', 单元名称: '', 课程名称: '' };
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      ['教材名称', '教材简介', '单元名称', '课程名称'].forEach(function (key) {
        const v = col(row, key);
        if (v) carried[key] = v;
      });
      if (!carried['教材名称'] || !carried['单元名称'] || !carried['课程名称']) {
        warnings.push('第 ' + (r + 1) + ' 行缺少教材/单元/课程名称，已跳过');
        continue;
      }
      if (!booksMap[carried['教材名称']]) {
        booksMap[carried['教材名称']] = {
          id: uid('bk'), title: carried['教材名称'], subtitle: '模板导入',
          description: carried['教材简介'] || '通过教材模板导入', units: []
        };
      }
      const book = booksMap[carried['教材名称']];
      const lesson = ensureLesson(book, carried['单元名称'], carried['课程名称']);
      const type = normalizeType(col(row, '类型'));
      const en = col(row, '英文');
      const zh = col(row, '中文');
      const extra = col(row, '例句/重点词');
      if (!type) { warnings.push('第 ' + (r + 1) + ' 行类型「' + col(row, '类型') + '」无法识别，已跳过'); continue; }
      if (type === 'text') {
        const title = en;
        const enPara = col(row, '英文段落');
        if (!title || !enPara) { warnings.push('第 ' + (r + 1) + ' 行课文缺少标题或英文段落，已跳过'); continue; }
        let text = (lesson.texts || []).find(function (t) { return t.title === title; });
        if (!text) { text = { id: uid('text'), title: title, paragraphs: [] }; lesson.texts.push(text); }
        const idx = Math.max(1, Number(col(row, '段落序号')) || text.paragraphs.length + 1);
        text.paragraphs[idx - 1] = { en: enPara, zh: col(row, '中文段落') };
      } else {
        if (!en) { warnings.push('第 ' + (r + 1) + ' 行缺少英文内容，已跳过'); continue; }
        const item = { id: uid(type.charAt(0)), en: en, zh: zh };
        if (type === 'word') { item.phonetic = col(row, '音标'); item.example = extra; }
        else if (type === 'phrase') { item.example = extra; }
        else { item.keywords = extra.split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean); }
        lesson[TYPE_KEY[type]].push(item);
      }
    }
    Object.keys(booksMap).forEach(function (title) {
      const book = booksMap[title];
      book.units.forEach(function (u) {
        u.lessons.forEach(function (l) {
          Object.keys(TYPE_KEY).forEach(function (t) { if (!l[TYPE_KEY[t]]) l[TYPE_KEY[t]] = []; });
          (l.texts || []).forEach(function (x) { x.paragraphs = (x.paragraphs || []).filter(Boolean); });
        });
      });
    });
    const books = Object.keys(booksMap).map(function (k) { return booksMap[k]; });
    if (!books.length) throw new Error('没有可导入的教材内容');
    return { books: books, warnings: warnings, stats: statsForBooks(books) };
  }

  function normalizeBook(raw, warnings) {
    if (!raw || typeof raw !== 'object') throw new Error('JSON 根节点必须是教材对象或数组');
    const book = {
      id: raw.id || uid('bk'), title: String(raw.title || raw.教材名称 || '未命名教材'),
      subtitle: raw.subtitle || raw.教材简介 || '模板导入',
      description: raw.description || raw.教材简介 || '', units: []
    };
    const units = raw.units || raw.单元 || [];
    if (!Array.isArray(units)) throw new Error('教材的 units 必须是数组');
    units.forEach(function (u) {
      const unit = { id: u.id || uid('unit'), title: String(u.title || u.单元名称 || '未命名单元'), lessons: [] };
      const lessons = u.lessons || u.课程 || [];
      if (!Array.isArray(lessons)) { warnings.push('单元「' + unit.title + '」的 lessons 不是数组，已跳过'); return; }
      lessons.forEach(function (l) {
        const lesson = {
          id: l.id || uid('lesson'), title: String(l.title || l.课程名称 || '未命名课程'),
          words: [], phrases: [], sentences: [], texts: []
        };
        [['words', 'word'], ['phrases', 'phrase'], ['sentences', 'sentence']].forEach(function (pair) {
          const list = l[pair[0]] || [];
          if (!Array.isArray(list)) return;
          list.forEach(function (item) {
            if (!item || !String(item.en || '').trim()) { warnings.push('课程「' + lesson.title + '」有一条缺少英文的内容，已跳过'); return; }
            const obj = { id: item.id || uid(pair[1].charAt(0)), en: String(item.en).trim(), zh: String(item.zh || item.中文 || '') };
            if (pair[1] === 'word') { obj.phonetic = item.phonetic || ''; obj.example = item.example || ''; }
            if (pair[1] === 'phrase') obj.example = item.example || '';
            if (pair[1] === 'sentence') obj.keywords = Array.isArray(item.keywords) ? item.keywords : [];
            lesson[pair[0]].push(obj);
          });
        });
        const texts = l.texts || [];
        if (Array.isArray(texts)) texts.forEach(function (t) {
          const paras = Array.isArray(t.paragraphs) ? t.paragraphs.filter(function (p) { return p && p.en; }) : [];
          if (!t.title || !paras.length) { warnings.push('课程「' + lesson.title + '」有一条课文缺少标题或段落，已跳过'); return; }
          lesson.texts.push({ id: t.id || uid('text'), title: String(t.title), paragraphs: paras.map(function (p) { return { en: String(p.en), zh: String(p.zh || '') }; }) });
        });
        unit.lessons.push(lesson);
      });
      book.units.push(unit);
    });
    if (!book.units.length) throw new Error('教材「' + book.title + '」没有有效单元');
    return book;
  }

  function buildFromJSON(text) {
    let raw;
    try { raw = JSON.parse(String(text || '').replace(/^\uFEFF/, '')); }
    catch (e) { throw new Error('JSON 格式错误：' + e.message); }
    const warnings = [];
    let list;
    if (Array.isArray(raw)) list = raw;
    else if (Array.isArray(raw.textbooks)) list = raw.textbooks;
    else if (raw.units) list = [raw];
    else throw new Error('JSON 需为教材数组、含 textbooks 的对象，或单本教材对象');
    const books = list.map(function (b) { return normalizeBook(b, warnings); });
    return { books: books, warnings: warnings, stats: statsForBooks(books) };
  }

  function csvTemplate() {
    const rows = [
      HEADERS,
      ['示例英语教材', '从 CSV 模板导入的示例教材', 'Unit 1  My Day', 'Lesson 1  Morning', '单词', 'morning', '早晨；上午', '/ˈmɔːnɪŋ/', 'Good morning, Miss Li.', '', '', ''],
      ['', '', '', '', '短语', 'get up', '起床', '', 'I get up early.', '', '', ''],
      ['', '', '', '', '句子', 'I get up at six thirty.', '我六点半起床。', '', 'morning、get up', '', '', ''],
      ['', '', '', '', '课文', 'My Morning', '我的早晨', '', '', '1', 'I get up at six thirty every day.', '我每天六点半起床。'],
      ['', '', '', '', '课文', 'My Morning', '我的早晨', '', '', '2', 'Then I go to school with my friend.', '然后我和朋友去上学。'],
      ['', '', 'Unit 2  My Family', 'Lesson 2  My Family', '单词', 'family', '家庭', '/ˈfæməli/', 'I love my family.', '', '', '']
    ];
    return '\uFEFF' + rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\r\n');
  }
  // 空白模板骨架：沿用七年级上册（外研版·2024）的单元/课程结构，内容数组留空供用户填写。
  // 数据文件不随前端发布，故把标题骨架内置在代码里；id 用稳定占位，导入工具会自动补全缺失 id。
  const TEMPLATE_SKELETON = [
    ['Starter: Welcome to junior high!', ['Starter']],
    ['Unit 1: A new start', ['The first lesson']],
    ['Unit 2: More than fun', ['Rock music meets the erhu']],
    ['Unit 3: Family ties', ['Silent love']],
    ['Unit 4: Time to celebrate', ['An unusual Spring Festival']],
    ['Unit 5: The power of plants', ['Within a plant']],
    ['Unit 6: Fantastic friends', ['Pigeon surprise']]
  ];
  function jsonTemplate() {
    return JSON.stringify({
      title: '英语 七年级上册（外研版·2024）',
      subtitle: '空白模板：按单元填写内容',
      description: '按七上教材结构生成的空白模板。words/phrases/sentences 每项填 {en, zh, phonetic?, example?, keywords?}，texts 每项填 {title, paragraphs:[{en, zh}]}。留空的课程可以直接删除。',
      units: TEMPLATE_SKELETON.map(function (u, ui) {
        return {
          id: 'unit_tpl_' + (ui + 1), title: u[0],
          lessons: u[1].map(function (lt, li) {
            return {
              id: 'lesson_tpl_' + (ui + 1) + '_' + (li + 1), title: lt,
              words: [], phrases: [], sentences: [], texts: []
            };
          })
        };
      })
    }, null, 2);
  }
  function detectFormat(name, text) {
    const lower = String(name || '').toLowerCase();
    if (lower.endsWith('.json')) return 'json';
    if (lower.endsWith('.csv') || lower.endsWith('.txt')) return 'csv';
    const trimmed = String(text || '').replace(/^\uFEFF/, '').trim();
    return trimmed.charAt(0) === '[' || trimmed.charAt(0) === '{' ? 'json' : 'csv';
  }
  function parse(name, text) {
    const format = detectFormat(name, text);
    return format === 'json' ? buildFromJSON(text) : buildFromCSV(text);
  }

  window.Importer = {
    HEADERS: HEADERS, parseCSV: parseCSV, csvEscape: csvEscape, statsForBooks: statsForBooks,
    buildFromCSV: buildFromCSV, buildFromJSON: buildFromJSON, csvTemplate: csvTemplate,
    jsonTemplate: jsonTemplate, detectFormat: detectFormat, parse: parse
  };
})();
