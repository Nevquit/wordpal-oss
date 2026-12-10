"""用 Wiktionary 数据（Kaikki.org 数据源）生成音标音节补丁表。

背景：教材音标常省略成音节元音（ankle 写作 /ˈæŋkl/，Wiktionary 写作 /ˈæŋ.kəl/），
导致前端按元音核切分时段数少于拼写音节，字母块与音标块对不上。

本脚本从 scripts/data/wiktionary-ipa.json 读取预先抓取的数据，只采用两类可靠证据：
  1) 带点 IPA：按 "." 切出的音标段数 == 拼写表段数 → 采用该带点音标作为补丁；
  2) hyph 音节模板：段数 == 拼写表段数 → 记录目标段数，供前端按 n 强制切音标。

输出 js/ipa-patch-data.js：
  window.IpaPatch = {
    ipa: { ankle: "ˈæŋ.kəl", ... },     // 带点音标，直接按点切
    count: { bottle: 2, ... }            // 目标段数（hyph 佐证）
  }

前端 recite.js 优先用 ipa 补丁切音标；count 用于音标无点但需强制段数的场景。
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WIKT = os.path.join(HERE, 'data', 'wiktionary-ipa.json')
SYLL = os.path.join(ROOT, 'js', 'syllables-data.js')
OUT = os.path.join(ROOT, 'js', 'ipa-patch-data.js')


def load_syllable_table():
    text = open(SYLL, encoding='utf-8').read()
    m = re.search(r'window\.SyllableTable\s*=\s*(\{.*\})\s*;', text, re.S)
    if not m:
        raise RuntimeError('无法解析 syllables-data.js')
    return json.loads(m.group(1))


def ipa_segments(ipa):
    raw = ipa.strip().strip('/')
    parts = [p.strip() for p in raw.split('.') if p.strip()]
    return parts


def main():
    if not os.path.exists(WIKT):
        raise SystemExit('缺少 ' + WIKT + '，请先运行抓取脚本')
    wikt = json.load(open(WIKT, encoding='utf-8'))
    syl = load_syllable_table()

    ipa_patch = {}
    count_patch = {}
    # 与前端 IPA_VOWEL 一致的元音核判定（含成音节符号）
    vowel_re = re.compile('[ɑɒɔəɐæʌeɛiɪoʊuɜɞøœɵɶaɚɝɫ]')
    diphthongs = ('aɪə aʊə aɪ aʊ ɔɪ eɪ oʊ əʊ ai au oi ei ou əu ɪə ʊə eə iə').split()

    def core_count(raw):
        raw = re.sub(r'[ˈˌ()]', '', raw.strip('/'))
        n, i = 0, 0
        while i < len(raw):
            if raw[i] == '\u0329':
                n += 1; i += 1; continue
            if i + 1 < len(raw) and raw[i + 1] == '\u0329':
                n += 1; i += 2; continue
            if not vowel_re.match(raw[i]):
                i += 1; continue
            step = next((len(d) for d in diphthongs if raw.startswith(d, i)), 1)
            n += 1; i += step
        return n

    for word, entry in wikt.items():
        if not isinstance(entry, dict):
            continue
        syl_n = len(syl.get(word, [])) if isinstance(syl.get(word), list) else 0
        if syl_n < 2:
            continue
        ipa = entry.get('ipa')
        if ipa:
            # 带点音标：按点切；否则按 IPA 元音核计数。
            # 核数 == 拼写表段数才采用（保证颜色块一一对应）。
            if '.' in ipa:
                ok = len(ipa_segments(ipa)) == syl_n
            else:
                ok = core_count(ipa) == syl_n
            if ok:
                ipa_patch[word] = ipa.strip()
        hyph = entry.get('hyph')
        if isinstance(hyph, list) and len(hyph) == syl_n:
            count_patch[word] = syl_n

    # 拼写表把单音节词误切成两块（TeX 断字点不是音节边界），强制整词一块。
    # 这些词的 Wiktionary IPA 经人工校验均为单音节核，无成音节元音。
    whole = ['realm', 'warmth', 'corpse', 'cramped', 'ere', 'forbes', 'graham']
    whole = [w for w in whole if w not in ipa_patch]

    data = {'ipa': ipa_patch, 'count': count_patch, 'whole': whole}
    js = ('/* 音标音节补丁（由 Wiktionary/Kaikki 数据离线生成，勿手工编辑）。\n'
          ' * ipa: 带点音标，段数与拼写音节表一致；count: hyph 佐证的目标段数；\n'
          ' * whole: 拼写表误将单音节词切成多块，强制整词一块。 */\n'
          'window.IpaPatch = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(js)
    print('ipa patch:', len(ipa_patch), 'count patch:', len(count_patch))
    print('sample:', list(ipa_patch.items())[:8])
    print('saved:', OUT)


if __name__ == '__main__':
    main()
