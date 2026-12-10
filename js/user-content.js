/* 用户内容模块：上传投稿 / 分享发现 / 个人主页 / 举报联系方式。
   设计：本文件只做 API 封装与纯视图字符串，DOM 交互由 app.js 的事件分发负责，
   便于 Node vm 单测直接断言视图与流程判断，不依赖真实浏览器。 */
(function () {
  'use strict';

  const AGREEMENT_VERSION = 'v1.0';
  const VISIBILITY_OPTIONS = [
    { value: 'public', label: '公开 · 所有人可见' },
    { value: 'private', label: '隐藏 · 仅自己可见' }
  ];

  function uc(path, options) {
    if (!window.ApiClient || !ApiClient.request) return Promise.reject(new Error('服务端同步未开启'));
    return ApiClient.request('/user-content' + path, options);
  }
  function post(path, body) {
    return uc(path, { method: 'POST', body: JSON.stringify(body || {}) });
  }
  function patch(path, body) {
    return uc(path, { method: 'PATCH', body: JSON.stringify(body || {}) });
  }
  function dataOf(body) { return body && body.data ? body.data : {}; }

  /* ---------- API ---------- */
  function submitBook(title, payload, agreedVersion, visibility) {
    const v = visibility === 'private' ? 'private' : 'public';
    return post('/submissions', {
      title: title, payload: payload, visibility: v,
      agreement_version: agreedVersion === undefined ? AGREEMENT_VERSION : agreedVersion
    }).then(dataOf);
  }
  function mySubmissions() { return uc('/submissions/mine').then(dataOf); }
  function pendingSubmissions() { return uc('/submissions/pending').then(dataOf); }
  function approveSubmission(id) { return post('/submissions/' + encodeURIComponent(id) + '/approve').then(dataOf); }
  function rejectSubmission(id) { return post('/submissions/' + encodeURIComponent(id) + '/reject').then(dataOf); }
  function sharedBooks() { return uc('/shared').then(dataOf); }
  function myBooks() { return uc('/mine').then(dataOf); }
  function patchBook(id, body) { return patch('/books/' + encodeURIComponent(id), body).then(dataOf); }
  function importSharedBook(id) { return post('/books/' + encodeURIComponent(id) + '/import').then(dataOf); }
  function reportContact() {
    return uc('/report-contact').then(function (body) {
      const d = dataOf(body);
      return d.email && d.qq ? { email: d.email, qq: d.qq } : { email: '416449541@qq.com', qq: '416449541' };
    });
  }
  function profile(userId) { return uc('/profile/' + encodeURIComponent(userId)).then(dataOf); }
  function setProfileVisibility(visibility) {
    if (!window.ApiClient || !ApiClient.request) return Promise.reject(new Error('服务端同步未开启'));
    return ApiClient.request('/me/profile-visibility', {
      method: 'PUT', body: JSON.stringify({ visibility: visibility })
    }).then(dataOf);
  }

  /* ---------- 纯逻辑（可单测） ---------- */
  function agreementText() {
    return '我确认所上传的教材内容由本人合法持有权利或已获授权，同意平台仅作个人学习与分享用途；' +
      '如涉侵权，权利人可通过邮箱 416449541@qq.com 或 QQ 416449541 提交通知，平台核实后将删除。' +
      '本人已阅读并同意《用户协议》' + AGREEMENT_VERSION + ' 版本。';
  }

  // 勾选行：协议名做成可点击链接，跳到协议全文页（#/agreement）
  function agreementHTML() {
    return '我确认所上传的教材内容由本人合法持有权利或已获授权，同意平台仅作个人学习与分享用途；' +
      '如涉侵权，权利人可通过邮箱 <a href="mailto:416449541@qq.com">416449541@qq.com</a> 或 QQ 416449541 提交通知，平台核实后将删除。' +
      '本人已阅读并同意<a href="#/agreement" class="link-agreement">《用户协议》</a>' + AGREEMENT_VERSION + ' 版本。';
  }

  // 协议全文（与 docs/用户协议.md 同步）：结构化章节，供 #/agreement 页渲染
  const AGREEMENT_SECTIONS = [
    ['一、适用范围', '本协议适用于词伴.WordPal（以下简称"本平台"）提供的教材上传、个人主页、教材分享与导入功能。使用这些功能前，请完整阅读并同意本协议。你可以在设置页随时查看本协议全文。'],
    ['二、服务性质', '本平台是学习工具提供方，不创作、不提供、不推荐任何教材内容。你上传的教材内容由你本人提供，本平台仅在你提交后进行人工审核，审核通过的教材仅供你个人或其他用户自行选择导入，平台不从教材内容中获取任何费用或分成。'],
    ['三、你对上传内容的责任', '你确认对你上传的教材内容拥有合法权利，或已获得权利人的明确授权。教材、课文、单词表、译文等通常受著作权保护，未经授权的完整复制与公开传播可能构成侵权。上传内容先进入独立暂存数据库由平台人工审核，审核不通过的内容不会被发布；平台有权在无理由的情况下拒绝任何上传。审核通过仅表示内容通过形式检查，不代表平台对内容版权作任何担保或背书，版权责任仍由上传者自行承担。平台保留在收到权利人投诉后随时下架、删除相关内容的权利。'],
    ['四、分享与导入', '你可将审核通过的教材设为"分享"（其他用户可发现并免费导入）或"私有"（仅自己可见）。当前所有分享均为免费，平台不收取积分或任何费用。为后续功能预留，教材记录中含有价格字段，当前恒为 0；本平台目前不存在积分交易、充值或结算功能。其他用户导入你的教材后，该教材在其设备上的副本由其自行管理；你无权要求平台强制删除他人设备上的本地副本，平台亦无此技术能力。'],
    ['五、个人主页', '你可自行设置个人主页的可见范围为"公开"或"隐藏"。设为"公开"时，其他登录用户可查看你的主页及你已发布的教材状态。主页仅展示你主动发布并经审核通过的教材，不展示你的学习记录、错题、考试等个人数据。好友可见等更细粒度的隐私选项为后续功能，当前不提供。'],
    ['六、版权投诉与删除', '若你认为是权利人，发现本平台上的内容侵犯了你的合法权益，请通过邮箱 416449541@qq.com 或 QQ 416449541 提交通知。为便于核实，请在通知中尽可能提供：你的身份信息与联系方式；你是权利人的证明（如版权登记、出版合同、授权链条等）；被投诉教材的准确名称、链接或可定位信息；构成侵权的具体说明。平台收到合格通知后，将尽快核实并采取删除、下架等措施；若材料不完整，平台可能要求补充信息。'],
    ['七、免责声明', '平台按"现状"提供服务，不对教材内容的准确性、完整性、适用性作任何明示或默示担保。因你上传侵权内容导致的第三方索赔、行政处罚或其他后果，由你自行承担；因此给平台造成损失的，你应予以赔偿。平台可能因系统维护、政策调整等原因暂停或终止相关功能，无需承担违约责任。'],
    ['八、协议的变更', '本协议可能随功能调整而更新。更新后会在设置页公告并标注新版本号。继续使用相关功能即视为接受更新后的协议。'],
    ['九、其他', '本协议适用中华人民共和国法律。因本协议产生的争议，双方应友好协商解决；协商不成的，提交平台运营方所在地有管辖权的人民法院处理。']
  ];

  function agreementFullView() {
    const esc = function (s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    };
    const sections = AGREEMENT_SECTIONS.map(function (sec) {
      return '<section class="card agreement-section"><h3>' + esc(sec[0]) + '</h3><p class="small">' + esc(sec[1]) + '</p></section>';
    }).join('');
    return '<div class="page-head"><div><div class="row"><h1 class="mb-0">用户协议</h1>' +
      '<span class="sticker grape">' + esc(AGREEMENT_VERSION) + '</span></div>' +
      '<p class="subtitle mt-8">生效日期：2026-12-04　·　完整条款如下</p></div>' +
      '<a class="btn btn-ghost btn-sm" href="#/upload">返回上传页</a></div>' +
      '<div class="agreement-doc">' + sections +
      '<div class="card agreement-section"><h3>联系方式</h3><p class="small">举报 / 版权投诉：<a href="mailto:416449541@qq.com">416449541@qq.com</a>　·　QQ 416449541</p></div>' +
      '<p class="small muted mt-16">本文档为草稿，最终以平台内展示版本为准。</p>' +
      '<div class="row mt-16"><a class="btn btn-primary" href="#/home">返回首页</a></div></div>';
  }

  /* 导入他人教材：必须走统一检查点（后端 importSharedBook），返回内容副本；
     调用方拿到 payload 后用 Store.addBook 落本地，不能绕过检查点直接读教材树。 */
  function importFlow(bookId, api) {
    const call = api || importSharedBook;
    return call(bookId).then(function (result) {
      if (!result || !result.payload || !Array.isArray(result.payload.units)) {
        throw new Error('教材内容为空，无法导入');
      }
      return result;
    });
  }

  function canShowInShared(book) {
    return !!(book && book.status === 'published' && book.visibility === 'public' && Number(book.price || 0) === 0);
  }

  /* 导入他人的教材时按本机重新编号，避免不同教材的作者 ID 在学员本地互相覆盖
     （core.js 用 type+':' + id 作为全局键）。 */
  function reidPayload(payload, bookId) {
    const b = JSON.parse(JSON.stringify(payload || {}));
    const p = String(bookId || 'bk_shared');
    b.id = p;
    let seq = 0;
    (b.units || []).forEach(function (u, ui) {
      u.id = p + '_u' + (ui + 1);
      (u.lessons || []).forEach(function (l, li) {
        l.id = p + '_l' + (ui + 1) + '_' + (li + 1);
        ['words', 'phrases', 'sentences'].forEach(function (key) {
          (l[key] || []).forEach(function (item) { item.id = p + '_' + (++seq); });
        });
        (l.texts || []).forEach(function (t, ti) {
          t.id = p + '_t' + (ui + 1) + '_' + (li + 1) + '_' + (ti + 1);
          (t.paragraphs || []).forEach(function (para, pi) { para.id = t.id + '_p' + (pi + 1); });
        });
      });
    });
    return b;
  }

  /* ---------- 视图字符串 ---------- */
  function uploadView() {
    return '<section class="card">' +
      '<h2>上传我的教材</h2>' +
      '<p class="small muted">上传后进入人工审核队列，审核通过才会出现在分享市场。平台不预置任何教材内容。</p>' +
      '<div class="row mt-16">' +
      '<a class="btn btn-ghost" href="#" data-action="download-template" data-format="json">下载 JSON 模板</a>' +
      '<a class="btn btn-ghost" href="#/tutorial">查看使用教程</a>' +
      '</div>' +
      '<div class="field mt-16"><label>选择教材文件（仅支持 JSON）</label>' +
      '<input id="upload-file" class="input" type="file" accept=".json,application/json"></div>' +
      '<div class="field"><label>教材名称</label><input id="upload-title" class="input" placeholder="留空则用文件中的教材名称"></div>' +
      '<div class="field"><label>可见范围</label>' +
      VISIBILITY_OPTIONS.map(function (o, i) {
        return '<label class="check-row"><input type="radio" name="upload-visibility" value="' + o.value + '"' +
          (i === 0 ? ' checked' : '') + '> <span>' + o.label + '</span></label>';
      }).join('') +
      '<div class="small muted">公开：所有学员都能在教材库看到并可导入；私有：仅自己可见。</div></div>' +
      '<div id="upload-preview" class="mt-16"></div>' +
      '<label class="check-row mt-16"><input id="upload-agree" type="checkbox"> <span>' + agreementHTML() + '</span></label>' +
      '<div class="row row-end mt-16">' + '<button class="btn btn-primary" data-action="upload-submit">提交审核</button>' + '</div>' +
      '</section>';
  }

  function previewHTML(summary) {
    if (!summary) return '';
    const b = summary.books || [];
    return '<div class="card"><b>解析结果</b><div class="small mt-8">' +
      '教材 ' + b.length + ' 本 · 单元 ' + (summary.stats.units || 0) + ' · 课程 ' + (summary.stats.lessons || 0) +
      ' · 单词 ' + (summary.stats.word || 0) + ' · 短语 ' + (summary.stats.phrase || 0) +
      ' · 句子 ' + (summary.stats.sentence || 0) + ' · 课文 ' + (summary.stats.text || 0) + '</div>' +
      (summary.warnings && summary.warnings.length
        ? '<div class="small warn mt-8">' + summary.warnings.slice(0, 5).join('；') + '</div>' : '') +
      '</div>';
  }

  function sharedView(items) {
    const list = (items || []).filter(canShowInShared);
    if (!list.length) return '<section class="card"><h2>分享发现</h2><p class="small muted">暂无公开的分享教材。</p></section>';
    return '<section class="card"><h2>分享发现</h2><p class="small muted">以下教材由用户上传并经人工审核，免费导入。</p>' +
      '<div class="list">' + list.map(function (b) {
        return '<div class="list-row"><div class="list-main"><b>' + esc(b.title) + '</b>' +
          '<div class="small muted">' + esc(b.subtitle || '') + ' · 被导入 ' + (b.downloads || 0) + ' 次 · 免费</div></div>' +
          '<button class="btn btn-primary" data-action="shared-import" data-book="' + esc(b.id) + '">导入</button>' +
          '<a class="btn btn-ghost" href="#/u/' + esc(b.owner_id) + '">作者主页</a></div>';
      }).join('') + '</div></section>';
  }

  function profileView(data) {
    if (!data) return '<section class="card"><p class="small muted">正在加载…</p></section>';
    const items = data.items || [];
    return '<section class="card"><h2>' + esc(data.name) + ' 的主页</h2>' +
      '<p class="small muted">' + (data.visibility === 'public' ? '公开可见' : '仅自己可见') +
      ' · 已发布 ' + items.length + ' 本教材</p>' +
      (items.length ? '<div class="list">' + items.map(function (b) {
        return '<div class="list-row"><div class="list-main"><b>' + esc(b.title) + '</b>' +
          '<div class="small muted">' + esc(b.subtitle || '') + ' · ' +
          (b.visibility === 'public' ? '公开' : '私有') + ' · 被导入 ' + (b.downloads || 0) + ' 次</div></div>' +
          (b.visibility === 'public' ? '<a class="btn btn-ghost" href="#/shared">去发现页导入</a>' : '') + '</div>';
      }).join('') + '</div>' : '<p class="small muted">还没有已发布的教材。</p>') +
      '</section>';
  }

  function myContentHome(items) {
    const list = items || [];
    return '<section class="card"><h2>我的发布</h2>' +
      (list.length ? '<div class="list">' + list.map(function (b) {
        return '<div class="list-row"><div class="list-main"><b>' + esc(b.title) + '</b>' +
          '<div class="small muted">' + (b.visibility === 'public' ? '公开' : '私有') +
          ' · ' + esc(b.status) + ' · 被导入 ' + (b.downloads || 0) + ' 次</div></div>' +
          '<button class="btn btn-ghost" data-action="toggle-mine-visibility" data-book="' + esc(b.id) +
          '" data-next="' + (b.visibility === 'public' ? 'private' : 'public') + '">' +
          (b.visibility === 'public' ? '设为私有' : '设为公开') + '</button></div>';
      }).join('') + '</div>' : '<p class="small muted">还没有发布教材。上传后经人工审核即可发布。</p>') +
      '<div class="row mt-16"><a class="btn btn-primary" href="#/upload">上传教材</a>' +
      '<a class="btn btn-ghost" href="#/shared">分享发现</a></div></section>';
  }

  function reportView(contact) {
    const c = contact || {};
    return '<section class="card"><h2>版权举报</h2>' +
      '<p class="small muted">如果你是权利人，认为平台内容侵犯你的合法权益，请通过以下方式提交通知。' +
      '请提供权属证明、具体内容和联系方式，平台核实后将尽快删除或下架。</p>' +
      '<div class="mt-16"><div><b>举报邮箱：</b>' + esc(c.email || '416449541@qq.com') + '</div>' +
      '<div class="mt-8"><b>举报 QQ：</b>' + esc(c.qq || '416449541') + '</div></div></section>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  window.UserContent = {
    AGREEMENT_VERSION: AGREEMENT_VERSION,
    VISIBILITY_OPTIONS: VISIBILITY_OPTIONS,
    submitBook: submitBook, mySubmissions: mySubmissions,
    pendingSubmissions: pendingSubmissions, approveSubmission: approveSubmission, rejectSubmission: rejectSubmission,
    sharedBooks: sharedBooks, myBooks: myBooks, patchBook: patchBook, importSharedBook: importSharedBook,
    reportContact: reportContact, profile: profile, setProfileVisibility: setProfileVisibility,
    agreementText: agreementText, agreementHTML: agreementHTML, agreementFullView: agreementFullView,
    importFlow: importFlow, canShowInShared: canShowInShared,
    reidPayload: reidPayload,
    uploadView: uploadView, previewHTML: previewHTML, sharedView: sharedView,
    profileView: profileView, myContentHome: myContentHome, reportView: reportView
  };
})();
