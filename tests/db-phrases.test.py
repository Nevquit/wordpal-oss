#!/usr/bin/env python3
"""数据库短语中文与新增短语校验（先于同步运行会失败）。"""
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
conn = sqlite3.connect(ROOT / 'backend' / 'wordpal.db')

phrase_total = conn.execute('SELECT COUNT(*) FROM content_items WHERE type="phrase"').fetchone()[0]
phrase_no_zh = conn.execute(
    'SELECT COUNT(*) FROM content_items WHERE type="phrase" AND (zh IS NULL OR zh="")'
).fetchone()[0]
sentence_total = conn.execute('SELECT COUNT(*) FROM content_items WHERE type="sentence"').fetchone()[0]
sentence_no_zh = conn.execute(
    'SELECT COUNT(*) FROM content_items WHERE type="sentence" AND (zh IS NULL OR zh="")'
).fetchone()[0]
point_out = conn.execute(
    'SELECT zh FROM content_items WHERE type="phrase" AND en="point out" LIMIT 1'
).fetchone()

passed = 0
failed = 0


def ok(label, cond, extra=''):
    global passed, failed
    if cond:
        passed += 1
        print('  PASS  ' + label)
    else:
        failed += 1
        print('  FAIL  ' + label + ('  -> ' + str(extra) if extra else ''))


ok('短语总数达到 120+', phrase_total >= 120, phrase_total)
ok('所有短语均有中文', phrase_no_zh == 0, phrase_no_zh)
ok('句子总数 77', sentence_total == 77, sentence_total)
ok('所有句子均有中文', sentence_no_zh == 0, sentence_no_zh)
ok('point out 中文含指出', bool(point_out and point_out[0] and '指出' in point_out[0]),
   point_out[0] if point_out else None)

print(f'\n结果: {passed} passed, {failed} failed')
conn.close()
raise SystemExit(1 if failed else 0)
