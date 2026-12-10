#!/usr/bin/env python3
"""增量同步：回填数据库短语/句子中文，并插入主数据新增短语（保留学习进度）。"""
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
DB = ROOT / 'backend' / 'wordpal.db'

source = json.loads((DATA / '英语七上_外研版2024_提取数据.json').read_text(encoding='utf-8'))
textbook = source['textbooks'][0]
conn = sqlite3.connect(DB)
conn.row_factory = sqlite3.Row

# lesson_id 映射：unit 序号 -> lesson id（每单元一课）
lesson_by_no = {}
for row in conn.execute('SELECT l.id, u.title FROM lessons l JOIN units u ON u.id = l.unit_id'):
    import re
    m = re.search(r'Unit (\d)', row['title'] or '')
    if m:
        lesson_by_no[int(m.group(1))] = row['id']

now = datetime.now(timezone.utc).isoformat()
updated_zh = 0
inserted = 0

for unit in textbook['units']:
    import re
    m = re.search(r'unit_unit_(\d)', unit['id'] or '')
    if not m:
        continue
    no = int(m.group(1))
    lesson_id = lesson_by_no.get(no)
    if not lesson_id:
        continue
    lesson = (unit.get('lessons') or [{}])[0]

    # 1) 回填已有 content_items 的中文（按 en + type 匹配）
    for item in (lesson.get('phrases') or []) + (lesson.get('sentences') or []):
        typ = 'phrase' if item in (lesson.get('phrases') or []) else 'sentence'
        zh = (item.get('zh') or '').strip()
        if not zh:
            continue
        cur = conn.execute(
            'UPDATE content_items SET zh=? WHERE lesson_id=? AND type=? AND en=? AND (zh IS NULL OR zh="")',
            (zh, lesson_id, typ, item['en']),
        )
        updated_zh += cur.rowcount

    # 2) 插入数据库中尚不存在的短语
    existing = {r[0] for r in conn.execute(
        'SELECT lower(trim(en)) FROM content_items WHERE lesson_id=? AND type="phrase"', (lesson_id,)
    )}
    max_pos = conn.execute(
        'SELECT COALESCE(MAX(position), -1) FROM content_items WHERE lesson_id=? AND type="phrase"', (lesson_id,)
    ).fetchone()[0]
    for item in lesson.get('phrases') or []:
        key = (item.get('en') or '').strip().lower()
        if not key or key in existing:
            continue
        existing.add(key)
        max_pos += 1
        conn.execute(
            'INSERT INTO content_items (lesson_id, text_id, type, en, zh, phonetic, example, keywords, '
            'paragraph_index, en_paragraph, zh_paragraph, position, id, created_at) '
            'VALUES (?, NULL, "phrase", ?, ?, NULL, ?, "null", NULL, NULL, NULL, ?, ?, ?)',
            (lesson_id, item.get('en', ''), item.get('zh', ''), item.get('example', ''), max_pos,
             str(uuid.uuid4()), now),
        )
        inserted += 1

conn.commit()
total = conn.execute('SELECT COUNT(*) FROM content_items').fetchone()[0]
print(f'中文回填 {updated_zh} 条，新增短语 {inserted} 条，当前 content_items 共 {total} 条')
conn.close()
