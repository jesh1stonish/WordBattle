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