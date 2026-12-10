/* 单词背诵：按读音（音节）把单词分块，并给每个音素块配一种颜色。
 * 音节优先读 build_syllables.py 离线生成的 window.SyllableTable
 * （TeX 连字符规则定段数 + 合法 onset 定切点）；表外词回退到本文件的轻量算法。
 * 只放纯函数，不碰 DOM；单元测试可直接加载。 */
(function () {
  'use strict';

  const VOWEL_LETTERS = 'aeiouy';
  /* ɚ/ɝ/ɫ 是儿化/成音节元音；l̩ n̩ m̩ ŋ̩（辅音 + U+0329）也自成音节核。 */
  const IPA_VOWEL = /[ɑɒɔəɐæʌeɛiɪoʊuɜɞøœɵɶaɚɝɫ]/;
  const SYLLABIC_MARK = '\u0329';
  const TONE_COUNT = 6;
  /* 合法英语起音：切点后的辅音组合，决定切点落在哪里。 */
  const ONSET2 = ('bl br cl cr dr fl fr gl gr pl pr sc sk sl sm sn sp st sw tr tw dw ' +
    'kw gw kn gn ph ch sh th wh').split(' ').filter(Boolean);
  const ONSET3 = 'spl spr scr str skr squ thr'.split(' ');
  /* IPA 起音：塞擦音 dʒ / tʃ 必须整体归后一音节，不能拆成 d + ʒ。 */
  const IPA_ONSET2 = ('dʒ tʃ ts dz dɹ tɹ bɹ pɹ kɹ fɹ ɡɹ ʃɹ ' +
    'pj bj tj dj kj gj fj hj mj nj lj rj sj vj zj').split(' ').filter(Boolean);
  const IPA_ONSET3 = 'str spr skr'.split(' ').filter(Boolean);
  /* IPA 双元音/三元音算一个音节核，避免 ai + ɔ 被误合并成一个核。长的排前面。 */
  const IPA_DIPHTHONGS = ('aɪə aʊə aɪ aʊ ɔɪ eɪ oʊ əʊ ai au oi ei ou əu ɪə ʊə eə iə')
    .split(' ').filter(Boolean);

  function isVowelLetter(ch) { return VOWEL_LETTERS.indexOf(String(ch).toLowerCase()) >= 0; }
  function table(word) {
    const t = window.SyllableTable;
    if (!t) return null;
    const w = String(word || '').toLowerCase();
    return t[w] || null;
  }
  /* Wiktionary/Kaikki 离线补丁：教材音标省略成音节元音时，用带点音标替换。 */
  function ipaPatch(word) {
    const p = window.IpaPatch;
    if (!p || !p.ipa) return null;
    return p.ipa[String(word || '').toLowerCase()] || null;
  }
  function isWholeWord(word) {
    const p = window.IpaPatch;
    return !!(p && Array.isArray(p.whole) && p.whole.indexOf(String(word || '').toLowerCase()) >= 0);
  }

  /* ---------- 表外词回退：元音核 + 合法 onset ---------- */
  function vowelCores(w, isVowel) {
    const cores = [];
    for (let i = 0; i < w.length; i++) {
      if (isVowel(w[i])) {
        let j = i;
        while (j + 1 < w.length && isVowel(w[j + 1])) j++;
        cores.push([i, j]);
        i = j;
      }
    }
    return cores;
  }
  function onsetCut(w, from, coreStart, two, three) {
    const cluster = w.slice(from, coreStart);
    const on2 = two || ONSET2, on3 = three || ONSET3;
    for (const len of [3, 2, 1]) {
      if (len <= cluster.length) {
        const tail = cluster.slice(-len);
        if (len === 1 || (len === 2 && on2.indexOf(tail) >= 0) || (len === 3 && on3.indexOf(tail) >= 0)) {
          return Math.max(from, coreStart - len);
        }
      }
    }
    return coreStart;
  }
  function fallbackSplit(word, n, isVowel, coresOverride, on2, on3) {
    const w = String(word || '');
    if (!w || n <= 1 || n >= w.length) return [w];
    let cores = coresOverride || vowelCores(w, isVowel || isVowelLetter);
    if (!cores.length) return [w];
    let groups = cores.map(function (c) { return [c]; });
    while (groups.length > n) {
      let best = -1, score = Infinity;
      for (let i = 0; i < groups.length - 1; i++) {
        const a = groups[i][0], b = groups[i + 1][0];
        let gap = b[0] - a[1];
        if (b[0] === b[1] && w[b[0]] === 'e' && b[1] === w.length - 1) gap -= 10;
        if (gap < score) { score = gap; best = i; }
      }
      if (best < 0) break;
      const merged = groups[best].concat(groups[best + 1]).sort(function (x, y) { return x[0] - y[0]; });
      groups.splice(best, 2, merged);
    }
    while (groups.length < n) {
      let best = 0, span = -1;
      for (let i = 0; i < groups.length; i++) {
        const size = groups[i][groups[i].length - 1][1] - groups[i][0][0];
        if (size > span) { span = size; best = i; }
      }
      const g = groups[best];
      if (g.length > 1) groups.splice(best, 1, g.slice(0, 1), g.slice(1));
      else {
        const first = g[0][0], last = g[0][1], mid = Math.floor((first + last) / 2);
        if (mid >= last) break;
        groups.splice(best, 1, [[first, mid]], [[mid + 1, last]]);
      }
    }
    if (groups.length !== n) return [w];
    const parts = [];
    let from = 0;
    for (let i = 0; i < groups.length - 1; i++) {
      const end = groups[i][groups[i].length - 1][1];
      const next = groups[i + 1][0][0];
      const cut = onsetCut(w, end + 1, next, on2, on3);
      if (cut <= from) return [w];
      parts.push(w.slice(from, cut));
      from = cut;
    }
    parts.push(w.slice(from));
    return parts.every(function (p) { return p.length; }) ? parts : [w];
  }

  function isIpaVowel(ch) { return IPA_VOWEL.test(ch); }
  /* 双元音整体算一个核；紧随其后的另一元音必须另起一个核（bai+ɔ 是两个音节）。 */
  function ipaCores(w) {
    const cores = [];
    let i = 0;
    while (i < w.length) {
      /* 成音节辅音：辅音 + U+0329（l̩ n̩ m̩ ŋ̩）自成音节核。
         注意 U+0329 是组合符，可能排在辅音之后，也可能被规范化到前面。 */
      if (w[i] === SYLLABIC_MARK && i > 0) { cores.push([i - 1, i]); i++; continue; }
      if (i + 1 < w.length && w[i + 1] === SYLLABIC_MARK) { cores.push([i, i + 1]); i += 2; continue; }
      if (!isIpaVowel(w[i])) { i++; continue; }
      let len = 1;
      for (const d of IPA_DIPHTHONGS) {
        if (w.startsWith(d, i)) { len = d.length; break; }
      }
      cores.push([i, i + len - 1]);
      i += len;
    }
    return cores;
  }
  function ipaRaw(phonetic) {
    return String(phonetic || '').trim().replace(/^\/+|\/+$/g, '').replace(/[ˈˌ()]/g, '');
  }
  /* 音标切分：按给定段数 n 切，词典自带的「.」优先。 */
  function ipaParts(phonetic, n) {
    const raw = ipaRaw(phonetic);
    if (!raw) return [];
    const byDot = raw.split('.').map(function (s) { return s.trim(); }).filter(Boolean);
    if (byDot.length > 1 && (!n || byDot.length === n)) return byDot;
    const cores = ipaCores(raw);
    return fallbackSplit(raw, n || cores.length, isIpaVowel, cores, IPA_ONSET2, IPA_ONSET3);
  }

  /* 读音段数：有点音标优先点数，否则 IPA 元音核数（双元音算一个）；都没有再用拼写表。 */
  function soundCount(word, phonetic) {
    const raw = ipaRaw(phonetic);
    if (raw) {
      const byDot = raw.split('.').filter(Boolean);
      if (byDot.length > 1) return byDot.length;
      const cores = ipaCores(raw).length;
      if (cores > 1) return cores;
    }
    const t = table(word);
    return (t && t.length > 1) ? t.length : 1;
  }

  /* 字母分块：读音决定段数 n；拼写表段数正好等于 n 时用它，否则按 n 回退切。 */
  function splitLetters(word, n) {
    const w = String(word || '');
    const t = table(w);
    if (t && t.length > 1 && (!n || t.length === n)) return t.slice();
    if (!n || n <= 1) return [w];
    return fallbackSplit(w, n);
  }

  /* 对外主函数：读音决定块数，字母块与音标块同段数、颜色一一对应。
   * tone 取 1..6，对应主题里的 --syl-N-bg / --syl-N-fg。 */
  function splitBySound(word, phonetic) {
    const w = String(word || '');
    /* 拼写表误切的单音节词：强制整词一块。 */
    if (isWholeWord(w)) {
      return { word: w, phonetic: String(phonetic || ''), whole: true,
        syllables: [{ letters: w, ipa: ipaRaw(phonetic), tone: 1 }] };
    }
    const patch = ipaPatch(w);
    const letters = table(w);
    /* 有 Wiktionary 补丁音标：按点或按元音核切，段数与拼写表一致才采用。 */
    if (patch && letters && letters.length > 1) {
      const raw = ipaRaw(patch);
      const byDot = raw.split('.').map(function (s) { return s.trim(); }).filter(Boolean);
      let sounds = null;
      if (byDot.length === letters.length) sounds = byDot;
      else {
        const cores = ipaCores(raw);
        const byCore = fallbackSplit(raw, letters.length, isIpaVowel, cores, IPA_ONSET2, IPA_ONSET3);
        if (byCore.length === letters.length) sounds = byCore;
      }
      if (sounds) {
        return {
          word: w, phonetic: String(phonetic || ''), patched: true,
          syllables: letters.map(function (part, i) {
            return { letters: part, ipa: sounds[i], tone: (i % TONE_COUNT) + 1 };
          })
        };
      }
    }
    const n = soundCount(w, phonetic);
    const baseLetters = splitLetters(w, n);
    const sounds = ipaParts(phonetic, baseLetters.length);
    return {
      word: w,
      phonetic: String(phonetic || ''),
      syllables: baseLetters.map(function (part, i) {
        return { letters: part, ipa: sounds[i] || '', tone: (i % TONE_COUNT) + 1 };
      })
    };
  }

  /* 重音还原：切分用的 ipaRaw 会剥掉 ˈ/ˌ，展示时按原始音标的相对位置补回。
   * 做法：把原始音标（去掉斜杠、括号）里的重音符号计入它后面那一段的字符位置，
   * 从前往后逐段对齐切分后的纯音标串，重音落在哪段的开头/内部就补到哪段。 */
  function restoreStress(parts, phonetic) {
    if (!Array.isArray(parts) || !parts.length) return parts;
    const raw = String(phonetic || '').trim().replace(/^\/+|\/+$/g, '');
    if (!/[ˈˌ]/.test(raw)) return parts;
    /* 段串是去掉斜杠、点、括号、重音后的纯净音标；先按同样规则归一再比对，
       一致才还原（补丁音标与教材音标不同时不做任何改动，避免错位）。 */
    const clean = raw.replace(/[ˈˌ().]/g, '');
    if (clean !== parts.join('')) return parts;
    const marks = [];
    let pos = 0;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === 'ˈ' || ch === 'ˌ') marks.push({ pos: pos, mark: ch });
      else if (ch !== '.' && ch !== '(' && ch !== ')') pos++;
    }
    const locals = parts.map(function () { return []; });
    let offset = 0;
    marks.forEach(function (m) {
      for (let i = 0; i < parts.length; i++) {
        const start = offset, end = offset + parts[i].length;
        /* 重音符号标记的是「紧跟其后的音素」，落在段尾边界时归下一段开头。 */
        if (m.pos >= start && m.pos < end) {
          locals[i].push({ at: m.pos - start, mark: m.mark });
          break;
        }
        offset = end;
      }
    });
    return parts.map(function (p, i) {
      let s = p;
      locals[i].sort(function (a, b) { return a.at - b.at; }).forEach(function (m, k) {
        const at = Math.min(s.length, m.at + k);
        s = s.slice(0, at) + m.mark + s.slice(at);
      });
      return s;
    });
  }

  window.Syllables = {
    TONE_COUNT: TONE_COUNT,
    ipaParts: ipaParts,
    splitLetters: splitLetters,
    soundCount: soundCount,
    splitBySound: splitBySound,
    restoreStress: restoreStress
  };
})();
