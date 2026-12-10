"""从 Wiktionary（Kaikki.org 的数据源）批量拉取英文词的带点 IPA 与 hyph 音节模板。

用法：
    python scripts/fetch_wiktionary.py                 # 全量词库
    python scripts/fetch_wiktionary.py --limit 100     # 只跑前 100 词（测试）
    python scripts/fetch_wiktionary.py --vocab PATH    # 指定词库

输出：scripts/data/wiktionary-ipa.json
    { "ankle": {"ipa": "/ˈæŋ.kəl/", "hyph": ["an", "kle"]}, ... }

说明：
- 只取 wikitext 里第一个 {{IPA|en|/.../}} 的 phonemic 转写，保留 IPA 里的 "." 音节边界。
- hyph 来自 {{hyph|en|an|kle}} 模板。
- 走本地代理（7897），失败自动重试；支持断点续传（已抓过的词跳过）。
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_VOCAB = os.path.join(os.path.dirname(ROOT), 'vocabulary-book.json')
OUT = os.path.join(HERE, 'data', 'wiktionary-ipa.json')
API = 'https://en.wiktionary.org/w/api.php'
BATCH = 50
RETRY = 3
PROXY = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy') or 'http://127.0.0.1:7897'


def collect_words(vocab_path, limit):
    with open(vocab_path, encoding='utf-8') as f:
        data = json.load(f)
    words = []
    seen = set()
    for unit in data.get('units', []):
        for lesson in unit.get('lessons', []):
            for w in lesson.get('words', []):
                en = str(w.get('en', '')).strip().lower()
                if en and w.get('phonetic') and en not in seen:
                    seen.add(en)
                    words.append(en)
    return words[:limit] if limit else words


def parse_ipa(wikitext):
    """取第一个 {{IPA|en|/.../}} 里的 phonemic 转写（斜杠包裹），保留内部 "."。"""
    for m in re.finditer(r'\{\{IPA\|en\|([^}]+)\}\}', wikitext, re.I):
        for part in m.group(1).split('|'):
            part = part.strip()
            if len(part) >= 2 and part.startswith('/') and part.endswith('/'):
                return part
    return None


def parse_hyph(wikitext):
    for m in re.finditer(r'\{\{hyph\|en\|([^}]+)\}\}', wikitext, re.I):
        parts = [p.strip() for p in m.group(1).split('|') if p.strip()]
        if len(parts) > 1:
            return parts
    return None


def fetch_batch(opener, titles):
    """用 curl 走代理请求（本机 urllib 代理对 Wiktionary 返回 502）。"""
    import tempfile
    fd, path = tempfile.mkstemp(suffix='.json')
    os.close(fd)
    try:
        for attempt in range(RETRY):
            cmd = ['curl', '-s', '-m', '60', '-x', PROXY, '--get',
                   '--data-urlencode', 'titles=' + '|'.join(titles),
                   API + '?action=query&prop=revisions&rvprop=content&format=json&formatversion=2&redirects=1',
                   '-o', path]
            r = subprocess.run(cmd, capture_output=True)
            try:
                with open(path, encoding='utf-8') as f:
                    payload = json.load(f)
                if payload.get('query', {}).get('pages'):
                    return payload
            except Exception:
                pass
            if attempt == RETRY - 1:
                print('  batch failed:', r.stderr.decode('utf-8', 'ignore')[:200], file=sys.stderr)
                return None
            time.sleep(1 + attempt)
        return None
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--vocab', default=DEFAULT_VOCAB)
    ap.add_argument('--limit', type=int, default=0)
    args = ap.parse_args()

    words = collect_words(args.vocab, args.limit)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    result = {}
    if os.path.exists(OUT):
        with open(OUT, encoding='utf-8') as f:
            result = json.load(f)
    todo = [w for w in words if w not in result]
    print('total words: %d, already fetched: %d, todo: %d' % (len(words), len(result), len(todo)))

    opener = None
    for i in range(0, len(todo), BATCH):
        batch = todo[i:i + BATCH]
        payload = fetch_batch(opener, batch)
        if payload:
            by_title = {}
            for page in payload.get('query', {}).get('pages', []):
                title = str(page.get('title', '')).lower()
                rev = page.get('revisions') or []
                text = rev[0].get('content', '') if rev else ''
                by_title[title] = text
            # 处理重定向：title 可能是别名，映射到原词
            redirects = payload.get('query', {}).get('redirects', [])
            for r in redirects:
                src = str(r.get('from', '')).lower()
                dst = str(r.get('to', '')).lower()
                if src in by_title and dst in by_title:
                    by_title[src] = by_title[dst]
            for w in batch:
                text = by_title.get(w, '')
                ipa = parse_ipa(text) if text else None
                hyph = parse_hyph(text) if text else None
                if ipa or hyph:
                    result[w] = {'ipa': ipa, 'hyph': hyph}
                else:
                    result[w] = {}
        if (i // BATCH + 1) % 10 == 0 or i + BATCH >= len(todo):
            print('  progress %d/%d, collected %d' % (min(i + BATCH, len(todo)), len(todo), len(result)))
            with open(OUT, 'w', encoding='utf-8') as f:
                json.dump(result, f, ensure_ascii=False, separators=(',', ':'))

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, separators=(',', ':'))
    with_ipa = sum(1 for v in result.values() if v.get('ipa'))
    with_dot = sum(1 for v in result.values() if v.get('ipa') and '.' in v['ipa'])
    with_hyph = sum(1 for v in result.values() if v.get('hyph'))
    print('done: %d entries, %d with IPA, %d with dotted IPA, %d with hyph'
          % (len(result), with_ipa, with_dot, with_hyph))
    print('saved:', OUT)


if __name__ == '__main__':
    main()
