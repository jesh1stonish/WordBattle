(function (root) {
  'use strict';

  var MANIFEST = root.WordDuelHeroAssets || {};
  var LEGACY_PORTRAITS = root.WordDuelPortraits || {};
  var cache = {};
  var failed = {};

  function get(hero) {
    return hero && MANIFEST[hero.id] ? MANIFEST[hero.id] : null;
  }

  function resolve(hero, kind, key) {
    var entry = get(hero);
    if (!entry) return '';
    if (kind === 'audio') return (entry.audio && entry.audio[key]) || '';
    if (kind === 'skill') return (entry.skills && entry.skills[key]) || '';
    return entry[kind] || '';
  }

  // 将原始大图（assets/heroes/169.jpg）映射到 scripts/optimize-assets.mjs 生成的轻量版本：
  //   主立绘 -> assets/heroes/opt/169.jpg，缩略图 -> assets/heroes/opt/thumb-169.jpg
  // 其他路径（自定义图片、SVG data URI）原样返回。
  function optimize(url, kind) {
    if (!url) return url;
    var match = /^assets\/heroes\/([^\/]+)\.(?:jpe?g|png)$/i.exec(url);
    if (!match) return url;
    return 'assets/heroes/opt/' + (kind === 'thumb' ? 'thumb-' : '') + match[1] + '.jpg';
  }

  function rawPortrait(hero, fallbackFn) {
    var url = resolve(hero, 'portrait');
    if (!url && LEGACY_PORTRAITS[hero.name]) url = LEGACY_PORTRAITS[hero.name];
    if (!url && fallbackFn) url = fallbackFn(hero);
    return url;
  }

  function portrait(hero, fallbackFn) {
    return optimize(rawPortrait(hero, fallbackFn), 'portrait');
  }

  function thumb(hero, fallbackFn) {
    return optimize(rawPortrait(hero, fallbackFn), 'thumb');
  }

  function avatar(hero, fallbackFn) {
    var url = resolve(hero, 'avatar');
    if (!url && fallbackFn) url = fallbackFn(hero);
    return optimize(url, 'thumb');
  }

  function skillIcon(hero, skillId) {
    return resolve(hero, 'skill', skillId || 'skill');
  }

  // 按技能档位（1 / 2 / 3）取对应技能图标：优先 skill1/2/3，缺省退回旧版 skill / passive
  function skillIconForTier(hero, tier) {
    var t = Math.max(1, Math.min(3, tier || 1));
    return resolve(hero, 'skill', 'skill' + t) || resolve(hero, 'skill', 'skill') || resolve(hero, 'skill', 'passive');
  }

  function audio(hero, event) {
    return resolve(hero, 'audio', event);
  }

  function preload(hero) {
    if (!hero || cache[hero.id]) return;
    cache[hero.id] = true;
    var entry = get(hero);
    if (!entry) return;
    var urls = [portrait(hero), thumb(hero)];
    Object.keys(entry.skills || {}).forEach(function (k) { urls.push(entry.skills[k]); });
    urls.forEach(function (url) {
      if (!url || failed[url] || url.indexOf('data:') === 0) return;
      loadImage(url);
    });
  }

  function loadImage(url) {
    return new Promise(function (resolveDone) {
      var img = new Image();
      img.onload = function () { resolveDone(url); };
      img.onerror = function () { failed[url] = true; resolveDone(''); };
      img.src = url;
    });
  }

  function globalAudio(event) {
    var map = root.WordDuelGlobalAudio || {};
    return map[event] || '';
  }

  root.WordDuelAssets = {
    portrait: portrait,
    thumb: thumb,
    avatar: avatar,
    skillIcon: skillIcon,
    skillIconForTier: skillIconForTier,
    audio: audio,
    globalAudio: globalAudio,
    preload: preload
  };
})(window);
