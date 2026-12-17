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

  function portrait(hero, fallbackFn) {
    var url = resolve(hero, 'portrait');
    if (!url && LEGACY_PORTRAITS[hero.name]) url = LEGACY_PORTRAITS[hero.name];
    if (!url && fallbackFn) url = fallbackFn(hero);
    return url;
  }

  function avatar(hero, fallbackFn) {
    var url = resolve(hero, 'avatar');
    if (!url && fallbackFn) url = fallbackFn(hero);
    return url;
  }

  function skillIcon(hero, skillId) {
    return resolve(hero, 'skill', skillId || 'skill');
  }

  function audio(hero, event) {
    return resolve(hero, 'audio', event);
  }

  function preload(hero) {
    if (!hero || cache[hero.id]) return;
    cache[hero.id] = true;
    var entry = get(hero);
    if (!entry) return;
    var urls = [entry.portrait, entry.avatar];
    Object.keys(entry.skills || {}).forEach(function (k) { urls.push(entry.skills[k]); });
    urls.forEach(function (url) {
      if (!url || failed[url]) return;
      var img = new Image();
      img.onerror = function () { failed[url] = true; };
      img.src = url;
    });
  }
  function globalAudio(event) {
    var map = root.WordDuelGlobalAudio || {};
    return map[event] || '';
  }
  root.WordDuelAssets = {
    portrait: portrait,
    avatar: avatar,
    skillIcon: skillIcon,
    audio: audio,
    globalAudio: globalAudio,
    preload: preload
  };
})(window);