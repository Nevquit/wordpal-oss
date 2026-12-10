"""把八年级上册三份原始数据（单词/课文/短语）组装成七年级导入台版同款结构。"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

words = json.load(open(os.path.join(DATA, '八上_单词_原始.json'), encoding='utf-8'))['words']
texts = json.load(open(os.path.join(DATA, '八上_课文英文_原始.json'), encoding='utf-8'))['texts']
zh_map = {t['title']: t['paragraphs'] for t in json.load(open(os.path.join(DATA, '八上_课文中文译文.json'), encoding='utf-8'))['texts']}
phrases = json.load(open(os.path.join(DATA, '八上_关键短语_原始.json'), encoding='utf-8'))
sentence_zh = json.load(open(os.path.join(DATA, '八上_句子中文.json'), encoding='utf-8'))

# 音手动校正：仅两处，其余保持原始提取值
PHONETIC_FIX = {
    ('Unit 1', 'Olympics'): 'əˈlɪmpɪks',   # 重音位置修正（原 ˈəʊlɪmpɪks 误）
    ('Unit 2', 'guess'): 'ɡes',             # ASCII g 改 IPA ɡ
}

# 全局连续编号：进度/错题以 type:id 为键，跨单元必须唯一
W_N = P_N = S_N = 0

def split_sentences(paragraph):
    """按句末标点拆句，但双引号内的 .!? 不拆（避免对话引号被拆散）"""
    text = paragraph.replace('\n', ' ')
    out, cur, in_quote = [], [], False
    for i, ch in enumerate(text):
        cur.append(ch)
        if ch == '"':
            in_quote = not in_quote
        if ch in '.!?' and not in_quote and i + 1 < len(text) and text[i + 1].isspace():
            out.append(''.join(cur).strip())
            cur = []
    if ''.join(cur).strip():
        out.append(''.join(cur).strip())
    return out

UNIT_TITLES = {
    'Unit 1': 'This is me',
    'Unit 2': 'Getting along',
    'Unit 3': 'Make it happen!',
    'Unit 4': 'Digital life',
    'Unit 5': 'Play by the rules?',
    'Unit 6': 'When disaster strikes',
}

def unit_id(unit):
    return 'unit_' + unit.lower().replace(' ', '_')

def lesson_id(unit):
    return 'lesson_' + unit.lower().replace(' ', '_')

# 单元 -> 课程标题（取课文1标题）
lesson_title = {}
for t in texts:
    if t['slot'] == '课文1':
        lesson_title[t['unit']] = t['title']

units = []
for i, unit in enumerate(['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4', 'Unit 5', 'Unit 6'], 1):
    lesson = {
        'id': lesson_id(unit),
        'title': lesson_title.get(unit, UNIT_TITLES[unit]),
        'words': [], 'phrases': [], 'sentences': [], 'texts': []
    }
    # 单词
    for w in words:
        if w['unit'] != unit:
            continue
        W_N += 1
        lesson['words'].append({
            'id': 'w_g8a_%04d' % W_N,
            'en': w['word'],
            'zh': w['meaning'],
            'phonetic': PHONETIC_FIX.get((unit, w['word']), w['phonetic'].strip('/')),
            'example': '',
            'pos': w['pos'].rstrip('.'),
            'phoneticVerified': bool(w['phonetic'])
        })
    # 短语
    for p in phrases:
        if p['unit'] != unit:
            continue
        P_N += 1
        lesson['phrases'].append({
            'id': 'p_g8a_%04d' % P_N,
            'en': p['phrase'],
            'zh': p['zh'],
            'example': p.get('example', '')
        })
    # 句子：从课文段落拆句（与七年级一致，每条英文+中文）
    zhs = []
    for t in texts:
        if t['unit'] != unit:
            continue
        zlist = zh_map.get(t['title'], [])
        for pi, para in enumerate(t['paragraphs']):
            if pi < len(zlist):
                zhs.append(zlist[pi])
    for t in texts:
        if t['unit'] != unit:
            continue
        for para in t['paragraphs']:
            for sent in split_sentences(para):
                if len(sent) > 15:
                    S_N += 1
                    sid = 's_g8a_%04d' % S_N
                    lesson['sentences'].append({
                        'id': sid,
                        'en': sent,
                        'zh': sentence_zh.get(sid, '')
                    })
    # 课文（中英对照）
    for t in texts:
        if t['unit'] != unit:
            continue
        zlist = zh_map.get(t['title'], [])
        lesson['texts'].append({
            'id': 't_%s_u%d_g8a' % ('dev' if t['slot'] == '课文2' else 'main', i),
            'title': t['title'],
            'section': t['section'],
            'slot': t['slot'],
            'sourcePage': t['sourcePage'],
            'paragraphs': [
                {
                    'en': para,
                    'zh': zlist[pi] if pi < len(zlist) else ''
                }
                for pi, para in enumerate(t['paragraphs'])
            ]
        })
    units.append({'id': unit_id(unit), 'title': 'Unit %d: %s' % (i, UNIT_TITLES[unit]), 'lessons': [lesson]})

book = {
    'id': 'bk_fltrp_g8a_2024',
    'title': '英语 八年级上册（外研版·2024）',
    'subtitle': '根据2022年版课程标准修订',
    'description': '外语教学与研究出版社 · 八年级上册。从PDF逐页截图提取，含完整课文、单词、关键短语与例句。',
    'source': '（根据2022年版课程标准修订）义务教育教科书 英语 八年级上册.pdf',
    'extractedAt': '2026-12-03T20:40:00',
    'units': units
}

out = os.path.join(DATA, '英语八上_外研版2024_导入台版.json')
json.dump({'textbooks': [book]}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('written:', out)
print('units:', len(units))
for u in units:
    l = u['lessons'][0]
    print(' ', u['id'], 'words=%d phrases=%d sentences=%d texts=%d' % (
        len(l['words']), len(l['phrases']), len(l['sentences']), len(l['texts'])))
