/*
 * 单词对决 · 顶部对战舞台（Spine 角色渲染）
 *
 * 方案说明：
 *   - 使用官方 Spine Runtimes 的 Canvas 运行时（assets/spine/spine-canvas.min.js，4.2.42）。
 *   - 已构建角色骨架的英雄（assets/spine/<id>/data.js，清单见 assets/spine/rigs.js：刘禅 / 后羿 / 鲁班七号 / 狄仁杰
 *     四位定制 + 其余 115 位按职业自动配置）使用 scripts/build-spine-heroes.mjs 切分生成的 6 部件骨架
 *     （头 / 身体 / 左右臂 / 双腿），带 idle / attack / skill1 / skill2 / skill3 / hit / ko / win 动画。
 *   - 没有独立骨架资源的英雄（如无原型图的元流之子）运行时把英雄立绘绘制成盾形战牌贴图，再套用同一套
 *     Spine 骨骼动画（idle / attack / skill / hit / ko / win）参与顶部对战演出。
 *   - 运行时与骨架数据按需懒加载；加载中或失败时显示 DOM 降级立绘，不影响答题流程。
 *
 * 对外接口（window.WordDuelSpineStage）：
 *   mount({ canvas, stageEl, fallbackP1, fallbackP2 })
 *   setHeroes([hero1, hero2], options)
 *   attack(playerIndex, isSkill)
 *   hit(playerIndex, isSkill)
 *   ko(playerIndex)
 *   win(playerIndex)
 *   reset()
 *   whenReady()
 *   getState()
 */
