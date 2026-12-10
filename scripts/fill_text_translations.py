"""把 data/课文中文译文.json 回填到课文数据（JSON 与可选 SQLite 数据库）。

用法：
    python scripts/fill_text_translations.py                 # 只更新 data/*.json
    python scripts/fill_text_translations.py --db /data/wordpal.db  # 同时更新数据库（自动备份）
"""
import argparse
import json
import sqlite3
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAP_PATH = ROOT / "data" / "课文中文译文.json"
DATA_FILES = [
    ROOT / "data" / "英语七上_外研版2024_导入台版.json",
    ROOT / "data" / "英语七上_外研版2024_提取数据.json",
]


def translations():
    return json.loads(MAP_PATH.read_text(encoding="utf-8"))


def walk_texts(node):
    if isinstance(node, dict):
        if "paragraphs" in node and "title" in node:
            yield node
        for value in node.values():
            yield from walk_texts(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk_texts(value)


def apply_json(trans, dry_run=False):
    total = 0
    for path in DATA_FILES:
        data = json.loads(path.read_text(encoding="utf-8"))
        texts = list(walk_texts(data))
        changed = 0
        for text in texts:
            lines = trans.get(text["title"])
            if not lines:
                raise SystemExit("缺少译文：%s" % text["title"])
            paras = text["paragraphs"]
            if len(lines) != len(paras):
                raise SystemExit("段落数不一致：%s json=%d map=%d" % (text["title"], len(paras), len(lines)))
            for para, zh in zip(paras, lines):
                if para.get("zh") != zh:
                    para["zh"] = zh
                    changed += 1
        if not dry_run:
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("JSON %s: %d 篇 / 更新 %d 段" % (path.name, len(texts), changed))
        total += changed
    return total


def apply_db(db_path, trans, dry_run=False):
    source = sqlite3.connect(str(db_path))
    rows = source.execute(
        "select ci.id, t.title, ci.paragraph_index from content_items ci "
        "join texts t on t.id = ci.text_id where ci.type = 'text'"
    ).fetchall()
    pending = []
    for item_id, title, index in rows:
        lines = trans.get(title)
        if not lines or index is None or index < 1 or index > len(lines):
            raise SystemExit("数据库段落缺少译文：%s idx=%s" % (title, index))
        pending.append((lines[index - 1], item_id))
    if dry_run:
        print("DB %s: 将更新 %d 段（未写入）" % (db_path, len(pending)))
        source.close()
        return len(pending)
    backup = db_path.with_name(db_path.name + ".bak-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
    dst = sqlite3.connect(str(backup))
    source.backup(dst)
    dst.close()
    source.executemany("update content_items set zh = ?, zh_paragraph = ? where id = ?",
                       [(zh, zh, item_id) for zh, item_id in pending])
    source.commit()
    source.close()
    print("DB %s: 更新 %d 段，备份 %s" % (db_path, len(pending), backup.name))
    return len(pending)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, help="同时回填 SQLite 数据库路径")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    trans = translations()
    apply_json(trans, args.dry_run)
    if args.db:
        apply_db(args.db, trans, args.dry_run)


if __name__ == "__main__":
    main()
