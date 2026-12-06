/* 简陪练 · 音频引擎：真实采样优先（含中英文人声数拍），缺失时静默降级为 Web Audio 合成 */
(function (global) {
  'use strict';

  var BASE = 'audio/'; // 站点根目录部署时即 /audio/...

  var ctx = null;
  var master = null;
  var lastChordOut = null;
  var samples = new Map();      // url -> { state, ab, buffer, promise }
  var embedded = null;          // 可选：单文件离线预览时注入的 base64 音频映射
  var plucks = new Map();

  function ensure() {
    if (!ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    }
    return ctx;
  }

  // 必须在用户点击的同步事件链中调用（微信 / iOS Safari 解锁）
  function unlock() {
    ensure();
    if (ctx.state !== 'running') ctx.resume();
    var buf = ctx.createBuffer(1, 1, 22050);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
    samples.forEach(function (e) { if (e.state === 'fetched') decode(e); });
  }

  // ---------- 真实采样与内嵌音频 ----------
  function b64ToAb(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function decode(e) {
    var ab = e.ab;
    e.ab = null;
    e.state = 'decoding';
    return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); })
      .then(function (b) { e.buffer = b; e.state = 'ok'; return b; })
      .catch(function () { e.state = 'missing'; return null; });
  }

  function load(url) {
    var e = samples.get(url);
    if (e) return e.promise;
    e = { state: 'loading', ab: null, buffer: null };
    if (embedded && embedded[url]) {
      e.ab = b64ToAb(embedded[url]);
      e.state = 'fetched';
      e.promise = ctx ? decode(e) : Promise.resolve(null);
      samples.set(url, e);
      return e.promise;
    }
    e.promise = Promise.resolve().then(function () {
      if (!/^https?:$/.test(location.protocol)) throw new Error('offline');
      return fetch(url);
    }).then(function (r) {
      var type = r.headers.get('content-type') || '';
      if (!r.ok || type.indexOf('text/html') !== -1) throw new Error('missing');
      return r.arrayBuffer();
    }).then(function (ab) {
      e.ab = ab;
      e.state = 'fetched';
      return ctx ? decode(e) : null;
    }).catch(function () { e.state = 'missing'; return null; });
    samples.set(url, e);
    return e.promise;
  }

  function ready(url) {
    var e = samples.get(url);
    if (!e) { load(url); return null; }
    return e.state === 'ok' ? e.buffer : null;
  }

  function playBuffer(buf, t, out, gainVal) {
    var src = ctx.createBufferSource();
    src.buffer = buf;
    if (gainVal != null && gainVal !== 1) {
      var g = ctx.createGain();
      g.gain.value = gainVal;
      src.connect(g);
      g.connect(out);
    } else {
      src.connect(out);
    }
    src.start(t);
  }

  // ---------- 合成兜底 ----------
  // accentLevel: 2 强拍 | 1 次强拍 | 0 弱拍
  function synthClick(accentLevel, t) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = accentLevel === 2 ? 1760 : (accentLevel === 1 ? 1397 : 1175);
    var amp = accentLevel === 2 ? 0.6 : (accentLevel === 1 ? 0.42 : 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.08);
  }

  function pluck(midi) {
    if (plucks.has(midi)) return plucks.get(midi);
    var sr = ctx.sampleRate;
    var freq = 440 * Math.pow(2, (midi - 69) / 12);
    var period = Math.max(2, Math.round(sr / freq));
    var len = Math.round(sr * 2.2);
    var buf = ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    var ring = new Float32Array(period);
    for (var i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
    for (var k = 1; k < period; k++) ring[k] = 0.5 * (ring[k] + ring[k - 1]);
    var idx = 0;
    for (var j = 0; j < len; j++) {
      var next = (idx + 1) % period;
      var v = ring[idx];
      data[j] = v;
      ring[idx] = 0.996 * 0.5 * (v + ring[next]);
      idx = next;
    }
    plucks.set(midi, buf);
    return buf;
  }

  function synthChord(instrument, chord, t, out, gainScale) {
    var tuning = global.JianChords.INSTRUMENTS[instrument].tuning;
    var level = (instrument === 'guitar' ? 0.2 : 0.26) * (gainScale || 1);
    var k = 0;
    chord.frets.forEach(function (f, i) {
      if (f < 0) return;
      var src = ctx.createBufferSource();
      var g = ctx.createGain();
      src.buffer = pluck(tuning[i] + f);
      g.gain.value = level;
      src.connect(g);
      g.connect(out);
      src.start(t + k * 0.02);
      k++;
    });
  }

  function chordOutput(t) {
    var g = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2800;
    g.connect(lp);
    lp.connect(master);
    if (lastChordOut) lastChordOut.gain.setTargetAtTime(0, t, 0.035);
    lastChordOut = g;
    return g;
  }

  // ---------- 公共接口 ----------
  function playBeat(mode, beatNum, accentLevel, when) {
    if (!ctx || mode === 'mute') return;
    var t = when == null ? ctx.currentTime : when;
    if (mode === 'zh' || mode === 'en') {
      var vbuf = ready(BASE + 'voice/' + mode + '/' + beatNum + '.mp3');
      if (vbuf) {
        playBuffer(vbuf, t, master, accentLevel === 2 ? 1.05 : 0.88);
        return;
      }
    }
    var cbuf = ready(BASE + 'click/' + (accentLevel === 2 ? 'accent' : 'normal') + '.mp3');
    if (cbuf) playBuffer(cbuf, t, master);
    else synthClick(accentLevel, t);
  }

  function playChord(instrument, chordId, when, gainScale) {
    if (!ctx) return;
    var chord = global.JianChords.get(instrument, chordId);
    if (!chord) return;
    var t = when == null ? ctx.currentTime : when;
    var out = chordOutput(t);
    var buf = !chord.custom ? ready(BASE + instrument + '/' + chordId + '.mp3') : null;
    if (buf) playBuffer(buf, t, out, gainScale || 1);
    else synthChord(instrument, chord, t, out, gainScale || 1);
  }

  function playFrets(instrument, frets) {
    unlock();
    var t = ctx.currentTime + 0.01;
    var matchId = global.JianChords.findMatch(instrument, frets);
    var out = chordOutput(t);
    var buf = matchId ? ready(BASE + instrument + '/' + matchId + '.mp3') : null;
    if (buf) playBuffer(buf, t, out, 1);
    else synthChord(instrument, { frets: frets }, t, out, 1);
  }

  function playNote(midi) {
    unlock();
    var t = ctx.currentTime + 0.005;
    var src = ctx.createBufferSource();
    var g = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2800;
    src.buffer = pluck(midi);
    g.gain.value = 0.28;
    src.connect(g);
    g.connect(lp);
    lp.connect(master);
    src.start(t);
  }

  function silenceChord() {
    if (ctx && lastChordOut) lastChordOut.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }

  function preload(instrument, chordIds, beatMode, beatsPerBar) {
    load(BASE + 'click/accent.mp3');
    load(BASE + 'click/normal.mp3');
    if (beatMode === 'zh' || beatMode === 'en') {
      var max = beatsPerBar || 6;
      for (var n = 1; n <= max; n++) load(BASE + 'voice/' + beatMode + '/' + n + '.mp3');
    }
    (chordIds || []).forEach(function (id) {
      if (id && id.charAt(0) !== '~') load(BASE + instrument + '/' + id + '.mp3');
    });
  }

  function setEmbedded(map) {
    embedded = map;
  }

  global.AudioEngine = {
    unlock: unlock,
    preload: preload,
    playBeat: playBeat,
    playChord: playChord,
    playFrets: playFrets,
    playNote: playNote,
    silenceChord: silenceChord,
    setEmbedded: setEmbedded,
    get context() { return ctx; }
  };
})(window);
