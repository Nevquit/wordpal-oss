/*
 * 音频清单工具库：从教材数据生成离线音频清单，合并候选，并提供浏览器端解析函数。
 * 只做纯数据处理，不依赖网络；运行：node tools/audio/build-manifest.js
 */
'use strict';

function normalizeKey(text) {
  return String(text == null ? '' : text)
    .toLowerCase()
    .trim()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeFileKey(text) {
  return normalizeKey(text).replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || 'word';
}

function asBooks(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.textbooks)) return data.textbooks;
  return [];
}

function collectItems(data) {
  const out = [];
  asBooks(data).forEach(function (book, bookIndex) {
    (book.units || []).forEach(function (unit, unitIndex) {
      (unit.lessons || []).forEach(function (lesson, lessonIndex) {
        [['words', 'word'], ['phrases', 'phrase']].forEach(function (pair) {
          (lesson[pair[0]] || []).forEach(function (raw, itemIndex) {
            const en = String((raw && raw.en) || '').trim();
            if (!en) return;
            out.push({
              id: String((raw && raw.id) || pair[1] + '_' + bookIndex + '_' + unitIndex + '_' + lessonIndex + '_' + itemIndex),
              type: pair[1],
              word: en,
              key: normalizeKey(en),
              phonetic: String((raw && raw.phonetic) || ''),
              example: String((raw && raw.example) || ''),
              pos: String((raw && raw.pos) || ''),
              phoneticVerified: !!(raw && raw.phoneticVerified),
              bookId: String(book.id || ''),
              bookTitle: String(book.title || ''),
              unitId: String(unit.id || ''),
              unitTitle: String(unit.title || ''),
              lessonId: String(lesson.id || ''),
              lessonTitle: String(lesson.title || '')
            });
          });
        });
      });
    });
  });
  return out;
}

function recomputeStats(manifest) {
  const items = manifest.items || [];
  manifest.stats = {
    entries: items.length,
    occurrences: items.reduce(function (n, item) { return n + ((item.ids || []).length || 1); }, 0),
    words: items.filter(function (i) { return i.type === 'word'; }).length,
    phrases: items.filter(function (i) { return i.type === 'phrase'; }).length,
    audioReady: items.filter(function (i) { return i.status === 'verified' && !!i.audioUrl; }).length,
    candidates: items.filter(function (i) { return i.status === 'candidate-unreviewed'; }).length,
    missing: items.filter(function (i) { return i.status === 'missing'; }).length
  };
  return manifest;
}

function buildManifest(data, options) {
  options = options || {};
  const map = new Map();
  collectItems(data).forEach(function (item) {
    if (!item.key) return;
    if (!map.has(item.key)) {
      map.set(item.key, {
        id: item.id,
        ids: [item.id],
        type: item.type,
        word: item.word,
        key: item.key,
        fileKey: safeFileKey(item.key),
        phonetic: item.phonetic,
        example: item.example,
        pos: item.pos,
        phoneticVerified: item.phoneticVerified,
        bookId: item.bookId,
        bookTitle: item.bookTitle,
        unitId: item.unitId,
        unitTitle: item.unitTitle,
        lessonId: item.lessonId,
        lessonTitle: item.lessonTitle,
        occurrences: [{ bookId: item.bookId, unitId: item.unitId, lessonId: item.lessonId }],
        status: 'missing',
        audioUrl: '',
        accent: '',
        audioSource: '',
        audioLicense: '',
        attribution: '',
        candidate: null,
        fallbackTts: { locale: 'en-US', text: item.word }
      });
      return;
    }
    const existing = map.get(item.key);
    existing.ids.push(item.id);
    existing.occurrences.push({ bookId: item.bookId, unitId: item.unitId, lessonId: item.lessonId });
  });

  const manifest = {
    schemaVersion: 1,
    generatedAt: options.generatedAt || new Date().toISOString(),
    sourceFile: options.sourceFile || '',
    sourceNote: '教材数据为权威来源；音频候选须人工审核后才可标记为 verified。',
    items: Array.from(map.values())
  };
  return recomputeStats(manifest);
}

