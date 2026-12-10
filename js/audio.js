/* 语音朗读、键盘音效与录音：全部使用浏览器原生能力，无需外部服务 */
(function () {
  let token = 0;
  let sequenceToken = 0;
  let paused = false;
  let currentAudio = null;

  /* 音色元数据：id / 中文名 / 适用场景，供设置页与测试读取 */
  const SOUND_TYPES = [
    { id: 'mechanical', label: '机械键盘', group: 'keys' },
    { id: 'normal', label: '普通电脑键盘', group: 'keys' },
    { id: 'typewriter', label: '打字机', group: 'keys' },
    { id: 'mahjong', label: '麻将声', group: 'fun' },
    { id: 'shooter', label: '射击声', group: 'fun' },
    { id: 'rain', label: '雨滴声', group: 'fun' },
    { id: 'xylophone', label: '木琴声', group: 'fun' }
  ];
  const DEFAULT_SETTINGS = { accent: 'US', gender: 'female', rate: 1, typingSound: true, resultSound: true, soundType: 'mechanical', volume: 0.4 };
  function settings() {
    const u = window.Store && Store.currentUser();
    const s = u ? u.settings : DEFAULT_SETTINGS;
    /* 兼容旧用户数据：新增字段补默认值 */
    return Object.assign({}, DEFAULT_SETTINGS, s);
  }
  function voices() {
    return (window.speechSynthesis && speechSynthesis.getVoices()) || [];
  }
  function pickVoice() {
    const s = settings();
    const wantLang = s.accent === 'UK' ? 'en-gb' : 'en-us';
    let list = voices().filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf(wantLang.slice(0, 5)) === 0; });
    if (!list.length) list = voices().filter(function (v) { return /^en/i.test(v.lang || ''); });
    if (!list.length) return null;
    const femaleWords = ['female', 'samantha', 'victoria', 'karen', 'moira', 'zira', 'jenny', 'aria', 'hazel', 'serena', 'susan', 'google us english'];
    const maleWords = ['male', 'daniel', 'alex', 'david', 'george', 'ryan', 'oliver', 'guy', 'thomas', 'mark'];
    const words = s.gender === 'male' ? maleWords : femaleWords;
    const match = list.find(function (v) {
      const name = (v.name || '').toLowerCase();
      return words.some(function (w) { return name.indexOf(w) >= 0; });
    });
    return match || list[0];
  }

  /* 本地音频清单：由 tools/audio/build-manifest.js 生成，只有 verified 条目可被播放 */
  function normalizeAudioKey(text) {
    return String(text == null ? '' : text).toLowerCase().trim()
      .replace(/[’']/g, '')
      .replace(/[^a-z0-9\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function localAudioFor(text) {
    const key = normalizeAudioKey(text);
    const manifest = window.WORD_AUDIO_MANIFEST;
    if (!key || !manifest || !Array.isArray(manifest.items)) return null;
    return manifest.items.find(function (item) {
      return item && item.key === key && item.status === 'verified' && item.audioUrl;
    }) || null;
  }
  function playLocalAudio(item, opts) {
    if (!window.Audio || !item || !item.audioUrl) return false;
    const myToken = token;
    const audio = new Audio(item.audioUrl);
    currentAudio = audio;
    const rate = opts.rate || settings().rate || 1;
    if ('playbackRate' in audio) audio.playbackRate = rate;
    audio.onended = function () {
      if (myToken === token) { currentAudio = null; if (opts.onend) opts.onend(); }
    };
    audio.onerror = function () {
      if (myToken === token) {
        currentAudio = null;
        if (opts.onerror) opts.onerror();
      }
    };
    try {
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(function () { if (myToken === token) { currentAudio = null; if (opts.onerror) opts.onerror(); } });
      }
    } catch (e) {
      currentAudio = null;
      if (opts.onerror) opts.onerror();
      return false;
    }
    return true;
  }

  const Speech = {
    supported: function () { return !!(window.speechSynthesis && window.speechSynthesis.speak); },
    localAudio: localAudioFor,
    refresh: function () { if (this.supported()) voices(); },
    stop: function () {
      token += 1; sequenceToken += 1; paused = false;
      if (currentAudio) {
        try { currentAudio.pause(); currentAudio.currentTime = 0; } catch (e) {}
        currentAudio = null;
      }
      if (this.supported()) speechSynthesis.cancel();
    },
    pause: function () { if (this.supported() && speechSynthesis.speaking && !paused) { paused = true; speechSynthesis.pause(); } },
    resume: function () { if (this.supported() && paused) { paused = false; speechSynthesis.resume(); } },
    speak: function (text, opts) {
      opts = opts || {};
      if (!text) return;
      /* 逐词朗读序列内部复用同一 token，避免每次 stop() 把序列误判为已中止 */
      if (!opts.noStop) this.stop();
      const local = localAudioFor(text);
      if (local && playLocalAudio(local, opts)) return;
      if (!this.supported()) return;
      const myToken = token;
      const utter = new SpeechSynthesisUtterance(String(text));
      const v = pickVoice();
      if (v) utter.voice = v;
      utter.lang = settings().accent === 'UK' ? 'en-GB' : 'en-US';
      utter.rate = opts.rate || settings().rate || 1;
      utter.pitch = 1;
      utter.onend = function () { if (myToken === token && opts.onend) opts.onend(); };
      /* 整句朗读时按语音引擎的词边界回调驱动逐词高亮（不支持的浏览器自动降级为不高亮） */
      utter.onboundary = function (e) { if (myToken === token && opts.onBoundary) opts.onBoundary(e); };
      speechSynthesis.speak(utter);
    },
    speakWords: function (text, opts) {
      opts = opts || {};
      const words = String(text || '').match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[^\s]/g) || [];
      if (!words.length) return;
      this.stop();
      const mySeq = sequenceToken;
      let i = 0;
      const self = this;
      function next() {
        if (mySeq !== sequenceToken || i >= words.length) return;
        const cur = words[i];
        self.speak(cur, {
          rate: (opts.rate || settings().rate || 1) * 0.85,
          noStop: true,
          onend: function () { if (mySeq !== sequenceToken) return; i += 1; if (opts.onWord) opts.onWord(i, words); setTimeout(next, 180); }
        });
      }
      next();
    }
  };

  /* 键盘音效：Web Audio 合成，无音频文件依赖 */
  let ctx = null;
  let noise = null;
  let volume = 0.4;
  function audioCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const len = Math.floor(ctx.sampleRate * 0.12);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function burst(freq, dur, gainVal, type) {
    const c = audioCtx();
    if (!c) return;
    const s = c.createBufferSource(); s.buffer = noise;
    const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = type === 'typewriter' ? 0.8 : 1.4;
    const g = c.createGain();
    const now = c.currentTime;
    g.gain.setValueAtTime(Math.max(0.001, gainVal * volume), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    s.connect(filter); filter.connect(g); g.connect(c.destination);
    s.start(now); s.stop(now + dur);
  }
  function tone(freq, dur, gainVal, delay, wave) {
    const c = audioCtx();
    if (!c) return;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = wave || 'sine'; o.frequency.value = freq;
    const now = c.currentTime + (delay || 0);
    g.gain.setValueAtTime(Math.max(0.001, gainVal * volume), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + dur);
  }
  /* 频率滑动音：射击声的「咻——」效果 */
  function sweep(from, to, dur, gainVal, delay, wave) {
    const c = audioCtx();
    if (!c) return;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = wave || 'sawtooth';
    const now = c.currentTime + (delay || 0);
    o.frequency.setValueAtTime(from, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + dur);
    g.gain.setValueAtTime(Math.max(0.001, gainVal * volume), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + dur);
  }
  /* 按键音色：每种音色由若干合成音叠加，纯 Web Audio 无外部文件 */
  const KEY_RECIPES = {
    mechanical: function () { burst(1900, 0.055, 0.3, 'mechanical'); tone(160, 0.04, 0.12, 0, 'triangle'); },
    normal: function () { burst(950, 0.035, 0.15, 'normal'); tone(230, 0.03, 0.06, 0, 'sine'); },
    typewriter: function () { burst(2800, 0.085, 0.42, 'typewriter'); tone(115, 0.045, 0.18, 0, 'square'); },
    /* 麻将声：短促清脆的两张牌碰撞「嗒」 */
    mahjong: function () { burst(2600, 0.03, 0.4, 'mechanical'); burst(1500, 0.07, 0.3, 'normal'); tone(520, 0.05, 0.13, 0, 'triangle'); },
    /* 射击声：高频下滑的「咻」+ 一点枪口噪声 */
    shooter: function () { sweep(1800, 320, 0.12, 0.16, 0, 'sawtooth'); burst(2400, 0.025, 0.18, 'mechanical'); },
    /* 雨滴声：轻柔的高频短点 */
    rain: function () { burst(3600, 0.028, 0.14, 'normal'); tone(880, 0.03, 0.05, 0, 'sine'); },
    /* 木琴声：清脆的双音 */
    xylophone: function () { tone(1046, 0.09, 0.12, 0, 'sine'); tone(1568, 0.11, 0.1, 0.03, 'sine'); }
  };
  /* 删除音色：跟随主音色做低频化，保持听感一致 */
  const DELETE_RECIPES = {
    mahjong: function () { burst(900, 0.06, 0.24, 'normal'); tone(220, 0.05, 0.1, 0, 'triangle'); },
    shooter: function () { sweep(700, 180, 0.1, 0.12, 0, 'sawtooth'); },
    xylophone: function () { tone(784, 0.08, 0.1, 0, 'sine'); tone(587, 0.1, 0.09, 0.03, 'sine'); }
  };
  const Sound = {
    setVolume: function (v) { volume = typeof v === 'number' ? v : settings().volume; },
    enabled: function () { return !!settings().typingSound; },
    resultEnabled: function () { return !!settings().resultSound; },
    types: function () { return SOUND_TYPES.slice(); },
    key: function () {
      if (!this.enabled()) return;
      const t = settings().soundType;
      (KEY_RECIPES[t] || KEY_RECIPES.mechanical)();
    },
    delete: function () {
      if (!this.enabled()) return;
      const t = settings().soundType;
      if (DELETE_RECIPES[t]) { DELETE_RECIPES[t](); return; }
      burst(620, 0.06, 0.22, 'mechanical'); tone(120, 0.05, 0.09, 0, 'triangle');
    },
    complete: function () {
      if (!this.enabled()) return;
      tone(660, 0.07, 0.1, 0, 'sine'); tone(880, 0.1, 0.1, 0.07, 'sine');
    },
    /* 结果提示音独立于按键音开关：正确=明亮上行通过音，错误=低沉下行告警音 */
    result: function (correct) {
      if (!this.resultEnabled()) return;
      if (correct) {
        tone(523, 0.1, 0.13, 0, 'sine'); tone(659, 0.1, 0.13, 0.09, 'sine'); tone(784, 0.18, 0.13, 0.18, 'sine');
      } else {
        /* 告警：方波双声，明显区别于通过音 */
        tone(311, 0.14, 0.1, 0, 'square'); tone(233, 0.22, 0.1, 0.16, 'square');
      }
    }
  };

  /* 录音 */
  const Recorder = {
    stream: null, recorder: null, chunks: [], recording: false, lastBlob: null,
    supported: function () { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); },
    start: async function () {
      if (!this.supported()) throw new Error('当前浏览器不支持录音');
      this.stop();
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.chunks = [];
      this.recorder = new MediaRecorder(this.stream);
      const self = this;
      this.recorder.ondataavailable = function (e) { if (e.data && e.data.size) self.chunks.push(e.data); };
      this.recorder.start();
      this.recording = true;
    },
    stop: function () {
      return new Promise(function (resolve) {
        const self = this;
        if (!this.recorder || !this.recording) { resolve(this.lastBlob); return; }
        this.recorder.onstop = function () {
          self.lastBlob = new Blob(self.chunks, { type: self.recorder.mimeType || 'audio/webm' });
          self.recording = false;
          if (self.stream) self.stream.getTracks().forEach(function (t) { t.stop(); });
          resolve(self.lastBlob);
        };
        this.recorder.stop();
      }.bind(this));
    },
    url: function () { return this.lastBlob ? URL.createObjectURL(this.lastBlob) : ''; }
  };

  window.AudioEngine = { Speech: Speech, Sound: Sound, Recorder: Recorder, SOUND_TYPES: SOUND_TYPES };
  if (Speech.supported()) {
    window.setTimeout(function () { try { speechSynthesis.getVoices(); } catch (e) {} }, 100);
  }
})();
