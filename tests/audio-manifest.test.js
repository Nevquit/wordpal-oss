/*
 * 音频清单工具单元测试（Node，纯逻辑，无网络依赖）
 * 覆盖：清单生成、归一化、候选审核门槛、浏览器模块、API 响应解析。
 * 运行：node tests/audio-manifest.test.js
 */
const fs = require('fs');
const path = require('path');
const lib = require('../tools/audio/audio-lib');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}

console.log('\n=== 音频清单工具单元测试 ===\n');

ok('归一化忽略大小写/标点/多余空格', lib.normalizeKey("  T-Shirt,  Grey! ") === 't shirt grey', lib.normalizeKey("  T-Shirt,  Grey! "));
ok('文件名键安全化', lib.safeFileKey("junior high") === 'junior-high');

const fixture = {
  textbooks: [{
    id: 'bk1', title: '测试教材', units: [{
      id: 'u1', title: 'Unit 1', lessons: [{
        id: 'l1', title: 'Lesson 1',
        words: [
          { id: 'w1', en: 'Ready', zh: '准备好', phonetic: 'ˈredi' },
          { id: 'w2', en: 'ready', zh: '准备好', phonetic: 'ˈredi' }
        ],
        phrases: [{ id: 'p1', en: 'junior high', zh: '初中' }]
      }]
    }]
  }]
};
const manifest = lib.buildManifest(fixture, { generatedAt: '2026-12-02T00:00:00.000Z', sourceFile: 'fixture.json' });
ok('清单按归一化词合并重复词', manifest.items.length === 2, String(manifest.items.length));
ok('重复词保留出现次数', manifest.items.find(function (i) { return i.key === 'ready'; }).ids.length === 2);
ok('短语进入清单', manifest.items.some(function (i) { return i.type === 'phrase' && i.key === 'junior high'; }));
ok('新清单默认全部 missing', manifest.stats.missing === 2);

const withCandidate = lib.applyCandidates(manifest, {
  items: {
    ready: {
      phonetic: '/ˈredi/', audioUrl: 'https://example.test/ready.mp3', accent: 'US',
      source: 'dictionaryapi.dev', license: 'unverified', approved: false
    }
  }
});
ok('未审核候选不进入播放器', withCandidate.items.find(function (i) { return i.key === 'ready'; }).status === 'candidate-unreviewed');
ok('未审核候选无本地音频地址', withCandidate.stats.audioReady === 0);

const approved = lib.applyCandidates(manifest, {
  items: {
    ready: {
      phonetic: '/ˈredi/', localAudioUrl: 'data/audio/en_us/ready.mp3', accent: 'US',
      source: 'dictionaryapi.dev', license: 'reviewed', attribution: '人工复核', approved: true
    }
  }
});
ok('审核后候选标记为 verified', approved.items.find(function (i) { return i.key === 'ready'; }).status === 'verified');
ok('审核后统计音频可用 1 条', approved.stats.audioReady === 1);
ok('resolveAudio 返回已审核词条', !!lib.resolveAudio(approved, 'READY'));
ok('resolveAudio 不返回缺失词条', lib.resolveAudio(approved, 'junior high') === null);

const browserJs = lib.browserModule(manifest);
ok('浏览器模块挂到 window', browserJs.indexOf('window.WORD_AUDIO_MANIFEST = ') >= 0);
ok('浏览器模块包含词条', browserJs.indexOf('"word": "Ready"') >= 0);

const sample = lib.candidateFromApi('hello', [{
  word: 'hello', phonetic: 'həˈləʊ',
  phonetics: [
    { text: 'həˈləʊ', audio: '//ssl.gstatic.com/dictionary/static/sounds/hello--_gb_1.mp3' },
    { text: 'hɛˈləʊ' }
  ]
}]);
ok('API 候选解析音标', sample && sample.phonetic === 'həˈləʊ');
ok('API 候选补全 https', sample && sample.audioUrl.indexOf('https://') === 0);
ok('API 候选识别英式口音', sample && sample.accent === 'UK');
ok('API 候选默认未审核', sample && sample.approved === false);
ok('API 错误响应被忽略', lib.candidateFromApi('zzz', { title: 'No Definitions Found' }) === null);

const generatedPath = path.join(ROOT, 'data', '单词音频清单.json');
const sourcePath = path.join(ROOT, 'data', '英语七上_外研版2024_提取数据.json');
if (fs.existsSync(generatedPath) && fs.existsSync(sourcePath)) {
const generatedJson = JSON.parse(fs.readFileSync(generatedPath, 'utf8'));
const sourceData = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const expected = lib.buildManifest(sourceData);
ok('已生成清单词条数与教材一致', generatedJson.stats.entries === expected.stats.entries, generatedJson.stats.entries + ' vs ' + expected.stats.entries);
ok('已生成清单词条目与教材构建结果一致', generatedJson.stats.words === expected.stats.words, generatedJson.stats.words + ' vs ' + expected.stats.words);
ok('已生成清单覆盖合并后的去重短语', generatedJson.stats.phrases === expected.stats.phrases && generatedJson.stats.phrases > 100, String(generatedJson.stats.phrases));
} else {
  console.log('  SKIP 已生成清单校验（开源仓库不含教材数据）');
}
ok('浏览器清单文件存在', fs.existsSync(path.join(ROOT, 'js', 'audio-manifest.js')));

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
