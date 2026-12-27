/* 简陪练 · 节拍器精确调度、URL 作业参数解析、本地静默练习记录 */
(function () {
  'use strict';

  var C = window.JianChords;
  var SVG = window.JianSVG;
  var Audio = window.AudioEngine;

  var LS_THEME = 'jian_peilian_theme';
  var LS_LANDSCAPE = 'jian_peilian_landscape';
  var LS_BEAT = 'jian_peilian_beat';
  var LS_STRUM = 'jian_peilian_strum';
  var LS_STATS = 'jian_peilian_stats';
  var LS_LEVELS = 'jian_peilian_my_levels';
  var LS_CHORDS = 'jian_peilian_my_chords';
  var LOOKAHEAD = 0.12;   // 前瞻调度窗口（秒）
  var TICK = 25;          // 调度器唤醒间隔（毫秒），仅用于唤醒，拍点时间以 AudioContext.currentTime 为准
  var BPM_MIN = 40, BPM_MAX = 140;
  var TARGET_ROUNDS = 4;
  var SHARE_ORIGIN = 'https://lian.nan-tuner.cc/';
  var DEF_INST = 'guitar';
  var DEF_BPM = 60;
  var DEF_SIG = '4/4';
  var DEF_STRUM = '1';
  var DEF_BEAT = 'click';

  // 拍号配置：拍数、Gemini 四色霓虹灯序（蓝→绿→黄→红）、强弱重音（2强/1次强/0弱）、每小节2次扫弦拍位
  var SIGS = {
    '4/4': { beats: 4, colors: ['blue', 'green', 'yellow', 'red'],                    accents: [2, 0, 1, 0],       strum2: [0, 2] },
    '3/4': { beats: 3, colors: ['blue', 'green', 'red'],                              accents: [2, 0, 0],          strum2: [0, 2] },
    '2/4': { beats: 2, colors: ['blue', 'red'],                                       accents: [2, 0],             strum2: [0, 1] },
    '6/8': { beats: 6, colors: ['blue', 'green', 'green', 'yellow', 'green', 'red'],  accents: [2, 0, 0, 1, 0, 0], strum2: [0, 3] }
  };

  var $ = function (id) { return document.getElementById(id); };
  var mem = {};
  var store = {
    get: function (k) {
      try {
        var v = localStorage.getItem(k);
        if (v !== null) return v;
      } catch (e) { /* 沙箱或隐私模式回退内存 */ }
      return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null;
    },
    set: function (k, v) {
      var s = String(v);
      mem[k] = s;
      try { localStorage.setItem(k, s); } catch (e) { /* 沙箱或隐私模式忽略 */ }
    }
  };
  function clampInt(v, lo, hi, def) {
    var n = parseInt(v, 10);
    return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
  }

  function readMyLevels() {
    try {
      var list = JSON.parse(store.get(LS_LEVELS));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function saveMyLevels(list) {
    store.set(LS_LEVELS, JSON.stringify(list));
  }

  function readMyChords() {
    try {
      var list = JSON.parse(store.get(LS_CHORDS));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function syncCustomNames() {
    var map = {};
    readMyChords().forEach(function (c) { map[c.inst + ':' + c.id] = c.name; });
    C.setCustomNames(map);
  }
  function saveMyChords(list) {
    store.set(LS_CHORDS, JSON.stringify(list));
    syncCustomNames();
  }
  syncCustomNames();

  // ---------- URL 作业参数（紧凑 Base64URL + 旧版明文向后兼容） ----------
  function toBase64Url(str) {
    var bytes;
    if (typeof TextEncoder !== 'undefined') {
      bytes = new TextEncoder().encode(str);
    } else {
      var enc = unescape(encodeURIComponent(str));
      bytes = new Uint8Array(enc.length);
      for (var i = 0; i < enc.length; i++) bytes[i] = enc.charCodeAt(i);
    }
    var bin = '';
    for (var j = 0; j < bytes.length; j++) bin += String.fromCharCode(bytes[j]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(token) {
    var b64 = String(token).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    var pct = '';
    for (var j = 0; j < bytes.length; j++) pct += '%' + ('0' + bytes[j].toString(16)).slice(-2);
    return decodeURIComponent(pct);
  }

  function parseParams() {
    var p = new URLSearchParams(location.search);
    var savedStrum = ['1', '2', 'beat', 'off'].indexOf(store.get(LS_STRUM)) !== -1 ? store.get(LS_STRUM) : '1';
    var savedBeat = ['click', 'zh', 'en', 'mute'].indexOf(store.get(LS_BEAT)) !== -1 ? store.get(LS_BEAT) : 'click';

    var tok = p.get('t');
    if (tok) {
      try {
        var d = JSON.parse(fromBase64Url(tok));
        if (d && typeof d === 'object') {
          var inst = (d.i === 'u' || d.i === 'ukulele') ? 'ukulele' : DEF_INST;
          var seq = [];
          var assigned = false;
          if (typeof d.k === 'number' && Math.floor(d.k) === d.k && d.k >= 0 && d.k < C.LEVELS[inst].length) {
            seq = C.LEVELS[inst][d.k].seq.slice();
            assigned = true;
          } else {
            var rawChords = Array.isArray(d.c) ? d.c : String(d.c || '').split(',');
            seq = rawChords
              .map(function (s) { return String(s).trim(); })
              .filter(function (id) { return id && C.get(inst, id); });
            assigned = seq.length > 0;
            if (!assigned) seq = C.LEVELS[inst][0].seq.slice();
          }

          var sig = SIGS[d.t] ? d.t : DEF_SIG;
          var sVal = d.s === 'b' ? 'beat' : (d.s === '0' ? 'off' : d.s);
          var strum = ['1', '2', 'beat', 'off'].indexOf(sVal) !== -1 ? sVal : DEF_STRUM;
          var beatAlias = { c: 'click', z: 'zh', e: 'en', m: 'mute' };
          var vVal = beatAlias[d.v] || d.v;
          var beatMode = ['click', 'zh', 'en', 'mute'].indexOf(vVal) !== -1 ? vVal : DEF_BEAT;

          return {
            inst: inst,
            seq: seq,
            sig: sig,
            strum: strum,
            beatMode: beatMode,
            baseBpm: clampInt(d.b, BPM_MIN, BPM_MAX, DEF_BPM),
            autoUp: d.a === 1 || d.a === true || d.a === '1',
            lock: assigned && (d.l === 1 || d.l === true || d.l === '1'),
            note: typeof d.n === 'string' ? d.n.slice(0, 40) : ''
          };
        }
      } catch (e) { /* 非法或损坏短码时自动回退明文或默认状态 */ }
    }

    var legInst = p.get('inst') === 'ukulele' ? 'ukulele' : 'guitar';
    var legSeq = (p.get('chords') || '').split(',')
      .map(function (s) { return s.trim(); })
      .filter(function (id) { return id && C.get(legInst, id); });
    var legAssigned = legSeq.length > 0;
    if (!legAssigned) legSeq = C.LEVELS[legInst][0].seq.slice();

    var legSig = SIGS[p.get('sig')] ? p.get('sig') : '4/4';
    var pStrum = p.get('strum');
    var legStrum = ['1', '2', 'beat', 'off'].indexOf(pStrum) !== -1 ? pStrum : savedStrum;
    var pBeat = p.get('beat');
    var legBeat = ['click', 'zh', 'en', 'mute'].indexOf(pBeat) !== -1 ? pBeat : savedBeat;

    return {
      inst: legInst,
      seq: legSeq,
      sig: legSig,
      strum: legStrum,
      beatMode: legBeat,
      baseBpm: clampInt(p.get('bpm'), BPM_MIN, BPM_MAX, 60),
      autoUp: p.get('autoUp') === '1',
      lock: legAssigned && p.get('lock') === '1',
      note: (p.get('note') || '').slice(0, 40)
    };
  }

  var state = parseParams();
  state.bpm = state.baseBpm;
  state.idx = 0;
  state.sessionBars = 0;
  state.playing = false;
  state.roundsSinceUp = 0;

  // ---------- DOM ----------
  var el = {
    practice: $('practice'), teacher: $('teacher'), explorer: $('explorer'),
    instPill: $('instPill'), instName: $('instName'), seqDots: $('seqDots'),
    orientBtn: $('orientBtn'), orientLbl: $('orientLbl'),
    helpBtn: $('helpBtn'), themeBtn: $('themeBtn'), themeLbl: $('themeLbl'),
    curLevelTag: $('curLevelTag'), roundBadge: $('roundBadge'),
    curCard: $('curCard'), nextCard: $('nextCard'),
    beatsBox: $('beats'), beats: [],
    cardBeatsBox: $('cardBeats'), cardBeats: [],
    autoUpBtn: $('autoUpBtn'), playBtn: $('playBtn'), resetBtn: $('resetBtn'),
    bpmMinus: $('bpmMinus'), bpmPlus: $('bpmPlus'), bpmVal: $('bpmVal'),
    statsLine: $('statsLine'),
    drawer: $('drawer'), backdrop: $('backdrop'), drawerClose: $('drawerClose'),
    noteBox: $('noteBox'), noteText: $('noteText'), drawerStats: $('drawerStats'),
    beatSeg: $('beatSeg'), strumSeg: $('strumSeg'), sigSeg: $('sigSeg'),
    levelBox: $('levelBox'), myLevelWrap: $('myLevelWrap'), myLevelList: $('myLevelList'),
    levelList: $('levelList'), legendBarre: $('legendBarre'),
    explorerEntryWrap: $('explorerEntryWrap'),
    toTeacher: $('toTeacher'), toast: $('toast'),
    doneModal: $('doneModal'), dDesc: $('dDesc'), dBoost: $('dBoost'),
    dRest: $('dRest'), dAgain: $('dAgain'),
    modal: $('modal'), mTitle: $('mTitle'), mDesc: $('mDesc'),
    mInput: $('mInput'), mCancel: $('mCancel'), mOk: $('mOk'),
    tBack: $('tBack'), tInst: $('tInst'), tLevels: $('tLevels'),
    tMyHead: $('tMyHead'), tMyLevels: $('tMyLevels'), tSeq: $('tSeq'),
    tCats: $('tCats'), tCatHint: $('tCatHint'), tLib: $('tLib'), tExplorer: $('tExplorer'),
    tSig: $('tSig'), tStrum: $('tStrum'), tBeat: $('tBeat'),
    tBpm: $('tBpm'), tBpmVal: $('tBpmVal'), tAutoUp: $('tAutoUp'),
    tNote: $('tNote'), tNoteCount: $('tNoteCount'), tLock: $('tLock'),
    tSaveLevel: $('tSaveLevel'), tGen: $('tGen'),
    tShareBox: $('tShareBox'), tLink: $('tLink'),
    tCopyLink: $('tCopyLink'), tCopyWechat: $('tCopyWechat'),
    tQrBox: $('tQrBox'), tQrImg: $('tQrImg'),
    eBack: $('eBack'), eInstBtn: $('eInstBtn'), eName: $('eName'), eAlts: $('eAlts'),
    eTones: $('eTones'), eStrum: $('eStrum'), eDiagram: $('eDiagram'),
    eFretMinus: $('eFretMinus'), eFretVal: $('eFretVal'), eFretPlus: $('eFretPlus'),
    eMode: $('eMode'), eClear: $('eClear'), eSaveChord: $('eSaveChord'),
    eCats: $('eCats'), eCatHint: $('eCatHint'), eLib: $('eLib'),
    eQueueTitle: $('eQueueTitle'), eQueueClear: $('eQueueClear'),
    eQueue: $('eQueue'), eAdd: $('eAdd'), eSaveLv: $('eSaveLv'), eGo: $('eGo')
  };

  // ---------- 主题 ----------
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0E0F12' : '#F4F7FB');
    if (el.themeLbl) el.themeLbl.textContent = t === 'dark' ? '浅色' : '深色';
  }
  el.themeBtn.addEventListener('click', function () {
    var t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(t);
    store.set(LS_THEME, t);
  });
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  // ---------- 静默练习记录 ----------
  function dayKey(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function readStats() {
    var s = null;
    try { s = JSON.parse(store.get(LS_STATS)); } catch (e) { s = null; }
    s = s || { last: '', today: 0, streak: 0 };
    var today = dayKey(new Date());
    var y = new Date(); y.setDate(y.getDate() - 1);
    var alive = s.last === today || s.last === dayKey(y);
    return { raw: s, today: s.last === today ? s.today : 0, streak: alive ? s.streak : 0 };
  }
  function addRound() {
    var s = readStats().raw;
    var today = dayKey(new Date());
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (s.last === today) {
      s.today += 1;
    } else {
      s.streak = s.last === dayKey(y) ? s.streak + 1 : 1;
      s.today = 1;
      s.last = today;
    }
    store.set(LS_STATS, JSON.stringify(s));
  }
  function statsText() {
    var v = readStats();
    return v.today || v.streak ? '今日已稳练 ' + v.today + ' 轮 · 连续 ' + v.streak + ' 天' : '';
  }

  // ---------- 渲染 ----------
  function setCard(card, chordId, anchors) {
    var chord = C.get(state.inst, chordId);
    var name = card.querySelector('.chord-name');
    var diagram = card.querySelector('.diagram');
    name.textContent = '';
    name.classList.toggle('is-long', chord.name.length >= 4);
    var nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = chord.name;
    name.appendChild(nm);
    if (chord.tag) {
      var tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = chord.tag;
      name.appendChild(tag);
    }
    diagram.textContent = '';
    diagram.appendChild(SVG.render(chord, state.inst, anchors));
  }

  function renderCards() {
    var cur = state.seq[state.idx];
    var nxt = state.seq[(state.idx + 1) % state.seq.length];
    setCard(el.curCard, cur, null);
    setCard(el.nextCard, nxt, C.anchors(state.inst, cur, nxt));
  }

  function resolveLevelName(inst, seq, sig) {
    var official = C.LEVELS[inst] || [];
    for (var i = 0; i < official.length; i++) {
      if (sameSeq(official[i].seq, seq)) return official[i].name;
    }
    var mine = readMyLevels();
    for (var j = 0; j < mine.length; j++) {
      var lv = mine[j];
      if (lv.inst === inst && sameSeq(lv.seq, seq) && (!sig || !lv.sig || lv.sig === sig)) return lv.name;
    }
    return '';
  }

  function renderHeader() {
    document.documentElement.setAttribute('data-inst', state.inst);
    el.instName.textContent = C.INSTRUMENTS[state.inst].name;
    el.instPill.setAttribute('data-inst', state.inst);
    el.instPill.disabled = state.lock;
    el.instPill.classList.toggle('is-locked', state.lock);
    var lvName = resolveLevelName(state.inst, state.seq, state.sig);
    el.curLevelTag.textContent = lvName || (state.lock ? '老师作业' : '自定义练习');
    if (el.legendBarre) el.legendBarre.hidden = state.inst === 'ukulele';
    el.seqDots.textContent = '';
    state.seq.forEach(function (_, i) {
      var d = document.createElement('i');
      if (i === state.idx) d.className = 'on';
      el.seqDots.appendChild(d);
    });
    renderRound();
  }

  function renderRound() {
    var len = Math.max(1, state.seq.length);
    var curRound = Math.min(TARGET_ROUNDS, Math.floor(state.sessionBars / len) + 1);
    el.roundBadge.textContent = '第 ' + curRound + '/' + TARGET_ROUNDS + ' 轮';
    el.resetBtn.hidden = state.playing || state.sessionBars === 0;
  }

  function renderDots() {
    Array.prototype.forEach.call(el.seqDots.children, function (d, i) {
      d.className = i === state.idx ? 'on' : '';
    });
  }

  function renderBeatLights() {
    var cfg = SIGS[state.sig];
    el.beatsBox.textContent = '';
    el.beats = [];
    el.cardBeatsBox.textContent = '';
    el.cardBeats = [];
    for (var i = 0; i < cfg.beats; i++) {
      var light = document.createElement('i');
      light.className = 'c-' + cfg.colors[i];
      el.beatsBox.appendChild(light);
      el.beats.push(light);

      var dot = document.createElement('i');
      dot.className = 'c-' + cfg.colors[i];
      el.cardBeatsBox.appendChild(dot);
      el.cardBeats.push(dot);
    }
  }

  function renderBeat(b) {
    el.beats.forEach(function (light, i) { light.classList.toggle('on', i === b); });
    el.cardBeats.forEach(function (dot, i) { dot.classList.toggle('on', i === b); });
    if (b >= 0) {
      var color = SIGS[state.sig].colors[b];
      el.curCard.setAttribute('data-beat', color);
      el.curCard.setAttribute('data-beat-strong', b === 0 ? '1' : '0');
      el.curCard.classList.remove('beat-hit');
      void el.curCard.offsetWidth;
      el.curCard.classList.add('beat-hit');
    } else {
      el.curCard.removeAttribute('data-beat');
      el.curCard.removeAttribute('data-beat-strong');
      el.curCard.classList.remove('beat-hit');
    }
  }

  function bpmBounds() {
    return state.lock
      ? [Math.max(BPM_MIN, state.baseBpm - 10), Math.min(BPM_MAX, state.baseBpm + 10)]
      : [BPM_MIN, BPM_MAX];
  }

  function renderBpm() {
    var b = bpmBounds();
    el.bpmVal.textContent = state.bpm;
    el.bpmMinus.disabled = state.bpm - 1 < b[0];
    el.bpmPlus.disabled = state.bpm + 1 > b[1];
    el.autoUpBtn.setAttribute('aria-pressed', String(state.autoUp));
  }

  function renderStats() {
    el.statsLine.textContent = statsText();
    el.statsLine.classList.toggle('hide', state.playing);
  }

  function renderAll() {
    renderHeader();
    renderCards();
    renderBeatLights();
    renderBpm();
    renderBeat(-1);
    renderStats();
  }

  // ---------- 前瞻调度器 ----------
  var sched = { timer: 0, raf: 0, nextTime: 0, beat: 0, idx: 0, barCount: 0, queue: [], first: true, finished: false };

  function shouldStrum(beat, cfg) {
    if (state.strum === 'off') return 0;
    if (state.strum === '1') return beat === 0 ? 1 : 0;
    if (state.strum === '2') return cfg.strum2.indexOf(beat) !== -1 ? (beat === 0 ? 1 : 0.78) : 0;
    if (state.strum === 'beat') return beat === 0 ? 1 : 0.72;
    return 0;
  }

  function scheduler() {
    var ctx = Audio.context;
    if (!state.playing || !ctx || sched.finished) return;
    var cfg = SIGS[state.sig];
    var totalBars = TARGET_ROUNDS * state.seq.length;
    if (sched.nextTime < ctx.currentTime - 0.2) sched.nextTime = ctx.currentTime + 0.05;
    while (sched.nextTime < ctx.currentTime + LOOKAHEAD) {
      if (sched.barCount >= totalBars) {
        sched.queue.push({ time: sched.nextTime, done: true });
        sched.finished = true;
        return;
      }
      var t = sched.nextTime;
      sched.queue.push({
        time: t,
        beat: sched.beat,
        idx: sched.idx,
        bar: sched.barCount,
        last: sched.beat === cfg.beats - 1 && (sched.barCount + 1 < totalBars)
      });
      Audio.playBeat(state.beatMode, sched.beat + 1, cfg.accents[sched.beat], t);
      var gain = shouldStrum(sched.beat, cfg);
      if (gain > 0) Audio.playChord(state.inst, state.seq[sched.idx], t, gain);
      sched.nextTime += 60 / state.bpm;
      sched.beat += 1;
      if (sched.beat >= cfg.beats) {
        sched.beat = 0;
        sched.idx = (sched.idx + 1) % state.seq.length;
        sched.barCount += 1;
      }
    }
    sched.timer = setTimeout(scheduler, TICK);
  }

  function draw() {
    if (!state.playing) return;
    var now = Audio.context.currentTime;
    while (sched.queue.length && sched.queue[0].time <= now) {
      var ev = sched.queue.shift();
      onBeat(ev);
      if (!state.playing) return;
    }
    sched.raf = requestAnimationFrame(draw);
  }

  function onBeat(ev) {
    if (ev.done) {
      finishSet();
      return;
    }
    if (ev.beat === 0) {
      var prevCompleted = state.sessionBars;
      state.sessionBars = ev.bar;
      if (sched.first) {
        sched.first = false;
      } else if (ev.bar > prevCompleted && ev.bar % state.seq.length === 0) {
        addRound();
      }
      if (ev.idx !== state.idx) {
        state.idx = ev.idx;
        renderCards();
        renderDots();
      }
      renderRound();
      el.nextCard.classList.remove('is-preview');
    }
    if (ev.last) {
      el.nextCard.classList.add('is-preview');
    }
    renderBeat(ev.beat);
  }

  function openDoneModal(boostMsg) {
    var v = readStats();
    el.dDesc.textContent = '已完成 ' + TARGET_ROUNDS + ' 轮和弦转换！' + (v.today ? '今日累计 ' + v.today + ' 轮。' : '');
    if (boostMsg) {
      el.dBoost.textContent = boostMsg;
      el.dBoost.hidden = false;
    } else {
      el.dBoost.hidden = true;
    }
    el.doneModal.hidden = false;
    el.doneModal.setAttribute('aria-hidden', 'false');
    setTimeout(function () { el.dAgain.focus(); }, 20);
  }

  function closeDoneModal() {
    el.doneModal.hidden = true;
    el.doneModal.setAttribute('aria-hidden', 'true');
  }

  function finishSet() {
    addRound();
    stop();
    state.idx = 0;
    state.sessionBars = 0;
    state.roundsSinceUp = 0;
    var boostMsg = '';
    if (state.autoUp) {
      var maxBpm = Math.min(state.baseBpm + 20, BPM_MAX);
      if (state.bpm < maxBpm) {
        var oldBpm = state.bpm;
        state.bpm = Math.min(state.bpm + 5, maxBpm);
        boostMsg = '已开启自动加速：下一组速度 ' + oldBpm + ' → ' + state.bpm + ' BPM';
      } else {
        boostMsg = '已达自动加速上限：' + state.bpm + ' BPM，继续稳练即可';
      }
    }
    renderAll();
    openDoneModal(boostMsg);
  }

  function preloadCurrent() {
    Audio.preload(state.inst, state.seq, state.beatMode, SIGS[state.sig].beats);
  }

  var wakeLock = null;
  function acquireWakeLock() {
    if (!navigator.wakeLock || wakeLock) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakeLock = lock;
      lock.addEventListener('release', function () {
        if (wakeLock === lock) wakeLock = null;
      });
    }).catch(function () {});
  }
  function releaseWakeLock() {
    if (!wakeLock) return;
    var lock = wakeLock;
    wakeLock = null;
    lock.release().catch(function () {});
  }

  function start() {
    closeDoneModal();
    Audio.unlock(); // 同步事件链内解锁（微信 / iOS）
    preloadCurrent();
    acquireWakeLock();
    var ctx = Audio.context;
    state.playing = true;
    sched.nextTime = ctx.currentTime + 0.1;
    sched.beat = 0;
    sched.idx = state.idx;
    sched.barCount = state.sessionBars;
    sched.queue = [];
    sched.first = true;
    sched.finished = false;
    el.playBtn.classList.add('is-playing');
    el.playBtn.setAttribute('aria-label', '暂停');
    renderRound();
    renderStats();
    scheduler();
    sched.raf = requestAnimationFrame(draw);
  }

  function stop() {
    if (!state.playing) return;
    state.playing = false;
    clearTimeout(sched.timer);
    cancelAnimationFrame(sched.raf);
    sched.queue = [];
    sched.finished = false;
    Audio.silenceChord();
    releaseWakeLock();
    el.playBtn.classList.remove('is-playing');
    el.playBtn.setAttribute('aria-label', '开始');
    el.nextCard.classList.remove('is-preview');
    renderBeat(-1);
    renderRound();
    renderStats();
  }

  function resetSession() {
    stop();
    state.idx = 0;
    state.sessionBars = 0;
    state.roundsSinceUp = 0;
    renderCards();
    renderDots();
    renderRound();
  }

  function loadSequence(inst, seq, opts) {
    stop();
    closeDoneModal();
    state.inst = inst;
    state.seq = seq.slice();
    if (opts) {
      if (opts.sig && SIGS[opts.sig]) state.sig = opts.sig;
      if (opts.bpm) { state.bpm = opts.bpm; state.baseBpm = opts.bpm; }
      if (opts.strum) state.strum = opts.strum;
      if (opts.beat) state.beatMode = opts.beat;
      if (opts.autoUp != null) state.autoUp = !!opts.autoUp;
    }
    state.idx = 0;
    state.sessionBars = 0;
    state.roundsSinceUp = 0;
    renderAll();
    preloadCurrent();
  }

  // ---------- 练琴主屏交互 ----------
  el.playBtn.addEventListener('click', function () { state.playing ? stop() : start(); });
  el.resetBtn.addEventListener('click', resetSession);
  el.dRest.addEventListener('click', closeDoneModal);
  el.dAgain.addEventListener('click', function () {
    closeDoneModal();
    start();
  });
  el.doneModal.addEventListener('click', function (e) { if (e.target === el.doneModal) closeDoneModal(); });

  function stepBpm(d) {
    var b = bpmBounds();
    var v = state.bpm + d;
    if (v < b[0] || v > b[1]) return;
    state.bpm = v;
    if (!state.lock) state.baseBpm = v;
    state.roundsSinceUp = 0;
    renderBpm();
  }
  el.bpmMinus.addEventListener('click', function () { stepBpm(-1); });
  el.bpmPlus.addEventListener('click', function () { stepBpm(1); });

  el.autoUpBtn.addEventListener('click', function () {
    state.autoUp = !state.autoUp;
    state.roundsSinceUp = 0;
    renderBpm();
    toast(state.autoUp ? '已开启自动加速：每完成 4 轮 +5 BPM' : '已关闭自动加速');
  });

  el.instPill.addEventListener('click', function () {
    if (state.lock) return;
    var inst = state.inst === 'guitar' ? 'ukulele' : 'guitar';
    loadSequence(inst, C.LEVELS[inst][0].seq);
  });

  var wantLandscape = store.get(LS_LANDSCAPE) === '1';
  var wasFullscreen = false;

  function isFullscreenActive() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function exitNativeFullscreen() {
    if (screen.orientation && screen.orientation.unlock) {
      try { screen.orientation.unlock(); } catch (e) {}
    }
    if (!isFullscreenActive()) return;
    var exitFS = document.exitFullscreen || document.webkitExitFullscreen;
    if (exitFS) {
      try {
        Promise.resolve(exitFS.call(document)).catch(function () {});
      } catch (e) {}
    }
  }

  function syncLandscape() {
    var r = document.documentElement;
    var w = window.innerWidth, h = window.innerHeight;
    var onPractice = !el.practice.hidden;
    var fs = isFullscreenActive();
    var isNativeLand = w > h && h <= 540;
    var isMobilePort = h >= w && w < 768;
    var isSimLand = onPractice && wantLandscape && isMobilePort;
    var isLandMode = isNativeLand || isSimLand;
    var effW = isSimLand ? h : w;
    var effH = isSimLand ? w : h;
    var isLandWide = isLandMode && effW >= 600 && (effW / Math.max(effH, 1)) >= 1.65;
    var isOrientActive = isSimLand || fs;

    r.classList.toggle('is-landscape-mode', isLandMode);
    r.classList.toggle('is-sim-landscape', isSimLand);
    r.classList.toggle('is-orient-active', isOrientActive);
    r.classList.toggle('is-landscape-wide', isLandWide);
    r.classList.toggle('is-mobile-portrait', isMobilePort && !isSimLand);
    if (isSimLand) {
      r.style.setProperty('--sim-w', h + 'px');
      r.style.setProperty('--sim-h', w + 'px');
    } else {
      r.style.removeProperty('--sim-w');
      r.style.removeProperty('--sim-h');
    }

    el.orientBtn.hidden = !onPractice || (!isMobilePort && !isSimLand && !fs);
    el.orientBtn.setAttribute('aria-pressed', String(isOrientActive));
    el.orientBtn.setAttribute('aria-label', isOrientActive ? '退出横屏' : '横屏练琴');
    if (el.orientLbl) el.orientLbl.textContent = isOrientActive ? '竖屏' : '横屏';
  }

  el.orientBtn.addEventListener('click', function () {
    var active = isFullscreenActive() || document.documentElement.classList.contains('is-sim-landscape');
    if (active) {
      wantLandscape = false;
      store.set(LS_LANDSCAPE, '0');
      exitNativeFullscreen();
      syncLandscape();
      return;
    }
    wantLandscape = true;
    store.set(LS_LANDSCAPE, '1');
    syncLandscape();

    var root = document.documentElement;
    var reqFS = root.requestFullscreen || root.webkitRequestFullscreen;
    if (reqFS) {
      try {
        Promise.resolve(reqFS.call(root)).then(function () {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(function () {});
          }
          syncLandscape();
          setTimeout(syncLandscape, 150);
        }).catch(function () {
          syncLandscape();
        });
      } catch (e) {
        syncLandscape();
      }
    }
  });

  function onFullscreenChange() {
    var fs = isFullscreenActive();
    if (wasFullscreen && !fs && !el.practice.hidden) {
      wantLandscape = false;
      store.set(LS_LANDSCAPE, '0');
      if (screen.orientation && screen.orientation.unlock) {
        try { screen.orientation.unlock(); } catch (e) {}
      }
    }
    wasFullscreen = fs;
    syncLandscape();
    setTimeout(syncLandscape, 120);
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  window.addEventListener('resize', syncLandscape);
  window.addEventListener('orientationchange', function () {
    syncLandscape();
    setTimeout(syncLandscape, 80);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else if (state.playing) acquireWakeLock();
  });

  // ---------- 说明抽屉 ----------
  function sameSeq(a, b) { return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }

  function renderSeg(container, attr, activeVal) {
    Array.prototype.forEach.call(container.children, function (b) {
      b.classList.toggle('on', b.getAttribute(attr) === activeVal);
    });
  }

  function makeLevelBtn(lv, onSelect) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'level-item' + (sameSeq(lv.seq, state.seq) && (!lv.sig || lv.sig === state.sig) ? ' on' : '');
    var sp = document.createElement('span');
    sp.textContent = lv.name + (lv.sig ? ' · ' + lv.sig : '');
    var sm = document.createElement('small');
    sm.textContent = lv.seq.map(function (id) { return chordLabel(state.inst, id); }).join(' → ');
    b.appendChild(sp);
    b.appendChild(sm);
    b.addEventListener('click', onSelect);
    return b;
  }

  function renderDrawer() {
    el.noteBox.hidden = !state.note;
    el.noteText.textContent = state.note;
    el.drawerStats.textContent = statsText();
    renderSeg(el.beatSeg, 'data-beat', state.beatMode);
    renderSeg(el.strumSeg, 'data-strum', state.strum);
    renderSeg(el.sigSeg, 'data-sig', state.sig);
    el.levelBox.hidden = state.lock;
    el.explorerEntryWrap.textContent = '';
    el.myLevelList.textContent = '';
    el.levelList.textContent = '';
    if (!state.lock) {
      var expTitle = document.createElement('h3');
      expTitle.textContent = '和弦探索';
      var expBtn = document.createElement('button');
      expBtn.id = 'openExplorer';
      expBtn.className = 'explorer-entry';
      expBtn.type = 'button';
      var sp = document.createElement('span');
      sp.textContent = '和弦库 & 交互指板';
      var sm = document.createElement('small');
      sm.textContent = '点击指板识别和弦 · 查看音名/级数 · 自选练琴';
      expBtn.appendChild(sp);
      expBtn.appendChild(sm);
      expBtn.addEventListener('click', function () {
        if (state.lock) return;
        stop();
        closeDrawer();
        openExplorer('practice');
      });
      el.explorerEntryWrap.appendChild(expTitle);
      el.explorerEntryWrap.appendChild(expBtn);

      var myLevels = readMyLevels().filter(function (lv) { return lv.inst === state.inst; });
      el.myLevelWrap.hidden = !myLevels.length;
      myLevels.forEach(function (lv) {
        el.myLevelList.appendChild(makeLevelBtn(lv, function () {
          loadSequence(state.inst, lv.seq, lv);
          closeDrawer();
        }));
      });

      C.LEVELS[state.inst].forEach(function (lv) {
        el.levelList.appendChild(makeLevelBtn(lv, function () {
          loadSequence(state.inst, lv.seq, null);
          closeDrawer();
        }));
      });
    } else {
      el.myLevelWrap.hidden = true;
    }
  }

  function openDrawer() {
    renderDrawer();
    el.drawer.classList.add('open');
    el.backdrop.classList.add('open');
    el.drawer.setAttribute('aria-hidden', 'false');
  }
  function closeDrawer() {
    el.drawer.classList.remove('open');
    el.backdrop.classList.remove('open');
    el.drawer.setAttribute('aria-hidden', 'true');
  }
  el.helpBtn.addEventListener('click', openDrawer);
  el.drawerClose.addEventListener('click', closeDrawer);
  el.backdrop.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!el.modal.hidden) closeModal(false);
      else if (!el.doneModal.hidden) closeDoneModal();
      else closeDrawer();
    }
  });

  el.beatSeg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-beat]');
    if (!b) return;
    state.beatMode = b.getAttribute('data-beat');
    store.set(LS_BEAT, state.beatMode);
    preloadCurrent();
    renderDrawer();
  });

  el.strumSeg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-strum]');
    if (!b) return;
    state.strum = b.getAttribute('data-strum');
    store.set(LS_STRUM, state.strum);
    if (state.strum === 'off') Audio.silenceChord();
    renderDrawer();
  });

  el.sigSeg.addEventListener('click', function (e) {
    if (state.lock) return;
    var b = e.target.closest('[data-sig]');
    if (!b) return;
    var sig = b.getAttribute('data-sig');
    if (!SIGS[sig] || sig === state.sig) return;
    stop();
    state.sig = sig;
    renderBeatLights();
    renderBeat(-1);
    preloadCurrent();
    renderDrawer();
  });

  el.toTeacher.addEventListener('click', function () {
    function proceed() {
      state.lock = false;
      stop();
      closeDrawer();
      openTeacher();
    }
    if (state.lock) {
      askConfirm({
        title: '解锁作业',
        desc: '这是老师锁定的作业。确定解锁并切换到老师派发台吗？'
      }).then(function (ok) { if (ok) proceed(); });
    } else {
      proceed();
    }
  });

  // ---------- 老师端 · 作业派发台 ----------
  var draft = null;
  var tCat = 'all';

  function chordLabel(inst, id) {
    var c = C.get(inst, id);
    if (!c) return id;
    return c.tag ? c.name + '(' + c.tag + ')' : c.name;
  }

  function chip(text, on, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (on ? ' on' : '');
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderCatTabs(container, inst, current, includeAll, onSelect) {
    container.textContent = '';
    var list = includeAll ? [{ id: 'all', name: '全部' }].concat(C.CATEGORIES) : C.CATEGORIES;
    list.forEach(function (cat) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cat-tab' + (cat.id === current ? ' on' : '');
      b.textContent = cat.id === 'all' ? cat.name : (C.catName ? C.catName(inst, cat.id) : cat.name);
      b.addEventListener('click', function () { onSelect(cat.id); });
      container.appendChild(b);
    });
  }

  function renderCatHint(hintEl, catId) {
    if (!hintEl) return;
    if (catId === 'color') {
      hintEl.textContent = '色彩和弦：如 add9 / sus4，在基础和弦上微调一两个音，让伴奏更有层次感。';
      hintEl.hidden = false;
    } else {
      hintEl.textContent = '';
      hintEl.hidden = true;
    }
  }

  function renderSeqEditor(container, inst, seq, emptyHint, onChange) {
    container.textContent = '';
    if (!seq.length) {
      var empty = document.createElement('span');
      empty.className = 'seq-empty';
      empty.textContent = emptyHint;
      container.appendChild(empty);
      return;
    }
    seq.forEach(function (id, i) {
      var item = document.createElement('span');
      item.className = 'seq-item';
      if (i > 0) {
        var mv = document.createElement('button');
        mv.type = 'button';
        mv.className = 'mv';
        mv.textContent = '‹';
        mv.setAttribute('aria-label', '前移');
        mv.addEventListener('click', function () {
          var t = seq[i - 1]; seq[i - 1] = seq[i]; seq[i] = t;
          onChange();
        });
        item.appendChild(mv);
      }
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = chordLabel(inst, id) + ' ×';
      del.addEventListener('click', function () {
        seq.splice(i, 1);
        onChange();
      });
      item.appendChild(del);
      container.appendChild(item);
    });
  }

  function renderTeacher() {
    Array.prototype.forEach.call(el.tInst.children, function (b) {
      b.classList.toggle('on', b.getAttribute('data-inst') === draft.inst);
    });

    el.tLevels.textContent = '';
    C.LEVELS[draft.inst].forEach(function (lv) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-item' + (sameSeq(lv.seq, draft.seq) ? ' on' : '');
      var sp = document.createElement('span');
      sp.textContent = lv.name;
      var sm = document.createElement('small');
      sm.textContent = lv.seq.map(function (id) { return chordLabel(draft.inst, id); }).join(' → ');
      b.appendChild(sp);
      b.appendChild(sm);
      b.addEventListener('click', function () {
        draft.seq = lv.seq.slice();
        renderTeacher();
      });
      el.tLevels.appendChild(b);
    });

    // 老师自建关卡（本机持久化，可一键载入或确认后删除，并实时同步学生端）
    var allMine = readMyLevels();
    var mine = allMine.filter(function (lv) { return lv.inst === draft.inst; });
    el.tMyHead.hidden = !mine.length;
    el.tMyLevels.hidden = !mine.length;
    el.tMyLevels.textContent = '';
    mine.forEach(function (lv) {
      var wrap = document.createElement('span');
      wrap.className = 'custom-lv' + (sameSeq(lv.seq, draft.seq) && lv.sig === draft.sig ? ' on' : '');
      var pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'lv-pick';
      pick.textContent = lv.name;
      pick.addEventListener('click', function () {
        draft.seq = lv.seq.slice();
        draft.sig = SIGS[lv.sig] ? lv.sig : '4/4';
        draft.bpm = clampInt(lv.bpm, BPM_MIN, BPM_MAX, 60);
        draft.autoUp = !!lv.autoUp;
        draft.strum = lv.strum || '1';
        draft.beat = lv.beat || 'click';
        draft.note = (lv.note || '').slice(0, 40);
        renderTeacher();
        toast('已载入关卡：' + lv.name);
      });
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'lv-del';
      del.textContent = '×';
      del.setAttribute('aria-label', '删除关卡');
      del.addEventListener('click', function () {
        askConfirm({
          title: '删除关卡',
          desc: '确定删除「' + lv.name + '」吗？删除后无法恢复。'
        }).then(function (ok) {
          if (!ok) return;
          saveMyLevels(readMyLevels().filter(function (x) { return x.id !== lv.id; }));
          renderTeacher();
          renderDrawer();
          renderHeader();
          toast('已删除关卡：' + lv.name);
        });
      });
      wrap.appendChild(pick);
      wrap.appendChild(del);
      el.tMyLevels.appendChild(wrap);
    });

    renderSeqEditor(el.tSeq, draft.inst, draft.seq, '从下方和弦库点选', renderTeacher);

    renderCatTabs(el.tCats, draft.inst, tCat, true, function (id) {
      tCat = id;
      renderTeacher();
    });
    renderCatHint(el.tCatHint, tCat);

    el.tLib.textContent = '';
    if (tCat !== 'custom') {
      Object.keys(C.CHORDS[draft.inst]).forEach(function (id) {
        var ch = C.CHORDS[draft.inst][id];
        if (tCat !== 'all' && ch.cat !== tCat) return;
        el.tLib.appendChild(chip(chordLabel(draft.inst, id), false, function () {
          if (draft.seq.length >= 12) return toast('最多 12 个和弦');
          draft.seq.push(id);
          renderTeacher();
        }));
      });
    }
    if (tCat === 'all' || tCat === 'custom') {
      var myChords = readMyChords().filter(function (c) { return c.inst === draft.inst; });
      if (tCat === 'custom' && !myChords.length) {
        var emptyC = document.createElement('span');
        emptyC.className = 'seq-empty';
        emptyC.textContent = '暂无自定义和弦，点右上角「指板探索 / 自编」收藏';
        el.tLib.appendChild(emptyC);
      }
      myChords.forEach(function (c) {
        el.tLib.appendChild(chip(c.name, false, function () {
          if (draft.seq.length >= 12) return toast('最多 12 个和弦');
          draft.seq.push(c.id);
          renderTeacher();
        }));
      });
    }

    renderSeg(el.tSig, 'data-sig', draft.sig);
    renderSeg(el.tStrum, 'data-strum', draft.strum);
    renderSeg(el.tBeat, 'data-beat', draft.beat);

    el.tBpm.value = draft.bpm;
    el.tBpmVal.textContent = draft.bpm;
    el.tAutoUp.checked = draft.autoUp;
    el.tNote.value = draft.note;
    el.tNoteCount.textContent = draft.note.length + '/40';
    el.tLock.checked = draft.lock;
  }

  function openTeacher() {
    draft = {
      inst: state.inst,
      seq: state.seq.slice(),
      sig: state.sig,
      strum: state.strum,
      beat: state.beatMode,
      bpm: state.baseBpm,
      autoUp: state.autoUp,
      note: state.note,
      lock: true
    };
    el.tShareBox.hidden = true;
    renderTeacher();
    el.practice.hidden = true;
    el.explorer.hidden = true;
    el.teacher.hidden = false;
    el.teacher.scrollTop = 0;
    if (isFullscreenActive()) exitNativeFullscreen();
    syncLandscape();
  }

  el.tBack.addEventListener('click', function () {
    el.teacher.hidden = true;
    el.practice.hidden = false;
    syncLandscape();
    renderAll();
  });

  el.tExplorer.addEventListener('click', function () {
    openExplorer('teacher');
  });

  el.tInst.addEventListener('click', function (e) {
    var b = e.target.closest('[data-inst]');
    if (!b || b.getAttribute('data-inst') === draft.inst) return;
    draft.inst = b.getAttribute('data-inst');
    draft.seq = C.LEVELS[draft.inst][0].seq.slice();
    renderTeacher();
  });

  el.tSig.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sig]');
    if (!b) return;
    draft.sig = b.getAttribute('data-sig');
    renderTeacher();
  });
  el.tStrum.addEventListener('click', function (e) {
    var b = e.target.closest('[data-strum]');
    if (!b) return;
    draft.strum = b.getAttribute('data-strum');
    renderTeacher();
  });
  el.tBeat.addEventListener('click', function (e) {
    var b = e.target.closest('[data-beat]');
    if (!b) return;
    draft.beat = b.getAttribute('data-beat');
    renderTeacher();
  });

  el.tBpm.addEventListener('input', function () {
    draft.bpm = clampInt(el.tBpm.value, BPM_MIN, BPM_MAX, 60);
    el.tBpmVal.textContent = draft.bpm;
  });
  el.tAutoUp.addEventListener('change', function () { draft.autoUp = el.tAutoUp.checked; });
  el.tLock.addEventListener('change', function () { draft.lock = el.tLock.checked; });
  el.tNote.addEventListener('input', function () {
    draft.note = el.tNote.value.slice(0, 40);
    el.tNoteCount.textContent = draft.note.length + '/40';
  });

  el.tSaveLevel.addEventListener('click', function () {
    if (draft.seq.length < 2) return toast('请至少选择 2 个和弦再保存');
    askInput({
      title: '存为我的关卡',
      placeholder: '如：《小星星》或 第3周作业',
      maxLength: 20
    }).then(function (name) {
      if (name == null) return;
      name = name.trim().slice(0, 20);
      if (!name) return toast('名称不能为空');
      var list = readMyLevels();
      list.unshift({
        id: 'lv_' + Date.now(),
        name: name,
        inst: draft.inst,
        seq: draft.seq.slice(),
        sig: draft.sig,
        strum: draft.strum,
        beat: draft.beat,
        bpm: draft.bpm,
        autoUp: draft.autoUp,
        note: draft.note
      });
      saveMyLevels(list.slice(0, 30));
      renderTeacher();
      renderDrawer();
      renderHeader();
      toast('已保存到「我的关卡」（仅存本机）');
    });
  });

  function findBuiltinLevelIndex(inst, seq) {
    var list = C.LEVELS[inst] || [];
    for (var i = 0; i < list.length; i++) {
      if (sameSeq(list[i].seq, seq)) return i;
    }
    return -1;
  }

  function buildLink(d) {
    var payload = {};
    if (d.inst !== DEF_INST) payload.i = 'u';
    var lvIdx = findBuiltinLevelIndex(d.inst, d.seq);
    if (lvIdx !== -1) payload.k = lvIdx;
    else payload.c = d.seq.join(',');
    if (d.bpm !== DEF_BPM) payload.b = d.bpm;
    if (d.sig !== DEF_SIG) payload.t = d.sig;
    if (d.strum !== DEF_STRUM) payload.s = d.strum === 'beat' ? 'b' : (d.strum === 'off' ? '0' : d.strum);
    if (d.beat !== DEF_BEAT) payload.v = d.beat === 'zh' ? 'z' : (d.beat === 'en' ? 'e' : (d.beat === 'mute' ? 'm' : d.beat));
    if (d.autoUp) payload.a = 1;
    if (d.lock) payload.l = 1;
    var note = d.note.trim();
    if (note) payload.n = note;
    return SHARE_ORIGIN + '?t=' + toBase64Url(JSON.stringify(payload));
  }

  function buildWechatCopy(d, link) {
    var instName = C.INSTRUMENTS[d.inst].name;
    var lvName = resolveLevelName(d.inst, d.seq, d.sig) || '自定义作业';
    var chordsText = d.seq.map(function (id) { return chordLabel(d.inst, id); }).join(' → ');
    var meta = ['速度 ' + d.bpm + ' BPM', d.sig + ' 拍'];
    if (d.autoUp) meta.push('自动加速');
    var lines = [
      '【简陪练 · ' + instName + '】' + lvName,
      '和弦：' + chordsText,
      '要求：' + meta.join(' · ')
    ];
    var note = d.note.trim();
    if (note) lines.push('老师叮嘱：' + note);
    lines.push('打开链接开练：' + link);
    return lines.join('\n');
  }

  function renderQr(url) {
    if (!el.tQrBox || !el.tQrImg) return;
    if (typeof window.qrcode !== 'function') {
      el.tQrBox.hidden = true;
      return;
    }
    try {
      var qr = window.qrcode(0, 'L');
      qr.addData(url);
      qr.make();
      var count = qr.getModuleCount();
      var quiet = 4;
      var cell = Math.max(4, Math.floor(240 / (count + quiet * 2)));
      var size = (count + quiet * 2) * cell;
      var canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#000000';
      for (var r = 0; r < count; r++) {
        for (var c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
          }
        }
      }
      el.tQrImg.src = canvas.toDataURL('image/png');
      el.tQrBox.hidden = false;
    } catch (e) {
      el.tQrBox.hidden = true;
    }
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function refreshShareLink() {
    if (draft.seq.length < 2) {
      toast('请至少选择 2 个和弦');
      return '';
    }
    var link = buildLink(draft);
    el.tLink.value = link;
    renderQr(link);
    el.tShareBox.hidden = false;
    return link;
  }

  el.tGen.addEventListener('click', function () {
    var link = refreshShareLink();
    if (!link) return;
    copyText(link).then(function (ok) {
      if (ok) {
        toast('链接已复制，可直接发微信');
      } else {
        el.tLink.select();
        toast('请长按复制下方链接');
      }
    });
  });

  el.tCopyLink.addEventListener('click', function () {
    var link = refreshShareLink();
    if (!link) return;
    copyText(link).then(function (ok) {
      if (ok) toast('链接已复制');
      else {
        el.tLink.select();
        toast('请长按复制上方链接');
      }
    });
  });

  el.tCopyWechat.addEventListener('click', function () {
    var link = refreshShareLink();
    if (!link) return;
    var msg = buildWechatCopy(draft, link);
    copyText(msg).then(function (ok) {
      if (ok) toast('已复制微信作业文案');
      else {
        el.tLink.select();
        toast('当前环境不支持自动复制，请长按复制上方链接');
      }
    });
  });

  // ---------- 和弦探索 · 交互指板与和弦库 ----------
  var exp = {
    from: 'practice',
    inst: 'guitar',
    frets: [],
    baseFret: 1,
    mode: 'finger', // 'finger' | 'note' | 'degree'
    cat: 'open',
    queue: []
  };

  function loadExplorerChord(id) {
    var ch = C.get(exp.inst, id);
    if (!ch) return;
    exp.frets = ch.frets.slice();
    exp.baseFret = ch.baseFret || 1;
    renderExplorer();
  }

  function openExplorer(from) {
    if (from !== 'teacher' && state.lock) return;
    exp.from = from;
    exp.inst = from === 'teacher' ? draft.inst : state.inst;
    exp.queue = from === 'teacher' ? draft.seq : state.seq.slice();
    var initialId = exp.queue[0] || C.LEVELS[exp.inst][0].seq[0];
    var ch = C.get(exp.inst, initialId) || C.CHORDS[exp.inst].C;
    exp.frets = ch.frets.slice();
    exp.baseFret = ch.baseFret || 1;
    el.practice.hidden = true;
    el.teacher.hidden = true;
    el.explorer.hidden = false;
    el.explorer.scrollTop = 0;
    if (isFullscreenActive()) exitNativeFullscreen();
    syncLandscape();
    renderExplorer();
  }

  function closeExplorer() {
    el.explorer.hidden = true;
    if (exp.from === 'teacher') {
      el.teacher.hidden = false;
      syncLandscape();
      renderTeacher();
    } else {
      el.practice.hidden = false;
      syncLandscape();
      renderAll();
    }
  }

  function renderExplorer() {
    el.eInstBtn.textContent = C.INSTRUMENTS[exp.inst].name + (exp.from === 'practice' ? ' ⇄' : '');
    el.eInstBtn.disabled = exp.from === 'teacher';

    var matchId = C.findMatch(exp.inst, exp.frets);
    var std = matchId ? C.CHORDS[exp.inst][matchId] : null;
    var info = C.analyze(exp.inst, exp.frets);

    // 实时识别结果
    if (info.primary) {
      el.eName.textContent = info.primary.name;
      el.eAlts.textContent = info.alts.length ? '也可作 ' + info.alts.join(' / ') : (std && std.tag ? std.tag : '');
    } else if (info.soundedCount === 1) {
      el.eName.textContent = info.tones[0].note;
      el.eAlts.textContent = '单音';
    } else if (info.soundedCount === 0) {
      el.eName.textContent = '—';
      el.eAlts.textContent = '';
    } else {
      el.eName.textContent = '自定义和声';
      el.eAlts.textContent = '';
    }

    el.eTones.textContent = '';
    if (!info.tones.length) {
      el.eTones.textContent = '点击指板任意品格或下方和弦开始探索';
    } else {
      info.tones.forEach(function (t, idx) {
        if (idx > 0) el.eTones.appendChild(document.createTextNode(' · '));
        var sp = document.createElement('span');
        if (t.degree === 'R') sp.className = 't-root';
        sp.textContent = t.degree ? t.note + '(' + t.degree + ')' : t.note;
        el.eTones.appendChild(sp);
      });
    }

    // 交互矢量和弦图
    var viewChord = {
      name: info.primary ? info.primary.name : '自定义',
      frets: exp.frets,
      fingers: std ? std.fingers : exp.frets.map(function () { return 0; }),
      barre: std ? std.barre : null,
      baseFret: exp.baseFret
    };
    el.eDiagram.textContent = '';
    el.eDiagram.appendChild(SVG.render(viewChord, exp.inst, null, {
      labelMode: exp.mode,
      analysis: info,
      interactive: true
    }));

    // 工具栏
    el.eFretVal.textContent = exp.baseFret + '品';
    el.eFretMinus.disabled = exp.baseFret <= 1;
    el.eFretPlus.disabled = exp.baseFret >= 8;
    Array.prototype.forEach.call(el.eMode.children, function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === exp.mode);
    });

    // 标准和弦库 + 自定义收藏库
    renderCatTabs(el.eCats, exp.inst, exp.cat, false, function (id) {
      exp.cat = id;
      renderExplorer();
    });
    renderCatHint(el.eCatHint, exp.cat);
    el.eLib.textContent = '';
    if (exp.cat === 'custom') {
      var curCustomId = C.encodeCustom(exp.frets);
      var myChords = readMyChords().filter(function (c) { return c.inst === exp.inst; });
      if (!myChords.length) {
        var emptyC = document.createElement('span');
        emptyC.className = 'seq-empty';
        emptyC.textContent = '在上方指板点选指法后，点「收藏到和弦库」即可保存在这里';
        el.eLib.appendChild(emptyC);
      }
      myChords.forEach(function (c) {
        var wrap = document.createElement('span');
        wrap.className = 'custom-lv' + (c.id === curCustomId ? ' on' : '');
        var pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'lv-pick';
        pick.textContent = c.name;
        pick.addEventListener('click', function () {
          loadExplorerChord(c.id);
          Audio.playFrets(exp.inst, exp.frets);
        });
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'lv-del';
        del.textContent = '×';
        del.setAttribute('aria-label', '删除自定义和弦');
        del.addEventListener('click', function () {
          saveMyChords(readMyChords().filter(function (x) { return !(x.inst === c.inst && x.id === c.id); }));
          renderExplorer();
        });
        wrap.appendChild(pick);
        wrap.appendChild(del);
        el.eLib.appendChild(wrap);
      });
    } else {
      Object.keys(C.CHORDS[exp.inst]).forEach(function (id) {
        var ch = C.CHORDS[exp.inst][id];
        if (ch.cat !== exp.cat) return;
        el.eLib.appendChild(chip(chordLabel(exp.inst, id), id === matchId, function () {
          loadExplorerChord(id);
          Audio.playFrets(exp.inst, exp.frets);
        }));
      });
    }

    // 待练 / 作业序列
    el.eQueueTitle.innerHTML = exp.from === 'teacher'
      ? '作业序列 <small>添加后返回派发台生成链接</small>'
      : '待练序列 <small>至少 2 个即可开练或存为新关</small>';
    el.eSaveLv.hidden = exp.from === 'teacher';
    el.eGo.textContent = exp.from === 'teacher' ? '完成并返回' : '开始练琴';
    renderSeqEditor(el.eQueue, exp.inst, exp.queue, '点击上方「+ 加入下方序列」编排和弦', renderExplorer);
  }

  el.eBack.addEventListener('click', closeExplorer);

  el.eInstBtn.addEventListener('click', function () {
    if (exp.from === 'teacher') return;
    exp.inst = exp.inst === 'guitar' ? 'ukulele' : 'guitar';
    exp.queue = C.LEVELS[exp.inst][0].seq.slice();
    loadExplorerChord(exp.queue[0]);
  });

  el.eDiagram.addEventListener('click', function (e) {
    var hit = e.target.closest('.hit');
    if (!hit) return;
    var si = parseInt(hit.getAttribute('data-s'), 10);
    var fr = parseInt(hit.getAttribute('data-f'), 10);
    var tuning = C.INSTRUMENTS[exp.inst].tuning;

    if (fr === 0) {
      exp.frets[si] = exp.frets[si] === 0 ? -1 : 0;
    } else {
      exp.frets[si] = exp.frets[si] === fr ? 0 : fr;
    }
    if (exp.frets[si] >= 0) Audio.playNote(tuning[si] + exp.frets[si]);
    renderExplorer();
  });

  el.eStrum.addEventListener('click', function () {
    var hasSound = exp.frets.some(function (f) { return f >= 0; });
    if (!hasSound) return toast('先在指板上点选至少一根发声的弦');
    Audio.playFrets(exp.inst, exp.frets);
  });

  el.eFretMinus.addEventListener('click', function () {
    if (exp.baseFret <= 1) return;
    exp.baseFret -= 1;
    renderExplorer();
  });
  el.eFretPlus.addEventListener('click', function () {
    if (exp.baseFret >= 8) return;
    exp.baseFret += 1;
    renderExplorer();
  });

  el.eMode.addEventListener('click', function (e) {
    var b = e.target.closest('[data-mode]');
    if (!b) return;
    exp.mode = b.getAttribute('data-mode');
    renderExplorer();
  });

  el.eClear.addEventListener('click', function () {
    exp.frets = exp.frets.map(function () { return -1; });
    renderExplorer();
  });

  el.eSaveChord.addEventListener('click', function () {
    var hasSound = exp.frets.some(function (f) { return f >= 0; });
    if (!hasSound) return toast('请先在指板上点选和弦指法');
    var info = C.analyze(exp.inst, exp.frets);
    var defName = info.primary ? info.primary.name : '自编和弦';
    askInput({
      title: '收藏到和弦库',
      placeholder: '如：Cmaj7 高把位',
      defaultValue: defName,
      maxLength: 16
    }).then(function (name) {
      if (name == null) return;
      name = name.trim().slice(0, 16);
      if (!name) return toast('名称不能为空');
      var id = C.encodeCustom(exp.frets);
      var list = readMyChords().filter(function (x) { return !(x.inst === exp.inst && x.id === id); });
      list.unshift({ id: id, inst: exp.inst, name: name });
      saveMyChords(list.slice(0, 60));
      exp.cat = 'custom';
      renderExplorer();
      toast('已收藏到和弦库「自定义」');
    });
  });

  el.eQueueClear.addEventListener('click', function () {
    exp.queue.length = 0;
    renderExplorer();
  });

  el.eAdd.addEventListener('click', function () {
    var hasSound = exp.frets.some(function (f) { return f >= 0; });
    if (!hasSound) return toast('请先点选和弦指法');
    if (exp.queue.length >= 12) return toast('最多 12 个和弦');
    var customId = C.encodeCustom(exp.frets);
    var hasSaved = readMyChords().some(function (c) { return c.inst === exp.inst && c.id === customId; });
    var id = hasSaved ? customId : (C.findMatch(exp.inst, exp.frets) || customId);
    exp.queue.push(id);
    renderExplorer();
    toast('已加入：' + chordLabel(exp.inst, id));
  });

  el.eSaveLv.addEventListener('click', function () {
    if (exp.queue.length < 2) return toast('请至少加入 2 个和弦再建关卡');
    askInput({
      title: '存为新关卡',
      placeholder: '如：民谣七和弦练习',
      maxLength: 20
    }).then(function (name) {
      if (name == null) return;
      name = name.trim().slice(0, 20);
      if (!name) return toast('名称不能为空');
      var list = readMyLevels();
      list.unshift({
        id: 'lv_' + Date.now(),
        name: name,
        inst: exp.inst,
        seq: exp.queue.slice(),
        sig: state.sig,
        strum: state.strum,
        beat: state.beatMode,
        bpm: state.bpm,
        autoUp: state.autoUp,
        note: ''
      });
      saveMyLevels(list.slice(0, 30));
      renderDrawer();
      renderHeader();
      toast('已新建关卡「' + name + '」（仅存本机）');
    });
  });

  el.eGo.addEventListener('click', function () {
    if (exp.from === 'teacher') {
      closeExplorer();
      return;
    }
    if (exp.queue.length < 2) return toast('请至少加入 2 个和弦');
    el.explorer.hidden = true;
    el.practice.hidden = false;
    syncLandscape();
    loadSequence(exp.inst, exp.queue);
  });

  // ---------- 应用内弹窗 ----------
  var modalState = null;

  function closeModal(accepted) {
    if (!modalState) return;
    var cur = modalState;
    modalState = null;
    el.modal.hidden = true;
    el.modal.setAttribute('aria-hidden', 'true');
    if (cur.isInput) cur.resolve(accepted ? el.mInput.value : null);
    else cur.resolve(!!accepted);
  }

  function openModal(opts) {
    if (modalState) closeModal(false);
    return new Promise(function (resolve) {
      modalState = { resolve: resolve, isInput: !!opts.isInput };
      el.mTitle.textContent = opts.title || '';
      if (opts.desc) {
        el.mDesc.textContent = opts.desc;
        el.mDesc.hidden = false;
      } else {
        el.mDesc.hidden = true;
      }
      if (opts.isInput) {
        el.mInput.hidden = false;
        el.mInput.placeholder = opts.placeholder || '';
        el.mInput.maxLength = opts.maxLength || 24;
        el.mInput.value = opts.defaultValue || '';
      } else {
        el.mInput.hidden = true;
        el.mInput.value = '';
      }
      el.modal.hidden = false;
      el.modal.setAttribute('aria-hidden', 'false');
      setTimeout(function () {
        if (opts.isInput) {
          el.mInput.focus();
          if (opts.defaultValue) el.mInput.select();
        } else {
          el.mOk.focus();
        }
      }, 20);
    });
  }

  function askInput(opts) {
    return openModal({
      isInput: true,
      title: opts.title,
      placeholder: opts.placeholder,
      defaultValue: opts.defaultValue,
      maxLength: opts.maxLength
    });
  }

  function askConfirm(opts) {
    return openModal({
      isInput: false,
      title: opts.title,
      desc: opts.desc
    });
  }

  el.mCancel.addEventListener('click', function () { closeModal(false); });
  el.mOk.addEventListener('click', function () { closeModal(true); });
  el.modal.addEventListener('click', function (e) { if (e.target === el.modal) closeModal(false); });
  el.mInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      closeModal(true);
    }
  });

  // ---------- Toast ----------
  var toastTimer = 0;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  // ---------- 启动 ----------
  syncLandscape();
  renderAll();
  preloadCurrent();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }
})();
