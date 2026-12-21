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
      skillName: String(raw && raw.skillName || '终极技能'),
      portrait: String(raw && raw.portrait || '')
    };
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
  var MAX_HP = Core.MAX_HP;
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
      missesId: 'p1-misses',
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
      missesId: 'p2-misses',
      statusId: 'p2-status'
    }
  ];

  function byId(id) {
    return document.getElementById(id);
  }

  var dom = {
    arena: byId('arena'),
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
    word: byId('word'),
    wordMeta: byId('word-meta'),
    wordPhonetic: byId('word-phonetic'),
    wordPos: byId('word-pos'),
    timer: byId('timer'),
    timerNum: byId('timer-num'),
    timerProgress: byId('timer-progress'),
    options: byId('options'),
    playFoot: byId('play-foot'),
    importBtn: byId('import-btn'),
    rulesBtn: byId('rules-btn'),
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
    toast: byId('toast')
  };

  var playerEls = PLAYERS.map(function (player) {
    var fighter = byId(player.fighterId);
    return {
      fighter: fighter,
      hp: byId(player.hpId),
      hpFill: byId(player.fillId),
      hits: byId(player.hitsId),
      misses: byId(player.missesId),
      status: byId(player.statusId),
      statusText: byId(player.statusId).querySelector('.status-text'),
      avatar: fighter.querySelector('.fighter__avatar'),
      portrait: fighter.querySelector('.fighter__portrait'),
      tag: fighter.querySelector('.fighter__tag'),
      name: fighter.querySelector('.fighter__name'),
      watermark: fighter.querySelector('.fighter__watermark'),
      pickBtn: byId(player.id + '-pick-hero')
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

  var roundSeq = 0;
  var resultVisible = false;
  var activeModal = null;
  var previousFocus = null;
  var toastTimer = null;
  var heroPickerTarget = 0;
  var importDraft = { entries: [], errors: [], duplicates: 0, format: 'lines', valid: false };
  var bankTab = 'textbook';
  var textbookDraft = { gradeId: '', termId: '', units: [] };
  var TEXTBOOK = window.WordDuelTextbook && Array.isArray(window.WordDuelTextbook.grades)
    ? window.WordDuelTextbook
    : { grades: [] };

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

  // 选中角色时预加载该角色的语音与技能贴图，保证首次点击/释放技能即时有素材
  function preloadHeroAssets(hero) {
    if (!hero) return;
    if (window.WordDuelAssets) {
      window.WordDuelAssets.preload(hero);
      ['select', 'skill', 'hit', 'win'].forEach(function (event) {
        var url = window.WordDuelAssets.audio(hero, event);
        if (url) getHeroAudio(url);
      });
    }
  }

  function playHeroSound(hero, event, fallbackName) {
    if (!state.soundOn) return;
    var url = window.WordDuelAssets ? window.WordDuelAssets.audio(hero, event) : '';
    if (url) {
      var audio = getHeroAudio(url);
      if (audio) {
        try {
          audio.currentTime = 0;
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
    els.misses.textContent = String(player.wrong);
    els.hpFill.style.transform = 'scaleX(' + clamp(player.hp / MAX_HP, 0, 1) + ')';
    els.fighter.classList.toggle('is-low', player.hp <= DAMAGE_PER_HIT);
  }

  function clearFighterDecor() {
    playerEls.forEach(function (els) {
      els.fighter.classList.remove(
        'is-live', 'is-out', 'is-attacking', 'is-hit',
        'is-skill-release', 'is-skill-hit'
      );
    });
    dom.arena.classList.remove('is-skill-shake');
    dom.arena.querySelectorAll(
      '.damage-float, .attack-beam, .impact-burst, .skill-callout, .skill-fx, .first-blood-callout'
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
    var count = state.bank.length;
    dom.bankCount.textContent = String(count);
    dom.importBtn.setAttribute('aria-label', '导入单词，当前词库 ' + count + ' 个单词');
    dom.idleBankInfo.textContent = state.bankLabel + ' · ' + count + ' 个单词';
    dom.importModal.currentBank.textContent = '当前词库：' + state.bankLabel + ' · ' + count + ' 个单词';
    dom.resultBank.textContent = '本局词库：' + state.bankLabel + ' · ' + count + ' 个单词 · 共 ' + ROUNDS + ' 题';
  }

  function updateTopbarAvailability() {
    var locked = isGameActive();
    dom.importBtn.setAttribute('aria-disabled', String(locked));
    dom.rulesBtn.setAttribute('aria-disabled', String(locked));
    dom.importBtn.title = locked ? '对局进行中，完成本局后可更换词库' : '导入或更换词库';
    dom.rulesBtn.title = locked ? '对局进行中，完成本局后可查看玩法' : '玩法说明';
    playerEls.forEach(function (els) {
      els.pickBtn.hidden = state.phase !== 'idle';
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
    if (els.portrait) {
      els.portrait.style.backgroundImage = 'url("' + heroPortrait(hero) + '")';
    }
  }

  function applyHeroesToUI() {
    state.heroes.forEach(function (hero, index) {
      applyHeroToFighter(index, hero);
    });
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
      setStatus(index, '准备就绪');
      refreshPlayerUI(index);
    });
    window.requestAnimationFrame(function () {
      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-resetting');
      });
    });
    dom.options.replaceChildren();
    dom.options.classList.remove('is-resolved');
    dom.playFoot.className = 'play-foot';
    dom.playFoot.replaceChildren();
    dom.timer.classList.remove('is-urgent');
    dom.roundCurrent.textContent = '1';
    setTimerUI(ROUND_TIME_MS);
    hideResult();
    showScreen('idle');
    updateBankDisplays();
    updateTopbarAvailability();
  }

  function hideResult() {
    dom.resultOverlay.hidden = true;
    dom.confetti.replaceChildren();
    resultVisible = false;
  }

  /* ------------------------------------------------------------------ */
  /* 计时器                                                              */
  /* ------------------------------------------------------------------ */

  function setTimerUI(remaining) {
    var clamped = clamp(remaining, 0, ROUND_TIME_MS);
    var ratio = clamped / ROUND_TIME_MS;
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
    round.startedAt = performance.now();

    round.timeoutId = window.setTimeout(function () {
      round.timeoutId = null;
      if (state.phase === 'question' && state.round === round && !round.locked) {
        resolveRound({ type: 'timeout' });
      }
    }, ROUND_TIME_MS + 30);

    function tick(now) {
      if (state.phase !== 'question' || state.round !== round || round.locked) return;
      var elapsed = now - round.startedAt;
      var remaining = Math.max(0, ROUND_TIME_MS - elapsed);
      setTimerUI(remaining);
      if (remaining <= 0) {
        resolveRound({ type: 'timeout' });
        return;
      }
      round.rafId = window.requestAnimationFrame(tick);
    }

    round.rafId = window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------ */
  /* 题目渲染                                                            */
  /* ------------------------------------------------------------------ */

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

  function createOptionSide(playerIndex, optionIndex, meaning) {
    var player = PLAYERS[playerIndex];
    var hero = state.heroes[playerIndex] || { name: '玩家 ' + (playerIndex + 1) };
    var side = document.createElement('button');
    side.type = 'button';
    side.className = 'option-side option-side--p' + (playerIndex + 1);
    side.dataset.player = String(playerIndex);
    side.dataset.option = String(optionIndex);
    side.setAttribute('aria-label', '玩家 ' + (playerIndex + 1) + ' ' + hero.name + ' 选择：' + meaning);
    var kbd = document.createElement('kbd');
    kbd.textContent = player.keyLabels[optionIndex] || String(optionIndex + 1);
    side.append(kbd);
    return side;
  }

  function renderOptions(question) {
    dom.options.classList.remove('is-resolved');
    dom.options.replaceChildren();
    question.options.forEach(function (meaning, optionIndex) {
      var row = document.createElement('div');
      row.className = 'option';
      row.dataset.option = String(optionIndex);
      row.style.setProperty('--i', String(optionIndex));

      var left = createOptionSide(0, optionIndex, meaning);
      var text = document.createElement('div');
      text.className = 'option-text';
      text.textContent = meaning;
      var right = createOptionSide(1, optionIndex, meaning);

      row.append(left, text, right);
      dom.options.append(row);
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
    var url = hero.portrait || '';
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
    heroPickerTarget = playerIndex === 1 ? 1 : 0;
    renderHeroTabs();
    renderHeroGrid();
    openModal('hero', dom.heroModal.closeX);
  }

  function selectHeroForPlayer(playerIndex, heroId) {
    var hero = HERO_BY_ID[heroId];
    if (!hero) return;
    var other = 1 - playerIndex;
    if (state.heroes[other] && state.heroes[other].id === heroId) {
      showToast('双方不能选择同一英雄。');
      return;
    }
    preloadHeroAssets(hero);
    if (state.heroes[playerIndex] && state.heroes[playerIndex].id === heroId) {
      playHeroSound(hero, 'select', 'start');
      return;
    }
    state.heroes[playerIndex] = hero;
    applyHeroToFighter(playerIndex, hero);
    saveHeroSelection();
    renderHeroTabs();
    renderHeroGrid();
    playHeroSound(hero, 'select', 'start');
  }

  function randomizeHeroes() {
    var first = HEROES[Math.floor(Math.random() * HEROES.length)];
    var second;
    do {
      second = HEROES[Math.floor(Math.random() * HEROES.length)];
    } while (second.id === first.id);
    state.heroes = [first, second];
    preloadHeroAssets(first);
    preloadHeroAssets(second);
    applyHeroesToUI();
    saveHeroSelection();
    renderHeroTabs();
    renderHeroGrid();
    playHeroSound(state.heroes[heroPickerTarget] || first, 'select', 'start');
  }

  /* ------------------------------------------------------------------ */
  /* 技能特效                                                            */
  /* ------------------------------------------------------------------ */

  function spawnSkillCallout(attackerIndex, hero) {
    var callout = document.createElement('div');
    callout.className = 'skill-callout skill-callout--' + (attackerIndex === 0 ? 'p1' : 'p2');
    callout.style.setProperty('--fx-rgb', hero.rgb);
    callout.style.setProperty('--fx-accent', hero.accent);
    callout.style.setProperty('--fx-bright', hero.bright);
    var iconUrl = window.WordDuelAssets
      ? window.WordDuelAssets.skillIcon(hero, 'skill')
      : '';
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
    name.textContent = hero.skillName;

    var who = document.createElement('span');
    who.className = 'skill-callout__hero';
    who.textContent = hero.name + ' · ' + hero.title;

    callout.append(name, who);
    dom.arena.append(callout);
    window.setTimeout(function () {
      callout.remove();
    }, 1600);
  }

  function spawnSkillEffect(attackerIndex, defenderIndex, hero) {
    var container = document.createElement('div');
    container.className = 'skill-fx skill-fx--' + hero.fx + ' skill-fx--' + (attackerIndex === 0 ? 'right' : 'left');
    container.style.setProperty('--fx-rgb', hero.rgb);
    container.style.setProperty('--fx-accent', hero.accent);
    container.style.setProperty('--fx-bright', hero.bright);
    container.style.setProperty('--dir', attackerIndex === 0 ? '1' : '-1');

    var count = 10;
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

    dom.arena.append(container);
    window.setTimeout(function () {
      container.remove();
    }, 1700);
  }

  function triggerSkill(attackerIndex, defenderIndex) {
    var hero = state.heroes[attackerIndex];
    if (!hero) return;
    var attackerEls = playerEls[attackerIndex];
    var defenderEls = playerEls[defenderIndex];

    attackerEls.fighter.classList.add('is-skill-release');
    defenderEls.fighter.classList.add('is-skill-hit');
    dom.arena.classList.remove('is-skill-shake');
    void dom.arena.offsetWidth;
    dom.arena.classList.add('is-skill-shake');

    spawnSkillEffect(attackerIndex, defenderIndex, hero);
    spawnSkillCallout(attackerIndex, hero);

    window.setTimeout(function () {
      attackerEls.fighter.classList.remove('is-skill-release');
      defenderEls.fighter.classList.remove('is-skill-hit');
      dom.arena.classList.remove('is-skill-shake');
    }, 1300);
  }

  /* ------------------------------------------------------------------ */
  /* 对局流程                                                            */
  /* ------------------------------------------------------------------ */

  function startGame() {
    if (activeModal) return;
    if (state.phase !== 'idle' && state.phase !== 'result') return;

    var questions = buildQuestions(state.bank, ROUNDS);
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
      setStatus(index, '准备抢答');
      refreshPlayerUI(index);
    });
    window.requestAnimationFrame(function () {
      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-resetting');
      });
    });
    state.heroes.forEach(preloadHeroAssets);
    playGlobalSound('start', 'start');
    beginRound(0);
  }

  function beginRound(index) {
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
    showScreen('intro');
    updateTopbarAvailability();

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
      rafId: null,
      timeoutId: null
    };
    state.round = round;

    showScreen('play');
    dom.roundCurrent.textContent = String(index + 1);
    renderPips(index);

    dom.word.className = 'word' + wordSizeClass(question.word) + ' is-enter';
    dom.word.textContent = question.word;
    renderWordMeta(question);
    renderOptions(question);

    dom.timer.classList.remove('is-urgent');
    setTimerUI(ROUND_TIME_MS);
    setFoot(null, '', '答对即可攻击对手 −' + DAMAGE_PER_HIT + ' HP');

    playerEls.forEach(function (els, playerIndex) {
      els.fighter.classList.remove('is-out', 'is-attacking', 'is-hit');
      els.fighter.classList.add('is-live');
      setStatus(playerIndex, '抢答中');
    });

    updateTopbarAvailability();
    startQuestionClock(round);
  }

  function markWrongChoice(playerIndex, optionIndex, question) {
    var playerClass = '.option-side--p' + (playerIndex + 1);
    dom.options.querySelectorAll(playerClass).forEach(function (side) {
      side.disabled = true;
      var index = Number(side.dataset.option);
      if (index === optionIndex) {
        side.classList.remove('is-dim');
        side.classList.add('is-wrong');
        var kbd = side.querySelector('kbd');
        if (kbd) kbd.textContent = '✕';
        side.setAttribute('aria-label', '玩家 ' + (playerIndex + 1) + ' 答错：' + question.options[index]);
      } else {
        side.classList.add('is-dim');
      }
    });
    var row = dom.options.querySelector('.option[data-option="' + optionIndex + '"]');
    if (row) row.classList.add('is-wrong');
  }

  function answer(playerIndex, optionIndex) {
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    var question = round.question;
    if (!question) return;
    if (playerIndex !== 0 && playerIndex !== 1) return;
    if (optionIndex < 0 || optionIndex >= question.options.length) return;
    if (round.wrong[playerIndex]) return;

    var elapsed = performance.now() - round.startedAt;
    if (elapsed >= ROUND_TIME_MS) {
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
    playerEls[playerIndex].misses.textContent = String(state.players[playerIndex].wrong);
    markWrongChoice(playerIndex, optionIndex, question);
    playSound('wrong');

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

  function spawnDamage(targetIndex, isSkill) {
    var float = document.createElement('span');
    float.className = 'damage-float' + (isSkill ? ' is-skill' : '');
    float.textContent = '−' + DAMAGE_PER_HIT;
    float.setAttribute('aria-hidden', 'true');
    playerEls[targetIndex].fighter.append(float);
    window.setTimeout(function () {
      float.remove();
    }, 1200);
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
    dom.arena.append(beam);
    window.setTimeout(function () {
      beam.remove();
    }, 1100);
  }

  function spawnImpact(targetIndex, isSkill) {
    var burst = document.createElement('div');
    burst.className = 'impact-burst' + (isSkill ? ' is-skill' : '');
    burst.setAttribute('aria-hidden', 'true');
    var hero = state.heroes[targetIndex];
    if (hero) {
      burst.style.setProperty('--fx-rgb', hero.rgb);
      burst.style.setProperty('--fx-accent', hero.accent);
      burst.style.setProperty('--fx-bright', hero.bright);
    }
    playerEls[targetIndex].fighter.append(burst);
    window.setTimeout(function () {
      burst.remove();
    }, 1150);
  }

  function resolveRound(result) {
    if (state.phase !== 'question' || !state.round || state.round.locked) return;
    var round = state.round;
    var question = round.question;
    round.locked = true;
    stopRoundClock(round);
    state.phase = 'reveal';

    var rawElapsed;
    if (typeof result.elapsed === 'number') rawElapsed = result.elapsed;
    else rawElapsed = performance.now() - round.startedAt;
    var elapsed = clamp(rawElapsed, 0, ROUND_TIME_MS);

    var outcome = {
      winner: null,
      reason: result.type === 'correct' ? 'hit' : result.type === 'both-wrong' ? 'both-wrong' : 'timeout',
      elapsed: elapsed,
      skill: false
    };

    dom.options.classList.add('is-resolved');
    dom.options.querySelectorAll('.option-side').forEach(function (side) {
      side.disabled = true;
    });
    var correctRow = dom.options.querySelector('.option[data-option="' + question.answerIndex + '"]');
    if (correctRow) correctRow.classList.add('is-correct');

    if (result.type === 'correct') {
      var attacker = result.player;
      var defender = 1 - attacker;
      var attackerState = state.players[attacker];
      var defenderState = state.players[defender];
      outcome.winner = attacker;

      attackerState.correct += 1;
      attackerState.totalTime += elapsed;
      attackerState.streak += 1;
      attackerState.combo += 1;
      attackerState.bestStreak = Math.max(attackerState.bestStreak, attackerState.streak);
      defenderState.streak = 0;
      defenderState.combo = 0;

      var useSkill = attackerState.streak >= 2;
      if (useSkill) {
        attackerState.streak = 0;
        outcome.skill = true;
      }

      defenderState.hp = Math.max(0, defenderState.hp - DAMAGE_PER_HIT);

      var correctSide = correctRow ? correctRow.querySelector('.option-side--p' + (attacker + 1)) : null;
      if (correctSide) {
        correctSide.classList.remove('is-wrong', 'is-dim');
        correctSide.classList.add('is-correct');
        var kbd = correctSide.querySelector('kbd');
        if (kbd) kbd.textContent = '✓';
        correctSide.setAttribute('aria-label', '玩家 ' + (attacker + 1) + ' 答对：' + question.options[question.answerIndex]);
      }

      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-live', 'is-out');
      });
      var attackerEls = playerEls[attacker];
      var defenderEls = playerEls[defender];
      attackerEls.fighter.classList.remove('is-attacking');
      defenderEls.fighter.classList.remove('is-hit');
      void attackerEls.fighter.offsetWidth;
      void defenderEls.fighter.offsetWidth;
      attackerEls.fighter.classList.add('is-attacking');
      defenderEls.fighter.classList.add('is-hit');

      if (useSkill) {
        var hero = state.heroes[attacker];
        setStatus(attacker, '释放技能！');
        setStatus(defender, '受到技能攻击');
        if (hero) {
          setHeroFoot('p' + (attacker + 1), hero, hero.name + ' 释放技能！', hero.skillName + ' · ' + playerName(defender) + ' −' + DAMAGE_PER_HIT + ' HP');
        }
        triggerSkill(attacker, defender);
       playHeroSound(state.heroes[attacker], 'skill', 'skill');
      } else {
        setStatus(attacker, '命中！攻击对手');
        setStatus(defender, '受到攻击');
        setFoot('p' + (attacker + 1), playerName(attacker) + ' 命中！', playerName(defender) + ' −' + DAMAGE_PER_HIT + ' HP');
             playHeroSound(state.heroes[attacker], 'hit', 'attack');
      }
        // ↓ 连对 2/3/4/5 题播放连击播报音效
      var comboEvent = COMBO_SOUNDS[Math.min(5, attackerState.combo)];
      if (comboEvent) {
        window.setTimeout(function () {
          playGlobalSound(comboEvent, 'attack');
        }, 260);
      }
       // ↓ 本局第一次答对，额外播放一血播报
      if (!state.firstBloodPlayed) {
        state.firstBloodPlayed = true;
        window.setTimeout(function () {
          playGlobalSound('first_blood', 'attack');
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
        dom.arena.append(badge);
        window.setTimeout(function () { badge.remove(); }, 1400);
      }
      refreshPlayerUI(attacker);
      refreshPlayerUI(defender);
      spawnDamage(defender, useSkill);
      spawnImpact(defender, useSkill);
      spawnBeam(attacker, useSkill);
      setTimerUI(ROUND_TIME_MS - elapsed);

      window.setTimeout(function () {
        attackerEls.fighter.classList.remove('is-attacking');
        defenderEls.fighter.classList.remove('is-hit');
      }, 1080);
    } else {
      state.players[0].streak = 0;
      state.players[1].streak = 0;
      state.players[0].combo = 0;
      state.players[1].combo = 0;
      playerEls.forEach(function (els) {
        els.fighter.classList.remove('is-live', 'is-out');
      });
      if (result.type === 'both-wrong') {
        setStatus(0, '双方失误');
        setStatus(1, '双方失误');
        setFoot('none', '双方都答错了', '本题无人得分');
      } else {
        setStatus(0, '时间到');
        setStatus(1, '时间到');
        setFoot('none', '时间到！', '本题无人得分');
        playSound('timeout');
      }
      setTimerUI(result.type === 'timeout' ? 0 : ROUND_TIME_MS - elapsed);
    }

    state.history[state.roundIndex] = {
      word: question.word,
      meaning: question.meaning,
      winner: outcome.winner,
      reason: outcome.reason,
      elapsed: outcome.elapsed,
      skill: outcome.skill
    };
    renderPips(state.roundIndex);

    var finished = state.roundIndex >= ROUNDS - 1;
    state.timers.reveal = window.setTimeout(function () {
      state.timers.reveal = null;
      if (state.phase !== 'reveal' || state.round !== round) return;
      if (finished) finishGame();
      else beginRound(state.roundIndex + 1);
    }, REVEAL_MS + (finished ? RESULT_EXTRA_MS : 0));
  }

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
    dom.resultOverlay.hidden = false;
    resultVisible = true;
    updateTopbarAvailability();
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
        dom.resultReason.textContent = '双方都没能在 3 秒内命中，本局握手言和。';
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

    dom.resultBank.textContent = '本局词库：' + state.bankLabel + ' · ' + state.bank.length + ' 个单词 · 共 ' + ROUNDS + ' 题';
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
    syncTextbookDraftFromState();
    var startTab = state.bankSource && state.bankSource.type === 'custom' ? 'custom' : 'textbook';
    if (startTab === 'custom') updateImportPreview();
    setBankTab(startTab);
    openModal('import', startTab === 'custom' ? dom.importModal.text : dom.importModal.tabTextbook);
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

  function textbookGrades() {
    return TEXTBOOK && Array.isArray(TEXTBOOK.grades) ? TEXTBOOK.grades : [];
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
      modal.tbSummary.textContent = '教材词库数据未加载，请使用自定义导入。';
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
    if (isTextbook) renderTextbookPicker();
    updateImportAction();
  }

  function handleConfirmTextbook() {
    if (!textbookGrades().length) {
      showToast('教材词库数据未加载。');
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
        : dom.heroModal.layer;
    layer.hidden = true;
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
        closeModal();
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
      var action = keyActions[event.code];
      if (!action) return;
      var question = state.round && state.round.question;
      if (!question || action.option >= question.options.length) return;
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

    dom.soundBtn.addEventListener('click', function () {
      state.soundOn = !state.soundOn;
      updateSoundButton();
      saveSoundPreference();
      if (state.soundOn) playSound('start');
    });

    dom.options.addEventListener('click', function (event) {
      var side = event.target.closest('.option-side');
      if (!side || !dom.options.contains(side)) return;
      answer(Number(side.dataset.player), Number(side.dataset.option));
    });

    // 导入弹窗
    dom.importModal.closeBtn.addEventListener('click', closeModal);
    dom.importModal.cancelBtn.addEventListener('click', closeModal);
    dom.importModal.confirmBtn.addEventListener('click', handleConfirmImport);
    dom.importModal.restoreBtn.addEventListener('click', handleRestoreDefault);
    dom.importModal.text.addEventListener('input', updateImportPreview);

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
      heroPickerTarget = Number(tab.dataset.player) || 0;
      renderHeroTabs();
      renderHeroGrid();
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
        openHeroModal(0);
      }
    });
    window.addEventListener('keydown', onKeyDown);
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
    state.heroes = [HEROES[0], HEROES[1]];
    preloadHeroAssets(state.heroes[0]);
    preloadHeroAssets(state.heroes[1]);
    updateSoundButton();
    bindEvents();
    clearImportDraft();
    applyHeroesToUI();
    resetToIdle();
  }

  init();
})();