(function (root) {
  'use strict';

  var RUNTIME_URL = 'assets/spine/spine-canvas.min.js';
  // 已切分生成独立多部件角色骨架的英雄（其余英雄走“盾形战牌”单 slot 骨架）
  // assets/spine/rigs.js 由 scripts/build-spine-heroes.mjs 生成，列出全部已构建骨架的英雄
  var CHARACTER_RIG_IDS = { 'liu-shan': true, 'hou-yi': true, 'lu-ban': true, 'di-renjie': true };
  if (root.WordDuelSpineRigs) {
    for (var rigId in root.WordDuelSpineRigs) {
      if (Object.prototype.hasOwnProperty.call(root.WordDuelSpineRigs, rigId) && root.WordDuelSpineRigs[rigId]) {
        CHARACTER_RIG_IDS[rigId] = true;
      }
    }
  }
  // 技能档位（连对 2 / 3 / 4 题）对应的命中延迟（毫秒）：与动画关键姿态的冲击帧对齐
  var SKILL_TIER_HIT_DELAY = { 1: 420, 2: 460, 3: 540 };
  var RUNTIME_TIMEOUT_MS = 9000;
  var CARD_WIDTH = 360;
  var CARD_HEIGHT = 452;

  var runtimePromise = null;
  var imageCache = {};
  var heroRigCache = {}; // heroId -> Promise<rigBlueprint>

  var stage = null; // 单例舞台状态

  /* ------------------------------------------------------------------ */
  /* 基础工具                                                            */
  /* ------------------------------------------------------------------ */

  function loadScript(url, isReady) {
    return new Promise(function (resolve, reject) {
      if (isReady && isReady()) {
        resolve();
        return;
      }
      var script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = function () {
        if (!isReady || isReady()) resolve();
        else reject(new Error('脚本已加载但未导出预期对象：' + url));
      };
      script.onerror = function () {
        script.remove();
        reject(new Error('脚本加载失败：' + url));
      };
      document.head.appendChild(script);
    });
  }

  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error(message || '加载超时'));
      }, ms);
      promise.then(function (value) {
        clearTimeout(timer);
        resolve(value);
      }, function (error) {
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  function loadSpineRuntime() {
    if (root.spine && root.spine.SkeletonJson) return Promise.resolve(root.spine);
    if (!runtimePromise) {
      runtimePromise = withTimeout(
        loadScript(RUNTIME_URL, function () { return !!(root.spine && root.spine.SkeletonJson); })
          .then(function () { return root.spine; }),
        RUNTIME_TIMEOUT_MS,
        'Spine 运行时加载超时'
      );
      runtimePromise.catch(function () {
        runtimePromise = null;
      });
    }
    return runtimePromise;
  }

  function loadImage(url) {
    if (!url) return Promise.reject(new Error('图片地址为空'));
    if (imageCache[url]) return imageCache[url];
    imageCache[url] = new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
        else reject(new Error('图片尺寸无效：' + url));
      };
      img.onerror = function () {
        delete imageCache[url];
        reject(new Error('图片加载失败：' + url));
      };
      img.src = url;
    });
    return imageCache[url];
  }

  function loadCharacterData(heroId) {
    var existing = root.WordDuelSpineData && root.WordDuelSpineData[heroId];
    if (existing) return Promise.resolve(existing);
    return loadScript('assets/spine/' + heroId + '/data.js', function () {
      return !!(root.WordDuelSpineData && root.WordDuelSpineData[heroId]);
    }).then(function () {
      return root.WordDuelSpineData[heroId];
    });
  }

  function round(value, digits) {
    var factor = Math.pow(10, digits == null ? 2 : digits);
    return Math.round(value * factor) / factor;
  }

  /* ------------------------------------------------------------------ */
  /* 运行时生成：通用英雄战牌（盾形立绘贴图 + Spine 骨骼动画）             */
  /* ------------------------------------------------------------------ */

  function buildCardAtlasText(width, height) {
    return [
      'card.png',
      'size: ' + width + ',' + height,
      'format: RGBA8888',
      'filter: Linear,Linear',
      'repeat: none',
      'card',
      '  rotate: false',
      '  xy: 0, 0',
      '  size: ' + width + ', ' + height,
      '  orig: ' + width + ', ' + height,
      '  offset: 0, 0',
      '  index: -1'
    ].join('\n') + '\n';
  }

  function cardShieldPath(ctx, w, h) {
    var cx = w / 2;
    var bottom = h - 4;
    ctx.beginPath();
    ctx.moveTo(26, 22);
    ctx.quadraticCurveTo(26, 6, 44, 6);
    ctx.lineTo(w - 44, 6);
    ctx.quadraticCurveTo(w - 26, 6, w - 26, 22);
    ctx.lineTo(w - 10, h * 0.66);
    ctx.quadraticCurveTo(w - 8, h * 0.74, w - 26, h * 0.8);
    ctx.lineTo(cx + 26, bottom - 8);
    ctx.quadraticCurveTo(cx, bottom + 6, cx - 26, bottom - 8);
    ctx.lineTo(26, h * 0.8);
    ctx.quadraticCurveTo(8, h * 0.74, 10, h * 0.66);
    ctx.closePath();
  }

  // 把英雄立绘绘制成盾形战牌（透明底），带英雄配色描边、底部暗角与字形水印
  function drawHeroCard(hero, img) {
    var w = CARD_WIDTH;
    var h = CARD_HEIGHT;
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    var accent = hero.accent || '#ff9b3d';
    var bright = hero.bright || '#ffe4ad';

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    cardShieldPath(ctx, w, h);
    ctx.clip();

    // 底色：英雄主色渐变
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, accent);
    bg.addColorStop(0.45, '#101a33');
    bg.addColorStop(1, '#070b18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 立绘：按高度铺满，横向焦点偏向画面 62% 处（官方立绘角色多在右侧）
    if (img && img.naturalWidth && img.naturalHeight) {
      var scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      var sw = w / scale;
      var sh = h / scale;
      var focusX = img.naturalWidth > img.naturalHeight ? 0.62 : 0.5;
      var focusY = img.naturalWidth > img.naturalHeight ? 0.42 : 0.3;
      var sx = Math.max(0, Math.min(img.naturalWidth - sw, img.naturalWidth * focusX - sw / 2));
      var sy = Math.max(0, Math.min(img.naturalHeight - sh, img.naturalHeight * focusY - sh / 2));
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    } else if (hero && hero.glyph) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '900 150px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hero.glyph, w / 2, h * 0.44);
    }

    // 主色氛围叠加
    var tint = ctx.createLinearGradient(0, 0, 0, h);
    tint.addColorStop(0, hexToRgba(accent, 0.34));
    tint.addColorStop(0.42, 'rgba(8, 12, 26, 0.02)');
    tint.addColorStop(0.78, 'rgba(6, 10, 22, 0.42)');
    tint.addColorStop(1, 'rgba(4, 7, 16, 0.9)');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);

    // 斜向高光条
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-40, 90);
    ctx.lineTo(120, -20);
    ctx.lineTo(190, -20);
    ctx.lineTo(20, 220);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // 水印字
    if (hero && hero.glyph) {
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 168px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hero.glyph, w / 2, h * 0.72);
      ctx.restore();
    }
    ctx.restore();

    // 盾形描边：外层主色发光 + 内层高光
    ctx.save();
    cardShieldPath(ctx, w, h);
    var stroke = ctx.createLinearGradient(0, 0, w, h);
    stroke.addColorStop(0, bright);
    stroke.addColorStop(0.45, accent);
    stroke.addColorStop(1, hexToRgba(accent, 0.55));
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 顶部小徽记
    ctx.save();
    ctx.fillStyle = bright;
    ctx.beginPath();
    ctx.arc(w / 2, 26, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,10,22,0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    return canvas;
  }

  function hexToRgba(hex, alpha) {
    var match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || ''));
    if (!match) return 'rgba(255,255,255,' + alpha + ')';
    return 'rgba(' + parseInt(match[1], 16) + ',' + parseInt(match[2], 16) + ',' + parseInt(match[3], 16) + ',' + alpha + ')';
  }

  // 采样关键帧：平滑缓动（用于一次性动作）
  function samplePoints(points, keys, duration, step) {
    var frames = [];
    var count = Math.max(1, Math.round(duration / (step || 0.04)));
    for (var i = 0; i <= count; i += 1) {
      var t = i === count ? duration : round((i * duration) / count, 3);
      var index = 0;
      while (index < points.length - 2 && t > points[index + 1][0]) index += 1;
      var a = points[index];
      var b = points[Math.min(points.length - 1, index + 1)];
      var span = Math.max(1e-6, b[0] - a[0]);
      var u = Math.min(1, Math.max(0, (t - a[0]) / span));
      if (t <= a[0]) u = 0;
      if (t >= b[0] && index >= points.length - 2) u = 1;
      var eased = u * u * (3 - 2 * u);
      var frame = { time: t };
      for (var k = 0; k < keys.length; k += 1) {
        var from = a[k + 1] == null ? 0 : a[k + 1];
        var to = b[k + 1] == null ? 0 : b[k + 1];
        frame[keys[k]] = round(from + (to - from) * eased);
      }
      frames.push(frame);
    }
    return frames;
  }

  function sampleLoop(fn, keys, duration, steps) {
    var frames = [];
    var total = steps || 32;
    for (var i = 0; i <= total; i += 1) {
      var t = i === total ? duration : round((i * duration) / total, 3);
      var values = fn((i / total) * Math.PI * 2, t);
      var frame = { time: t };
      for (var k = 0; k < keys.length; k += 1) frame[keys[k]] = round(values[k] == null ? 0 : values[k]);
      frames.push(frame);
    }
    return frames;
  }

  function buildBoneTracks(groups, duration) {
    var bone = {};
    if (groups.rotate) bone.rotate = samplePoints(groups.rotate, ['value'], duration);
    if (groups.translate) bone.translate = samplePoints(groups.translate, ['x', 'y'], duration);
    if (groups.scale) bone.scale = samplePoints(groups.scale, ['x', 'y'], duration);
    return bone;
  }

  function buildCardAnimations() {
    var animations = {};
    animations.idle = {
      bones: {
        body: {
          translate: sampleLoop(function (p) { return [0, 9 * Math.sin(p)]; }, ['x', 'y'], 2.6),
          rotate: sampleLoop(function (p) { return [1.8 * Math.sin(p + 0.4)]; }, ['value'], 2.6),
          scale: sampleLoop(function (p) { return [1 - 0.008 * Math.sin(p), 1 + 0.012 * Math.sin(p)]; }, ['x', 'y'], 2.6)
        }
      }
    };
    animations.attack = {
      bones: {
        body: buildBoneTracks({
          translate: [[0, 0, 0], [0.12, -46, 10], [0.3, 330, 20], [0.44, 400, -8], [0.6, 180, 0], [0.78, 0, 0]],
          rotate: [[0, 0], [0.12, -8], [0.3, 8], [0.44, 10], [0.6, 4], [0.78, 0]],
          scale: [[0, 1, 1], [0.12, 1.07, 0.92], [0.3, 0.93, 1.09], [0.44, 1.09, 0.9], [0.6, 1.02, 0.99], [0.78, 1, 1]]
        }, 0.78)
      }
    };
    animations.skill = {
      bones: {
        body: buildBoneTracks({
          translate: [[0, 0, 0], [0.18, -60, 20], [0.36, -90, 50], [0.44, 420, 170], [0.5, 640, -10], [0.62, 700, -20], [0.8, 660, -10], [1.02, 300, 30], [1.35, 0, 0]],
          rotate: [[0, 0], [0.18, -10], [0.36, -12], [0.44, 12], [0.5, 20], [0.62, 14], [0.8, 6], [1.02, -4], [1.35, 0]],
          scale: [[0, 1, 1], [0.18, 1.07, 0.88], [0.36, 1.09, 0.85], [0.44, 0.9, 1.14], [0.5, 1.16, 0.84], [0.62, 1.08, 0.94], [0.8, 1.02, 1], [1.35, 1, 1]]
        }, 1.35)
      }
    };
    animations.hit = {
      bones: {
        body: buildBoneTracks({
          translate: [[0, 0, 0], [0.06, -30, 10], [0.14, -260, 34], [0.3, -150, -10], [0.44, -30, 0], [0.56, 0, 0]],
          rotate: [[0, 0], [0.1, -8], [0.26, -15], [0.42, 4], [0.56, 0]],
          scale: [[0, 1, 1], [0.1, 1.08, 0.9], [0.28, 1.02, 0.98], [0.56, 1, 1]]
        }, 0.56)
      }
    };
    animations.ko = {
      bones: {
        body: buildBoneTracks({
          translate: [[0, 0, 0], [0.08, -50, 15], [0.26, -420, 85], [0.52, -720, -40], [0.78, -810, -105], [1.15, -840, -118]],
          rotate: [[0, 0], [0.08, -8], [0.26, -32], [0.52, -58], [0.78, -70], [1.15, -74]],
          scale: [[0, 1, 1], [0.26, 1.05, 0.94], [0.52, 1, 0.9], [1.15, 0.96, 0.88]]
        }, 1.15)
      }
    };
    animations.win = {
      bones: {
        body: {
          translate: sampleLoop(function (p) { return [0, 46 * Math.abs(Math.sin(p * 1.5))]; }, ['x', 'y'], 1.1),
          rotate: sampleLoop(function (p) { return [3.5 * Math.sin(p * 1.5)]; }, ['value'], 1.1),
          scale: sampleLoop(function (p) { return [1 + 0.02 * Math.sin(p * 3), 1 + 0.03 * Math.cos(p * 3)]; }, ['x', 'y'], 1.1)
        }
      }
    };
    return animations;
  }

  function buildCardBlueprint(spine, hero, image) {
    var canvas = drawHeroCard(hero, image);
    var atlasText = buildCardAtlasText(CARD_WIDTH, CARD_HEIGHT);
    var skeleton = {
      skeleton: {
        hash: 'hero-card-' + hero.id,
        spine: '4.2.42',
        x: -CARD_WIDTH / 2,
        y: 0,
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        images: './'
      },
      bones: [
        { name: 'root', x: 0, y: 0 },
        { name: 'body', parent: 'root', x: 0, y: 0 }
      ],
      slots: [{ name: 'card', bone: 'body', attachment: 'card' }],
      skins: [{
        name: 'default',
        attachments: {
          card: {
            card: { x: 0, y: CARD_HEIGHT / 2, rotation: 0, width: CARD_WIDTH, height: CARD_HEIGHT }
          }
        }
      }],
      animations: buildCardAnimations()
    };
    var atlas = new spine.TextureAtlas(atlasText);
    for (var i = 0; i < atlas.pages.length; i += 1) {
      atlas.pages[i].setTexture(new spine.CanvasTexture(canvas));
    }
    var loader = new spine.AtlasAttachmentLoader(atlas);
    var json = new spine.SkeletonJson(loader);
    var data = json.readSkeletonData(skeleton);
    return { kind: 'card', skeletonData: data, image: canvas, worldHeight: CARD_HEIGHT, fit: 0.86 };
  }

  function buildCharacterBlueprint(spine, hero, data, image) {
    var atlas = new spine.TextureAtlas(data.atlas);
    for (var i = 0; i < atlas.pages.length; i += 1) {
      atlas.pages[i].setTexture(new spine.CanvasTexture(image));
    }
    var loader = new spine.AtlasAttachmentLoader(atlas);
    var json = new spine.SkeletonJson(loader);
    var skeletonData = json.readSkeletonData(data.skeleton);
    var height = (data.skeleton && data.skeleton.skeleton && data.skeleton.skeleton.height) || 2109;
    var fit = typeof data.fit === 'number' && data.fit > 0 ? data.fit : 0.9;
    return { kind: 'character', skeletonData: skeletonData, image: image, worldHeight: height, fit: fit };
  }

  // 解析一名英雄的骨架蓝图（缓存）：刘禅走切分好的骨架数据，其余英雄运行时生成战牌骨架
  function loadHeroBlueprint(spine, hero) {
    var id = hero.id;
    if (heroRigCache[id]) return heroRigCache[id];
    var task;
    if (CHARACTER_RIG_IDS[id]) {
      task = loadCharacterData(id).then(function (data) {
        if (!data || !data.atlas || !data.skeleton) throw new Error('角色骨架数据不完整');
        return loadImage(data.image).then(function (image) {
          return buildCharacterBlueprint(spine, hero, data, image);
        });
      });
    } else {
      var assets = root.WordDuelAssets;
      var url = assets && typeof assets.portrait === 'function' ? assets.portrait(hero) : (hero.portrait || '');
      task = loadImage(url)
        .then(function (image) { return image; })
        .catch(function () { return null; })
        .then(function (image) {
          if (!image && assets && typeof assets.avatar === 'function') {
            return loadImage(assets.avatar(hero)).catch(function () { return null; });
          }
          return image;
        })
        .then(function (image) {
          return buildCardBlueprint(spine, hero, image || null);
        });
    }
    // 同一英雄重新选中时复用已解析的蓝图；失败时允许下次重试
    task = task.then(function (blueprint) {
      return blueprint;
    });
    task.catch(function () {
      delete heroRigCache[id];
    });
    heroRigCache[id] = task;
    return task;
  }

  /* ------------------------------------------------------------------ */
  /* 角色实例                                                            */
  /* ------------------------------------------------------------------ */

  function createRig(spine, blueprint, hero, index, renderer) {
    var skeletonData = blueprint.skeletonData;
    var stateData = new spine.AnimationStateData(skeletonData);
    stateData.defaultMix = 0.08;
    // 仅对骨架中确实存在的动画设置过渡（角色骨架没有单段 skill，战牌骨架没有 skill1/2/3）
    var hasAnim = function (name) {
      return !!(skeletonData && typeof skeletonData.findAnimation === 'function' && skeletonData.findAnimation(name));
    };
    [
      ['attack', 'idle', 0.14], ['skill', 'idle', 0.18], ['skill1', 'idle', 0.16],
      ['skill2', 'idle', 0.18], ['skill3', 'idle', 0.2], ['hit', 'idle', 0.12],
      ['skill1', 'hit', 0.06], ['skill2', 'hit', 0.06], ['skill3', 'hit', 0.06], ['attack', 'hit', 0.06]
    ].forEach(function (pair) {
      if (hasAnim(pair[0]) && hasAnim(pair[1])) stateData.setMix(pair[0], pair[1], pair[2]);
    });
    var skeleton = new spine.Skeleton(skeletonData);
    // Spine 4.2 起 updateWorldTransform 需要显式传入 Physics 模式（update=2）
    var physics = spine.Physics && spine.Physics.update != null ? spine.Physics.update : 0;
    skeleton.setToSetupPose();
    skeleton.updateWorldTransform(physics);
    var animationState = new spine.AnimationState(stateData);
    return {
      index: index,
      heroId: hero.id,
      hero: hero,
      kind: blueprint.kind,
      physics: physics,
      worldHeight: blueprint.worldHeight,
      fit: blueprint.fit,
      skeleton: skeleton,
      state: animationState,
      renderer: renderer,
      anim: 'idle',
      startedAt: 0,
      glow: 0,
      activeUntil: 0
    };
  }

  function playRig(rig, name, options) {
    if (!rig || !rig.state) return;
    var opts = options || {};
    var loop = !!opts.loop;
    // 兼容：角色骨架没有单段 skill（只有 skill1/2/3），战牌骨架没有 skill1/2/3（只有 skill）
    if (!loop && typeof name === 'string' && name.indexOf('skill') === 0) {
      var animData = rig.skeleton && rig.skeleton.data;
      if (animData && typeof animData.findAnimation === 'function' && !animData.findAnimation(name)) {
        var fallbackName = name === 'skill' ? 'skill1' : 'skill';
        if (animData.findAnimation(fallbackName)) name = fallbackName;
      }
    }
    var entry = rig.state.setAnimation(0, name, loop);
    if (!entry) return;
    if (!loop && name !== 'ko') {
      rig.state.addAnimation(0, 'idle', true, 0);
    }
    rig.anim = name;
    rig.startedAt = stage.time;
    if (name === 'attack') {
      rig.glow = 0.7;
      rig.activeUntil = stage.time + 0.74;
    } else if (name.indexOf('skill') === 0) {
      var anim = rig.skeleton.data && typeof rig.skeleton.data.findAnimation === 'function'
        ? rig.skeleton.data.findAnimation(name)
        : null;
      var duration = anim && anim.duration ? anim.duration : 1.3;
      rig.glow = 1;
      rig.activeUntil = stage.time + Math.max(0.5, duration - 0.06);
    } else if (name === 'hit') {
      rig.glow = Math.max(rig.glow, 0.35);
      rig.activeUntil = 0;
    } else if (name === 'ko' || name === 'idle' || name === 'win') {
      rig.activeUntil = 0;
      if (name === 'idle') rig.glow = 0;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 舞台渲染                                                            */
  /* ------------------------------------------------------------------ */

  function updateFallbackArt() {
    if (!stage) return;
    var heroes = stage.heroes;
    for (var i = 0; i < 2; i += 1) {
      var el = i === 0 ? stage.fallbackP1 : stage.fallbackP2;
      var hero = heroes && heroes[i];
      if (!el || !hero) continue;
      var assets = root.WordDuelAssets;
      var url = '';
      if (assets && typeof assets.portrait === 'function') url = assets.portrait(hero);
      if (!url && assets && typeof assets.avatar === 'function') url = assets.avatar(hero);
      if (url) el.style.backgroundImage = 'url("' + url + '")';
      else el.style.backgroundImage = '';
      el.dataset.hero = hero.id;
      el.dataset.kind = 'fallback';
      el.style.setProperty('--accent', hero.accent);
      el.style.setProperty('--accent-bright', hero.bright);
      el.style.setProperty('--rgb', hero.rgb);
    }
    if (stage.stageEl) {
      stage.stageEl.style.setProperty('--battle-p1', (heroes && heroes[0] && heroes[0].accent) || '#ff9b3d');
      stage.stageEl.style.setProperty('--battle-p2', (heroes && heroes[1] && heroes[1].accent) || '#46bdf5');
      stage.stageEl.setAttribute(
        'aria-label',
        '角色对战画面：' + ((heroes && heroes[0] && heroes[0].name) || '玩家 1') + ' 对战 ' + ((heroes && heroes[1] && heroes[1].name) || '玩家 2')
      );
    }
  }

  function markStageReady(ready, failed) {
    if (!stage || !stage.stageEl) return;
    stage.stageEl.classList.toggle('is-spine-ready', !!ready);
    stage.stageEl.classList.toggle('is-spine-failed', !!failed);
    stage.stageEl.classList.toggle('is-spine-loading', !ready && !failed);
  }

  function teardownRigs() {
    if (!stage) return;
    stage.rigs = [null, null];
    stage.blueprints = [null, null];
    stage.heroIds = ['', ''];
    stage.ready = false;
  }

  function resetRigClock(rig) {
    if (!rig) return;
    rig.anim = 'idle';
    rig.glow = 0;
    rig.activeUntil = 0;
    rig.skeleton.setToSetupPose();
    rig.state.clearTracks();
    rig.state.setAnimation(0, 'idle', true);
    rig.state.update(0);
    rig.state.apply(rig.skeleton);
    rig.skeleton.updateWorldTransform(rig.physics || 0);
  }

  function resizeCanvas() {
    if (!stage || !stage.canvas || !stage.stageEl) return;
    var rect = stage.stageEl.getBoundingClientRect();
    var width = Math.max(1, Math.round(rect.width));
    var height = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(root.devicePixelRatio || 1, 1.5);
    var pixelWidth = Math.round(width * dpr);
    var pixelHeight = Math.round(height * dpr);
    if (stage.canvas.width !== pixelWidth || stage.canvas.height !== pixelHeight) {
      stage.canvas.width = pixelWidth;
      stage.canvas.height = pixelHeight;
    }
    stage.width = width;
    stage.height = height;
    stage.dpr = dpr;
  }

  function drawGround(ctx, x, groundY, hero, glow, height) {
    // 地面投影
    ctx.save();
    ctx.translate(x, groundY - 1);
    ctx.scale(1, 0.3);
    var shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, height * 0.34);
    shadow.addColorStop(0, 'rgba(2, 5, 14, 0.62)');
    shadow.addColorStop(0.6, 'rgba(2, 5, 14, 0.28)');
    shadow.addColorStop(1, 'rgba(2, 5, 14, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, height * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 英雄主色脚底光晕
    ctx.save();
    ctx.translate(x, groundY - 2);
    ctx.scale(1, 0.36);
    var aura = ctx.createRadialGradient(0, 0, 0, 0, 0, height * 0.32);
    aura.addColorStop(0, hexToRgba(hero.accent, 0.34 + glow * 0.3));
    aura.addColorStop(0.55, hexToRgba(hero.accent, 0.12 + glow * 0.14));
    aura.addColorStop(1, hexToRgba(hero.accent, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, height * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 蓄力 / 出击时的角色光柱
    if (glow > 0.02) {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(1, 0.4);
      var burst = ctx.createRadialGradient(0, 0, 0, 0, 0, height * 0.72);
      burst.addColorStop(0, hexToRgba(hero.bright, 0.4 * glow));
      burst.addColorStop(0.45, hexToRgba(hero.accent, 0.2 * glow));
      burst.addColorStop(1, hexToRgba(hero.accent, 0));
      ctx.fillStyle = burst;
      ctx.beginPath();
      ctx.arc(0, 0, height * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function renderStage() {
    if (!stage || !stage.ctx) return;
    var ctx = stage.ctx;
    var width = stage.width;
    var height = stage.height;
    if (!width || !height) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, stage.canvas.width, stage.canvas.height);
    ctx.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0);

    var rigs = stage.rigs;
    if (!rigs[0] && !rigs[1]) return;

    var groundY = height * 0.94;
    var anchors = [width * 0.235, width * 0.765];
    var facings = [1, -1];

    // 攻击方最后绘制，碰撞时压在前景
    var order = [0, 1];
    var active = rigs[0] && rigs[0].anim !== 'idle' && rigs[0].anim !== 'win' && rigs[0].anim !== 'hit' && rigs[0].anim !== 'ko' ? 0
      : rigs[1] && rigs[1].anim !== 'idle' && rigs[1].anim !== 'win' && rigs[1].anim !== 'hit' && rigs[1].anim !== 'ko' ? 1 : -1;
    if (active === 0) order = [1, 0];
    else if (active === 1) order = [0, 1];

    for (var i = 0; i < 2; i += 1) {
      var rig = rigs[i];
      if (!rig) continue;
      var displayHeight = height * rig.fit;
      drawGround(ctx, anchors[i], groundY, rig.hero, rig.glow, displayHeight * 0.62);
    }

    for (var o = 0; o < order.length; o += 1) {
      var idx = order[o];
      var current = rigs[idx];
      if (!current) continue;
      var scale = (height * current.fit) / current.worldHeight;
      ctx.save();
      ctx.translate(anchors[idx], groundY);
      ctx.scale(scale * facings[idx], -scale);
      current.renderer.draw(current.skeleton);
      ctx.restore();
    }
  }

  function tick(now) {
    if (!stage || stage.destroyed) return;
    stage.rafId = root.requestAnimationFrame(tick);
    var time = now / 1000;
    var dt = stage.lastTime ? Math.min(0.05, Math.max(0, time - stage.lastTime)) : 0.016;
    stage.lastTime = time;
    stage.time += dt;
    if (!stage.width) resizeCanvas();

    var rigs = stage.rigs;
    for (var i = 0; i < 2; i += 1) {
      var rig = rigs[i];
      if (!rig) continue;
      rig.state.update(dt);
      rig.state.apply(rig.skeleton);
      rig.skeleton.updateWorldTransform(rig.physics || 0);
      if (rig.glow > 0) rig.glow = Math.max(0, rig.glow - dt * 1.15);
      if (rig.activeUntil && stage.time > rig.activeUntil) {
        rig.activeUntil = 0;
      }
    }
    renderStage();
  }

  /* ------------------------------------------------------------------ */
  /* 事件调度                                                            */
  /* ------------------------------------------------------------------ */

  function schedule(fn, delay) {
    if (!stage) return;
    var gen = stage.gen;
    root.setTimeout(function () {
      if (!stage || stage.gen !== gen) return;
      fn();
    }, delay);
  }

  function triggerFallbackClass(index, className, duration) {
    var el = index === 0 ? stage.fallbackP1 : stage.fallbackP2;
    if (!el) return;
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
    root.setTimeout(function () {
      el.classList.remove(className);
    }, duration);
  }

  function applyAction(index, anim, options) {
    if (!stage) return;
    var rig = stage.rigs && stage.rigs[index];
    if (rig) {
      playRig(rig, anim, options);
      return;
    }
    // 降级：运行时未就绪或加载失败时，用 CSS 动画保证仍有出击 / 受击表现
    if (anim === 'attack') triggerFallbackClass(index, 'is-fallback-attack', 700);
    else if (anim.indexOf('skill') === 0) triggerFallbackClass(index, 'is-fallback-skill', anim === 'skill3' ? 1400 : anim === 'skill2' ? 1300 : 1100);
    else if (anim === 'hit') triggerFallbackClass(index, 'is-fallback-hit', 560);
    else if (anim === 'ko') triggerFallbackClass(index, 'is-fallback-ko', 1200);
    else if (anim === 'win') triggerFallbackClass(index, 'is-fallback-win', 1100);
  }

  /* ------------------------------------------------------------------ */
  /* 对外接口                                                            */
  /* ------------------------------------------------------------------ */

  function mount(options) {
    if (stage) return api;
    var opts = options || {};
    var canvas = opts.canvas;
    var stageEl = opts.stageEl || (canvas && canvas.parentNode);
    if (!canvas || !stageEl) throw new Error('对战舞台缺少画布或容器');
    var ctx = canvas.getContext('2d');
    stage = {
      canvas: canvas,
      stageEl: stageEl,
      ctx: ctx,
      fallbackP1: opts.fallbackP1 || null,
      fallbackP2: opts.fallbackP2 || null,
      width: 0,
      height: 0,
      dpr: 1,
      time: 0,
      lastTime: 0,
      rafId: 0,
      gen: 0,
      heroes: null,
      rigs: [null, null],
      blueprints: [null, null],
      heroIds: ['', ''],
      ready: false,
      runtimeReady: false,
      error: null,
      renderer: null,
      destroyed: false,
      loadSeq: 0,
      readyResolvers: []
    };
    if (root.ResizeObserver) {
      stage.resizeObserver = new root.ResizeObserver(function () {
        resizeCanvas();
      });
      stage.resizeObserver.observe(stageEl);
    }
    root.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    markStageReady(false, false);
    stage.rafId = root.requestAnimationFrame(tick);
    return api;
  }

  function resolveReady() {
    if (!stage) return;
    var list = stage.readyResolvers.splice(0, stage.readyResolvers.length);
    for (var i = 0; i < list.length; i += 1) list[i]();
  }

  function setHeroes(heroes, options) {
    if (!stage || !heroes || heroes.length < 2) return;
    var opts = options || {};
    stage.gen += 1;
    stage.heroes = [heroes[0], heroes[1]];
    updateFallbackArt();
    if (!opts.force && stage.heroIds[0] === heroes[0].id && stage.heroIds[1] === heroes[1].id && stage.ready) {
      reset();
      return;
    }
    // 切英雄时先清掉旧角色，展示降级立绘，避免出现上一任英雄的骨架
    teardownRigs();
    stage.loadSeq += 1;
    var seq = stage.loadSeq;
    stage.error = null;
    markStageReady(false, false);

    withTimeout(loadSpineRuntime(), RUNTIME_TIMEOUT_MS, 'Spine 运行时加载超时')
      .then(function (spine) {
        if (!stage || stage.loadSeq !== seq) return null;
        stage.runtimeReady = true;
        return Promise.all([
          loadHeroBlueprint(spine, stage.heroes[0]),
          loadHeroBlueprint(spine, stage.heroes[1])
        ]).then(function (blueprints) {
          if (!stage || stage.loadSeq !== seq) return null;
          if (!stage.renderer || stage.renderer.ctx !== stage.ctx) {
            stage.renderer = new spine.SkeletonRenderer(stage.ctx);
            // 启用三角形网格渲染：带权重的 mesh attachment（蒙皮权重）必须走 drawTriangles，
            // 否则会被 drawImages 跳过，导致部件缺失（关节无法渐变弯曲）。
            if ('triangleRendering' in stage.renderer) stage.renderer.triangleRendering = true;
          }
          stage.blueprints = blueprints;
          stage.rigs = [
            createRig(spine, blueprints[0], stage.heroes[0], 0, stage.renderer),
            createRig(spine, blueprints[1], stage.heroes[1], 1, stage.renderer)
          ];
          stage.heroIds = [stage.heroes[0].id, stage.heroes[1].id];
          stage.ready = true;
          stage.error = null;
          resetRigClock(stage.rigs[0]);
          resetRigClock(stage.rigs[1]);
          markStageReady(true, false);
          resolveReady();
          return true;
        });
      })
      .catch(function (error) {
        if (!stage || stage.loadSeq !== seq) return;
        stage.ready = false;
        stage.error = (error && error.message) || String(error);
        markStageReady(false, true);
        resolveReady();
      });
  }

  function reset() {
    if (!stage) return;
    stage.gen += 1;
    if (stage.rigs) {
      resetRigClock(stage.rigs[0]);
      resetRigClock(stage.rigs[1]);
    }
    [stage.fallbackP1, stage.fallbackP2].forEach(function (el) {
      if (!el || !el.classList) return;
      el.classList.remove('is-fallback-attack', 'is-fallback-skill', 'is-fallback-hit', 'is-fallback-ko', 'is-fallback-win');
    });
  }

  // skillOrTier：false / 省略 = 普攻；true = 旧版“必杀”单段；1 / 2 / 3（或 'skill1' 等）= 对应档位技能动画
  function normalizeSkillAnim(skillOrTier) {
    if (typeof skillOrTier === 'number' && skillOrTier >= 1) return 'skill' + Math.min(3, Math.floor(skillOrTier));
    if (typeof skillOrTier === 'string') {
      if (/^skill[123]$/.test(skillOrTier)) return skillOrTier;
      if (skillOrTier === 'skill') return 'skill';
    }
    return skillOrTier === true || skillOrTier === 'skill' ? 'skill' : '';
  }

  function attack(playerIndex, skillOrTier, knockout) {
    if (!stage) return;
    var index = playerIndex === 1 ? 1 : 0;
    var defender = 1 - index;
    var skillAnim = normalizeSkillAnim(skillOrTier);
    var tier = skillAnim === 'skill1' ? 1 : skillAnim === 'skill2' ? 2 : skillAnim === 'skill3' ? 3 : 0;
    var hitDelay = tier ? SKILL_TIER_HIT_DELAY[tier] : skillAnim ? 430 : 250;
    applyAction(index, skillAnim || 'attack', { loop: false });
    // 与现有演出节奏对齐：普攻约 0.25s、技能各档位在冲击帧附近命中
    schedule(function () {
      applyAction(defender, 'hit', { loop: false });
    }, hitDelay);
    if (knockout) {
      schedule(function () {
        applyAction(defender, 'ko', { loop: false });
      }, hitDelay + 150);
    }
  }

  function hit(playerIndex) {
    applyAction(playerIndex === 1 ? 1 : 0, 'hit', { loop: false });
  }

  function ko(playerIndex) {
    if (!stage) return;
    stage.gen += 0;
    var index = playerIndex === 1 ? 1 : 0;
    applyAction(index, 'ko', { loop: false });
  }

  function win(playerIndex) {
    applyAction(playerIndex === 1 ? 1 : 0, 'win', { loop: true });
  }

  function whenReady() {
    if (!stage) return Promise.resolve(false);
    if (stage.ready || stage.error) return Promise.resolve(stage.ready);
    return new Promise(function (resolve) {
      stage.readyResolvers.push(function () { resolve(stage.ready); });
    });
  }

  function getState() {
    if (!stage) return { mounted: false };
    return {
      mounted: true,
      ready: !!stage.ready,
      runtimeReady: !!stage.runtimeReady,
      error: stage.error || null,
      width: stage.width,
      height: stage.height,
      rigs: [0, 1].map(function (index) {
        var rig = stage.rigs[index];
        return {
          player: 'p' + (index + 1),
          heroId: rig ? rig.heroId : (stage.heroes && stage.heroes[index] ? stage.heroes[index].id : ''),
          kind: rig ? rig.kind : '',
          anim: rig ? rig.anim : '',
          loaded: !!rig
        };
      })
    };
  }

  var api = {
    mount: mount,
    setHeroes: setHeroes,
    reset: reset,
    attack: attack,
    hit: hit,
    ko: ko,
    win: win,
    whenReady: whenReady,
    getState: getState,
    loadSpineRuntime: loadSpineRuntime
  };

  root.WordDuelSpineStage = api;
})(window);
