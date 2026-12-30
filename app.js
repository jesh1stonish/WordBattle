/*
 * 单词对决 · 界面与交互逻辑
 */
(function () {
  'use strict';

  var Core = window.WordDuelCore;
  if (!Core) {
    if (window.console) window.console.error('WordDuelCore 未加载，请检查 game-core.js');
    return;
  }

  function hexToRgbString(hex) {
    var match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || ''));
    if (!match) return '255, 255, 255';
    return parseInt(match[1], 16) + ', ' + parseInt(match[2], 16) + ', ' + parseInt(match[3], 16);
  }

  var FX_TYPES = ['arrow', 'ice', 'blade', 'arcane', 'fire', 'thunder', 'shadow', 'light', 'shield', 'wind', 'beast', 'gun'];

  function normalizeHero(raw) {
    var accent = /^#[0-9a-f]{6}$/i.test(String(raw && raw.accent || '')) ? raw.accent : '#ff7357';
    var bright = /^#[0-9a-f]{6}$/i.test(String(raw && raw.bright || '')) ? raw.bright : '#ffd2a1';
    var fx = FX_TYPES.indexOf(raw && raw.fx) >= 0 ? raw.fx : 'blade';
    var skillName = String(raw && raw.skillName || '终极技能');
    var skillNames = Array.isArray(raw && raw.skillNames)
      ? raw.skillNames.map(function (item) { return String(item || ''); }).filter(Boolean)
      : [];
    return {
      id: String(raw && raw.id || ''),
      name: String(raw && raw.name || '英雄'),
      title: String(raw && raw.title || ''),
      role: String(raw && raw.role || ''),
      glyph: String(raw && (raw.glyph || raw.name) || '英').slice(0, 2),
      fx: fx,
      accent: accent,
      bright: bright,
      rgb: hexToRgbString(accent),
      basicName: String(raw && raw.basicName || '普通攻击'),
      skillName: skillName,
      // 连对 2 / 3 / 4 题分别释放的三档技能名（未配置的英雄三档同名）
      skillNames: skillNames.length ? skillNames : [skillName, skillName, skillName],
      portrait: String(raw && raw.portrait || '')
    };
  }

  // 取英雄对应技能档位（1 = 连对 2 题 / 2 = 连对 3 题 / 3 = 连对 4 题）的技能名
  function heroSkillName(hero, tier) {
    if (!hero) return '';
    var list = hero.skillNames && hero.skillNames.length ? hero.skillNames : null;
    if (!list) return hero.skillName || '';
    var index = Math.min(list.length, Math.max(1, tier || 1)) - 1;
    return list[index] || hero.skillName || '';
  }
