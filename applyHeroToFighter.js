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
  }