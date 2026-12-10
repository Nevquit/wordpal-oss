/*
 * 只下载人工 approved 的音频候选到 data/audio/，并写回 localAudioUrl。
 * 未审核候选不会被下载；下载后重新运行 build-manifest.js 才会进入播放器。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./audio-lib');

const ROOT = path.join(__dirname, '..', '..');
const CANDIDATES = path.join(ROOT, 'data', '音频候选_字典API.json');
const AUDIO_DIR = path.join(ROOT, 'data', 'audio');

function extensionFor(url, contentType) {
  const type = String(contentType || '').toLowerCase();
  if (type.indexOf('mpeg') >= 0 || type.indexOf('mp3') >= 0) return '.mp3';
  if (type.indexOf('ogg') >= 0) return '.ogg';
  if (type.indexOf('wav') >= 0) return '.wav';
  const match = String(url || '').match(/\.(mp3|ogg|oga|wav|m4a)(?:\?|$)/i);
  return match ? '.' + match[1].toLowerCase() : '.mp3';
}

async function main() {
  if (!fs.existsSync(CANDIDATES)) throw new Error('没有候选文件：请先运行 fetch-candidates.js');
  const data = JSON.parse(fs.readFileSync(CANDIDATES, 'utf8'));
  const fetchImpl = global.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('当前 Node 版本不支持 fetch，请使用 Node 18+');
  fs.mkdirSync(AUDIO_DIR, { recursive: true });

  let downloaded = 0;
  for (const key of Object.keys(data.items || {})) {
    const item = data.items[key];
    if (!item.approved || !item.audioUrl || item.localAudioUrl) continue;
    const accentDir = item.accent === 'UK' ? 'en_gb' : 'en_us';
    const fileName = lib.safeFileKey(key) + extensionFor(item.audioUrl, '');
    const relative = 'data/audio/' + accentDir + '/' + fileName;
    const target = path.join(ROOT, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    try {
      const res = await fetchImpl(item.audioUrl);
      if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status || 'unknown'));
      const buffer = Buffer.from(await res.arrayBuffer());
      if (!buffer.length) throw new Error('空音频文件');
      fs.writeFileSync(target, buffer);
      item.localAudioUrl = relative;
      downloaded++;
      console.log('已下载 ' + key + ' -> ' + relative);
    } catch (e) {
      console.warn('下载失败 ' + key + '：' + e.message);
    }
  }
  fs.writeFileSync(CANDIDATES, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log('本次下载 ' + downloaded + ' 个音频文件。');
}

if (require.main === module) main().catch(function (e) { console.error(e); process.exit(1); });
module.exports = { AUDIO_DIR, extensionFor, main };