var portraitCache = {};

    function buildStandingSvg(hero) {
    var w = 240, h = 420, cx = w / 2;
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '">' +
        '<rect width="' + w + '" height="' + h + '" fill="' + hero.accent + '" fill-opacity="0.14"/>' +
        '<circle cx="' + cx + '" cy="110" r="54" fill="' + hero.bright + '" fill-opacity="0.34"/>' +
        '<text x="' + cx + '" y="126" text-anchor="middle" font-family="Georgia,serif" font-size="62" font-weight="900" fill="#fff" fill-opacity="0.95">' + hero.glyph + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

function heroPortrait(hero) {
  var key = hero.id;
  if (portraitCache[key]) return portraitCache[key];
  var url = window.WordDuelAssets
    ? window.WordDuelAssets.portrait(hero, buildStandingSvg)
    : (window.WordDuelPortraits && window.WordDuelPortraits[hero.name]) || buildStandingSvg(hero);
  portraitCache[key] = url;
  return url;
}


  var HEROES = (Array.isArray(window.WordDuelHeroes) ? window.WordDuelHeroes : [])
    .filter(function (hero) { return hero && hero.id && hero.name; })
    .map(normalizeHero)
    .filter(function (hero, index, list) {
      return list.findIndex(function (other) { return other.id === hero.id; }) === index;
    });
  if (HEROES.length < 2) {
    if (window.console) window.console.error('英雄数据未加载或不足两名，请检查 heroes.js');
    return;
  }
  var HERO_BY_ID = {};
  HEROES.forEach(function (hero) { HERO_BY_ID[hero.id] = hero; });
  var DEFAULT_HERO_IDS = ['hou-yi', 'wang-zhaojun'];

  var ROUNDS = Core.ROUNDS;
  var ROUND_TIME_MS = Core.ROUND_TIME_MS;
  var SPELL_ROUND_TIME_MS = Core.SPELL_ROUND_TIME_MS || 5000;
  var MAX_HP = Core.MAX_HP;

  // 两种模式时限不同：释义抢答 3 秒，拼写补全 5 秒
  function roundTimeMs(mode) {
    if (typeof Core.roundTimeMs === 'function') return Core.roundTimeMs(mode);
    return mode === 'spell' ? SPELL_ROUND_TIME_MS : ROUND_TIME_MS;
  }
  var DAMAGE_PER_HIT = Core.DAMAGE_PER_HIT;
  var MAX_ENTRIES = Core.MAX_ENTRIES;
  var DEFAULT_BANK = Core.DEFAULT_BANK;
  var parseEntries = Core.parseEntries;
  var buildQuestions = Core.buildQuestions;
  var determineWinner = Core.determineWinner;
  var isUsableBank = Core.isUsableBank;

  var INTRO_MS = 700;
  var REVEAL_MS = 1250;
  var RESULT_EXTRA_MS = 150;
  var MAX_FILE_BYTES = 2 * 1024 * 1024;
  var STORE_BANK_KEY = 'wordduel.bank.v1';
  var STORE_SOUND_KEY = 'wordduel.sound.v1';
  var STORE_HERO_KEY = 'wordduel.heroes.v1';
  var STORE_MODE_KEY = 'wordduel.mode.v1';
  var MODE_LABELS = { meaning: '释义抢答', spell: '拼写补全' };
  // 连击播报：连对 2/3/4/5 题分别播放对应全局音效
  var COMBO_SOUNDS = {
    2: 'double_kill',
    3: 'triple_blood',
    4: 'quadra_kill',
    5: 'penta_kill'
  };

  var PLAYERS = [
    {
      id: 'p1',
      keyCodes: ['KeyA', 'KeyS', 'KeyD', 'KeyF'],
      keyLabels: ['A', 'S', 'D', 'F'],
      fighterId: 'fighter-p1',
      hpId: 'p1-hp',
      fillId: 'p1-hp-fill',
      hitsId: 'p1-hits',
      statusId: 'p1-status'
    },
    {
      id: 'p2',
      keyCodes: ['KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
      keyLabels: ['J', 'K', 'L', ';'],
      fighterId: 'fighter-p2',
      hpId: 'p2-hp',
      fillId: 'p2-hp-fill',
      hitsId: 'p2-hits',
      statusId: 'p2-status'
    }
  ];

  function byId(id) {
    return document.getElementById(id);
  }

  var dom = {
    arena: byId('arena'),
    battleStage: byId('battle-stage'),
    battleCanvas: byId('battle-canvas'),
    battleFx: byId('battle-fx'),
    battleRound: byId('battle-round'),
    battleName1: byId('battle-name-p1'),
    battleName2: byId('battle-name-p2'),
    battleFallback1: byId('battle-fallback-p1'),
    battleFallback2: byId('battle-fallback-p2'),
    screens: {
      idle: byId('screen-idle'),
      intro: byId('screen-intro'),
      play: byId('screen-play')
    },
    startBtn: byId('start-btn'),
    idleBankInfo: byId('idle-bank-info'),
    introKicker: byId('intro-kicker'),
    introTitle: byId('intro-title'),
    roundCurrent: byId('round-current'),
    roundPips: byId('round-pips'),
    wordCard: byId('word-card'),
    wordLabel: byId('word-label'),
    word: byId('word'),
    wordMeta: byId('word-meta'),
    wordPhonetic: byId('word-phonetic'),
    wordPos: byId('word-pos'),
    wordMeaning: byId('word-meaning'),
    modePicker: byId('mode-picker'),
    modeButtons: Array.prototype.slice.call(document.querySelectorAll('.mode-card')),
    timer: byId('timer'),
    timerNum: byId('timer-num'),
    timerProgress: byId('timer-progress'),
    options: byId('options'),
    playFoot: byId('play-foot'),
    importBtn: byId('import-btn'),
    rulesBtn: byId('rules-btn'),
    onlineBtn: byId('online-btn'),
    onlineBtnLabel: byId('online-btn-label'),
    onlineCtaBtn: byId('online-cta-btn'),
    soundBtn: byId('sound-btn'),
    bankCount: byId('bank-count'),
    resultOverlay: byId('result-overlay'),
    resultCard: byId('result-card'),
    resultCrest: byId('result-crest'),
    resultTitle: byId('result-title'),
    resultReason: byId('result-reason'),
    resultPlayer1: byId('res-player-p1'),
    resultPlayer2: byId('res-player-p2'),
    resultAvatar1: byId('res-avatar-p1'),
    resultAvatar2: byId('res-avatar-p2'),
    resultName1: byId('res-name-p1'),
    resultName2: byId('res-name-p2'),
    resultHead1: byId('res-head-p1'),
    resultHead2: byId('res-head-p2'),
    resultHp1: byId('res-hp-p1'),
    resultHp2: byId('res-hp-p2'),
    resultStats: byId('result-stats'),
    resultBank: byId('result-bank'),
    confetti: byId('confetti'),
    playAgainBtn: byId('play-again-btn'),
    resultHeroBtn: byId('result-hero-btn'),
    resultImportBtn: byId('result-import-btn'),
    importModal: {
      layer: byId('import-modal'),
      closeBtn: byId('import-close-btn'),
      dropzone: byId('dropzone'),
      fileInput: byId('file-input'),
      fileName: byId('file-name'),
      text: byId('import-text'),
      feedback: byId('import-feedback'),
      feedbackText: byId('import-feedback-text'),
      currentBank: byId('import-current-bank'),
      tabs: byId('bank-tabs'),
      tabTextbook: byId('bank-tab-textbook'),
      tabCustom: byId('bank-tab-custom'),
      panelTextbook: byId('bank-panel-textbook'),
      panelCustom: byId('bank-panel-custom'),
      tbGrade: byId('tb-grade'),
      tbTerm: byId('tb-term'),
      tbUnits: byId('tb-units'),
      tbToggleAll: byId('tb-toggle-all'),
      tbSummary: byId('tb-summary'),
      tbPreview: byId('tb-preview'),
      restoreBtn: byId('restore-default-btn'),
      cancelBtn: byId('cancel-import-btn'),
      confirmBtn: byId('confirm-import-btn')
    },
    heroModal: {
      layer: byId('hero-modal'),
      closeX: byId('hero-close-x'),
      tabs: byId('hero-tabs'),
      grid: byId('hero-grid'),
      desc: byId('hero-desc'),
      randomBtn: byId('hero-random-btn'),
      doneBtn: byId('hero-done-btn')
    },
    rulesModal: {
      layer: byId('rules-modal'),
      closeX: byId('rules-close-x'),
      closeBtn: byId('rules-close-btn')
    },
    onlineModal: {
      layer: byId('online-modal'),
      closeX: byId('online-close-x'),
      desc: byId('online-desc'),
      tabs: byId('online-tabs'),
      panelCreate: byId('online-panel-create'),
      panelJoin: byId('online-panel-join'),
      createBtn: byId('online-create-btn'),
      codeBox: byId('online-code-box'),
      code: byId('online-code'),
      copyBtn: byId('online-copy-btn'),
      codeInput: byId('online-code-input'),
      joinBtn: byId('online-join-btn'),
      status: byId('online-status'),
      lobby: byId('online-lobby'),
      selfTag: byId('online-self-tag'),
      selfAvatar: byId('online-self-avatar'),
      selfName: byId('online-self-name'),
      peerAvatar: byId('online-peer-avatar'),
      peerName: byId('online-peer-name'),
      meta: byId('online-meta'),
      conn: byId('online-conn'),
      startBtn: byId('online-start-btn'),
      wait: byId('online-wait'),
      pickHeroBtn: byId('online-pick-hero'),
      serverInput: byId('online-server-input'),
      leaveBtn: byId('online-leave-btn'),
      doneBtn: byId('online-done-btn')
    },
    toast: byId('toast')
  };

  var playerEls = PLAYERS.map(function (player) {
    var fighter = byId(player.fighterId);
    return {
      fighter: fighter,
      hpPanel: byId(player.id + '-hp-panel'),
      hp: byId(player.hpId),
      hpFill: byId(player.fillId),
      hits: byId(player.hitsId),
      status: byId(player.statusId),
      statusText: byId(player.statusId).querySelector('.status-text'),
      avatar: fighter.querySelector('.fighter__avatar'),
      portrait: fighter.querySelector('.fighter__portrait'),
      tag: fighter.querySelector('.fighter__tag'),
      name: fighter.querySelector('.fighter__name'),
      watermark: fighter.querySelector('.fighter__watermark'),
      pickBtn: byId(player.id + '-pick-hero'),
      title: fighter.querySelector('.fighter__title'),
      keys: fighter.querySelector('.fighter__keys')
    };
  });

  var keyActions = {};
  PLAYERS.forEach(function (player, playerIndex) {
    player.keyCodes.forEach(function (code, optionIndex) {
      keyActions[code] = { player: playerIndex, option: optionIndex };
    });
  });

  var TIMER_RADIUS = Number(dom.timerProgress.getAttribute('r')) || 20;
  var TIMER_CIRCUMFERENCE = 2 * Math.PI * TIMER_RADIUS;
  dom.timerProgress.style.strokeDasharray = TIMER_CIRCUMFERENCE + ' ' + TIMER_CIRCUMFERENCE;
  dom.timerProgress.style.strokeDashoffset = '0';

  var state = {
    bank: [],
    bankLabel: '内置词库',
    bankSource: null,
    soundOn: true,
    mode: 'meaning',
    phase: 'idle',
    heroes: [],
    players: [createPlayerState(), createPlayerState()],
    questions: [],
    roundIndex: 0,
    round: null,
    history: [],
    firstBloodPlayed: false,
    timers: { intro: null, reveal: null }
  };

  // 联机（WebRTC P2P）状态：seat 0 = 房主，seat 1 = 加入者；每台设备各坐一个座位
  var online = {
    active: false,
    role: null,
    code: '',
    session: null,
    connected: false,
    rtt: 0,
    pingTimer: null,
    pongTimer: null,
    pingSentAt: 0,
    heroModalReturn: false,
    peerHeroKnown: false,
    hostHeroKnown: false,
    remoteBankLabel: '',
    remoteBankCount: 0,
    remoteMode: '',
    seq: 0,
    retries: 0
  };
  var onlineTab = 'create';
  var STORE_PEER_KEY = 'wordduel.peer.v1';
  var ONLINE_KEYS_OPTION = {
    KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3,
    KeyJ: 0, KeyK: 1, KeyL: 2, Semicolon: 3,
    Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3
  };
  var ONLINE_KEY_LABELS = ['A', 'S', 'D', 'F'];

  function isOnline() {
    return online.active;
  }

  function isOnlineHost() {
    return online.active && online.role === 'host';
  }

  function isOnlineGuest() {
    return online.active && online.role === 'guest';
  }

  function localSeat() {
    return isOnlineGuest() ? 1 : 0;
  }

  function bankCountValue() {
    return isOnlineGuest() && online.remoteBankCount > 0 ? online.remoteBankCount : state.bank.length;
  }

  function bankLabelValue() {
    return isOnlineGuest() && online.remoteBankLabel ? online.remoteBankLabel : state.bankLabel;
  }

  var roundSeq = 0;
  var resultVisible = false;
  var activeModal = null;
  var previousFocus = null;
  var toastTimer = null;
  var heroPickerTarget = 0;
  var importDraft = { entries: [], errors: [], duplicates: 0, format: 'lines', valid: false };
  var bankTab = 'textbook';
  var textbookDraft = { gradeId: '', termId: '', units: [] };
  // 教材词库（约 300KB）按需加载：只有打开「选择词库」或悬停导入按钮时才拉取
  var TEXTBOOK_URL = 'assets/wordbank/textbook.js';
  var textbookLoadPromise = null;
  var textbookLoadFailed = false;

  /* ------------------------------------------------------------------ */
  /* 基础工具                                                            */
  /* ------------------------------------------------------------------ */

  function playerName(index) {
    var hero = state.heroes[index];
    return hero && hero.name ? hero.name : '玩家 ' + (index + 1);
  }

  function createPlayerState() {
    return { hp: MAX_HP, correct: 0, wrong: 0, totalTime: 0, streak: 0, combo: 0, bestStreak: 0 };
  }

  function isGameActive() {
    return state.phase === 'intro' || state.phase === 'question' || state.phase === 'reveal';
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function shorten(text, maxLength) {
    var value = String(text == null ? '' : text);
    return value.length > maxLength ? value.slice(0, maxLength - 1) + '…' : value;
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function isElementVisible(element) {
    return !!(element && typeof element.focus === 'function' && element.isConnected && element.getClientRects().length > 0);
  }

  /* ------------------------------------------------------------------ */
  /* 音效                                                                */
  /* ------------------------------------------------------------------ */

  var audioContext = null;
  var noiseBuffer = null;

  function getAudioContext() {
    var AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioContext) {
      try {
        audioContext = new AudioCtor();
      } catch (error) {
        return null;
      }
    }
    if (audioContext.state === 'suspended') {
      var resumed = audioContext.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {});
    }
    return audioContext;
  }

  function getNoiseBuffer(ctx) {
    if (!noiseBuffer) {
      var length = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return noiseBuffer;
  }

  function playNoise(duration, options) {
    var ctx = getAudioContext();
    if (!ctx) return;
    var opts = options || {};
    var start = ctx.currentTime + (opts.delay || 0);
    var source = ctx.createBufferSource();
    var filter = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    var volume = opts.volume == null ? 0.08 : opts.volume;
    source.buffer = getNoiseBuffer(ctx);
    filter.type = opts.filter || 'bandpass';
    filter.Q.setValueAtTime(opts.q == null ? 0.9 : opts.q, start);
    filter.frequency.setValueAtTime(Math.max(20, opts.from || 900), start);
    if (opts.to) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(start);
    source.stop(start + duration + 0.03);
  }

  function playTone(frequency, duration, options) {
    var ctx = getAudioContext();
    if (!ctx) return;
    var opts = options || {};
    var start = ctx.currentTime + (opts.delay || 0);
    var oscillator = ctx.createOscillator();
    var gain = ctx.createGain();
    var volume = opts.volume == null ? 0.05 : opts.volume;
    oscillator.type = opts.type || 'sine';
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
    if (opts.to) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.04);
  }

  function playSound(name) {
    if (!state.soundOn) return;
    if (name === 'start') {
      playTone(392, 0.12, { type: 'triangle', volume: 0.055 });
      playTone(523.25, 0.12, { type: 'triangle', volume: 0.055, delay: 0.11 });
      playTone(659.25, 0.2, { type: 'triangle', volume: 0.055, delay: 0.22 });
    } else if (name === 'wrong') {
      playTone(190, 0.2, { type: 'sawtooth', to: 105, volume: 0.032 });
    } else if (name === 'attack') {
      // 挥砍风声 → 高频刀光 → 低频冲击与碎裂感，三层叠加成一次攻击音效。
      playNoise(0.26, { filter: 'bandpass', from: 460, to: 2800, q: 1.15, volume: 0.09 });
      playTone(1500, 0.14, { type: 'sawtooth', to: 240, volume: 0.024, delay: 0.035 });
      playTone(2093, 0.2, { type: 'triangle', to: 1318, volume: 0.012, delay: 0.11 });
      playTone(138, 0.34, { type: 'sine', to: 42, volume: 0.16, delay: 0.1 });
      playNoise(0.19, { filter: 'lowpass', from: 2400, to: 240, q: 0.6, volume: 0.08, delay: 0.1 });
      playTone(70, 0.38, { type: 'triangle', to: 38, volume: 0.075, delay: 0.1 });
    } else if (name === 'skill') {
      // 连对技能：更长的蓄力呼啸、更重的落地冲击，再加一串上扬的魔法泛音。
      playNoise(0.4, { filter: 'bandpass', from: 260, to: 3800, q: 1.2, volume: 0.11 });
      playTone(92, 0.6, { type: 'sine', to: 34, volume: 0.2, delay: 0.08 });
      playNoise(0.32, { filter: 'lowpass', from: 3200, to: 160, q: 0.6, volume: 0.1, delay: 0.08 });
      playTone(1500, 0.2, { type: 'sawtooth', to: 190, volume: 0.03, delay: 0.04 });
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach(function (frequency, index) {
        playTone(frequency, 0.28, { type: 'triangle', volume: 0.03, delay: 0.14 + index * 0.055 });
      });
      playTone(1568, 0.5, { type: 'sine', to: 2093, volume: 0.018, delay: 0.36 });
      playTone(2093, 0.42, { type: 'sine', to: 2637, volume: 0.012, delay: 0.44 });
    } else if (name === 'timeout') {
      playTone(330, 0.16, { type: 'triangle', to: 255, volume: 0.05 });
      playTone(210, 0.24, { type: 'triangle', to: 135, volume: 0.045, delay: 0.15 });
    } else if (name === 'win') {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (frequency, index) {
        playTone(frequency, 0.22, { type: 'triangle', volume: 0.06, delay: index * 0.12 });
      });
    }
  }
  /* ------------------------------------------------------------------ */
  /* 英雄素材音效：优先播放素材，缺失或失败时回退合成音                  */
  /* ------------------------------------------------------------------ */

  var heroAudioCache = {};
  // 当前正在播放的英雄选择语音；切换英雄或关闭选择弹窗时需要立即停止
  var playingSelectAudio = null;

  function getHeroAudio(url) {
    if (!url) return null;
    if (heroAudioCache[url]) return heroAudioCache[url];
    var audio = new Audio();
    audio.preload = 'auto';
    audio.volume = 0.85;
    audio.src = url;
    heroAudioCache[url] = audio;
    return audio;
  }

  // 选中角色时预加载该角色的立绘、缩略图与技能贴图，保证首次点击/释放技能即时有素材
  function preloadHeroAssets(hero) {
    if (!hero || !window.WordDuelAssets) return;
    window.WordDuelAssets.preload(hero);
  }

  // 角色语音体积较大（wav 可达 1MB+），不在首屏加载阶段抢占带宽，
  // 改为首次交互或选中英雄时再拉取。
  function preloadHeroAudio(hero) {
    if (!hero || !window.WordDuelAssets) return;
    ['select', 'skill', 'hit', 'win'].forEach(function (event) {
      var url = window.WordDuelAssets.audio(hero, event);
      if (url) getHeroAudio(url);
    });
  }

  // 立即停止英雄选择语音，避免退出角色选择后声音继续播放
  function stopHeroSelectAudio() {
    if (!playingSelectAudio) return;
    try {
      playingSelectAudio.pause();
      playingSelectAudio.currentTime = 0;
    } catch (error) {
      /* 忽略浏览器兼容性错误 */
    }
    playingSelectAudio = null;
  }

  function playHeroSound(hero, event, fallbackName) {
    if (!state.soundOn) return;
    // 任何新的语音/音效响前先掐断上一次选择语音，避免叠加播放
    stopHeroSelectAudio();
    var url = window.WordDuelAssets ? window.WordDuelAssets.audio(hero, event) : '';
    if (url) {
      var audio = getHeroAudio(url);
      if (audio) {
        try {
          audio.currentTime = 0;
          if (event === 'select') playingSelectAudio = audio;
          var played = audio.play();
          if (played && typeof played.catch === 'function') {
            played.catch(function () {
              // 自动播放被拦截、格式不支持或文件损坏时回退合成音
              playSound(fallbackName);
            });
          }
          return;
        } catch (error) {
          // 某些浏览器在未加载完成时 play() 会同步抛错，直接回退
        }
      }
    }
    playSound(fallbackName);
  }
  function playGlobalSound(event, fallbackName) {
    if (!state.soundOn) return;
    stopHeroSelectAudio();
    var url = window.WordDuelAssets ? window.WordDuelAssets.globalAudio(event) : '';
    if (url) {
      var audio = getHeroAudio(url);
      if (audio) {
        try {
          audio.currentTime = 0;
          var played = audio.play();
          if (played && typeof played.catch === 'function') {
            played.catch(function () {
              playSound(fallbackName);
            });
          }
          return;
        } catch (error) {
          /* 回退合成音 */
        }
      }
    }
    playSound(fallbackName);
  }
  /* ------------------------------------------------------------------ */
  /* 提示条                                                              */
  /* ------------------------------------------------------------------ */

  function showToast(message, duration) {
    if (!dom.toast) return;
    window.clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-visible');
    }, duration || 2800);
  }

  /* ------------------------------------------------------------------ */
  /* 玩家面板与界面状态                                                  */
  /* ------------------------------------------------------------------ */

  function setStatus(index, text) {
    playerEls[index].statusText.textContent = text;
  }

  function refreshPlayerUI(index) {
    var player = state.players[index];
    var els = playerEls[index];
    els.hp.textContent = String(player.hp);
    els.hits.textContent = String(player.correct);
    els.hpFill.style.transform = 'scaleX(' + clamp(player.hp / MAX_HP, 0, 1) + ')';
    var lowHp = player.hp <= DAMAGE_PER_HIT;
    els.fighter.classList.toggle('is-low', lowHp);
    if (els.hpPanel) els.hpPanel.classList.toggle('is-low', lowHp);
  }

  function syncBattleStage() {
    if (dom.battleName1) dom.battleName1.textContent = playerName(0);
    if (dom.battleName2) dom.battleName2.textContent = playerName(1);
    if (window.WordDuelSpineStage) window.WordDuelSpineStage.setHeroes(state.heroes);
  }

  function spinBattleReset() {
    if (window.WordDuelSpineStage) window.WordDuelSpineStage.reset();
  }

  // skillOrTier：false = 普攻；1 / 2 / 3（或 true）= 技能档位，对应 Spine 骨架的 skill1 / skill2 / skill3 动画
  function spinBattleAttack(playerIndex, skillOrTier, knockout) {
    if (window.WordDuelSpineStage) window.WordDuelSpineStage.attack(playerIndex, skillOrTier, !!knockout);
  }

  function spinBattleWin(playerIndex) {
    if (window.WordDuelSpineStage) window.WordDuelSpineStage.win(playerIndex);
  }

  function clearFighterDecor() {
    playerEls.forEach(function (els) {
      els.fighter.classList.remove(
        'is-live', 'is-out', 'is-attacking', 'is-hit',
        'is-skill-release', 'is-skill-hit', 'is-skill-charge'
      );
    });
    dom.arena.classList.remove('is-skill-shake', 'is-hit-shake', 'is-cinematic', 'is-cam-p1', 'is-cam-p2');
    document.body.classList.remove('is-cinematic');
    dom.arena.querySelectorAll(
      '.damage-float, .attack-beam, .impact-burst, .skill-callout, .skill-fx, .first-blood-callout, .arena-hit-flash, .skill-cutin, .hit-slash, .combo-banner, .ko-splash'
    ).forEach(function (node) {
      node.remove();
    });
  }

  function showScreen(name) {
    Object.keys(dom.screens).forEach(function (key) {
      dom.screens[key].hidden = key !== name;
    });
  }

  function updateBankDisplays() {
    var count = bankCountValue();
    var label = bankLabelValue();
    dom.bankCount.textContent = String(count);
    dom.importBtn.setAttribute('aria-label', '导入单词，当前词库 ' + count + ' 个单词');
    dom.idleBankInfo.textContent = label + ' · ' + count + ' 个单词';
    dom.importModal.currentBank.textContent = '当前词库：' + label + ' · ' + count + ' 个单词';
    dom.resultBank.textContent = '本局词库：' + label + ' · ' + count + ' 个单词 · 共 ' + ROUNDS + ' 题 · 模式：' + modeLabel(state.mode);
  }

  function updateTopbarAvailability() {
    var locked = isGameActive();
    dom.importBtn.setAttribute('aria-disabled', String(locked));
    dom.rulesBtn.setAttribute('aria-disabled', String(locked));
    dom.importBtn.title = locked ? '对局进行中，完成本局后可更换词库' : '导入或更换词库';
    dom.rulesBtn.title = locked ? '对局进行中，完成本局后可查看玩法' : '玩法说明';
    playerEls.forEach(function (els, index) {
      els.pickBtn.hidden = state.phase !== 'idle' || (isOnline() && index !== localSeat());
    });
  }

  function applyHeroToFighter(index, hero) {
    var els = playerEls[index];
    els.fighter.style.setProperty('--accent', hero.accent);
    els.fighter.style.setProperty('--accent-bright', hero.bright);
    els.fighter.style.setProperty('--rgb', hero.rgb);
    els.fighter.dataset.hero = hero.id;
    els.fighter.setAttribute('aria-label', '玩家 ' + (index + 1) + ' ' + hero.name);
    els.avatar.textContent = '';
    els.avatar.style.backgroundImage = 'url("' + heroArt(hero, 'avatar') + '")';
    els.avatar.classList.add('has-art');
    els.name.textContent = hero.name;
    els.watermark.textContent = hero.glyph;
    if (els.title) els.title.textContent = hero.title;
    if (els.portrait) {
      els.portrait.style.backgroundImage = 'url("' + heroPortrait(hero) + '")';
    }
  }

  function applyHeroesToUI() {
    state.heroes.forEach(function (hero, index) {
      applyHeroToFighter(index, hero);
    });
    syncBattleStage();
  }

  function resetToIdle() {
    clearAllTimers();
    roundSeq += 1;
    state.phase = 'idle';
    state.round = null;
    state.questions = [];
    state.roundIndex = 0;
    state.history = [];
    state.players = [createPlayerState(), createPlayerState()];
    clearFighterDecor();
    playerEls.forEach(function (els, index) {
      els.fighter.classList.add('is-resetting');
      els.fighter.classList.remove('is-low');
      if (els.hpPanel) {
        els.hpPanel.classList.add('is-resetting');
        els.hpPanel.classList.remove('is-low');
      }
      setStatus(index, '准备就绪');
      refreshPlayerUI(index);
    });
    window.requestAnimationFrame(function () {
      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-resetting');
        if (els.hpPanel) els.hpPanel.classList.remove('is-resetting');
      });
    });
    dom.options.replaceChildren();
    dom.options.classList.remove('is-resolved', 'is-spell', 'is-split');
    dom.playFoot.className = 'play-foot';
    dom.playFoot.replaceChildren();
    dom.timer.classList.remove('is-urgent');
    dom.roundCurrent.textContent = '1';
    setTimerUI(roundTimeMs(state.mode), roundTimeMs(state.mode));
    hideResult();
    showScreen('idle');
    if (dom.battleRound) dom.battleRound.textContent = '第 1 / ' + ROUNDS + ' 题';
    spinBattleReset();
    updateBankDisplays();
    updateTopbarAvailability();
    refreshOnlineChrome();
  }

  function hideResult() {
    dom.resultOverlay.hidden = true;
    dom.confetti.replaceChildren();
    resultVisible = false;
  }

  /* ------------------------------------------------------------------ */
  /* 计时器                                                              */
  /* ------------------------------------------------------------------ */

  function setTimerUI(remaining, timeLimit) {
    var total = Math.max(1, Number(timeLimit) || roundTimeMs(state.mode));
    var clamped = clamp(remaining, 0, total);
    var ratio = clamped / total;
    dom.timerProgress.style.strokeDashoffset = String(TIMER_CIRCUMFERENCE * (1 - ratio));
    dom.timerNum.textContent = (clamped / 1000).toFixed(1);
    dom.timer.classList.toggle('is-urgent', clamped <= 1000);
  }

  function stopRoundClock(round) {
    if (!round) return;
    if (round.rafId) {
      window.cancelAnimationFrame(round.rafId);
      round.rafId = null;
    }
    if (round.timeoutId) {
      window.clearTimeout(round.timeoutId);
      round.timeoutId = null;
    }
  }

  function clearAllTimers() {
    window.clearTimeout(state.timers.intro);
    window.clearTimeout(state.timers.reveal);
    state.timers.intro = null;
    state.timers.reveal = null;
    stopRoundClock(state.round);
  }

  function startQuestionClock(round) {
    var timeLimit = round.timeLimit || roundTimeMs(round.question && round.question.mode);
    var grace = round.remote ? 0 : (isOnlineHost() ? onlineRttGrace() : 0);
    var limit = timeLimit + grace;
    round.startedAt = performance.now();

    if (!round.remote) {
      round.timeoutId = window.setTimeout(function () {
        round.timeoutId = null;
        if (state.phase === 'question' && state.round === round && !round.locked) {
          resolveRound({ type: 'timeout' });
        }
      }, limit + 30);
    }

    // 倒计时数字与圆环以约 20fps 刷新，减少每帧写 DOM 造成的样式计算与重绘
    var UI_INTERVAL_MS = 50;
    round.lastUiAt = 0;

    function tick(now) {
      if (state.phase !== 'question' || state.round !== round || round.locked) return;
      var elapsed = now - round.startedAt;
      if (elapsed >= limit) {
        setTimerUI(0, timeLimit);
        if (round.remote) {
          if (!round.waitingShown) {
            round.waitingShown = true;
            setFoot('none', '时间到！', '等待房主判定…');
          }
          return;
        }
        resolveRound({ type: 'timeout' });
        return;
      }
      if (round.remote && elapsed >= timeLimit) {
        if (!round.waitingShown) {
          round.waitingShown = true;
          setTimerUI(0, timeLimit);
          setFoot('none', '时间到！', '等待房主判定…');
        }
        round.rafId = window.requestAnimationFrame(tick);
        return;
      }
      var remaining = Math.max(0, timeLimit - elapsed);
      if (now - round.lastUiAt >= UI_INTERVAL_MS) {
        round.lastUiAt = now;
        setTimerUI(remaining, timeLimit);
      }
      round.rafId = window.requestAnimationFrame(tick);
    }

    round.rafId = window.requestAnimationFrame(tick);
  }

  function renderPips(currentIndex) {
    dom.roundPips.replaceChildren();
    for (var i = 0; i < ROUNDS; i += 1) {
      var pip = document.createElement('span');
      pip.className = 'pip';
      var record = state.history[i];
      if (record) {
        if (record.winner === 0) pip.classList.add('is-p1');
        else if (record.winner === 1) pip.classList.add('is-p2');
        else pip.classList.add('is-none');
      } else if (i === currentIndex) {
        pip.classList.add('is-current');
      }
      dom.roundPips.append(pip);
    }
  }

  // 选项行本身就是可点击按钮：字母键帽与答案文本合并为一个整体控件，点击任意位置都能选中
  function createOptionRow(playerIndex, optionIndex, meaning, isSpell) {
    var player = PLAYERS[playerIndex];
    var hero = state.heroes[playerIndex] || { name: '玩家 ' + (playerIndex + 1) };
    var onlineMode = isOnline();
    var labels = onlineMode ? ONLINE_KEY_LABELS : player.keyLabels;

    var row = document.createElement('button');
    row.type = 'button';
    row.className = 'option option--p' + (playerIndex + 1);
    row.dataset.option = String(optionIndex);
    row.dataset.player = String(playerIndex);
    row.style.setProperty('--i', String(optionIndex));
    row.setAttribute(
      'aria-label',
      '玩家 ' + (playerIndex + 1) + ' ' + hero.name + (isSpell ? ' 选择字母：' : ' 选择：') + meaning
    );

    var side = document.createElement('span');
    side.className = 'option-side option-side--p' + (playerIndex + 1);
    side.dataset.player = String(playerIndex);
    side.dataset.option = String(optionIndex);
    side.setAttribute('aria-hidden', 'true');
    var kbd = document.createElement('kbd');
    kbd.textContent = labels[optionIndex] || String(optionIndex + 1);
    side.append(kbd);

    var text = document.createElement('span');
    text.className = 'option-text' + (isSpell ? ' option-text--spell' : '');
    text.textContent = meaning;

    row.append(side, text);
    return row;
  }

  function buildAnswerZone(playerIndex, question, isSpell) {
    var zone = document.createElement('div');
    zone.className = 'answer-zone answer-zone--p' + (playerIndex + 1);
    zone.dataset.player = String(playerIndex);

    var head = document.createElement('div');
    head.className = 'answer-zone__head';

    var tag = document.createElement('span');
    tag.className = 'answer-zone__tag';
    var dot = document.createElement('i');
    dot.className = 'dot dot--p' + (playerIndex + 1);
    dot.setAttribute('aria-hidden', 'true');
    var tagLabel = document.createElement('span');
    tagLabel.textContent = '玩家 ' + (playerIndex + 1);
    tag.append(dot, tagLabel);

    var name = document.createElement('span');
    name.className = 'answer-zone__name';
    name.textContent = playerName(playerIndex);

    var keys = document.createElement('span');
    keys.className = 'answer-zone__keys';
    keys.setAttribute('aria-hidden', 'true');
    PLAYERS[playerIndex].keyLabels.forEach(function (label) {
      var kbd = document.createElement('kbd');
      kbd.textContent = label;
      keys.append(kbd);
    });

    head.append(tag, name, keys);

    var list = document.createElement('div');
    list.className = 'answer-zone__list';
    question.options.forEach(function (meaning, optionIndex) {
      list.append(createOptionRow(playerIndex, optionIndex, meaning, isSpell));
    });

    zone.append(head, list);
    return zone;
  }

  function renderOptions(question) {
    var isSpell = question.mode === 'spell';
    var onlineMode = isOnline();
    dom.options.className = 'options' +
      (isSpell ? ' is-spell' : '') +
      (onlineMode ? ' is-online' : ' is-split');
    dom.options.setAttribute('aria-label', isSpell ? '缺失字母选项' : '释义选项');
    dom.options.replaceChildren();

    if (onlineMode) {
      // 联机对战：双方共用中间的统一答题区，只保留本地玩家的按键提示
      var seat = localSeat();
      dom.options.dataset.localSeat = String(seat);
      question.options.forEach(function (meaning, optionIndex) {
        dom.options.append(createOptionRow(seat, optionIndex, meaning, isSpell));
      });
      return;
    }

    // 同机双人：左右各一个独立答题区，双方在自己的区域选择答案
    dom.options.removeAttribute('data-local-seat');
    [0, 1].forEach(function (playerIndex) {
      dom.options.append(buildAnswerZone(playerIndex, question, isSpell));
    });
  }

  function fillFoot(title, detail) {
    dom.playFoot.replaceChildren();
    if (title) {
      var strong = document.createElement('strong');
      strong.textContent = title;
      dom.playFoot.append(strong);
    }
    if (detail) {
      var span = document.createElement('span');
      span.className = 'foot-detail';
      span.textContent = detail;
      dom.playFoot.append(span);
    }
  }

  function setFoot(tone, title, detail) {
    dom.playFoot.className = 'play-foot' + (tone ? ' is-' + tone : ' is-hint');
    dom.playFoot.style.removeProperty('--fx-rgb');
    dom.playFoot.style.removeProperty('--fx-accent');
    dom.playFoot.style.removeProperty('--fx-bright');
    fillFoot(title, detail);
  }

  function setHeroFoot(tone, hero, title, detail) {
    dom.playFoot.className = 'play-foot is-' + tone;
    dom.playFoot.style.setProperty('--fx-rgb', hero.rgb);
    dom.playFoot.style.setProperty('--fx-accent', hero.accent);
    dom.playFoot.style.setProperty('--fx-bright', hero.bright);
    fillFoot(title, detail);
  }

  function wordSizeClass(word) {
    if (word.length > 22) return ' is-xlong';
    if (word.length > 12) return ' is-long';
    return '';
  }

  function renderWordMeta(question) {
    var phonetic = String(question && question.phonetic || '').trim();
    var pos = String(question && question.pos || '').trim();
    dom.wordPhonetic.textContent = phonetic;
    dom.wordPos.textContent = pos;
    dom.wordPhonetic.hidden = !phonetic;
    dom.wordPos.hidden = !pos;
    if (!phonetic && !pos) {
      dom.wordMeta.hidden = true;
      dom.wordMeta.className = 'word-meta';
      return;
    }
    dom.wordMeta.hidden = false;
    dom.wordMeta.className = 'word-meta is-enter';
  }

  function renderWordMeaning(question) {
    var isSpell = question && question.mode === 'spell';
    var meaning = String(question && question.meaning || '').trim();
    dom.wordMeaning.hidden = !isSpell || !meaning;
    dom.wordMeaning.textContent = meaning;
    dom.wordMeaning.className = 'word-meaning' + (isSpell && meaning ? ' is-enter' : '');
  }

  // 渲染单词：释义模式显示完整单词；拼写模式把空缺字母渲染成空格槽，结算时再填入答案
  function renderWordDisplay(question, revealed) {
    var mode = question && question.mode === 'spell' ? 'spell' : 'meaning';
    var word = String(question && question.word || '');
    dom.wordCard.dataset.mode = mode;
    dom.wordLabel.textContent = mode === 'spell' ? '补全缺失字母' : '选出正确释义';
    dom.word.className = 'word' + wordSizeClass(word) + (mode === 'spell' ? ' is-spell' : '') +
      (revealed ? ' is-revealed' : ' is-enter');

    if (mode !== 'spell' || !question.blank || !question.blank.length) {
      dom.word.textContent = word;
      dom.word.removeAttribute('aria-label');
      return;
    }

    var start = clamp(Number(question.blank.start) || 0, 0, word.length);
    var length = clamp(Number(question.blank.length) || 1, 1, Math.max(1, word.length - start));
    var chunk = word.slice(start, start + length);
    dom.word.replaceChildren();
    if (start > 0) dom.word.append(document.createTextNode(word.slice(0, start)));
    if (revealed) {
      var filled = document.createElement('span');
      filled.className = 'word-blank is-filled';
      filled.textContent = chunk;
      dom.word.append(filled);
    } else {
      for (var i = 0; i < length; i += 1) {
        var blank = document.createElement('span');
        blank.className = 'word-blank';
        blank.setAttribute('aria-hidden', 'true');
        dom.word.append(blank);
      }
    }
    if (start + length < word.length) dom.word.append(document.createTextNode(word.slice(start + length)));
    var masked = word.slice(0, start) + new Array(length + 1).join('_') + word.slice(start + length);
    dom.word.setAttribute('aria-label', revealed ? word : masked);
  }
  /* ------------------------------------------------------------------ */
  /* 英雄立绘与英雄选择                                                  */
  /* ------------------------------------------------------------------ */

  var artCache = {};

  function buildHeroSvg(hero, variant) {
    var isAvatar = variant === 'avatar';
    var w = isAvatar ? 96 : 240;
    var h = isAvatar ? 96 : 300;
    var accent = hero.accent;
    var bright = hero.bright;
    var glyph = hero.glyph;
    var fx = hero.fx;
    var cx = w / 2;
    var cy = h * 0.36;
    var r = w * 0.3;
    var deco = '';

    switch (fx) {
      case 'arrow':
        deco = '<path d="M' + (w * 0.78) + ' ' + (h * 0.16) + ' L' + (w * 0.58) + ' ' + (h * 0.32) + '" stroke="' + bright + '" stroke-width="3" stroke-linecap="round"/>' +
          '<path d="M' + (w * 0.86) + ' ' + (h * 0.26) + ' L' + (w * 0.66) + ' ' + (h * 0.42) + '" stroke="' + accent + '" stroke-width="2" stroke-linecap="round" opacity="0.8"/>';
        break;
      case 'ice':
        deco = '<path d="M' + (w * 0.2) + ' ' + (h * 0.2) + ' l14 8 -10 14 -14 -6z" fill="' + bright + '" opacity="0.75"/>' +
          '<path d="M' + (w * 0.82) + ' ' + (h * 0.62) + ' l12 6 -8 12 -12 -5z" fill="' + accent + '" opacity="0.75"/>';
        break;
      case 'blade':
        deco = '<path d="M' + (w * 0.18) + ' ' + (h * 0.74) + ' L' + (w * 0.42) + ' ' + (h * 0.18) + '" stroke="' + bright + '" stroke-width="4" stroke-linecap="round"/>' +
          '<path d="M' + (w * 0.82) + ' ' + (h * 0.74) + ' L' + (w * 0.58) + ' ' + (h * 0.18) + '" stroke="' + accent + '" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
        break;
      case 'arcane':
        deco = '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 1.25) + '" fill="none" stroke="' + bright + '" stroke-width="2" stroke-dasharray="6 8" opacity="0.75"/>' +
          '<circle cx="' + (w * 0.22) + '" cy="' + (h * 0.24) + '" r="4" fill="' + bright + '"/>' +
          '<circle cx="' + (w * 0.8) + '" cy="' + (h * 0.3) + '" r="5" fill="' + accent + '"/>';
        break;
      case 'fire':
        deco = '<path d="M' + (w * 0.5) + ' ' + (h * 0.82) + ' q-18 -30 0 -52 q10 18 0 30 q18 -10 12 -34 q24 30 4 56z" fill="' + bright + '" opacity="0.75"/>';
        break;
      case 'thunder':
        deco = '<path d="M' + (w * 0.72) + ' ' + (h * 0.1) + ' l-18 32 14 4 -16 30 22 -6 -10 26" fill="none" stroke="' + bright + '" stroke-width="3" stroke-linejoin="round"/>';
        break;
      case 'shadow':
        deco = '<path d="M' + (w * 0.16) + ' ' + (h * 0.5) + ' q24 -30 48 0 q-24 30 -48 0z" fill="none" stroke="' + accent + '" stroke-width="3" opacity="0.85"/>' +
          '<circle cx="' + (w * 0.82) + '" cy="' + (h * 0.24) + '" r="6" fill="' + bright + '" opacity="0.75"/>';
        break;
      case 'light':
        deco = '<rect x="' + (w * 0.46) + '" y="0" width="' + (w * 0.08) + '" height="' + h + '" fill="' + bright + '" opacity="0.22"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 1.3) + '" fill="none" stroke="' + bright + '" stroke-width="2" opacity="0.75"/>';
        break;
      case 'shield':
        deco = '<path d="M' + cx + ' ' + (h * 0.12) + ' l36 14 v34 q0 34 -36 50 q-36 -16 -36 -50 v-34z" fill="none" stroke="' + bright + '" stroke-width="3" opacity="0.8"/>';
        break;
      case 'wind':
        deco = '<path d="M' + (w * 0.2) + ' ' + (h * 0.3) + ' q30 -22 60 0 q-30 22 -60 0z" fill="none" stroke="' + bright + '" stroke-width="3" opacity="0.8"/>' +
          '<path d="M' + (w * 0.8) + ' ' + (h * 0.62) + ' q-30 -22 -60 0 q30 22 60 0z" fill="none" stroke="' + accent + '" stroke-width="2" opacity="0.8"/>';
        break;
      case 'beast':
        deco = '<path d="M' + (w * 0.24) + ' ' + (h * 0.26) + ' l10 20 12 -14 12 18 10 -20" fill="none" stroke="' + bright + '" stroke-width="3" stroke-linejoin="round"/>';
        break;
      case 'gun':
        deco = '<rect x="' + (w * 0.64) + '" y="' + (h * 0.2) + '" width="' + (w * 0.22) + '" height="' + (h * 0.06) + '" rx="3" fill="' + bright + '" opacity="0.85"/>' +
          '<circle cx="' + (w * 0.86) + '" cy="' + (h * 0.23) + '" r="6" fill="' + accent + '"/>';
        break;
    }

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<rect width="' + w + '" height="' + h + '" rx="' + (isAvatar ? 24 : 20) + '" fill="' + accent + '"/>' +
      '<rect width="' + w + '" height="' + h + '" rx="' + (isAvatar ? 24 : 20) + '" fill="#0a1022" fill-opacity="0.45"/>' +
      '<rect width="' + w + '" height="' + (h * 0.6) + '" rx="' + (isAvatar ? 24 : 20) + '" fill="' + accent + '" fill-opacity="0.35"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 1.25) + '" fill="' + bright + '" fill-opacity="0.22"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + bright + '" fill-opacity="0.42"/>' +
      deco +
      '<text x="' + cx + '" y="' + (isAvatar ? h * 0.66 : h * 0.56) + '" text-anchor="middle" font-family="Georgia,serif" font-size="' + (isAvatar ? 48 : 104) + '" font-weight="900" fill="#ffffff" fill-opacity="0.94">' + glyph + '</text>' +
      (isAvatar ? '' : '<text x="' + cx + '" y="' + (h - 28) + '" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#ffffff" fill-opacity="0.8">' + hero.title + '</text>') +
      '</svg>';

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function heroArt(hero, variant) {
    var key = hero.id + ':' + (variant || 'card');
    if (artCache[key]) return artCache[key];
    var url = '';
    // 小尺寸用途（英雄网格卡牌、头像）优先走缩略图，避免下载整张 1920px 原图
    if (window.WordDuelAssets && typeof window.WordDuelAssets.thumb === 'function') {
      url = window.WordDuelAssets.thumb(hero, function () { return buildHeroSvg(hero, variant); });
    }
    if (!url) url = hero.portrait || '';
    if (!url && window.WordDuelPortraits && window.WordDuelPortraits[hero.name]) {
      url = window.WordDuelPortraits[hero.name];
    }
    if (!url) url = buildHeroSvg(hero, variant);
    artCache[key] = url;
    return url;
  }

  function loadHeroSelection() {
    var ids = DEFAULT_HERO_IDS.slice();
    try {
      var raw = window.localStorage.getItem(STORE_HERO_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          var a = HERO_BY_ID[String(parsed[0])];
          var b = HERO_BY_ID[String(parsed[1])];
          if (a && b && a.id !== b.id) ids = [a.id, b.id];
        }
      }
    } catch (error) { /* 忽略 */ }
    var first = HERO_BY_ID[ids[0]] || HEROES[0];
    var second = HERO_BY_ID[ids[1]] || HEROES[1];
    if (!second || second.id === first.id) {
      second = HEROES.find(function (hero) { return hero.id !== first.id; }) || HEROES[0];
    }
    return [first, second];
  }

  function saveHeroSelection() {
    try {
      window.localStorage.setItem(STORE_HERO_KEY, JSON.stringify([
        state.heroes[0].id,
        state.heroes[1].id
      ]));
    } catch (error) { /* 忽略 */ }
  }

  function renderHeroTabs() {
    dom.heroModal.tabs.replaceChildren();
    state.heroes.forEach(function (hero, index) {
      var tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'hero-tab' + (index === heroPickerTarget ? ' is-active' : '');
      tab.dataset.player = String(index);
      var img = document.createElement('img');
      img.alt = '';
      img.src = heroArt(hero, 'avatar');
      var text = document.createElement('span');
      text.textContent = '玩家 ' + (index + 1) + ' · ' + hero.name;
      tab.append(img, text);
      dom.heroModal.tabs.append(tab);
    });
    if (dom.heroModal.desc) {
      dom.heroModal.desc.textContent = '正在为玩家 ' + (heroPickerTarget + 1) + ' 选择英雄。点击英雄即可更换，双方不能选择同一英雄。';
    }
  }

  // 原地同步网格选中态，避免每次点击都重建 130 张卡片（重建会重新解码图片并丢失滚动位置）
  function syncHeroGridSelection() {
    var grid = dom.heroModal.grid;
    if (!grid || !grid.children.length) return;
    var currentId = state.heroes[heroPickerTarget] && state.heroes[heroPickerTarget].id;
    var otherId = state.heroes[1 - heroPickerTarget] && state.heroes[1 - heroPickerTarget].id;
    Array.prototype.forEach.call(grid.children, function (card) {
      var id = card.dataset.heroId;
      card.classList.toggle('is-selected', id === currentId);
      var taken = id === otherId;
      card.classList.toggle('is-taken', taken);
      card.disabled = taken;
    });
  }

  function renderHeroGrid() {
    var grid = dom.heroModal.grid;
    grid.replaceChildren();
    var currentId = state.heroes[heroPickerTarget] && state.heroes[heroPickerTarget].id;
    var otherId = state.heroes[1 - heroPickerTarget] && state.heroes[1 - heroPickerTarget].id;

    HEROES.forEach(function (hero) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'hero-card';
      card.dataset.heroId = hero.id;
      if (hero.id === currentId) card.classList.add('is-selected');
      if (hero.id === otherId) {
        card.classList.add('is-taken');
        card.disabled = true;
      }

      var art = document.createElement('img');
      art.className = 'hero-card__art';
      art.alt = '';
      art.loading = 'lazy';
      art.decoding = 'async';
      art.src = heroArt(hero, 'card');

      var role = document.createElement('span');
      role.className = 'hero-card__role';
      role.textContent = hero.role;

      var name = document.createElement('span');
      name.className = 'hero-card__name';
      name.textContent = hero.name;

      var title = document.createElement('span');
      title.className = 'hero-card__title';
      title.textContent = hero.title;

      var skill = document.createElement('span');
      skill.className = 'hero-card__skill';
      skill.textContent = '大招：' + hero.skillName;

      var basic = document.createElement('span');
      basic.className = 'hero-card__basic';
      basic.textContent = '普攻：' + hero.basicName;

      card.append(art, role, name, title, skill, basic);
      grid.append(card);
    });
  }

  function openHeroModal(playerIndex) {
    if (activeModal || isGameActive()) return;
    heroPickerTarget = isOnline() ? localSeat() : (playerIndex === 1 ? 1 : 0);
    renderHeroTabs();
    renderHeroGrid();
    openModal('hero', dom.heroModal.closeX);
  }

  function selectHeroForPlayer(playerIndex, heroId) {
    var hero = HERO_BY_ID[heroId];
    if (!hero) return;
    if (isOnline() && playerIndex !== localSeat()) return;
    var other = 1 - playerIndex;
    if (state.heroes[other] && state.heroes[other].id === heroId) {
      showToast('双方不能选择同一英雄。');
      return;
    }
    preloadHeroAssets(hero);
    preloadHeroAudio(hero);
    if (state.heroes[playerIndex] && state.heroes[playerIndex].id === heroId) {
      playHeroSound(hero, 'select', 'start');
      return;
    }
    state.heroes[playerIndex] = hero;
    applyHeroToFighter(playerIndex, hero);
    syncBattleStage();
    if (isOnline()) {
      if (online.connected) sendOnline({ t: 'hero', seat: playerIndex, heroId: heroId });
      updateOnlineLobbyUI();
    } else {
      saveHeroSelection();
    }
    renderHeroTabs();
    syncHeroGridSelection();
    playHeroSound(hero, 'select', 'start');
  }

  function randomizeHeroes() {
    if (isOnline()) {
      var seat = localSeat();
      var otherHero = state.heroes[1 - seat];
      var pick;
      do {
        pick = HEROES[Math.floor(Math.random() * HEROES.length)];
      } while (otherHero && pick.id === otherHero.id);
      state.heroes[seat] = pick;
      preloadHeroAssets(pick);
      preloadHeroAudio(pick);
      applyHeroToFighter(seat, pick);
      syncBattleStage();
      playHeroSound(pick, 'select', 'start');
      if (online.connected) sendOnline({ t: 'hero', seat: seat, heroId: pick.id });
      updateOnlineLobbyUI();
      renderHeroTabs();
      syncHeroGridSelection();
      return;
    }
    var first = HEROES[Math.floor(Math.random() * HEROES.length)];
    var second;
    do {
      second = HEROES[Math.floor(Math.random() * HEROES.length)];
    } while (second.id === first.id);
    state.heroes = [first, second];
    preloadHeroAssets(first);
    preloadHeroAssets(second);
    preloadHeroAudio(first);
    preloadHeroAudio(second);
    applyHeroesToUI();
    saveHeroSelection();
    renderHeroTabs();
    syncHeroGridSelection();
    playHeroSound(state.heroes[heroPickerTarget] || first, 'select', 'start');
  }

  /* ------------------------------------------------------------------ */
  /* 技能特效                                                            */
  /* ------------------------------------------------------------------ */

  function applyFxVars(el, hero) {
    if (!el || !hero) return;
    el.style.setProperty('--fx-rgb', hero.rgb);
    el.style.setProperty('--fx-accent', hero.accent);
    el.style.setProperty('--fx-bright', hero.bright);
  }

  function appendBattleFx(node) {
    (dom.battleFx || dom.arena).append(node);
  }

  function spawnSkillCallout(attackerIndex, hero, tier) {
    var callout = document.createElement('div');
    callout.className = 'skill-callout skill-callout--' + (attackerIndex === 0 ? 'p1' : 'p2') + ' skill-callout--tier-' + tier;
    applyFxVars(callout, hero);
    var iconUrl = '';
    if (window.WordDuelAssets) {
      iconUrl = window.WordDuelAssets.skillIconForTier
        ? window.WordDuelAssets.skillIconForTier(hero, tier)
        : window.WordDuelAssets.skillIcon(hero, 'skill');
    }
    if (iconUrl) {
      var icon = document.createElement('img');
      icon.className = 'skill-callout__icon';
      icon.alt = '';
      icon.src = iconUrl;
      icon.addEventListener('error', function () { icon.remove(); });
      callout.classList.add('has-icon');
      callout.append(icon);
    }
    var name = document.createElement('span');
    name.className = 'skill-callout__name';
    name.textContent = heroSkillName(hero, tier);

    var who = document.createElement('span');
    who.className = 'skill-callout__hero';
    who.textContent = hero.name + ' · ' + hero.title;

    callout.append(name, who);
    appendBattleFx(callout);
    window.setTimeout(function () {
      callout.remove();
    }, 1500);
  }

  var SKILL_TIER_KICKERS = ['连击 x2 · COMBO ART', '连击 x3 · TRIPLE ART', '必杀 x4 · ULTIMATE ART'];

  // 拳皇式必杀 cut-in：电影黑边 + 集中线 + 斜切分镜横幅（立绘 / 技能名 / 英雄名）
  function spawnSkillCutin(attackerIndex, hero, tier) {
    var cutin = document.createElement('div');
    cutin.className = 'skill-cutin skill-cutin--' + (attackerIndex === 0 ? 'p1' : 'p2') + ' skill-cutin--tier-' + tier;
    cutin.setAttribute('aria-hidden', 'true');
    applyFxVars(cutin, hero);

    var shade = document.createElement('span');
    shade.className = 'skill-cutin__shade';
    var lines = document.createElement('span');
    lines.className = 'skill-cutin__lines';
    var bars = document.createElement('span');
    bars.className = 'skill-cutin__bars';
    var flash = document.createElement('span');
    flash.className = 'skill-cutin__flash';

    var band = document.createElement('div');
    band.className = 'skill-cutin__band';

    var art = document.createElement('span');
    art.className = 'skill-cutin__art';
    var artUrl = heroPortrait(hero);
    if (artUrl) art.style.backgroundImage = 'url("' + artUrl + '")';

    var copy = document.createElement('span');
    copy.className = 'skill-cutin__copy';

    var skillName = heroSkillName(hero, tier);
    var kicker = document.createElement('span');
    kicker.className = 'skill-cutin__kicker';
    var kickerLine = document.createElement('i');
    kicker.append(kickerLine, SKILL_TIER_KICKERS[Math.max(0, Math.min(2, tier - 1))]);

    var skill = document.createElement('strong');
    skill.className = 'skill-cutin__skill';
    skill.dataset.text = skillName;
    skill.textContent = skillName;

    var who = document.createElement('span');
    who.className = 'skill-cutin__hero';
    who.textContent = hero.name + ' · ' + hero.title;

    copy.append(kicker, skill, who);
    band.append(art, copy);

    var streakA = document.createElement('span');
    streakA.className = 'skill-cutin__streak skill-cutin__streak--a';
    var streakB = document.createElement('span');
    streakB.className = 'skill-cutin__streak skill-cutin__streak--b';
    band.append(streakA, streakB);

    cutin.append(shade, lines, band, bars, flash);
    appendBattleFx(cutin);
    window.setTimeout(function () {
      cutin.remove();
    }, 1600);
  }

  function spawnSkillEffect(attackerIndex, defenderIndex, hero) {
    var container = document.createElement('div');
    container.className = 'skill-fx skill-fx--' + hero.fx + ' skill-fx--' + (attackerIndex === 0 ? 'right' : 'left');
    applyFxVars(container, hero);
    container.style.setProperty('--dir', attackerIndex === 0 ? '1' : '-1');

    var count = 8;
    for (var i = 0; i < count; i += 1) {
      var particle = document.createElement('span');
      particle.className = 'skill-fx__p';
      particle.style.setProperty('--i', String(i));
      particle.style.setProperty('--angle', String((360 / count) * i) + 'deg');
      container.append(particle);
    }

    var core = document.createElement('span');
    core.className = 'skill-fx__core';
    container.append(core);

    appendBattleFx(container);
    window.setTimeout(function () {
      container.remove();
    }, 1700);
  }

  /* ------------------------------------------------------------------ */
  /* 英雄元素技能特效：按 fx 类型（12 类）× 技能档位（1/2/3）生成专属层     */
  /* flash 闪光 / aura 元素领域 / ring 冲击波 / sign 元素标志 /            */
  /* trails 元素拖尾 / sparks 火花 / badge 官方技能图标徽章                 */
  /* ------------------------------------------------------------------ */
  var HERO_FX_TRAILS = { 1: 3, 2: 5, 3: 7 };
  var HERO_FX_SPARKS = { 1: 7, 2: 11, 3: 15 };

  function spawnHeroSkillFx(attackerIndex, hero, tier) {
    if (!hero || SIGNATURE_FX[hero.id]) return;
    var t = Math.max(1, Math.min(3, tier || 1));
    var fx = hero.fx || 'blade';
    var host = dom.battleFx || dom.arena;
    host.querySelectorAll('.hero-fx').forEach(function (node) { node.remove(); });

    var root = document.createElement('div');
    root.className = 'hero-fx hero-fx--' + fx + ' hero-fx--tier-' + t +
      ' hero-fx--' + (attackerIndex === 0 ? 'p1' : 'p2');
    root.setAttribute('aria-hidden', 'true');
    applyFxVars(root, hero);
    root.style.setProperty('--fx-dir', attackerIndex === 0 ? '1' : '-1');

    var trails = '';
    for (var i = 0; i < HERO_FX_TRAILS[t]; i += 1) trails += '<i style="--i:' + i + '"></i>';
    var sparks = '';
    for (var j = 0; j < HERO_FX_SPARKS[t]; j += 1) sparks += '<i style="--i:' + j + '"></i>';

    var html =
      '<span class="hero-fx__flash"></span>' +
      '<span class="hero-fx__aura"></span>' +
      '<span class="hero-fx__ring"></span>';
    if (t >= 2) html += '<span class="hero-fx__ring hero-fx__ring--b"></span>';
    if (t >= 3) html += '<span class="hero-fx__ring hero-fx__ring--c"></span>';
    html +=
      '<span class="hero-fx__sign"></span>' +
      '<span class="hero-fx__trails">' + trails + '</span>' +
      '<span class="hero-fx__sparks">' + sparks + '</span>' +
      '<span class="hero-fx__badge"><span class="hero-fx__badge-aura"></span></span>';
    root.innerHTML = html;

    // 技能图标徽章：显示该档位对应的官方技能图标
    var iconUrl = '';
    if (window.WordDuelAssets) {
      iconUrl = window.WordDuelAssets.skillIconForTier
        ? window.WordDuelAssets.skillIconForTier(hero, t)
        : window.WordDuelAssets.skillIcon(hero, 'skill');
    }
    if (iconUrl) {
      var badge = root.querySelector('.hero-fx__badge');
      if (badge) {
        var icon = document.createElement('img');
        icon.className = 'hero-fx__icon';
        icon.alt = '';
        icon.src = iconUrl;
        icon.addEventListener('error', function () { icon.remove(); });
        badge.append(icon);
      }
    }

    appendBattleFx(root);
    window.setTimeout(function () { root.remove(); }, 1900);
  }

  /* 英雄专属技能形态特效：在骨架动作之外补齐标志性视觉
   * 刘禅：skill1 青金球形能量护盾 + 砸地冲击环；skill2 金色机关爪旋环 + 飞拳气浪；
   *       skill3 青色龙卷风 + 收尾金色爆气
   * 狄仁杰：skill1 六令追凶两轮扇形令牌；skill2 逃脱旋身八道令牌环爆 + 净化金环；
   *         skill3 王朝密令掷出金色「令」字密令 */
  var SIGNATURE_FX = { 'liu-shan': true, 'di-renjie': true };

  function repeatTokenMarkup(count) {
    var html = '';
    for (var i = 0; i < count; i += 1) html += '<i></i>';
    return html;
  }

  function spawnSignatureFx(attackerIndex, hero, tier) {
    if (!hero || !SIGNATURE_FX[hero.id]) return;
    dom.arena.querySelectorAll('.sig-fx').forEach(function (node) { node.remove(); });
    var isDi = hero.id === 'di-renjie';
    var style = isDi ? 'derenjie' : 'liushan';
    var root = document.createElement('div');
    root.className = 'sig-fx sig-fx--' + (attackerIndex === 0 ? 'p1' : 'p2') +
      ' sig-fx--' + style + ' sig-fx--' + (isDi ? 'di' : 'liushan') + '-' + tier;
    root.setAttribute('aria-hidden', 'true');
    applyFxVars(root, hero);
    root.style.setProperty('--sig-dir', attackerIndex === 0 ? '1' : '-1');
    if (isDi) {
      if (tier === 1) {
        root.innerHTML = '<span class="sig-gold-ring"></span><span class="sig-fan">' + repeatTokenMarkup(6) + '</span>';
      } else if (tier === 2) {
        root.innerHTML = '<span class="sig-gold-ring sig-gold-ring--big"></span><span class="sig-burst">' + repeatTokenMarkup(8) + '</span>';
      } else {
        root.innerHTML = '<span class="sig-gold-ring sig-gold-ring--big"></span><span class="sig-decree"></span>';
      }
    } else if (tier === 1) {
      root.innerHTML = '<span class="sig-bubble"></span><span class="sig-quake"></span>';
    } else if (tier === 2) {
      root.innerHTML = '<span class="sig-rotor"></span><span class="sig-rush"><i></i><i></i><i></i><i></i></span>';
    } else {
      root.innerHTML = '<span class="sig-tornado"><i></i><i></i><i></i><i></i></span><span class="sig-aura"></span>';
    }
    appendBattleFx(root);
    window.setTimeout(function () { root.remove(); }, 1900);
  }

  /* 必杀演出节奏（按技能档位）：蓄力 / 分镜 → 突进释放 → 顿帧爆裂 → 收尾
   * 档位与连对题数对应：1 档 = 连对 2 题，2 档 = 连对 3 题，3 档 = 连对 4 题（封顶） */
  var SKILL_STRIKE_DELAYS = { 1: 330, 2: 370, 3: 440 };
  var SKILL_IMPACT_DELAYS = { 1: 420, 2: 460, 3: 540 };
  // 与骨架技能动画时长对齐：后羿/鲁班 skill1 1.05s、skill2 1.3s、skill3 1.45s；刘禅 1.12s / 1.4s / 1.52s
  var SKILL_END_DELAYS = { 1: 1120, 2: 1400, 3: 1500 };

  var activeSkillSeq = 0;

  function triggerSkill(attackerIndex, defenderIndex, tier) {
    var hero = state.heroes[attackerIndex];
    if (!hero) return;
    var skillSeq = ++activeSkillSeq;
    var skillTier = Math.max(1, Math.min(3, tier || 1));
    var strikeDelay = SKILL_STRIKE_DELAYS[skillTier];
    var impactDelay = SKILL_IMPACT_DELAYS[skillTier];
    var endDelay = SKILL_END_DELAYS[skillTier];
    var skillName = heroSkillName(hero, skillTier);
    var attackerEls = playerEls[attackerIndex];
    var defenderEls = playerEls[defenderIndex];
    var defenderState = state.players[defenderIndex];
    // 新技能开始：清理上一次技能残留在双方卡片上的演出类名（旧的收尾定时器会因序号不匹配而跳过）
    playerEls.forEach(function (els) {
      els.fighter.classList.remove('is-attacking', 'is-skill-charge', 'is-skill-release', 'is-hit', 'is-skill-hit');
    });
    spinBattleAttack(attackerIndex, skillTier, !!(defenderState && defenderState.hp <= 0));
    spawnSignatureFx(attackerIndex, hero, skillTier);
    (dom.battleFx || dom.arena).querySelectorAll('.hero-fx').forEach(function (node) { node.remove(); });

    // 镜头推近 / 聚焦攻击方 + 锁定页面滚动
    dom.arena.classList.remove('is-cinematic', 'is-cam-p1', 'is-cam-p2', 'is-skill-shake', 'is-hit-shake');
    void dom.arena.offsetWidth;
    dom.arena.classList.add('is-cinematic', 'is-cam-' + (attackerIndex === 0 ? 'p1' : 'p2'));
    document.body.classList.add('is-cinematic');

    attackerEls.fighter.classList.remove('is-skill-charge');
    void attackerEls.fighter.offsetWidth;
    attackerEls.fighter.classList.add('is-skill-charge');

    (dom.battleFx || dom.arena).querySelectorAll('.skill-cutin').forEach(function (node) { node.remove(); });
    spawnSkillCutin(attackerIndex, hero, skillTier);

    // 第一拍：分镜切入完成，白闪瞬间突进 + 释放技能
    window.setTimeout(function () {
      if (skillSeq !== activeSkillSeq) return;
      attackerEls.fighter.classList.remove('is-skill-charge');
      var cutin = (dom.battleFx || dom.arena).querySelector('.skill-cutin');
      if (cutin) cutin.classList.add('is-strike');

      attackerEls.fighter.classList.remove('is-attacking');
      defenderEls.fighter.classList.remove('is-hit');
      void attackerEls.fighter.offsetWidth;
      void defenderEls.fighter.offsetWidth;
      attackerEls.fighter.classList.add('is-attacking', 'is-skill-release');
      defenderEls.fighter.classList.add('is-hit');

      spawnSkillEffect(attackerIndex, defenderIndex, hero);
      spawnHeroSkillFx(attackerIndex, hero, skillTier);
      spawnBeam(attackerIndex, true);
      spawnSkillCallout(attackerIndex, hero, skillTier);
    }, strikeDelay);

    // 第二拍：命中顿帧 + 击飞 + 爆裂 + 侧光
    window.setTimeout(function () {
      if (skillSeq !== activeSkillSeq) return;
      defenderEls.fighter.classList.add('is-skill-hit');
      spawnDamage(defenderIndex, true, attackerIndex);
      spawnImpact(defenderIndex, true, attackerIndex);
      spawnArenaFlash(attackerIndex, true);
      spawnSlashArc(attackerIndex, true, hero);
      spawnComboBanner(attackerIndex, state.players[attackerIndex] && state.players[attackerIndex].combo, hero);

      if (defenderState && defenderState.hp <= 0) {
        spawnKOSplash(attackerIndex, defenderIndex, true, hero);
      }
    }, impactDelay);

    // 收尾：还原镜头与状态
    window.setTimeout(function () {
      if (skillSeq !== activeSkillSeq) return;
      attackerEls.fighter.classList.remove('is-attacking', 'is-skill-charge', 'is-skill-release');
      defenderEls.fighter.classList.remove('is-hit', 'is-skill-hit');
      dom.arena.classList.remove('is-cinematic', 'is-cam-p1', 'is-cam-p2', 'is-skill-shake', 'is-hit-shake');
      document.body.classList.remove('is-cinematic');
      var cutin = (dom.battleFx || dom.arena).querySelector('.skill-cutin');
      if (cutin) cutin.remove();
    }, endDelay);

    return skillName;
  }

  /* ------------------------------------------------------------------ */
  /* 对局流程                                                            */
  /* ------------------------------------------------------------------ */

  function startGame() {
    if (activeModal) return;
    if (isOnlineGuest()) {
      if (state.phase === 'result') requestRematch();
      else showToast('等待房主开始对战…');
      return;
    }
    if (isOnlineHost() && !online.connected) {
      showToast('还没有对手加入房间。');
      return;
    }
    if (state.phase !== 'idle' && state.phase !== 'result') return;

    var questions = buildQuestions(state.bank, ROUNDS, Math.random, { mode: state.mode });
    if (questions.length < ROUNDS) {
      showToast('当前词库无法生成 5 道题，请先导入至少 2 个不同释义的单词。');
      return;
    }

    if (dom.resultOverlay.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    clearAllTimers();
    state.questions = questions;
    state.history = [];
    state.roundIndex = 0;
    state.round = null;
    state.players = [createPlayerState(), createPlayerState()];
    state.firstBloodPlayed = false;
    hideResult();
    clearFighterDecor();

    playerEls.forEach(function (els, index) {
      els.fighter.classList.add('is-resetting');
      els.fighter.classList.remove('is-low');
      if (els.hpPanel) {
        els.hpPanel.classList.add('is-resetting');
        els.hpPanel.classList.remove('is-low');
      }
      setStatus(index, '准备抢答');
      refreshPlayerUI(index);
    });
    window.requestAnimationFrame(function () {
      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-resetting');
        if (els.hpPanel) els.hpPanel.classList.remove('is-resetting');
      });
    });
    state.heroes.forEach(function (hero) {
      preloadHeroAssets(hero);
      preloadHeroAudio(hero);
    });
    playGlobalSound('start', 'start');
    if (isOnlineHost()) {
      sendOnline({
        t: 'start',
        mode: state.mode,
        bankLabel: state.bankLabel,
        bankCount: state.bank.length,
        hostHeroId: state.heroes[0].id,
        guestHeroId: state.heroes[1].id,
        total: ROUNDS
      });
    }
    beginRound(0);
  }

  function beginRound(index, remote) {
    clearAllTimers();
    state.phase = 'intro';
    state.roundIndex = index;
    state.round = null;
    roundSeq += 1;
    clearFighterDecor();
    playerEls.forEach(function (els, playerIndex) {
      setStatus(playerIndex, '准备抢答');
    });
    dom.introKicker.textContent = 'ROUND ' + (index + 1) + ' / ' + ROUNDS;
    dom.introTitle.textContent = '第 ' + (index + 1) + ' 题';
    if (dom.battleRound) dom.battleRound.textContent = '第 ' + (index + 1) + ' / ' + ROUNDS + ' 题';
    spinBattleReset();
    showScreen('intro');
    if (isOnlineHost() && !remote) {
      sendOnline({ t: 'intro', index: index, total: ROUNDS });
    }
    updateTopbarAvailability();
    if (isOnlineGuest()) return;

    var expectedIndex = index;
    state.timers.intro = window.setTimeout(function () {
      state.timers.intro = null;
      if (state.phase !== 'intro' || state.roundIndex !== expectedIndex) return;
      showQuestion(expectedIndex);
    }, INTRO_MS);
  }

  function showQuestion(index) {
    clearAllTimers();
    var question = state.questions[index];
    if (!question) {
      resetToIdle();
      showToast('题目生成失败，请重新开始对战。');
      return;
    }

    state.phase = 'question';
    state.roundIndex = index;
    var round = {
      id: (roundSeq += 1),
      question: question,
      locked: false,
      wrong: [false, false],
      picked: [null, null],
      startedAt: 0,
      lastUiAt: 0,
      timeLimit: roundTimeMs(question.mode),
      rafId: null,
      timeoutId: null,
      remote: false,
      localSubmitted: false
    };
    state.round = round;

    showScreen('play');
    dom.roundCurrent.textContent = String(index + 1);
    renderPips(index);

    renderWordDisplay(question, false);
    renderWordMeta(question);
    renderWordMeaning(question);
    renderOptions(question);

    dom.timer.classList.remove('is-urgent');
    setTimerUI(round.timeLimit, round.timeLimit);
    setFoot(null, '', '答对即可攻击对手 −' + DAMAGE_PER_HIT + ' HP');

    playerEls.forEach(function (els, playerIndex) {
      els.fighter.classList.remove('is-out', 'is-attacking', 'is-hit');
      els.fighter.classList.add('is-live');
      setStatus(playerIndex, '抢答中');
    });

    updateTopbarAvailability();
    refreshOnlineChrome();
    if (isOnlineHost() && online.connected) {
      var wireQuestion = {
        mode: question.mode,
        word: question.word,
        meaning: question.meaning,
        phonetic: question.phonetic || '',
        pos: question.pos || '',
        options: question.options.slice()
      };
      if (question.mode === 'spell' && question.blank) {
        wireQuestion.blank = { start: question.blank.start, length: question.blank.length };
      }
      sendOnline({
        t: 'question',
        id: round.id,
        index: index,
        total: ROUNDS,
        timeLimit: round.timeLimit,
        question: wireQuestion
      });
    }
    startQuestionClock(round);
  }

  function optionScopeFor(playerIndex) {
    if (dom.options.classList.contains('is-split')) {
      var zone = dom.options.querySelector('.answer-zone--p' + (playerIndex + 1));
      if (zone) return zone;
    }
    return dom.options;
  }

  function markWrongChoice(playerIndex, optionIndex, question) {
    var scope = optionScopeFor(playerIndex);
    // 联机时对手答错只标记对应选项，本地玩家仍可继续抢答
    if (isOnline() && playerIndex !== localSeat()) {
      scope.querySelectorAll('.option[data-option="' + optionIndex + '"]').forEach(function (row) {
        row.classList.add('is-wrong');
      });
      return;
    }
    var sideClass = '.option-side--p' + (playerIndex + 1);
    var isSplitZone = dom.options.classList.contains('is-split') && scope !== dom.options;
    if (isSplitZone) scope.classList.add('is-locked');
    scope.querySelectorAll('.option').forEach(function (row) {
      row.disabled = true;
      var index = Number(row.dataset.option);
      var side = row.querySelector(sideClass);
      if (index === optionIndex) {
        row.classList.remove('is-dim');
        row.classList.add('is-wrong');
        row.setAttribute('aria-label', '答错：' + question.options[index]);
        if (side) {
          side.classList.remove('is-dim');
          side.classList.add('is-wrong');
          var kbd = side.querySelector('kbd');
          if (kbd) kbd.textContent = '✕';
        }
      } else {
        row.classList.add('is-dim');
      }
    });
  }

  function answer(playerIndex, optionIndex, elapsedOverride) {
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    var question = round.question;
    if (!question) return;
    if (playerIndex !== 0 && playerIndex !== 1) return;
    if (optionIndex < 0 || optionIndex >= question.options.length) return;
    if (round.wrong[playerIndex]) return;

    var elapsed = typeof elapsedOverride === 'number' ? elapsedOverride : performance.now() - round.startedAt;
    if (typeof elapsedOverride !== 'number' && elapsed >= round.timeLimit) {
      if (isOnlineHost()) {
        setTimerUI(0, round.timeLimit);
        return;
      }
      resolveRound({ type: 'timeout' });
      return;
    }

    if (optionIndex === question.answerIndex) {
      resolveRound({ type: 'correct', player: playerIndex, elapsed: elapsed });
      return;
    }

    round.wrong[playerIndex] = true;
    round.picked[playerIndex] = optionIndex;
    state.players[playerIndex].wrong += 1;
    state.players[playerIndex].streak = 0;
    state.players[playerIndex].combo = 0;
    markWrongChoice(playerIndex, optionIndex, question);
    playSound('wrong');
    if (isOnlineHost() && online.connected) {
      sendOnline({ t: 'wrong', round: round.id, player: playerIndex, option: optionIndex });
    }

    if (round.wrong[0] && round.wrong[1]) {
      resolveRound({ type: 'both-wrong', elapsed: elapsed });
      return;
    }

    var other = 1 - playerIndex;
    playerEls[playerIndex].fighter.classList.remove('is-live');
    playerEls[playerIndex].fighter.classList.add('is-out');
    setStatus(playerIndex, '答错了 · 本题锁定');
    setFoot('none', playerName(playerIndex) + ' 答错了！', playerName(other) + ' 继续抢答');
  }

  function spawnDamage(targetIndex, isSkill, attackerIndex) {
    var float = document.createElement('span');
    float.className = 'damage-float' + (isSkill ? ' is-skill' : '');
    float.setAttribute('aria-hidden', 'true');
    var hero = state.heroes[attackerIndex != null ? attackerIndex : targetIndex];
    if (hero) {
      float.style.setProperty('--fx-rgb', hero.rgb);
      float.style.setProperty('--fx-accent', hero.accent);
      float.style.setProperty('--fx-bright', hero.bright);
    }
    // 每次伤害的落点与旋转轻微随机，避免连续命中看起来像同一帧
    float.style.setProperty('--jitter-x', (Math.random() * 16 - 8).toFixed(1) + 'px');
    float.style.setProperty('--jitter-r', (Math.random() * 8 - 4).toFixed(1) + 'deg');

    var value = document.createElement('span');
    value.className = 'damage-float__value';
    value.textContent = '−' + DAMAGE_PER_HIT;
    value.dataset.value = value.textContent;
    float.append(value);

    var tag = document.createElement('span');
    tag.className = 'damage-float__tag';
    tag.textContent = isSkill ? 'SKILL HIT' : 'HIT';
    float.append(tag);

    float.classList.add('damage-float--p' + (targetIndex + 1));
    appendBattleFx(float);
    window.setTimeout(function () {
      float.remove();
    }, 1400);
  }

  function spawnBeam(attackerIndex, isSkill) {
    var beam = document.createElement('div');
    beam.className = 'attack-beam attack-beam--' + (attackerIndex === 0 ? 'right' : 'left') + (isSkill ? ' is-skill' : '');
    beam.setAttribute('aria-hidden', 'true');
    var hero = state.heroes[attackerIndex];
    if (hero) {
      beam.style.setProperty('--fx-rgb', hero.rgb);
      beam.style.setProperty('--fx-accent', hero.accent);
      beam.style.setProperty('--fx-bright', hero.bright);
    }
    appendBattleFx(beam);
    window.setTimeout(function () {
      beam.remove();
    }, 1100);
  }

  // 命中瞬间的全场侧光闪光：从攻击方一侧扫过整个对战区
  function spawnArenaFlash(attackerIndex, isSkill) {
    var flash = document.createElement('div');
    flash.className = 'arena-hit-flash arena-hit-flash--from-' + (attackerIndex === 0 ? 'left' : 'right') + (isSkill ? ' is-skill' : '');
    flash.setAttribute('aria-hidden', 'true');
    var hero = state.heroes[attackerIndex];
    if (hero) {
      flash.style.setProperty('--fx-rgb', hero.rgb);
      flash.style.setProperty('--fx-accent', hero.accent);
      flash.style.setProperty('--fx-bright', hero.bright);
    }
    appendBattleFx(flash);
    window.setTimeout(function () {
      flash.remove();
    }, isSkill ? 780 : 640);
  }

  function spawnImpact(targetIndex, isSkill, attackerIndex) {
    var burst = document.createElement('div');
    burst.className = 'impact-burst' + (isSkill ? ' is-skill' : '');
    burst.setAttribute('aria-hidden', 'true');
    var hero = state.heroes[attackerIndex != null ? attackerIndex : targetIndex];
    if (hero) {
      burst.style.setProperty('--fx-rgb', hero.rgb);
      burst.style.setProperty('--fx-accent', hero.accent);
      burst.style.setProperty('--fx-bright', hero.bright);
    }
    burst.style.setProperty('--spin', (Math.random() * 80 - 40).toFixed(0) + 'deg');

    function addLayer(className) {
      var layer = document.createElement('span');
      layer.className = className;
      burst.append(layer);
      return layer;
    }

    addLayer('impact-burst__lines');
    addLayer('impact-burst__flash');
    addLayer('impact-burst__cross');
    addLayer('impact-burst__ring');
    addLayer('impact-burst__ring impact-burst__ring--echo');
    addLayer('impact-burst__slash');
    addLayer('impact-burst__star');

    // 放射光线与碎片控制在够用的数量内，减少同屏动画节点
    var rayCount = isSkill ? 8 : 6;
    for (var r = 0; r < rayCount; r += 1) {
      var ray = addLayer('impact-burst__ray');
      ray.style.setProperty('--a', ((360 / rayCount) * r + (r % 2 ? 10 : 0)).toFixed(1) + 'deg');
    }

    // 飞溅碎片：带随机角度、距离与延迟
    var shardCount = isSkill ? 6 : 4;
    for (var i = 0; i < shardCount; i += 1) {
      var shard = addLayer('impact-burst__shard');
      shard.style.setProperty('--a', ((360 / shardCount) * i + 16 + Math.random() * 22).toFixed(1) + 'deg');
      shard.style.setProperty('--dist', (isSkill ? 104 + Math.random() * 34 : 76 + Math.random() * 26).toFixed(0) + 'px');
      shard.style.setProperty('--delay', (Math.random() * 0.05).toFixed(2) + 's');
    }

    burst.classList.add('impact-burst--p' + (targetIndex + 1));
    appendBattleFx(burst);
    window.setTimeout(function () {
      burst.remove();
    }, 1300);
  }

  // 斜向斩击光刃：普通攻击单道、技能三道
  function spawnSlashArc(attackerIndex, isSkill, hero) {
    var slash = document.createElement('div');
    slash.className = 'hit-slash hit-slash--' + (attackerIndex === 0 ? 'right' : 'left') + (isSkill ? ' is-skill' : '');
    slash.setAttribute('aria-hidden', 'true');
    applyFxVars(slash, hero);

    var count = isSkill ? 3 : 2;
    for (var i = 0; i < count; i += 1) {
      var blade = document.createElement('span');
      blade.className = 'hit-slash__blade hit-slash__blade--' + String.fromCharCode(97 + i);
      slash.append(blade);
    }

    appendBattleFx(slash);
    window.setTimeout(function () {
      slash.remove();
    }, isSkill ? 780 : 620);
  }

  // 拳皇式连击计数：2 连起在攻击方一侧弹出
  function spawnComboBanner(attackerIndex, combo, hero) {
    if (!combo || combo < 2) return;
    dom.arena.querySelectorAll('.combo-banner').forEach(function (node) { node.remove(); });
    var banner = document.createElement('div');
    banner.className = 'combo-banner combo-banner--' + (attackerIndex === 0 ? 'p1' : 'p2');
    banner.setAttribute('aria-hidden', 'true');
    applyFxVars(banner, hero);

    var num = document.createElement('b');
    num.className = 'combo-banner__num';
    num.textContent = String(combo);

    var meta = document.createElement('span');
    meta.className = 'combo-banner__meta';
    var hit = document.createElement('b');
    hit.textContent = 'HIT';
    var label = document.createElement('small');
    label.textContent = combo >= 5 ? 'PENTA KILL' : combo === 4 ? 'QUADRA KILL' : combo === 3 ? 'TRIPLE KILL' : 'DOUBLE KILL';
    meta.append(hit, label);

    banner.append(num, meta);
    appendBattleFx(banner);
    window.setTimeout(function () {
      banner.remove();
    }, 1020);
  }

  // 终结一击：全屏 K.O. 冲击演出
  function spawnKOSplash(attackerIndex, defenderIndex, isSkill, hero) {
    dom.arena.querySelectorAll('.ko-splash').forEach(function (node) { node.remove(); });
    var ko = document.createElement('div');
    ko.className = 'ko-splash' + (isSkill ? ' is-skill' : '');
    ko.setAttribute('aria-hidden', 'true');
    applyFxVars(ko, hero);

    var flash = document.createElement('span');
    flash.className = 'ko-splash__flash';
    var lines = document.createElement('span');
    lines.className = 'ko-splash__lines';
    var text = document.createElement('strong');
    text.className = 'ko-splash__text';
    text.textContent = 'K.O.';
    var sub = document.createElement('span');
    sub.className = 'ko-splash__sub';
    sub.textContent = (hero ? hero.name + ' · ' : '') + '终结一击';

    ko.append(flash, lines, text, sub);
    appendBattleFx(ko);
    window.setTimeout(function () {
      ko.remove();
    }, 1120);
  }

  function applyCorrectOutcome(round, attacker, elapsed) {
    var defender = 1 - attacker;
    var attackerState = state.players[attacker];
    var defenderState = state.players[defender];
    attackerState.correct += 1;
    attackerState.totalTime += elapsed;
    attackerState.streak += 1;
    attackerState.combo += 1;
    attackerState.bestStreak = Math.max(attackerState.bestStreak, attackerState.streak);
    defenderState.streak = 0;
    defenderState.combo = 0;
    var skillTier = attackerState.streak >= 2 ? Math.min(3, attackerState.streak - 1) : 0;
    defenderState.hp = Math.max(0, defenderState.hp - DAMAGE_PER_HIT);
    return {
      winner: attacker,
      reason: 'hit',
      elapsed: elapsed,
      skill: skillTier > 0,
      skillTier: skillTier
    };
  }

  function applyNoHitOutcome(round, reason, elapsed) {
    state.players[0].streak = 0;
    state.players[1].streak = 0;
    state.players[0].combo = 0;
    state.players[1].combo = 0;
    return { winner: null, reason: reason, elapsed: elapsed, skill: false, skillTier: 0 };
  }

  function computeRoundOutcome(round, result) {
    var rawElapsed = typeof result.elapsed === 'number' ? result.elapsed : performance.now() - round.startedAt;
    var elapsed = clamp(rawElapsed, 0, round.timeLimit);
    if (result.type === 'correct' && (result.player === 0 || result.player === 1)) {
      return applyCorrectOutcome(round, result.player, elapsed);
    }
    return applyNoHitOutcome(round, result.type === 'both-wrong' ? 'both-wrong' : 'timeout', elapsed);
  }

  function presentHitCore(round, outcome, question, correctIndex, correctRow) {
    var attacker = outcome.winner;
    var defender = 1 - attacker;
    var useSkill = !!outcome.skill;
    var skillTier = outcome.skillTier || 0;
    var attackerState = state.players[attacker];
    var defenderState = state.players[defender];
    var attackerScope = dom.options.classList.contains('is-split')
      ? dom.options.querySelector('.answer-zone--p' + (attacker + 1))
      : dom.options;
    var winningRow = attackerScope
      ? attackerScope.querySelector('.option[data-option="' + correctIndex + '"]')
      : correctRow;
    if (winningRow) {
      winningRow.classList.remove('is-wrong', 'is-dim');
      winningRow.classList.add('is-correct');
      winningRow.setAttribute('aria-label', '答对：' + question.options[correctIndex]);
      // 联机统一答题区只渲染本地一侧的键帽：对手答对时同样在正确行上标 ✓
      var correctSide = winningRow.querySelector('.option-side--p' + (attacker + 1)) ||
        winningRow.querySelector('.option-side');
      if (correctSide) {
        correctSide.classList.remove('is-wrong', 'is-dim', 'is-remote-side', 'is-pending');
        correctSide.classList.add('is-correct');
        var kbd = correctSide.querySelector('kbd');
        if (kbd) kbd.textContent = '✓';
      }
    }
    playerEls.forEach(function (els) {
      els.fighter.classList.remove('is-live', 'is-out');
    });
    var attackerEls = playerEls[attacker];
    var defenderEls = playerEls[defender];
    if (useSkill) {
      var hero = state.heroes[attacker];
      var skillName = heroSkillName(hero, skillTier);
      setStatus(attacker, '释放技能！');
      setStatus(defender, '受到技能攻击');
      if (hero) {
        setHeroFoot('p' + (attacker + 1), hero, hero.name + ' 释放技能！', skillName + ' · ' + playerName(defender) + ' −' + DAMAGE_PER_HIT + ' HP');
      }
      refreshPlayerUI(attacker);
      refreshPlayerUI(defender);
      triggerSkill(attacker, defender, skillTier);
      playHeroSound(state.heroes[attacker], 'skill', 'skill');
    } else {
      attackerEls.fighter.classList.remove('is-attacking');
      defenderEls.fighter.classList.remove('is-hit');
      void attackerEls.fighter.offsetWidth;
      void defenderEls.fighter.offsetWidth;
      attackerEls.fighter.classList.add('is-attacking');
      defenderEls.fighter.classList.add('is-hit');
      setStatus(attacker, '命中！攻击对手');
      setStatus(defender, '受到攻击');
      setFoot('p' + (attacker + 1), playerName(attacker) + ' 命中！', playerName(defender) + ' −' + DAMAGE_PER_HIT + ' HP');
      playHeroSound(state.heroes[attacker], 'hit', 'attack');
      spinBattleAttack(attacker, false, defenderState.hp <= 0);
      refreshPlayerUI(attacker);
      refreshPlayerUI(defender);
      spawnDamage(defender, false, attacker);
      spawnImpact(defender, false, attacker);
      spawnBeam(attacker, false);
      spawnArenaFlash(attacker, false);
      spawnSlashArc(attacker, false, state.heroes[attacker]);
      spawnComboBanner(attacker, attackerState.combo, state.heroes[attacker]);
      dom.arena.classList.remove('is-hit-shake');
      void dom.arena.offsetWidth;
      dom.arena.classList.add('is-hit-shake');
      window.setTimeout(function () {
        dom.arena.classList.remove('is-hit-shake');
      }, 300);
      if (defenderState.hp <= 0) {
        spawnKOSplash(attacker, defender, false, state.heroes[attacker]);
      }
    }
    return { attacker: attacker, attackerEls: attackerEls, defenderEls: defenderEls };
  }

  function presentHitTail(round, outcome, refs) {
    var attackerState = state.players[outcome.winner];
    var comboEvent = COMBO_SOUNDS[Math.min(5, attackerState.combo)];
    if (comboEvent) {
      window.setTimeout(function () {
        playGlobalSound(comboEvent, 'attack');
      }, 260);
    }
    if (!state.firstBloodPlayed) {
      state.firstBloodPlayed = true;
      window.setTimeout(function () {
        playGlobalSound('first_blood', 'attack');
      }, 260);
      var badge = document.createElement('div');
      badge.className = 'first-blood-callout';
      badge.textContent = 'FIRST BLOOD';
      badge.setAttribute('aria-hidden', 'true');
      appendBattleFx(badge);
      window.setTimeout(function () { badge.remove(); }, 1400);
    }
    setTimerUI(round.timeLimit - outcome.elapsed, round.timeLimit);
    window.setTimeout(function () {
      refs.attackerEls.fighter.classList.remove('is-attacking');
      refs.defenderEls.fighter.classList.remove('is-hit');
    }, 1080);
  }

  function presentNoHitRound(round, outcome, resultType) {
    playerEls.forEach(function (els) {
      els.fighter.classList.remove('is-live', 'is-out');
    });
    if (resultType === 'both-wrong') {
      setStatus(0, '双方失误');
      setStatus(1, '双方失误');
      setFoot('none', '双方都答错了', '本题无人得分');
    } else {
      setStatus(0, '时间到');
      setStatus(1, '时间到');
      setFoot('none', '时间到！', '本题无人得分');
      playSound('timeout');
    }
    setTimerUI(resultType === 'timeout' ? 0 : round.timeLimit - outcome.elapsed, round.timeLimit);
    refreshPlayerUI(0);
    refreshPlayerUI(1);
  }

  function presentRoundOutcome(round, outcome, correctIndex, resultType) {
    var question = round.question;
    var index = clamp(Number(correctIndex), 0, question.options.length - 1);
    dom.options.classList.add('is-resolved');
    dom.options.querySelectorAll('.option').forEach(function (row) {
      row.disabled = true;
    });
    dom.options.querySelectorAll('.option[data-option="' + index + '"]').forEach(function (row) {
      row.classList.remove('is-dim');
      row.classList.add('is-correct');
    });
    var correctRow = dom.options.querySelector('.option[data-option="' + index + '"]');
    if (question.mode === 'spell') renderWordDisplay(question, true);
    if (outcome.winner !== null && outcome.winner !== undefined) {
      var winnerZone = dom.options.querySelector('.answer-zone--p' + (outcome.winner + 1));
      if (winnerZone) winnerZone.classList.add('is-winner');
      var refs = presentHitCore(round, outcome, question, index, correctRow);
      presentHitTail(round, outcome, refs);
    } else {
      presentNoHitRound(round, outcome, resultType);
    }
  }
  function snapshotPlayers() {
    return state.players.map(function (item) {
      return {
        hp: item.hp,
        correct: item.correct,
        wrong: item.wrong,
        totalTime: item.totalTime,
        streak: item.streak,
        combo: item.combo,
        bestStreak: item.bestStreak
      };
    });
  }

  function mergePlayerSnapshot(list) {
    return [0, 1].map(function (i) {
      var raw = Array.isArray(list) ? list[i] : null;
      var base = createPlayerState();
      if (!raw || typeof raw !== 'object') return base;
      base.hp = clamp(Math.round(Number(raw.hp) || 0), 0, MAX_HP);
      base.correct = Math.max(0, Math.round(Number(raw.correct) || 0));
      base.wrong = Math.max(0, Math.round(Number(raw.wrong) || 0));
      base.totalTime = Math.max(0, Number(raw.totalTime) || 0);
      base.streak = Math.max(0, Math.round(Number(raw.streak) || 0));
      base.combo = Math.max(0, Math.round(Number(raw.combo) || 0));
      base.bestStreak = Math.max(0, Math.round(Number(raw.bestStreak) || 0));
      return base;
    });
  }

  function resolveRound(result) {
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    var question = round.question;
    round.locked = true;
    stopRoundClock(round);
    state.phase = 'reveal';
    var outcome = computeRoundOutcome(round, result);
    var resultType = result.type === 'correct' ? 'correct' : result.type === 'both-wrong' ? 'both-wrong' : 'timeout';
    var record = {
      word: question.word,
      meaning: question.meaning,
      winner: outcome.winner,
      reason: outcome.reason,
      elapsed: outcome.elapsed,
      skill: outcome.skill,
      skillTier: outcome.skillTier || 0
    };
    state.history[state.roundIndex] = record;
    if (isOnlineHost() && online.connected) {
      sendOnline({
        t: 'resolve',
        round: round.id,
        type: resultType,
        correctIndex: question.answerIndex,
        winner: outcome.winner,
        reason: outcome.reason,
        elapsed: outcome.elapsed,
        skill: outcome.skill,
        skillTier: outcome.skillTier || 0,
        players: snapshotPlayers()
      });
    }
    presentRoundOutcome(round, outcome, question.answerIndex, resultType);
    renderPips(state.roundIndex);
    if (isOnlineGuest()) return;
    var finished = state.roundIndex >= ROUNDS - 1;
    state.timers.reveal = window.setTimeout(function () {
      state.timers.reveal = null;
      if (state.phase !== 'reveal' || state.round !== round) return;
      if (finished) finishGame();
      else beginRound(state.roundIndex + 1);
    }, REVEAL_MS + (finished ? RESULT_EXTRA_MS : 0));
  }

  /*__RESOLVE__*/

  function finishGame() {
    clearAllTimers();
    state.phase = 'result';
    clearFighterDecor();
    playerEls.forEach(function (els, index) {
      els.fighter.classList.remove('is-out');
      setStatus(index, '对战结束');
    });
    var outcome = determineWinner(state.players);
    renderResult(outcome);
    if (isOnlineHost() && online.connected) {
      sendOnline({ t: 'finish', players: snapshotPlayers() });
    }
    dom.resultOverlay.hidden = false;
    resultVisible = true;
    updateTopbarAvailability();
    if (outcome.winner !== null && outcome.winner !== undefined) spinBattleWin(outcome.winner);
    playGlobalSound('victory', 'win');
    window.setTimeout(function () {
      if (resultVisible && !activeModal) {
        focusElement(dom.playAgainBtn);
      }
    }, 90);
  }

  function spawnConfetti(count) {
    dom.confetti.replaceChildren();
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var palette = ['#ffb36b', '#ff7357', '#45c6ff', '#7c9bff', '#54e6a5', '#ffd166', '#f472b6', '#ffffff'];
    for (var i = 0; i < count; i += 1) {
      var piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      piece.style.setProperty('--w', (6 + Math.random() * 6).toFixed(1) + 'px');
      piece.style.setProperty('--h', (10 + Math.random() * 8).toFixed(1) + 'px');
      piece.style.setProperty('--c', palette[Math.floor(Math.random() * palette.length)]);
      piece.style.setProperty('--dur', (1.9 + Math.random() * 1.4).toFixed(2) + 's');
      piece.style.setProperty('--delay', (Math.random() * 0.45).toFixed(2) + 's');
      piece.style.setProperty('--drift', (Math.random() * 180 - 90).toFixed(0) + 'px');
      piece.style.setProperty('--spin', (360 + Math.random() * 900).toFixed(0) + 'deg');
      dom.confetti.append(piece);
    }
  }

  function renderResult(outcome) {
    var p1 = state.players[0];
    var p2 = state.players[1];
    var hero1 = state.heroes[0];
    var hero2 = state.heroes[1];

    dom.resultPlayer1.classList.toggle('is-winner', outcome.winner === 0);
    dom.resultPlayer2.classList.toggle('is-winner', outcome.winner === 1);
    dom.resultHp1.textContent = String(p1.hp);
    dom.resultHp2.textContent = String(p2.hp);

    dom.resultAvatar1.textContent = '';
    dom.resultAvatar1.style.backgroundImage = 'url("' + heroArt(hero1, 'avatar') + '")';
    dom.resultAvatar2.textContent = '';
    dom.resultAvatar2.style.backgroundImage = 'url("' + heroArt(hero2, 'avatar') + '")';
    dom.resultName1.textContent = hero1.name;
    dom.resultName2.textContent = hero2.name;
    dom.resultHead1.textContent = hero1.name;
    dom.resultHead2.textContent = hero2.name;

    dom.resultCrest.classList.remove('has-art');
    dom.resultCrest.style.backgroundImage = '';
    dom.resultCard.dataset.winner = outcome.winner === null ? 'draw' : 'p' + (outcome.winner + 1);

    if (outcome.winner === null) {
      dom.resultCrest.textContent = '和';
      dom.resultTitle.textContent = '势均力敌！';
      if (p1.correct === 0 && p2.correct === 0) {
        dom.resultReason.textContent = '双方都没能在 ' + (roundTimeMs(state.mode) / 1000) + ' 秒内命中，本局握手言和。';
      } else {
        dom.resultReason.textContent = '双方血量与抢答总用时都不相上下，本局平局。';
      }
    } else {
      var winnerIndex = outcome.winner;
      var loserIndex = 1 - winnerIndex;
      var winner = state.players[winnerIndex];
      var loser = state.players[loserIndex];
      var winnerHero = state.heroes[winnerIndex];

      dom.resultCrest.textContent = '';
      dom.resultCrest.classList.add('has-art');
      dom.resultCrest.style.backgroundImage = 'url("' + heroArt(winnerHero, 'avatar') + '")';
      dom.resultTitle.textContent = winnerHero.name + ' 获胜！';

      if (outcome.reason === 'hp') {
        dom.resultReason.textContent = winnerHero.name + ' 剩余 ' + winner.hp + ' HP，' +
          state.heroes[loserIndex].name + ' 剩余 ' + loser.hp + ' HP，以 ' + winner.hp + ' : ' + loser.hp + ' 拿下对战。';
      } else if (outcome.reason === 'speed') {
        dom.resultReason.textContent = '双方血量同为 ' + winner.hp + ' HP，' +
          winnerHero.name + ' 抢答总用时更短，凭手速拿下对战！';
      } else {
        dom.resultReason.textContent = winnerHero.name + ' 命中次数更多，赢得对战。';
      }
    }

    function averageTime(player) {
      return player.correct > 0 ? (player.totalTime / player.correct / 1000).toFixed(2) + 's' : '—';
    }

    var rows = [
      ['命中次数', String(p1.correct), String(p2.correct)],
      ['失误次数', String(p1.wrong), String(p2.wrong)],
      ['平均抢答', averageTime(p1), averageTime(p2)]
    ];
    dom.resultStats.replaceChildren();
    rows.forEach(function (cells) {
      var tr = document.createElement('tr');
      cells.forEach(function (cell) {
        var td = document.createElement('td');
        td.textContent = cell;
        tr.append(td);
      });
      dom.resultStats.append(tr);
    });

    dom.resultBank.textContent = '本局词库：' + bankLabelValue() + ' · ' + bankCountValue() + ' 个单词 · 共 ' + ROUNDS + ' 题 · 模式：' + modeLabel(state.mode);
    spawnConfetti(outcome.winner === null ? 18 : 36);
  }

  /* ------------------------------------------------------------------ */
  /* 词库持久化                                                          */
  /* ------------------------------------------------------------------ */

  function cleanBankEntry(item) {
    var entry = {
      word: String(item && item.word != null ? item.word : '').trim(),
      meaning: String(item && item.meaning != null ? item.meaning : '').trim()
    };
    var phonetic = String(item && item.phonetic != null ? item.phonetic : '').trim();
    var pos = String(item && item.pos != null ? item.pos : '').trim();
    if (phonetic) entry.phonetic = phonetic;
    if (pos) entry.pos = pos;
    return entry;
  }

  function cleanBankSource(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.type === 'custom') return { type: 'custom' };
    if (raw.type === 'textbook' && typeof raw.gradeId === 'string' && typeof raw.termId === 'string' && Array.isArray(raw.units)) {
      return {
        type: 'textbook',
        gradeId: raw.gradeId,
        termId: raw.termId,
        units: raw.units.map(function (id) { return String(id); })
      };
    }
    return null;
  }

  function loadInitialBank() {
    var fallback = {
      entries: DEFAULT_BANK.map(cleanBankEntry),
      label: '内置词库',
      source: null
    };
    try {
      var raw = window.localStorage.getItem(STORE_BANK_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.entries) || parsed.entries.length > MAX_ENTRIES) return fallback;
      var cleaned = parsed.entries.map(cleanBankEntry).filter(function (item) {
        return item.word && item.meaning;
      });
      if (!isUsableBank(cleaned)) return fallback;
      var deduped = Core.dedupeEntries(cleaned).entries;
      if (!isUsableBank(deduped)) return fallback;
      return {
        entries: deduped,
        label: typeof parsed.label === 'string' && parsed.label.trim() ? shorten(parsed.label.trim(), 40) : '自定义词库',
        source: cleanBankSource(parsed.source)
      };
    } catch (error) {
      return fallback;
    }
  }

  function saveBank() {
    try {
      var payload = {
        entries: state.bank.map(cleanBankEntry),
        label: state.bankLabel
      };
      if (state.bankSource) payload.source = state.bankSource;
      window.localStorage.setItem(STORE_BANK_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  function loadSoundPreference() {
    try {
      return window.localStorage.getItem(STORE_SOUND_KEY) !== 'off';
    } catch (error) {
      return true;
    }
  }

  function saveSoundPreference() {
    try {
      window.localStorage.setItem(STORE_SOUND_KEY, state.soundOn ? 'on' : 'off');
    } catch (error) {
      /* 无法写入本地存储时，音效设置只在当前页面生效。 */
    }
  }

  function modeLabel(mode) {
    return MODE_LABELS[mode === 'spell' ? 'spell' : 'meaning'];
  }

  function loadModePreference() {
    try {
      return window.localStorage.getItem(STORE_MODE_KEY) === 'spell' ? 'spell' : 'meaning';
    } catch (error) {
      return 'meaning';
    }
  }

  function saveModePreference() {
    try {
      window.localStorage.setItem(STORE_MODE_KEY, state.mode);
    } catch (error) {
      /* 无法写入本地存储时，模式只在当前页面生效。 */
    }
  }

  function updateModeUI() {
    dom.modeButtons.forEach(function (button) {
      var active = button.dataset.mode === state.mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function setMode(mode) {
    if (mode !== 'meaning' && mode !== 'spell') return;
    if (state.phase !== 'idle' || resultVisible || activeModal) return;
    if (isOnlineGuest()) {
      showToast('联机模式由房主选择对战模式。');
      return;
    }
    if (state.mode === mode) return;
    state.mode = mode;
    saveModePreference();
    updateModeUI();
    updateBankDisplays();
    setTimerUI(roundTimeMs(state.mode), roundTimeMs(state.mode));
    if (isOnlineHost() && online.connected) {
      sendOnline({ t: 'lobby', bankLabel: state.bankLabel, bankCount: state.bank.length, mode: state.mode });
      updateOnlineLobbyUI();
    }
  }

  function updateSoundButton() {
    dom.soundBtn.setAttribute('aria-pressed', String(state.soundOn));
    dom.soundBtn.setAttribute('aria-label', state.soundOn ? '关闭音效' : '开启音效');
    dom.soundBtn.title = state.soundOn ? '音效：开' : '音效：关';
  }

  function applyBank(entries, label, toastMessage, source) {
    if (!isUsableBank(entries)) {
      showToast('词库至少需要 2 个不同释义的单词。');
      return false;
    }
    state.bank = entries.map(cleanBankEntry);
    state.bankLabel = label;
    state.bankSource = cleanBankSource(source);
    var saved = saveBank();
    resetToIdle();
    if (activeModal) closeModal();
    focusElement(dom.startBtn);
    showToast(saved ? toastMessage : toastMessage + '（当前浏览器无法保存词库，刷新后需重新导入）', saved ? 2800 : 4200);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* 词库导入                                                            */
  /* ------------------------------------------------------------------ */

  function setImportFeedback(tone, text) {
    dom.importModal.feedback.className = 'import-feedback is-' + tone;
    dom.importModal.feedbackText.textContent = text;
    updateImportAction();
  }

  function updateImportAction() {
    var modal = dom.importModal;
    if (bankTab === 'textbook') {
      var data = collectTextbookSelection(textbookDraft);
      modal.confirmBtn.textContent = '应用为比赛词库';
      modal.confirmBtn.disabled = !(textbookGrades().length > 0 && isUsableBank(data.entries));
    } else {
      modal.confirmBtn.textContent = '导入并应用';
      modal.confirmBtn.disabled = !importDraft.valid;
    }
  }

  function describeImportError(error, format) {
    if (!error) return '';
    if (format === 'json') return error.message;
    return '第 ' + error.line + ' 行：' + error.message;
  }

  function updateImportPreview() {
    var raw = dom.importModal.text.value;
    var parsed = parseEntries(raw);
    importDraft = {
      entries: parsed.entries,
      errors: parsed.errors,
      duplicates: parsed.duplicates,
      format: parsed.format,
      valid: false
    };

    if (!raw.trim()) {
      setImportFeedback('neutral', '输入或上传词库后，这里会显示识别结果。', false);
      return;
    }

    var firstError = parsed.errors.length > 0 ? describeImportError(parsed.errors[0], parsed.format) + '。' : '';

    if (parsed.entries.length === 0) {
      setImportFeedback('error', '没有识别到有效词条。' + firstError + '请按「单词, 释义」每行一个的格式输入。', false);
      return;
    }

    if (parsed.entries.length > MAX_ENTRIES) {
      setImportFeedback('error', '词条数量为 ' + parsed.entries.length + ' 个，超过上限 ' + MAX_ENTRIES + ' 个，请精简后再导入。', false);
      return;
    }

    if (!isUsableBank(parsed.entries)) {
      setImportFeedback('error', '已识别 ' + parsed.entries.length + ' 个词条，但至少需要 2 个不同释义才能生成选项。', false);
      return;
    }

    var summary = '已识别 ' + parsed.entries.length + ' 个有效词条';
    if (parsed.duplicates > 0) summary += '，已去重 ' + parsed.duplicates + ' 个重复单词';

    importDraft.valid = true;

    if (parsed.errors.length > 0) {
      setImportFeedback('warn', summary + '，另有 ' + parsed.errors.length + ' 处被跳过。' + firstError + '其余词条可以正常导入。', true);
    } else {
      setImportFeedback('success', summary + '。点击「导入并应用」即可开始对战。', true);
    }
  }

  function clearImportDraft() {
    dom.importModal.text.value = '';
    dom.importModal.fileName.textContent = '';
    dom.importModal.fileInput.value = '';
    setImportFeedback('neutral', '输入或上传词库后，这里会显示识别结果。', false);
    importDraft = { entries: [], errors: [], duplicates: 0, format: 'lines', valid: false };
  }

  function decodeFileBuffer(buffer) {
    var bytes = new Uint8Array(buffer);
    if (bytes.length >= 2) {
      if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
      if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (error) {
      try {
        return new TextDecoder('gb18030').decode(buffer);
      } catch (fallbackError) {
        return new TextDecoder().decode(buffer);
      }
    }
  }

  async function handleFile(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      dom.importModal.fileName.textContent = '';
      setImportFeedback('error', '文件大小为 ' + formatFileSize(file.size) + '，超过 2 MB 上限，请精简后再上传。', false);
      return;
    }
    try {
      var buffer = await file.arrayBuffer();
      var text = decodeFileBuffer(buffer);
      dom.importModal.text.value = text;
      dom.importModal.fileName.textContent = '已读取：' + shorten(file.name, 40) + ' · ' + formatFileSize(file.size);
      updateImportPreview();
    } catch (error) {
      dom.importModal.fileName.textContent = '';
      setImportFeedback('error', '文件读取失败，请确认文件可以正常打开后重试。', false);
    } finally {
      dom.importModal.fileInput.value = '';
    }
  }

  function openImportModal() {
    if (activeModal || isGameActive()) return;
    if (isOnline()) {
      showToast('联机时词库由房主决定，请先断开房间再更换词库。');
      return;
    }
    var startTab = state.bankSource && state.bankSource.type === 'custom' ? 'custom' : 'textbook';
    if (startTab === 'custom') {
      updateImportPreview();
    } else if (textbookData()) {
      syncTextbookDraftFromState();
    }
    setBankTab(startTab);
    openModal('import', startTab === 'custom' ? dom.importModal.text : dom.importModal.tabTextbook);
    if (startTab === 'textbook') requestTextbookData();
  }

  function openRulesModal() {
    if (activeModal || isGameActive()) return;
    openModal('rules', dom.rulesModal.closeBtn);
  }

  function handleConfirmImport() {
    if (bankTab === 'textbook') {
      handleConfirmTextbook();
      return;
    }
    updateImportPreview();
    if (!importDraft.valid) return;
    var entries = importDraft.entries.map(cleanBankEntry);
    var count = entries.length;
    if (applyBank(entries, '自定义词库', '已导入 ' + count + ' 个单词，开始对战吧！', { type: 'custom' })) {
      clearImportDraft();
    }
  }

  function handleRestoreDefault() {
    var entries = DEFAULT_BANK.map(cleanBankEntry);
    if (applyBank(entries, '内置词库', '已恢复内置词库（' + entries.length + ' 个单词）', null)) {
      clearImportDraft();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 教材词库选择（年级 / 学期 / 单元）                                   */
  /* ------------------------------------------------------------------ */

  function textbookData() {
    var data = window.WordDuelTextbook;
    return data && Array.isArray(data.grades) ? data : null;
  }

  // 动态注入 <script> 加载教材词库；同一时间只发一次请求，失败后可重试
  function loadTextbook(callback) {
    if (textbookData()) {
      if (callback) callback(true);
      return Promise.resolve(true);
    }
    if (!textbookLoadPromise) {
      textbookLoadPromise = new Promise(function (resolve) {
        var script = document.createElement('script');
        script.src = TEXTBOOK_URL;
        script.async = true;
        script.onload = function () {
          var ok = !!textbookData();
          if (!ok) textbookLoadPromise = null;
          textbookLoadFailed = !ok;
          resolve(ok);
          if (callback) callback(ok);
        };
        script.onerror = function () {
          script.remove();
          textbookLoadPromise = null;
          textbookLoadFailed = true;
          resolve(false);
          if (callback) callback(false);
        };
        document.head.appendChild(script);
      });
      return textbookLoadPromise;
    }
    if (callback) {
      textbookLoadPromise.then(function (ok) { callback(ok); });
    }
    return textbookLoadPromise;
  }

  function refreshTextbookPicker() {
    if (activeModal === 'import' && bankTab === 'textbook') renderTextbookPicker();
  }

  // 打开词库弹窗 / 切到教材标签 / 悬停导入按钮时调用
  function requestTextbookData() {
    if (textbookData()) {
      refreshTextbookPicker();
      return;
    }
    loadTextbook(function (ok) {
      if (ok) {
        syncTextbookDraftFromState();
      }
      refreshTextbookPicker();
    });
  }

  function textbookGrades() {
    var data = textbookData();
    return data && Array.isArray(data.grades) ? data.grades : [];
  }

  function findGrade(gradeId) {
    return textbookGrades().filter(function (grade) { return grade.id === gradeId; })[0] || null;
  }

  function findTerm(grade, termId) {
    if (!grade || !Array.isArray(grade.terms)) return null;
    return grade.terms.filter(function (term) { return term.id === termId; })[0] || null;
  }

  function textbookUnitEntries(unit) {
    var rows = unit && Array.isArray(unit.words) ? unit.words : [];
    var entries = [];
    rows.forEach(function (row) {
      if (!Array.isArray(row)) return;
      var entry = cleanBankEntry({ word: row[0], phonetic: row[1], pos: row[2], meaning: row[3] });
      if (entry.word && entry.meaning) entries.push(entry);
    });
    return entries;
  }

  function collectTextbookSelection(selection) {
    var grade = findGrade(selection && selection.gradeId);
    var term = findTerm(grade, selection && selection.termId);
    if (!term) return { entries: [], grade: null, term: null, units: [] };
    var wanted = Array.isArray(selection.units) ? selection.units : [];
    var chosen = (term.units || []).filter(function (unit) { return wanted.indexOf(unit.id) >= 0; });
    var entries = [];
    var seen = {};
    chosen.forEach(function (unit) {
      textbookUnitEntries(unit).forEach(function (entry) {
        var key = entry.word.toLowerCase();
        if (seen[key]) return;
        seen[key] = true;
        entries.push(entry);
      });
    });
    return { entries: entries, grade: grade, term: term, units: chosen };
  }

  function buildTextbookLabel(grade, term, chosen) {
    var unitText;
    if (chosen.length === (term.units || []).length && chosen.length > 0) unitText = '全部单元';
    else if (chosen.length === 0) unitText = '未选单元';
    else unitText = chosen.map(function (unit) { return unit.name; }).join('、');
    return '人教版 ' + grade.name + term.name + ' · ' + unitText;
  }

  function ensureTextbookDraft() {
    var grades = textbookGrades();
    if (!grades.length) return;
    var grade = findGrade(textbookDraft.gradeId) || grades[0];
    var term = findTerm(grade, textbookDraft.termId) || (grade.terms && grade.terms[0]);
    if (!term) return;
    if (grade.id !== textbookDraft.gradeId || term.id !== textbookDraft.termId || textbookDraft.units.length === 0) {
      textbookDraft.gradeId = grade.id;
      textbookDraft.termId = term.id;
      textbookDraft.units = term.units && term.units.length ? [term.units[0].id] : [];
    }
  }

  function syncTextbookDraftFromState() {
    var source = state.bankSource;
    var grades = textbookGrades();
    if (!grades.length) return;
    if (source && source.type === 'textbook') {
      var grade = findGrade(source.gradeId);
      var term = findTerm(grade, source.termId);
      if (grade && term) {
        var validIds = (term.units || []).map(function (unit) { return unit.id; });
        var units = (Array.isArray(source.units) ? source.units : []).filter(function (id) {
          return validIds.indexOf(id) >= 0;
        });
        textbookDraft = {
          gradeId: grade.id,
          termId: term.id,
          units: units.length ? units : (validIds.length ? [validIds[0]] : [])
        };
        return;
      }
    }
    ensureTextbookDraft();
  }

  function renderTextbookPicker() {
    var modal = dom.importModal;
    var grades = textbookGrades();
    if (!grades.length) {
      modal.tbGrade.disabled = true;
      modal.tbTerm.disabled = true;
      modal.tbToggleAll.hidden = true;
      modal.tbGrade.replaceChildren();
      modal.tbTerm.replaceChildren();
      modal.tbUnits.replaceChildren();
      modal.tbSummary.textContent = textbookLoadFailed
        ? '教材词库加载失败，请检查网络后重新打开，或使用自定义导入。'
        : '教材词库加载中…';
      modal.tbSummary.className = 'textbook-summary is-empty';
      modal.tbPreview.replaceChildren();
      updateImportAction();
      return;
    }
    modal.tbGrade.disabled = false;
    modal.tbTerm.disabled = false;
    modal.tbToggleAll.hidden = false;

    modal.tbGrade.replaceChildren();
    grades.forEach(function (grade) {
      var option = document.createElement('option');
      option.value = grade.id;
      option.textContent = grade.name;
      modal.tbGrade.append(option);
    });
    modal.tbGrade.value = textbookDraft.gradeId;

    var grade = findGrade(textbookDraft.gradeId);
    var terms = grade && Array.isArray(grade.terms) ? grade.terms : [];
    modal.tbTerm.replaceChildren();
    terms.forEach(function (term) {
      var option = document.createElement('option');
      option.value = term.id;
      option.textContent = term.name;
      modal.tbTerm.append(option);
    });
    modal.tbTerm.value = textbookDraft.termId;

    var term = findTerm(grade, textbookDraft.termId);
    var units = term && Array.isArray(term.units) ? term.units : [];

    modal.tbUnits.replaceChildren();
    units.forEach(function (unit) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'unit-chip';
      chip.dataset.unit = unit.id;
      var active = textbookDraft.units.indexOf(unit.id) >= 0;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
      var name = document.createElement('span');
      name.textContent = unit.name;
      var count = document.createElement('small');
      count.textContent = (unit.words ? unit.words.length : 0) + ' 词';
      chip.append(name, count);
      modal.tbUnits.append(chip);
    });

    var allSelected = units.length > 0 && units.every(function (unit) {
      return textbookDraft.units.indexOf(unit.id) >= 0;
    });
    modal.tbToggleAll.textContent = allSelected ? '清空' : '全选';

    var data = collectTextbookSelection(textbookDraft);
    modal.tbSummary.replaceChildren();
    if (!data.entries.length) {
      modal.tbSummary.textContent = '请至少选择一个单元。';
      modal.tbSummary.className = 'textbook-summary is-empty';
    } else {
      modal.tbSummary.className = 'textbook-summary';
      modal.tbSummary.append('已选 ' + data.units.length + ' 个单元 · 共 ');
      var strong = document.createElement('strong');
      strong.textContent = String(data.entries.length);
      modal.tbSummary.append(strong, ' 个单词');
    }

    modal.tbPreview.replaceChildren();
    data.entries.slice(0, 5).forEach(function (entry) {
      var li = document.createElement('li');
      var word = document.createElement('b');
      word.textContent = entry.word;
      li.append(word);
      if (entry.phonetic) {
        var phonetic = document.createElement('em');
        phonetic.textContent = entry.phonetic;
        li.append(phonetic);
      }
      if (entry.pos) {
        var pos = document.createElement('i');
        pos.textContent = entry.pos;
        li.append(pos);
      }
      var meaning = document.createElement('span');
      meaning.textContent = entry.meaning;
      li.append(meaning);
      modal.tbPreview.append(li);
    });
    updateImportAction();
  }

  function setBankTab(tab) {
    bankTab = tab === 'custom' ? 'custom' : 'textbook';
    var modal = dom.importModal;
    var isTextbook = bankTab === 'textbook';
    modal.tabTextbook.classList.toggle('is-active', isTextbook);
    modal.tabCustom.classList.toggle('is-active', !isTextbook);
    modal.tabTextbook.setAttribute('aria-selected', String(isTextbook));
    modal.tabCustom.setAttribute('aria-selected', String(!isTextbook));
    modal.tabTextbook.tabIndex = isTextbook ? 0 : -1;
    modal.tabCustom.tabIndex = isTextbook ? -1 : 0;
    modal.panelTextbook.hidden = !isTextbook;
    modal.panelCustom.hidden = isTextbook;
    if (isTextbook) {
      if (textbookData()) syncTextbookDraftFromState();
      renderTextbookPicker();
      requestTextbookData();
    }
    updateImportAction();
  }

  function handleConfirmTextbook() {
    if (!textbookGrades().length) {
      showToast(textbookLoadFailed ? '教材词库加载失败，请检查网络后重试。' : '教材词库正在加载，请稍候再试。');
      return;
    }
    var data = collectTextbookSelection(textbookDraft);
    if (!isUsableBank(data.entries)) {
      showToast('请至少选择一个包含单词的单元。');
      return;
    }
    var label = buildTextbookLabel(data.grade, data.term, data.units);
    var source = {
      type: 'textbook',
      gradeId: data.grade.id,
      termId: data.term.id,
      units: data.units.map(function (unit) { return unit.id; })
    };
    var count = data.entries.length;
    applyBank(data.entries, label, '已应用「' + data.grade.name + data.term.name + '」词库（' + count + ' 个单词），开始对战吧！', source);
  }

  /* ------------------------------------------------------------------ */
  /* 弹窗与焦点                                                          */
  /* ------------------------------------------------------------------ */

  function focusElement(element) {
    if (!element || typeof element.focus !== 'function') return;
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      element.focus();
    }
  }

  function openModal(name, focusTarget) {
    if (activeModal) return;
    previousFocus = document.activeElement;
    activeModal = name;
    dom.importModal.layer.hidden = name !== 'import';
    dom.rulesModal.layer.hidden = name !== 'rules';
    dom.heroModal.layer.hidden = name !== 'hero';
    dom.onlineModal.layer.hidden = name !== 'online';
    window.setTimeout(function () {
      if (activeModal === name) focusElement(focusTarget);
    }, 35);
  }

  function closeModal() {
    if (!activeModal) return;
    var current = activeModal;
    var layer = current === 'import'
      ? dom.importModal.layer
      : current === 'rules'
        ? dom.rulesModal.layer
        : current === 'online'
          ? dom.onlineModal.layer
          : dom.heroModal.layer;
    layer.hidden = true;
    if (current === 'hero') {
      stopHeroSelectAudio();
      if (online.heroModalReturn && isOnline()) {
        online.heroModalReturn = false;
        activeModal = null;
        previousFocus = null;
        updateOnlineModalUI();
        openModal('online', dom.onlineModal.doneBtn);
        return;
      }
      online.heroModalReturn = false;
    }
    activeModal = null;
    var target = previousFocus;
    previousFocus = null;
    if (target && target !== document.body && isElementVisible(target)) {
      focusElement(target);
    } else if (state.phase === 'idle') {
      focusElement(dom.startBtn);
    } else if (resultVisible) {
      focusElement(dom.playAgainBtn);
    }
  }

  function getFocusable(container) {
    return Array.prototype.slice.call(container.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(function (element) {
      return element.getClientRects().length > 0;
    });
  }

  function trapFocus(event, container) {
    if (event.key !== 'Tab') return;
    var focusable = getFocusable(container);
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var active = document.activeElement;
    if (!container.contains(active)) {
      event.preventDefault();
      focusElement(event.shiftKey ? last : first);
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      focusElement(last);
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      focusElement(first);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 键盘事件                                                            */
  /* ------------------------------------------------------------------ */

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      if (activeModal) {
        event.preventDefault();
        if (activeModal === 'online') handleOnlineModalClose();
        else closeModal();
      }
      return;
    }

    if (activeModal) {
      trapFocus(
        event,
        activeModal === 'import'
          ? dom.importModal.layer
          : activeModal === 'rules'
            ? dom.rulesModal.layer
            : activeModal === 'online'
              ? dom.onlineModal.layer
              : dom.heroModal.layer
      );
      return;
    }

    if (event.key === 'Tab' && resultVisible) {
      trapFocus(event, dom.resultCard);
      return;
    }

    if (event.repeat) return;

    if (state.phase === 'question') {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      var question = state.round && state.round.question;
      if (!question) return;
      if (isOnline()) {
        var localOption = ONLINE_KEYS_OPTION[event.code];
        if (localOption === undefined || localOption >= question.options.length) return;
        event.preventDefault();
        handleOptionInput(localSeat(), localOption);
        return;
      }
      var action = keyActions[event.code];
      if (!action) return;
      if (action.option >= question.options.length) return;
      event.preventDefault();
      answer(action.player, action.option);
      return;
    }

    if ((state.phase === 'idle' && !resultVisible) || (state.phase === 'result' && resultVisible)) {
      if (event.key !== 'Enter') return;
      var target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('button, a, input, textarea, select, [role="button"]')) {
        return;
      }
      event.preventDefault();
      startGame();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 联机对战（WebRTC P2P）                                              */
  /* ------------------------------------------------------------------ */

  function netAvailable() {
    return !!(window.WordDuelNet && window.WordDuelNet.available());
  }

  function onlineRttGrace() {
    return clamp(Math.round(online.rtt || 0), 60, 400) + 40;
  }

  function sendOnline(msg) {
    if (!msg || !online.session) return false;
    return online.session.send(msg);
  }

  function setOnlineStatus(text, tone) {
    if (!dom.onlineModal.status) return;
    dom.onlineModal.status.textContent = text || '';
    dom.onlineModal.status.className = 'online-status' + (tone ? ' is-' + tone : '');
  }

  function readPeerOptions() {
    var raw = dom.onlineModal.serverInput ? dom.onlineModal.serverInput.value : '';
    var text = String(raw || '').trim();
    try {
      window.localStorage.setItem(STORE_PEER_KEY, text);
    } catch (error) { /* ignore */ }
    if (!text) return null;
    if (!window.WordDuelNet || typeof window.WordDuelNet.parseServer !== 'function') return null;
    return window.WordDuelNet.parseServer(text);
  }

  function updateOnlineBadge() {
    if (dom.onlineBtn) {
      dom.onlineBtn.classList.toggle('is-online', isOnline());
      dom.onlineBtn.title = isOnline()
        ? '联机中 · 房间 ' + online.code + '（点击查看房间）'
        : '联机对战（WebRTC P2P）';
      dom.onlineBtn.setAttribute('aria-label', isOnline() ? '联机房间 ' + online.code : '联机对战');
    }
    if (dom.onlineBtnLabel) dom.onlineBtnLabel.textContent = isOnline() ? online.code : '联机';
  }

  function setOnlineTab(tab) {
    onlineTab = tab === 'join' ? 'join' : 'create';
    if (!dom.onlineModal.tabs) return;
    Array.prototype.forEach.call(dom.onlineModal.tabs.querySelectorAll('.online-tab'), function (btn) {
      var active = btn.dataset.tab === onlineTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function updateOnlineLobbyUI() {
    var modal = dom.onlineModal;
    if (!modal || !modal.lobby) return;
    var seat = localSeat();
    var selfHero = state.heroes[seat];
    var peerHero = state.heroes[1 - seat];
    var peerKnown = online.connected && (isOnlineHost() ? online.peerHeroKnown : online.hostHeroKnown);
    if (modal.selfTag) modal.selfTag.textContent = '你 · ' + (isOnlineHost() ? '房主' : '加入者');
    if (modal.selfName) modal.selfName.textContent = selfHero ? selfHero.name : '—';
    if (modal.selfAvatar) {
      var selfUrl = selfHero ? heroArt(selfHero, 'avatar') : '';
      modal.selfAvatar.hidden = !selfUrl;
      if (selfUrl) modal.selfAvatar.src = selfUrl;
    }
    if (modal.peerName) {
      modal.peerName.textContent = peerKnown && peerHero ? peerHero.name : (online.connected ? '已连接' : '等待加入…');
    }
    if (modal.peerAvatar) {
      var peerUrl = peerKnown && peerHero ? heroArt(peerHero, 'avatar') : '';
      modal.peerAvatar.hidden = !peerUrl;
      if (peerUrl) modal.peerAvatar.src = peerUrl;
    }
    if (modal.meta) {
      if (isOnlineHost()) {
        modal.meta.textContent = '词库：' + state.bankLabel + ' · ' + state.bank.length + ' 个单词 · 模式：' + modeLabel(state.mode);
      } else {
        var label = online.remoteBankLabel || '由房主选择';
        var countText = online.remoteBankCount ? ' · ' + online.remoteBankCount + ' 个单词' : '';
        modal.meta.textContent = '词库：' + label + countText + ' · 模式：' + (online.remoteMode ? modeLabel(online.remoteMode) : '由房主选择');
      }
    }
    if (modal.conn) {
      if (online.connected) {
        modal.conn.textContent = '已直连（WebRTC P2P）' + (online.rtt ? ' · 延迟 ' + online.rtt + ' ms' : ' · 延迟测量中…');
      } else if (isOnline()) {
        modal.conn.textContent = '正在连接对手…';
      } else {
        modal.conn.textContent = '尚未连接';
      }
    }
    if (modal.startBtn) modal.startBtn.hidden = !(isOnlineHost() && online.connected);
    if (modal.wait) modal.wait.hidden = !(isOnlineGuest() && online.connected);
    if (modal.pickHeroBtn) modal.pickHeroBtn.hidden = !online.connected;
  }

  function updateOnlineModalUI() {
    var modal = dom.onlineModal;
    if (!modal || !modal.layer) return;
    var active = isOnline();
    var lobbyVisible = active && online.connected;
    if (modal.tabs) modal.tabs.hidden = active;
    if (modal.panelCreate) {
      modal.panelCreate.hidden = active ? !(online.role === 'host' && !online.connected) : onlineTab !== 'create';
    }
    if (modal.panelJoin) {
      modal.panelJoin.hidden = active ? !(online.role === 'guest' && !online.connected) : onlineTab !== 'join';
    }
    if (modal.codeBox) modal.codeBox.hidden = !(active && online.role === 'host' && !online.connected && online.code);
    if (modal.code) modal.code.textContent = online.code || '----';
    if (modal.lobby) modal.lobby.hidden = !lobbyVisible;
    if (modal.leaveBtn) modal.leaveBtn.hidden = !active;
    if (modal.createBtn) modal.createBtn.disabled = active || !netAvailable();
    if (modal.joinBtn) modal.joinBtn.disabled = active;
    if (lobbyVisible) updateOnlineLobbyUI();
  }

  function applyOnlineFighterLabels() {
    var onlineNow = isOnline();
    var seat = localSeat();
    playerEls.forEach(function (els, index) {
      if (els.tag) {
        els.tag.textContent = onlineNow ? (index === seat ? '你 · ' + (isOnlineHost() ? '房主' : '加入者') : '对手') : '玩家 ' + (index + 1);
      }
      if (els.keys) {
        els.keys.replaceChildren();
        var label = document.createElement('span');
        label.className = 'fighter__keys-label';
        if (onlineNow && index !== seat) {
          label.textContent = '对手';
          els.keys.append(label);
          return;
        }
        label.textContent = '按键';
        els.keys.append(label);
        var labels = onlineNow ? ONLINE_KEY_LABELS : PLAYERS[index].keyLabels;
        labels.forEach(function (text) {
          var kbd = document.createElement('kbd');
          kbd.textContent = text;
          els.keys.append(kbd);
        });
      }
    });
  }

  function refreshOnlineChrome() {
    updateOnlineBadge();
    applyOnlineFighterLabels();
    if (isOnline()) {
      dom.options.classList.add('is-online');
      dom.options.dataset.localSeat = String(localSeat());
    } else {
      dom.options.classList.remove('is-online');
      dom.options.removeAttribute('data-local-seat');
    }
    updateTopbarAvailability();
  }

  function stopOnlinePing() {
    if (online.pingTimer) {
      window.clearInterval(online.pingTimer);
      online.pingTimer = null;
    }
    if (online.pongTimer) {
      window.clearTimeout(online.pongTimer);
      online.pongTimer = null;
    }
  }

  function startOnlinePing() {
    stopOnlinePing();
    function beat() {
      if (!online.active || !online.connected || !online.session) return;
      online.pingSentAt = Date.now();
      sendOnline({ t: 'ping', ts: online.pingSentAt });
      online.pongTimer = window.setTimeout(function () {
        if (online.connected) {
          online.rtt = 0;
          updateOnlineLobbyUI();
        }
      }, 3000);
    }
    beat();
    online.pingTimer = window.setInterval(beat, 2500);
  }

  function resetOnlineFields() {
    stopOnlinePing();
    online.session = null;
    online.active = false;
    online.connected = false;
    online.role = null;
    online.code = '';
    online.rtt = 0;
    online.pingSentAt = 0;
    online.peerHeroKnown = false;
    online.hostHeroKnown = false;
    online.remoteBankLabel = '';
    online.remoteBankCount = 0;
    online.remoteMode = '';
  }

  function leaveOnlineRoom(silent) {
    var wasActive = online.active;
    online.seq += 1;
    if (online.session) {
      try {
        online.session.destroy();
      } catch (error) { /* ignore */ }
    }
    resetOnlineFields();
    online.heroModalReturn = false;
    if (state.phase !== 'idle') {
      resetToIdle();
    } else {
      updateBankDisplays();
      refreshOnlineChrome();
    }
    updateOnlineModalUI();
    if (wasActive && !silent) showToast('已断开联机房间。');
  }

  function onlineErrorMessage(kind, detail) {
    if (kind === 'id-taken') return '房间码冲突，请再次点击「创建房间」。';
    if (kind === 'peer-unavailable') return '房间不存在或房主已离开，请检查房间码。';
    if (kind === 'timeout') return '连接超时，请检查网络或更换信令服务器后重试。';
    if (kind === 'server') return '信令服务器连接失败，请检查网络，或在「高级」中填写自建 PeerServer 地址。';
    if (kind === 'webrtc') return '当前浏览器不支持 WebRTC，无法联机。';
    if (kind === 'busy') return '房间已有对手，请稍后再试。';
    if (kind === 'connect-closed') return '连接被关闭，请重试。';
    if (kind === 'unavailable' || kind === 'config' || kind === 'invalid-code') return '联机组件加载异常，请刷新页面后重试。';
    return '联机连接失败（' + (detail || kind || 'error') + '）。';
  }

  function failOnlineAttempt(tab, message) {
    online.seq += 1;
    if (online.session) {
      try {
        online.session.destroy();
      } catch (error) { /* ignore */ }
    }
    resetOnlineFields();
    setOnlineTab(tab);
    refreshOnlineChrome();
    updateOnlineModalUI();
    setOnlineStatus(message, 'error');
  }

  function handleOnlineError(kind, detail) {
    if (!online.active) return;
    if (online.connected) {
      handlePeerDisconnected();
      return;
    }
    var tab = online.role === 'host' ? 'create' : 'join';
    failOnlineAttempt(tab, onlineErrorMessage(kind, detail));
  }

  function handleOnlineModalClose() {
    if (activeModal !== 'online') return;
    if (isOnline() && !online.connected) {
      leaveOnlineRoom(true);
    }
    closeModal();
  }

  function openOnlineModal(tab) {
    if (activeModal) return;
    if (isGameActive()) {
      showToast('对局进行中，完成本局后可查看房间。');
      return;
    }
    if (!dom.onlineModal.layer) return;
    if (!isOnline()) {
      setOnlineTab(tab || 'create');
      if (!netAvailable()) setOnlineStatus('PeerJS 未加载，联机功能不可用。', 'error');
      else if (dom.onlineModal.status && dom.onlineModal.status.classList.contains('is-error')) setOnlineStatus('', '');
    }
    updateOnlineModalUI();
    openModal('online', isOnline() && online.connected ? dom.onlineModal.doneBtn : dom.onlineModal.closeX);
  }

  function openHeroFromOnline() {
    if (!isOnline() || !online.connected) return;
    online.heroModalReturn = true;
    closeModal();
    openHeroModal(localSeat());
  }

  function createOnlineRoom() {
    if (isGameActive() || activeModal !== 'online') return;
    if (!netAvailable()) {
      setOnlineStatus('PeerJS 未加载，联机功能不可用。', 'error');
      return;
    }
    var options;
    try {
      options = readPeerOptions();
    } catch (error) {
      setOnlineStatus('信令服务器地址格式不正确，请检查「高级」设置。', 'error');
      return;
    }
    if (isOnline()) leaveOnlineRoom(true);
    var code = window.WordDuelNet.generateCode();
    var seq = ++online.seq;
    resetOnlineFields();
    online.active = true;
    online.role = 'host';
    online.code = code;
    var session = window.WordDuelNet.connectHost(hostNetHandlers(seq, code, options));
    if (!session) {
      failOnlineAttempt('create', onlineErrorMessage('unavailable'));
      return;
    }
    online.session = session;
    updateOnlineBadge();
    updateOnlineModalUI();
    setOnlineStatus('正在创建房间，连接信令服务器…', '');
  }

  function hostNetHandlers(seq, code, options) {
    return {
      code: code,
      peerOptions: options,
      onReady: function () {
        if (seq !== online.seq) return;
        setOnlineStatus('房间已创建，把房间码 ' + code + ' 告诉好友，等待对方加入…', 'ok');
        updateOnlineBadge();
        updateOnlineModalUI();
      },
      onOpen: function () {
        if (seq !== online.seq) return;
        online.connected = true;
        online.rtt = 0;
        online.peerHeroKnown = false;
        sendOnline({
          t: 'hello',
          role: 'host',
          hostHeroId: state.heroes[0].id,
          bankLabel: state.bankLabel,
          bankCount: state.bank.length,
          mode: state.mode
        });
        startOnlinePing();
        updateOnlineBadge();
        updateOnlineModalUI();
        setOnlineStatus('已连接对手，准备就绪，等待你开始对战。', 'ok');
      },
      onData: function (msg) {
        if (seq === online.seq) handleOnlineMessage(msg);
      },
      onClose: function () {
        if (seq === online.seq) handlePeerDisconnected();
      },
      onError: function (kind, detail) {
        if (seq === online.seq) handleOnlineError(kind, detail);
      }
    };
  }

  function joinOnlineRoom() {
    if (isGameActive() || activeModal !== 'online') return;
    if (!netAvailable()) {
      setOnlineStatus('PeerJS 未加载，联机功能不可用。', 'error');
      return;
    }
    var raw = dom.onlineModal.codeInput ? dom.onlineModal.codeInput.value : '';
    var code = window.WordDuelNet.normalizeCode(raw);
    if (!code) {
      setOnlineStatus('请输入 4 位房间码（字母与数字，不含 0、1、I、L、O）。', 'error');
      focusElement(dom.onlineModal.codeInput);
      return;
    }
    dom.onlineModal.codeInput.value = code;
    var options;
    try {
      options = readPeerOptions();
    } catch (error) {
      setOnlineStatus('信令服务器地址格式不正确，请检查「高级」设置。', 'error');
      return;
    }
    if (isOnline()) leaveOnlineRoom(true);
    var seq = ++online.seq;
    resetOnlineFields();
    online.active = true;
    online.role = 'guest';
    online.code = code;
    var session = window.WordDuelNet.connectGuest(guestNetHandlers(seq, code, options));
    if (!session) {
      failOnlineAttempt('join', onlineErrorMessage('unavailable'));
      return;
    }
    online.session = session;
    updateOnlineBadge();
    updateOnlineModalUI();
    setOnlineStatus('正在连接房主（房间 ' + code + '）…', '');
  }

  function guestNetHandlers(seq, code, options) {
    return {
      code: code,
      peerOptions: options,
      onReady: function () {
        if (seq !== online.seq) return;
        updateOnlineModalUI();
      },
      onOpen: function () {
        if (seq !== online.seq) return;
        online.connected = true;
        online.rtt = 0;
        online.hostHeroKnown = false;
        sendOnline({ t: 'hello', role: 'guest', guestHeroId: state.heroes[1].id });
        startOnlinePing();
        updateOnlineBadge();
        updateOnlineModalUI();
        setOnlineStatus('已连接房主，等待房主开始对战…', 'ok');
      },
      onData: function (msg) {
        if (seq === online.seq) handleOnlineMessage(msg);
      },
      onClose: function () {
        if (seq === online.seq) handlePeerDisconnected();
      },
      onError: function (kind, detail) {
        if (seq === online.seq) handleOnlineError(kind, detail);
      }
    };
  }

  function handlePeerDisconnected() {
    if (!online.active) return;
    var wasConnected = online.connected;
    online.connected = false;
    online.rtt = 0;
    online.peerHeroKnown = false;
    online.hostHeroKnown = false;
    stopOnlinePing();
    var inGame = isGameActive() || state.phase === 'result';
    if (isOnlineHost()) {
      if (isGameActive()) resetToIdle();
      updateOnlineBadge();
      updateOnlineModalUI();
      setOnlineStatus('对手已离开，房间仍在线，等待新的对手输入房间码加入。', 'warn');
      showToast(inGame ? '对手连接断开，本局结束；房间仍在线，等待新对手加入。' : '对手已断开连接；房间仍在线，等待新对手加入。');
      return;
    }
    if (inGame) resetToIdle();
    leaveOnlineRoom(true);
    setOnlineTab('join');
    updateOnlineModalUI();
    setOnlineStatus(wasConnected ? '与房主的连接已断开，请重新加入房间。' : '连接失败，请重试。', 'error');
    showToast('与房主的连接已断开。');
  }

  function handleOnlineMessage(msg) {
    if (!msg || typeof msg !== 'object' || !online.active) return;
    var type = msg.t;
    if (type === 'ping') {
      sendOnline({ t: 'pong', ts: msg.ts });
      return;
    }
    if (type === 'pong') {
      if (msg.ts === online.pingSentAt) {
        online.rtt = Math.max(0, Date.now() - online.pingSentAt);
        if (online.pongTimer) {
          window.clearTimeout(online.pongTimer);
          online.pongTimer = null;
        }
        updateOnlineLobbyUI();
        updateOnlineBadge();
      }
      return;
    }
    if (type === 'busy') {
      if (!online.connected) {
        var tab = online.role === 'host' ? 'create' : 'join';
        failOnlineAttempt(tab, onlineErrorMessage('busy'));
      }
      return;
    }
    if (!online.connected) return;
    if (isOnlineHost()) {
      if (type === 'hello') hostOnHello(msg);
      else if (type === 'hero') hostOnHero(msg);
      else if (type === 'answer') handleGuestAnswer(msg);
      else if (type === 'rematch') hostOnRematch();
      return;
    }
    if (type === 'hello') guestOnHello(msg);
    else if (type === 'hero') guestOnHero(msg);
    else if (type === 'lobby') guestOnLobby(msg);
    else if (type === 'start') handleOnlineStart(msg);
    else if (type === 'intro') handleOnlineIntro(msg);
    else if (type === 'question') handleOnlineQuestion(msg);
    else if (type === 'wrong') handleOnlineWrong(msg);
    else if (type === 'resolve') handleOnlineResolve(msg);
    else if (type === 'finish') handleOnlineFinish(msg);
  }

  function firstOtherHero(hero) {
    for (var i = 0; i < HEROES.length; i += 1) {
      if (!hero || HEROES[i].id !== hero.id) return HEROES[i];
    }
    return HEROES[0];
  }

  function applyOnlineHeroSeat(seat, hero) {
    if (!hero) return;
    var other = state.heroes[1 - seat];
    if (other && other.id === hero.id) return;
    state.heroes[seat] = hero;
    if (seat === 1) online.peerHeroKnown = true;
    if (seat === 0) online.hostHeroKnown = true;
    preloadHeroAssets(hero);
    preloadHeroAudio(hero);
    applyHeroToFighter(seat, hero);
    syncBattleStage();
    updateOnlineLobbyUI();
  }

  function hostOnHello(msg) {
    var guestHero = HERO_BY_ID[msg.guestHeroId];
    var hostHero = state.heroes[0];
    if (!guestHero || (hostHero && guestHero.id === hostHero.id)) {
      guestHero = firstOtherHero(hostHero);
      sendOnline({ t: 'hero', seat: 1, heroId: guestHero.id });
    }
    state.heroes[1] = guestHero;
    online.peerHeroKnown = true;
    preloadHeroAssets(guestHero);
    preloadHeroAudio(guestHero);
    applyHeroToFighter(1, guestHero);
    syncBattleStage();
    updateOnlineLobbyUI();
  }

  function guestOnHello(msg) {
    var hostHero = HERO_BY_ID[msg.hostHeroId];
    online.hostHeroKnown = !!hostHero;
    online.remoteBankLabel = String(msg.bankLabel || '');
    online.remoteBankCount = Math.max(0, Number(msg.bankCount) || 0);
    online.remoteMode = msg.mode === 'spell' ? 'spell' : 'meaning';
    if (hostHero) {
      state.heroes[0] = hostHero;
      preloadHeroAssets(hostHero);
      preloadHeroAudio(hostHero);
      applyHeroToFighter(0, hostHero);
      syncBattleStage();
    }
    updateBankDisplays();
    updateOnlineLobbyUI();
  }

  function hostOnHero(msg) {
    var seat = msg.seat === 0 ? 0 : 1;
    applyOnlineHeroSeat(seat, HERO_BY_ID[msg.heroId]);
  }

  function guestOnHero(msg) {
    var seat = msg.seat === 0 ? 0 : 1;
    applyOnlineHeroSeat(seat, HERO_BY_ID[msg.heroId]);
  }

  function guestOnLobby(msg) {
    online.remoteBankLabel = String(msg.bankLabel || '');
    online.remoteBankCount = Math.max(0, Number(msg.bankCount) || 0);
    online.remoteMode = msg.mode === 'spell' ? 'spell' : 'meaning';
    updateBankDisplays();
    updateOnlineLobbyUI();
  }

  function handleOnlineStart(msg) {
    if (!isOnlineGuest()) return;
    if (activeModal) {
      online.heroModalReturn = false;
      closeModal();
    }
    clearAllTimers();
    if (msg.mode === 'spell' || msg.mode === 'meaning') {
      state.mode = msg.mode;
      updateModeUI();
    }
    online.remoteBankLabel = String(msg.bankLabel || '联机词库');
    online.remoteBankCount = Math.max(0, Number(msg.bankCount) || 0);
    online.remoteMode = state.mode;
    var hostHero = HERO_BY_ID[msg.hostHeroId];
    var guestHero = HERO_BY_ID[msg.guestHeroId];
    if (hostHero && guestHero && hostHero.id !== guestHero.id) {
      state.heroes = [hostHero, guestHero];
      preloadHeroAssets(hostHero);
      preloadHeroAssets(guestHero);
      preloadHeroAudio(hostHero);
      preloadHeroAudio(guestHero);
      applyHeroesToUI();
    }
    state.questions = [];
    state.history = [];
    state.roundIndex = 0;
    state.round = null;
    state.players = [createPlayerState(), createPlayerState()];
    state.firstBloodPlayed = false;
    hideResult();
    clearFighterDecor();
    roundSeq += 1;
    playerEls.forEach(function (els, index) {
      els.fighter.classList.add('is-resetting');
      els.fighter.classList.remove('is-low');
      if (els.hpPanel) {
        els.hpPanel.classList.add('is-resetting');
        els.hpPanel.classList.remove('is-low');
      }
      setStatus(index, '准备抢答');
      refreshPlayerUI(index);
    });
    window.requestAnimationFrame(function () {
      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-resetting');
        if (els.hpPanel) els.hpPanel.classList.remove('is-resetting');
      });
    });
    dom.options.replaceChildren();
    dom.options.classList.remove('is-resolved', 'is-spell', 'is-split');
    dom.options.classList.add('is-online');
    dom.playFoot.className = 'play-foot';
    dom.playFoot.replaceChildren();
    dom.timer.classList.remove('is-urgent');
    updateBankDisplays();
    updateTopbarAvailability();
    refreshOnlineChrome();
    playGlobalSound('start', 'start');
    state.phase = 'intro';
    showScreen('intro');
    dom.introKicker.textContent = 'ROUND 1 / ' + ROUNDS;
    dom.introTitle.textContent = '第 1 题';
    if (dom.battleRound) dom.battleRound.textContent = '第 1 / ' + ROUNDS + ' 题';
    spinBattleReset();
  }

  function handleOnlineIntro(msg) {
    if (!isOnlineGuest()) return;
    var index = Number(msg.index);
    if (!(index >= 0 && index < ROUNDS)) return;
    if (state.phase === 'question') return;
    if (state.phase === 'intro' && state.roundIndex === index) return;
    beginRound(index, true);
  }

  function sanitizeRemoteQuestion(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var word = String(raw.word || '');
    var meaning = String(raw.meaning || '');
    var options = Array.isArray(raw.options) ? raw.options.map(function (item) { return String(item || ''); }) : [];
    if (!word || !meaning || options.length < 2) return null;
    var mode = raw.mode === 'spell' ? 'spell' : 'meaning';
    var question = {
      mode: mode,
      word: word,
      meaning: meaning,
      phonetic: String(raw.phonetic || ''),
      pos: String(raw.pos || ''),
      options: options,
      answerIndex: 0
    };
    if (mode === 'spell' && raw.blank && typeof raw.blank === 'object') {
      question.blank = {
        start: Math.max(0, Math.floor(Number(raw.blank.start) || 0)),
        length: Math.max(1, Math.floor(Number(raw.blank.length) || 1))
      };
    }
    return question;
  }

  function handleOnlineQuestion(msg) {
    if (!isOnlineGuest()) return;
    var index = Number(msg.index);
    var question = sanitizeRemoteQuestion(msg.question);
    if (!(index >= 0 && index < ROUNDS) || !question) return;
    clearAllTimers();
    state.phase = 'question';
    state.roundIndex = index;
    var timeLimit = Math.max(500, Number(msg.timeLimit) || roundTimeMs(question.mode));
    var round = {
      id: msg.id,
      question: question,
      locked: false,
      wrong: [false, false],
      picked: [null, null],
      startedAt: 0,
      lastUiAt: 0,
      timeLimit: timeLimit,
      rafId: null,
      timeoutId: null,
      remote: true,
      localSubmitted: false
    };
    state.round = round;
    showScreen('play');
    dom.roundCurrent.textContent = String(index + 1);
    renderPips(index);
    renderWordDisplay(question, false);
    renderWordMeta(question);
    renderWordMeaning(question);
    renderOptions(question);
    dom.timer.classList.remove('is-urgent');
    setTimerUI(timeLimit, timeLimit);
    setFoot(null, '', '答对即可攻击对手 −' + DAMAGE_PER_HIT + ' HP');
    playerEls.forEach(function (els, playerIndex) {
      els.fighter.classList.remove('is-out', 'is-attacking', 'is-hit');
      els.fighter.classList.add('is-live');
      setStatus(playerIndex, '抢答中');
    });
    updateTopbarAvailability();
    refreshOnlineChrome();
    startQuestionClock(round);
  }

  function handleGuestAnswer(msg) {
    if (!isOnlineHost()) return;
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    if (msg.round !== round.id) return;
    var question = round.question;
    var option = Number(msg.option);
    if (!question || !(option >= 0 && option < question.options.length)) return;
    if (round.wrong[1]) return;
    var reported = Number(msg.elapsed);
    if (!isFinite(reported) || reported > round.timeLimit + 80) return;
    answer(1, option, clamp(reported, 0, round.timeLimit));
  }

  function handleOnlineWrong(msg) {
    if (!isOnlineGuest()) return;
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    if (msg.round !== round.id) return;
    var player = msg.player === 1 ? 1 : 0;
    var option = Number(msg.option);
    var question = round.question;
    if (!(option >= 0 && option < question.options.length)) return;
    if (round.wrong[player]) return;
    round.wrong[player] = true;
    round.picked[player] = option;
    var ps = state.players[player];
    ps.wrong += 1;
    ps.streak = 0;
    ps.combo = 0;
    markWrongChoice(player, option, question);
    playSound('wrong');
    if (player === localSeat()) {
      round.localSubmitted = true;
      setStatus(player, '答错了 · 本题锁定');
      playerEls[player].fighter.classList.remove('is-live');
      playerEls[player].fighter.classList.add('is-out');
      setFoot('none', '你答错了！', '等待对手作答或本题结束');
    } else {
      setStatus(player, '对手答错了 · 本题锁定');
      playerEls[player].fighter.classList.remove('is-live');
      playerEls[player].fighter.classList.add('is-out');
      setFoot('none', '对手答错了！', '你可以继续抢答');
    }
  }

  function handleOnlineResolve(msg) {
    if (!isOnlineGuest()) return;
    var round = state.round;
    if (!round || msg.round !== round.id) return;
    if (round.locked) return;
    if (state.phase !== 'question') return;
    round.locked = true;
    stopRoundClock(round);
    state.phase = 'reveal';
    if (Array.isArray(msg.players)) state.players = mergePlayerSnapshot(msg.players);
    var question = round.question;
    var type = msg.type === 'correct' ? 'correct' : msg.type === 'both-wrong' ? 'both-wrong' : 'timeout';
    var outcome = {
      winner: (msg.winner === 0 || msg.winner === 1) ? msg.winner : null,
      reason: type === 'correct' ? 'hit' : type === 'both-wrong' ? 'both-wrong' : 'timeout',
      elapsed: clamp(Number(msg.elapsed) || 0, 0, round.timeLimit),
      skill: !!msg.skill,
      skillTier: Math.max(0, Math.min(3, Number(msg.skillTier) || 0))
    };
    if (outcome.winner === null) {
      outcome.skill = false;
      outcome.skillTier = 0;
    }
    state.history[state.roundIndex] = {
      word: question.word,
      meaning: question.meaning,
      winner: outcome.winner,
      reason: outcome.reason,
      elapsed: outcome.elapsed,
      skill: outcome.skill,
      skillTier: outcome.skillTier
    };
    presentRoundOutcome(round, outcome, Number(msg.correctIndex), type);
    renderPips(state.roundIndex);
  }

  function handleOnlineFinish(msg) {
    if (!isOnlineGuest() || state.phase === 'result') return;
    if (Array.isArray(msg.players)) state.players = mergePlayerSnapshot(msg.players);
    finishGame();
  }

  function requestRematch() {
    if (!isOnlineGuest() || !online.connected) return;
    if (state.phase !== 'result') return;
    sendOnline({ t: 'rematch' });
    showToast('已向房主发出「再来一局」请求。');
  }

  function hostOnRematch() {
    if (!isOnlineHost() || !online.connected) return;
    if (isGameActive() || activeModal) return;
    if (state.phase !== 'result' && state.phase !== 'idle') return;
    startGame();
  }

  function lockOptionSidesForPending(optionIndex) {
    var seat = localSeat();
    dom.options.querySelectorAll('.option').forEach(function (row) {
      row.disabled = true;
    });
    dom.options.querySelectorAll('.option[data-player="' + seat + '"]').forEach(function (row) {
      var index = Number(row.dataset.option);
      if (index === optionIndex) row.classList.add('is-pending');
      else row.classList.add('is-dim');
    });
  }

  function submitRemoteAnswer(optionIndex) {
    if (!isOnlineGuest()) return;
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    if (!round.remote || round.localSubmitted) return;
    var question = round.question;
    if (!question || optionIndex < 0 || optionIndex >= question.options.length) return;
    var elapsed = performance.now() - round.startedAt;
    if (elapsed >= round.timeLimit) {
      setTimerUI(0, round.timeLimit);
      return;
    }
    round.localSubmitted = true;
    lockOptionSidesForPending(optionIndex);
    setFoot('none', '已作答', '等待房主判定…');
    sendOnline({ t: 'answer', round: round.id, option: optionIndex, elapsed: elapsed });
  }

  function handleOptionInput(seat, optionIndex) {
    if (isOnline()) {
      if (seat !== localSeat()) return;
      if (isOnlineGuest()) {
        submitRemoteAnswer(optionIndex);
        return;
      }
      answer(localSeat(), optionIndex);
      return;
    }
    answer(seat, optionIndex);
  }

  /*__ONLINE2__*/


  /* ------------------------------------------------------------------ */
  /* 事件绑定                                                            */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    dom.startBtn.addEventListener('click', startGame);
    dom.playAgainBtn.addEventListener('click', startGame);

    dom.resultImportBtn.addEventListener('click', function () {
      resetToIdle();
      openImportModal();
    });

    dom.importBtn.addEventListener('click', function () {
      if (isGameActive()) {
        showToast('对局进行中，完成本局后再更换词库。');
        return;
      }
      if (resultVisible) return;
      openImportModal();
    });

    dom.rulesBtn.addEventListener('click', function () {
      if (isGameActive()) {
        showToast('对局进行中，完成本局后再查看玩法。');
        return;
      }
      if (resultVisible) return;
      openRulesModal();
    });

    if (dom.modePicker) {
      dom.modePicker.addEventListener('click', function (event) {
        var button = event.target.closest('.mode-card');
        if (!button) return;
        setMode(button.dataset.mode);
      });
    }

    dom.soundBtn.addEventListener('click', function () {
      state.soundOn = !state.soundOn;
      updateSoundButton();
      saveSoundPreference();
      if (state.soundOn) playSound('start');
      else stopHeroSelectAudio();
    });

    // 选项整行（字母键帽 + 答案文本）是同一个按钮，点击任意位置都能选中
    dom.options.addEventListener('click', function (event) {
      var row = event.target.closest('.option');
      if (!row || !dom.options.contains(row) || row.disabled) return;
      handleOptionInput(Number(row.dataset.player), Number(row.dataset.option));
    });

    // 导入弹窗
    dom.importModal.closeBtn.addEventListener('click', closeModal);
    dom.importModal.cancelBtn.addEventListener('click', closeModal);
    dom.importModal.confirmBtn.addEventListener('click', handleConfirmImport);
    dom.importModal.restoreBtn.addEventListener('click', handleRestoreDefault);
    dom.importModal.text.addEventListener('input', updateImportPreview);

    // 悬停 / 聚焦导入按钮时提前拉取教材词库，点击时基本已就绪
    ['pointerenter', 'focus'].forEach(function (type) {
      dom.importBtn.addEventListener(type, function () {
        if (!textbookData()) loadTextbook();
      });
    });

    dom.importModal.tabs.addEventListener('click', function (event) {
      var tab = event.target.closest('.bank-tab');
      if (!tab) return;
      setBankTab(tab.dataset.tab);
    });

    dom.importModal.tbGrade.addEventListener('change', function () {
      var grade = findGrade(this.value);
      if (!grade) return;
      var term = grade.terms && grade.terms[0];
      textbookDraft.gradeId = grade.id;
      textbookDraft.termId = term ? term.id : '';
      textbookDraft.units = term && term.units && term.units.length ? [term.units[0].id] : [];
      renderTextbookPicker();
    });

    dom.importModal.tbTerm.addEventListener('change', function () {
      var grade = findGrade(textbookDraft.gradeId);
      var term = findTerm(grade, this.value);
      if (!term) return;
      textbookDraft.termId = term.id;
      textbookDraft.units = term.units && term.units.length ? [term.units[0].id] : [];
      renderTextbookPicker();
    });

    dom.importModal.tbUnits.addEventListener('click', function (event) {
      var chip = event.target.closest('.unit-chip');
      if (!chip) return;
      var id = chip.dataset.unit;
      var index = textbookDraft.units.indexOf(id);
      if (index >= 0) textbookDraft.units.splice(index, 1);
      else textbookDraft.units.push(id);
      renderTextbookPicker();
    });

    dom.importModal.tbToggleAll.addEventListener('click', function () {
      var grade = findGrade(textbookDraft.gradeId);
      var term = findTerm(grade, textbookDraft.termId);
      if (!term || !Array.isArray(term.units)) return;
      var allIds = term.units.map(function (unit) { return unit.id; });
      var allSelected = allIds.length > 0 && allIds.every(function (id) {
        return textbookDraft.units.indexOf(id) >= 0;
      });
      textbookDraft.units = allSelected ? [] : allIds;
      renderTextbookPicker();
    });

    dom.importModal.fileInput.addEventListener('change', function (event) {
      var file = event.target.files && event.target.files[0];
      if (file) handleFile(file);
    });

    dom.importModal.layer.addEventListener('click', function (event) {
      if (event.target === dom.importModal.layer) closeModal();
    });
    dom.importModal.layer.addEventListener('dragover', function (event) {
      event.preventDefault();
    });
    dom.importModal.layer.addEventListener('drop', function (event) {
      event.preventDefault();
    });

    var dropzone = dom.importModal.dropzone;
    dropzone.addEventListener('dragenter', function (event) {
      event.preventDefault();
      event.stopPropagation();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragover', function (event) {
      event.preventDefault();
      event.stopPropagation();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', function (event) {
      if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('dragend', function () {
      dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', function (event) {
      event.preventDefault();
      event.stopPropagation();
      dropzone.classList.remove('is-dragover');
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    // 玩法弹窗
    dom.rulesModal.closeX.addEventListener('click', closeModal);
    dom.rulesModal.closeBtn.addEventListener('click', closeModal);
    dom.rulesModal.layer.addEventListener('click', function (event) {
      if (event.target === dom.rulesModal.layer) closeModal();
    });
    // 英雄选择
    dom.heroModal.closeX.addEventListener('click', closeModal);
    dom.heroModal.doneBtn.addEventListener('click', closeModal);
    dom.heroModal.randomBtn.addEventListener('click', randomizeHeroes);

    dom.heroModal.tabs.addEventListener('click', function (event) {
      var tab = event.target.closest('.hero-tab');
      if (!tab) return;
      var seat = Number(tab.dataset.player) || 0;
      if (isOnline() && seat !== localSeat()) {
        showToast('联机时只能更换自己的英雄。');
        return;
      }
      heroPickerTarget = seat;
      renderHeroTabs();
      syncHeroGridSelection();
    });

    dom.heroModal.grid.addEventListener('click', function (event) {
      var card = event.target.closest('.hero-card');
      if (!card || card.disabled) return;
      selectHeroForPlayer(heroPickerTarget, card.dataset.heroId);
    });

    dom.heroModal.layer.addEventListener('click', function (event) {
      if (event.target === dom.heroModal.layer) closeModal();
    });

    playerEls.forEach(function (els, index) {
      els.pickBtn.addEventListener('click', function () {
        openHeroModal(index);
      });
    });

    dom.resultHeroBtn.addEventListener('click', function () {
      if (resultVisible) {
        resetToIdle();
        if (isOnline()) {
          openHeroFromOnline();
          return;
        }
        openHeroModal(0);
      }
    });

    // 联机对战面板
    if (dom.onlineBtn) {
      dom.onlineBtn.addEventListener('click', function () {
        openOnlineModal();
      });
    }
    if (dom.onlineCtaBtn) {
      dom.onlineCtaBtn.addEventListener('click', function () {
        if (activeModal) return;
        openOnlineModal('create');
      });
    }
    if (dom.onlineModal.layer) {
      dom.onlineModal.closeX.addEventListener('click', handleOnlineModalClose);
      dom.onlineModal.doneBtn.addEventListener('click', function () {
        handleOnlineModalClose();
      });
      dom.onlineModal.layer.addEventListener('click', function (event) {
        if (event.target === dom.onlineModal.layer) handleOnlineModalClose();
      });
      dom.onlineModal.tabs.addEventListener('click', function (event) {
        var tab = event.target.closest('.online-tab');
        if (!tab) return;
        if (isOnline()) return;
        setOnlineTab(tab.dataset.tab);
        updateOnlineModalUI();
        setOnlineStatus('', '');
      });
      dom.onlineModal.createBtn.addEventListener('click', createOnlineRoom);
      dom.onlineModal.joinBtn.addEventListener('click', joinOnlineRoom);
      dom.onlineModal.codeInput.addEventListener('input', function () {
        var clean = String(dom.onlineModal.codeInput.value || '')
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 4);
        if (dom.onlineModal.codeInput.value !== clean) {
          dom.onlineModal.codeInput.value = clean;
        }
      });
      dom.onlineModal.codeInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          joinOnlineRoom();
        }
      });
      dom.onlineModal.copyBtn.addEventListener('click', function () {
        var code = online.code || '';
        if (!code) return;
        var done = function () {
          showToast('房间码 ' + code + ' 已复制，发给好友即可加入。');
        };
        var fallback = function () {
          try {
            var temp = document.createElement('textarea');
            temp.value = code;
            temp.setAttribute('readonly', 'readonly');
            temp.style.position = 'fixed';
            temp.style.opacity = '0';
            document.body.appendChild(temp);
            temp.select();
            var ok = document.execCommand('copy');
            document.body.removeChild(temp);
            if (ok) done();
            else showToast('复制失败，请手动记下房间码 ' + code + '。');
          } catch (error) {
            showToast('复制失败，请手动记下房间码 ' + code + '。');
          }
        };
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(code).then(done, fallback);
        } else {
          fallback();
        }
      });
      dom.onlineModal.startBtn.addEventListener('click', function () {
        if (!isOnlineHost()) return;
        if (activeModal === 'online') closeModal();
        startGame();
      });
      dom.onlineModal.wait.addEventListener('click', function () {
        showToast(isOnlineHost()
          ? '等待好友输入房间码 ' + online.code + ' 加入…'
          : '等待房主开始对战…');
      });
      dom.onlineModal.pickHeroBtn.addEventListener('click', function () {
        openHeroFromOnline();
      });
      dom.onlineModal.leaveBtn.addEventListener('click', function () {
        leaveOnlineRoom(false);
      });
      dom.onlineModal.serverInput.addEventListener('change', function () {
        try {
          readPeerOptions();
        } catch (error) {
          setOnlineStatus('信令服务器地址格式不正确，请检查「高级」设置。', 'error');
        }
      });
    }
    window.addEventListener('keydown', onKeyDown);

    // 首次交互后再预加载当前英雄语音，避免和首屏资源抢带宽
    var primeAudio = function () {
      window.removeEventListener('pointerdown', primeAudio);
      window.removeEventListener('keydown', primeAudio);
      preloadHeroAudio(state.heroes[0]);
      preloadHeroAudio(state.heroes[1]);
    };
    window.addEventListener('pointerdown', primeAudio, { passive: true });
    window.addEventListener('keydown', primeAudio);
  }

  /* ------------------------------------------------------------------ */
  /* 初始化                                                              */
  /* ------------------------------------------------------------------ */

  function init() {
    var initialBank = loadInitialBank();
    state.bank = initialBank.entries;
    state.bankLabel = initialBank.label;
    state.bankSource = initialBank.source || null;
    state.soundOn = loadSoundPreference();
    state.mode = loadModePreference();
    state.heroes = [HEROES[0], HEROES[1]];
    preloadHeroAssets(state.heroes[0]);
    preloadHeroAssets(state.heroes[1]);
    updateSoundButton();
    updateModeUI();
    bindEvents();
    try {
      var savedPeer = window.localStorage.getItem(STORE_PEER_KEY);
      if (savedPeer && dom.onlineModal.serverInput) {
        dom.onlineModal.serverInput.value = savedPeer;
      }
    } catch (error) { /* ignore */ }
    refreshOnlineChrome();
    updateOnlineModalUI();
    clearImportDraft();
    if (window.WordDuelSpineStage && dom.battleCanvas && dom.battleStage) {
      window.WordDuelSpineStage.mount({
        canvas: dom.battleCanvas,
        stageEl: dom.battleStage,
        fallbackP1: dom.battleFallback1,
        fallbackP2: dom.battleFallback2
      });
    }
    applyHeroesToUI();
    resetToIdle();
  }

  init();
})();
