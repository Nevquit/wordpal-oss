# 教材模板

开源仓库不包含真实教材数据。为了便于验证导入流程，仓库提供一份格式模板：

```text
templates/cet4-vocabulary-template.json
```

该模板来源为 CET4 词汇表，结构可被管理后台导入台直接解析。

## 文件结构

顶层是 `textbooks` 数组：

```json
{
  "textbooks": [
    {
      "id": "bk_cet4_vocabulary_template",
      "title": "英语词汇本 - CET4 词汇",
      "subtitle": "按首字母分课，共 3323 词",
      "description": "...",
      "source": "...",
      "units": [
        {
          "id": "unit_cet4_vocabulary",
          "title": "CET4 词汇",
          "lessons": [
            {
              "id": "lesson_cet4_a",
              "title": "A",
              "words": [],
              "phrases": [],
              "sentences": [],
              "texts": []
            }
          ]
        }
      ]
    }
  ]
}
```

## 字段说明

### 教材

| 字段 | 说明 |
|---|---|
| `id` | 教材唯一 ID，建议使用稳定字符串 |
| `title` | 教材标题 |
| `subtitle` | 副标题 |
| `description` | 描述 |
| `source` | 数据来源说明 |
| `units` | 单元数组 |

### 单元与课程

| 字段 | 说明 |
|---|---|
| `units[].id` | 单元唯一 ID |
| `units[].title` | 单元标题 |
| `units[].lessons` | 课程数组 |
| `lessons[].id` | 课程唯一 ID |
| `lessons[].title` | 课程标题 |
| `lessons[].words` | 单词数组 |
| `lessons[].phrases` | 短语数组 |
| `lessons[].sentences` | 句子数组 |
| `lessons[].texts` | 课文数组 |

### 单词

```json
{
  "id": "w_cet4_0001",
  "en": "abandon",
  "zh": "vt.丢弃;放弃，抛弃",
  "phonetic": "əˈbændən",
  "example": "",
  "pos": "",
  "phoneticVerified": true
}
```

`id` 必须在全书唯一，因为学习进度和错题以 `type:id` 为键。音标建议不带斜杠。

## CET4 模板概况

- 教材数：1
- 单元数：1
- 课程数：26（A–Z）
- 单词数：3323
- 短语/句子/课文：0
- 首词：`abandon`

## 导入方式

1. 启动后端与管理后台。
2. 使用 admin 账号登录管理后台。
3. 进入「教材管理」。
4. 选择 `templates/cet4-vocabulary-template.json` 导入。
5. 在预览页确认无警告后入库。

导入台解析器也可直接用于校验：

```bash
node tests/cet4-template.test.js
```

该测试会验证模板存在、导入零警告、课程数 26、单词数 3323、A–Z 完整。

## 制作自己的教材

复制 CET4 模板，替换教材元数据与 `units` 内容即可。建议：

- 使用稳定、可读的 ID 命名。
- 所有 `words`、`phrases`、`sentences`、`texts` 的 ID 全书唯一。
- 音标统一为不带斜杠的 IPA。
- 课文段落使用 `{en, zh}` 中英对照结构。
- 导入前先运行解析测试或管理后台预览，确认零警告。
