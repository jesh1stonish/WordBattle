  function clearFighterDecor() {
    playerEls.forEach(function (els) {
      els.fighter.classList.remove(
        'is-live', 'is-out', 'is-attacking', 'is-hit',
        'is-skill-release', 'is-skill-hit'
      );
    });
    dom.arena.classList.remove('is-skill-shake');
    dom.arena.querySelectorAll(
      '.damage-float, .attack-beam, .impact-burst, .skill-callout, .skill-fx'
    ).forEach(function (node) {
      node.remove();
    });
  }