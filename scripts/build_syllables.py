#!/usr/bin/env python3
"""离线生成拼写音节表 js/syllables-data.js（供单词背诵按读音分块使用）。

原理与 Pyphen 一致：用 LibreOffice 的 hyph_en_US.dic（TeX 连字符规则）
对词做 hyphenation，奇数权值为可切点，再套 left/right hyphen min 过滤。
规则数据是纯文本、离线内置，不依赖 pip / pyphen。

用法：
  python scripts/build_syllables.py
可选：把词库放到 ../vocabulary-book.json（默认），或用 --vocab 指定路径。
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIC = os.path.join(ROOT, 'scripts', 'data', 'hyph_en_US.dic')
VOCAB = os.path.abspath(os.path.join(ROOT, '..', 'vocabulary-book.json'))
OUTPUT = os.path.join(ROOT, 'js', 'syllables-data.js')


def load_patterns(path):
    patterns = {}
    left_min, right_min = 2, 3
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('%'):
                continue
            if line.upper().startswith('UTF-8'):
                continue
            if line.upper().startswith('LEFTHYPHENMIN'):
                left_min = int(line.split()[-1]); continue
            if line.upper().startswith('RIGHTHYPHENMIN'):
                right_min = int(line.split()[-1]); continue
            if line.upper().startswith('COMPOUND'):
                continue
            # pattern 里数字紧跟字母，表示该字母「之前」间隙的权值。
            # 例如 .a2ch4 -> 字母 '.ach'，权值 [0,2,0,4,0]（多一个末尾位）。
            chars, values = [], []
            for ch in line:
                if ch.isdigit():
                    if values:
                        values[-1] = values[-1] * 10 + int(ch)
                else:
                    chars.append(ch)
                    values.append(0)
            values.append(0)
            patterns[''.join(chars)] = values
    # 按 pattern 首字符分组：匹配时只看同首字母的规则，避免每词扫全表。
    index = {}
    for pat, vals in patterns.items():
        index.setdefault(pat[0], []).append((pat, vals))
    return index, left_min, right_min


def hyphenate(word, patterns, left_min, right_min):
    w = '.' + word.lower() + '.'
    n = len(w)
    values = [0] * (n + 1)
    for i in range(n):
        for pat, vals in patterns.get(w[i], ()):
            if w.startswith(pat, i):
                for j, v in enumerate(vals):
                    if i + j <= n:
                        values[i + j] = max(values[i + j], v)
    # w[i] 对应 word[i-1]（i>=1）；values[i] 为奇数表示 word 第 i 个字母前可切
    cuts = []
    for i in range(1, len(word)):
        if values[i] % 2 == 1 and i >= left_min and len(word) - i >= right_min:
            cuts.append(i)
    parts = []
    prev = 0
    for c in cuts:
        parts.append(word[prev:c])
        prev = c
    parts.append(word[prev:])
    return parts


# 合法英语起音组合（onset）：切点前的辅音归前一音节，
# 切点后保留一个合法起音给后一音节。TeX 只给段数，切点用这套规则校正。
ONSET2 = set('bl br cl cr dr fl fr gl gr pl pr sc sk sl sm sn sp st sw tr tw dw dw'.split())
ONSET3 = set('spl spr scr str skr squ thr'.split())


def is_vowel(ch):
    return ch in 'aeiouy'


def vowel_cores(w):
    cores = []
    i = 0
    while i < len(w):
        if is_vowel(w[i]):
            j = i
            while j + 1 < len(w) and is_vowel(w[j + 1]):
                j += 1
            cores.append([i, j])
            i = j
        i += 1
    return cores


def onset_cut(w, from_idx, core_start):
    """在 from_idx..core_start 的辅音簇里找切点：保留最长合法起音给后一音节。"""
    cluster = w[from_idx:core_start]
    best = core_start  # 默认整簇归后（单辅音情形）
    for length in (3, 2, 1):
        if length <= len(cluster):
            tail = cluster[-length:]
            if length == 1 or (length == 2 and tail in ONSET2) or (length == 3 and tail in ONSET3):
                best = core_start - length
                break
    return max(from_idx, best)


def refine_cuts(word, n):
    """按元音核把单词分成 n 段：核数多于 n 就合并最近两核，少于 n 就拆最长核；
    切点用合法 onset 校正，避免 tex|tbook 这类断字点。"""
    w = word.lower()
    if n <= 1 or len(w) <= n:
        return [word]
    cores = vowel_cores(w)
    if not cores:
        return [word]
    groups = [[c] for c in cores]
    while len(groups) > n:
        best, score = -1, 1 << 30
        for i in range(len(groups) - 1):
            a, b = groups[i][0], groups[i + 1][0]
            gap = b[0] - a[1]
            if b[0] == b[1] and w[b[0]] == 'e' and b[1] == len(w) - 1:
                gap -= 10  # 词尾哑音 e 优先并入前核
            if gap < score:
                score, best = gap, i
        if best < 0:
            break
        merged = sorted(groups[best] + groups[best + 1], key=lambda c: c[0])
        groups[best:best + 2] = [merged]
    while len(groups) < n:
        best, span = 0, -1
        for i, g in enumerate(groups):
            size = g[-1][1] - g[0][0]
            if size > span:
                span, best = size, i
        g = groups[best]
        if len(g) > 1:
            groups[best:best + 1] = [g[:1], g[1:]]
        else:
            first, last = g[0][0], g[0][1]
            mid = (first + last) // 2
            if mid >= last:
                break
            groups[best:best + 1] = [[[first, mid]], [[mid + 1, last]]]
    cuts = []
    for idx in range(len(groups) - 1):
        end = groups[idx][-1][1]
        next_start = groups[idx + 1][0][0]
        cuts.append(onset_cut(w, end + 1, next_start))
    # 保证切点单调且每块非空
    parts, prev = [], 0
    for c in cuts:
        c = max(prev + 1, min(c, len(w) - (len(cuts) - len(parts))))
        parts.append(word[prev:c])
        prev = c
    parts.append(word[prev:])
    return parts if len(parts) == n and all(parts) else [word]


# 英语二合字母（digraph）：ph/ch/sh/th/wh/gh 是一个不可分割的拼写单位，
# onset 重算若把切点落进这些组合中间（alp|ha、ge|grap|hy）就是错的。
DIGRAPHS = ('ph', 'ch', 'sh', 'th', 'wh', 'gh')


def split_digraph(parts):
    """切点是否落在二合字母中间（如 alp|ha 中的 p|h）。"""
    for i in range(len(parts) - 1):
        for d in DIGRAPHS:
            if parts[i].endswith(d[0]) and parts[i + 1].startswith(d[1]):
                return True
    return False


def single_consonant_part(parts):
    """是否产生单独的辅音段（如 ac|t|ing）——TeX 原始断字不应被拆成这样。"""
    return any(len(p) == 1 and p not in 'aeiouy' for p in parts)


def postprocess(parts, word=None):
    """TeX 断字点只取段数，切点由合法 onset 规则重新计算。

    保护：若 onset 重算会把二合字母拆开或造出单辅音段，而 TeX 原始断字没有
    这些问题，则保留 TeX 原始切点（如 geography -> ge|og|ra|phy）。
    """
    parts = [p for p in parts if p]
    if len(parts) <= 1 or word is None:
        return parts
    refined = refine_cuts(word, len(parts))
    if len(refined) > 1 and all(refined):
        # TeX 原始断字更干净时不采用 onset 重算结果
        if not (not split_digraph(parts) and not single_consonant_part(parts) and
                (split_digraph(refined) or single_consonant_part(refined))):
            parts = refined
    # 合并首尾单字母孤立段（a-bout -> about），短词不动
    if len(word) > 3:
        while len(parts) > 1 and len(parts[0]) == 1:
            parts[1] = parts[0] + parts[1]
            parts.pop(0)
        while len(parts) > 1 and len(parts[-1]) == 1:
            parts[-2] = parts[-2] + parts[-1]
            parts.pop()
    return parts


def collect_words(vocab_path):
    words = set()
    # 教材 JSON（仓库内 data/）
    data_dir = os.path.join(ROOT, 'data')
    for name in os.listdir(data_dir):
        if not name.endswith('.json'):
            continue
        try:
            with open(os.path.join(data_dir, name), encoding='utf-8') as f:
                data = json.load(f)
        except Exception:
            continue
        books = data.get('textbooks', []) if isinstance(data, dict) else (data if isinstance(data, list) else [])
        for book in books:
            if not isinstance(book, dict):
                continue
            for unit in book.get('units', []):
                for lesson in unit.get('lessons', []):
                    for key in ('words', 'phrases'):
                        for item in lesson.get(key, []):
                            en = str(item.get('en', '')).strip()
                            if re.fullmatch(r"[A-Za-z][A-Za-z'-]*", en):
                                words.add(en.lower())
    # 大词库（外部）
    if os.path.exists(vocab_path):
        with open(vocab_path, encoding='utf-8') as f:
            data = json.load(f)
        for unit in data.get('units', []):
            for lesson in unit.get('lessons', []):
                for item in lesson.get('words', []):
                    en = str(item.get('en', '')).strip()
                    if re.fullmatch(r"[A-Za-z][A-Za-z'-]*", en):
                        words.add(en.lower())
    return words


def main():
    vocab = sys.argv[sys.argv.index('--vocab') + 1] if '--vocab' in sys.argv else VOCAB
    patterns, left_min, right_min = load_patterns(DIC)
    words = collect_words(vocab)
    table = {}
    for w in sorted(words):
        raw = hyphenate(w, patterns, left_min, right_min)
        parts = postprocess(raw, w)
        if len(parts) > 1:
            table[w] = parts
    with open(OUTPUT, 'w', encoding='utf-8') as f:
        f.write('/* 由 scripts/build_syllables.py 离线生成，请勿手改。 */\n')
        f.write('window.SyllableTable = ')
        json.dump(table, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print('words:', len(words), 'entries:', len(table), 'output:', OUTPUT)
    for w in ['textbook', 'abandon', 'absolute', 'abbreviation', 'computer', 'international', 'about']:
        print(' ', w, '->', table.get(w, [w]))


if __name__ == '__main__':
    main()