function applyCandidates(manifest, candidatesData) {
  const itemsMap = {};
  (manifest.items || []).forEach(function (item) { itemsMap[item.key] = item; });
  const candidates = (candidatesData && candidatesData.items) || {};

  Object.keys(candidates).forEach(function (key) {
    const item = itemsMap[key];
    const c = candidates[key];
    if (!item || !c) return;
    item.candidate = {
      phonetic: String(c.phonetic || ''),
      audioUrl: String(c.audioUrl || ''),
      accent: String(c.accent || ''),
      source: String(c.source || ''),
      license: String(c.license || ''),
      attribution: String(c.attribution || ''),
      approved: !!c.approved,
      fetchedAt: String(c.fetchedAt || '')
    };
    if (!item.phonetic && c.phonetic) item.phonetic = String(c.phonetic);
    if (c.approved && c.localAudioUrl) {
      item.status = 'verified';
      item.audioUrl = String(c.localAudioUrl);
      item.accent = String(c.accent || '');
      item.audioSource = String(c.source || '');
      item.audioLicense = String(c.license || 'unreviewed');
      item.attribution = String(c.attribution || '');
      item.fallbackTts.locale = item.accent === 'UK' ? 'en-GB' : 'en-US';
    } else if (c.audioUrl) {
      item.status = 'candidate-unreviewed';
    }
  });
  return recomputeStats(manifest);
}

function uniqueKeys(manifest) {
  return Array.from(new Set((manifest.items || []).map(function (i) { return i.key; }).filter(Boolean)));
}

function resolveAudio(manifest, text) {
  const key = normalizeKey(text);
  const item = (manifest && manifest.items || []).find(function (i) { return i.key === key; });
  if (!item || item.status !== 'verified' || !item.audioUrl) return null;
  return item;
}

function browserModule(manifest) {
  return '/* 自动生成：由 tools/audio/build-manifest.js 输出，请勿手工编辑 */\n' +
    'window.WORD_AUDIO_MANIFEST = ' + JSON.stringify(manifest, null, 2) + ';\n';
}

function normalizeUrl(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (value.indexOf('//') === 0) return 'https:' + value;
  return value;
}

function guessAccent(audioUrl) {
  const value = String(audioUrl || '').toLowerCase();
  if (/(_gb_|gb_|_uk|uk_|\/gb\/|\/uk\/)/.test(value)) return 'UK';
  if (/(_us_|us_|_en_us|\/us\/)/.test(value)) return 'US';
  return '';
}

function candidateFromApi(word, data) {
  const entry = Array.isArray(data) ? data[0] : data;
  if (!entry || typeof entry !== 'object' || entry.title || !entry.word) return null;
  const phonetics = Array.isArray(entry.phonetics) ? entry.phonetics : [];
  const withAudio = phonetics.filter(function (p) { return p && normalizeUrl(p.audio); });
  const chosen = withAudio[0] || {};
  const audioUrl = normalizeUrl(chosen.audio);
  return {
    word: String(word),
    phonetic: String(entry.phonetic || chosen.text || ''),
    audioUrl: audioUrl,
    audioUrls: withAudio.map(function (p) { return normalizeUrl(p.audio); }),
    accent: guessAccent(audioUrl),
    source: 'dictionaryapi.dev',
    license: 'unverified',
    attribution: 'Free Dictionary API；音频实际宿主与授权须人工复核',
    approved: false,
    fetchedAt: new Date().toISOString()
  };
}

module.exports = {
  normalizeKey: normalizeKey,
  safeFileKey: safeFileKey,
  asBooks: asBooks,
  collectItems: collectItems,
  buildManifest: buildManifest,
  applyCandidates: applyCandidates,
  recomputeStats: recomputeStats,
  uniqueKeys: uniqueKeys,
  resolveAudio: resolveAudio,
  browserModule: browserModule,
  normalizeUrl: normalizeUrl,
  guessAccent: guessAccent,
  candidateFromApi: candidateFromApi
};
