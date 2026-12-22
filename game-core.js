/*
 * 单词对决 · 核心逻辑
 * 同时支持浏览器（window.WordDuelCore）与 Node.js（require）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WordDuelCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ROUNDS = 5;
  const ROUND_TIME_MS = 3000;
  const SPELL_ROUND_TIME_MS = 5000;
  const MODE_TIME_MS = Object.freeze({ meaning: ROUND_TIME_MS, spell: SPELL_ROUND_TIME_MS });
  const MAX_HP = 100;
  const DAMAGE_PER_HIT = 20;
  const MAX_ENTRIES = 2000;
  const MAX_WORD_LENGTH = 80;
  const MAX_MEANING_LENGTH = 160;
  const MAX_OPTIONS = 4;
  const MAX_PHONETIC_LENGTH = 60;
  const MAX_POS_LENGTH = 24;

  const DEFAULT_BANK = Object.freeze([
    { word: 'abandon', meaning: '放弃', phonetic: '/əˈbændən/', pos: 'v.' },
    { word: 'ability', meaning: '能力', phonetic: '/əˈbɪləti/', pos: 'n.' },
    { word: 'absorb', meaning: '吸收', phonetic: '/əbˈzɔːb/', pos: 'v.' },
    { word: 'accurate', meaning: '准确的', phonetic: '/ˈækjərət/', pos: 'adj.' },
    { word: 'achieve', meaning: '实现', phonetic: '/əˈtʃiːv/', pos: 'v.' },
    { word: 'adapt', meaning: '适应', phonetic: '/əˈdæpt/', pos: 'v.' },
    { word: 'admire', meaning: '钦佩', phonetic: '/ədˈmaɪə(r)/', pos: 'v.' },
    { word: 'ancient', meaning: '古代的', phonetic: '/ˈeɪnʃənt/', pos: 'adj.' },
    { word: 'anxious', meaning: '焦虑的', phonetic: '/ˈæŋkʃəs/', pos: 'adj.' },
    { word: 'apologize', meaning: '道歉', phonetic: '/əˈpɒlədʒaɪz/', pos: 'v.' },
    { word: 'approach', meaning: '接近', phonetic: '/əˈprəʊtʃ/', pos: 'v.' },
    { word: 'argue', meaning: '争论', phonetic: '/ˈɑːɡjuː/', pos: 'v.' },
    { word: 'assume', meaning: '假定', phonetic: '/əˈsjuːm/', pos: 'v.' },
    { word: 'attitude', meaning: '态度', phonetic: '/ˈætɪtjuːd/', pos: 'n.' },
    { word: 'benefit', meaning: '益处', phonetic: '/ˈbenɪfɪt/', pos: 'n.' },
    { word: 'brave', meaning: '勇敢的', phonetic: '/breɪv/', pos: 'adj.' },
    { word: 'celebrate', meaning: '庆祝', phonetic: '/ˈselɪbreɪt/', pos: 'v.' },
    { word: 'challenge', meaning: '挑战', phonetic: '/ˈtʃælɪndʒ/', pos: 'n.' },
    { word: 'curious', meaning: '好奇的', phonetic: '/ˈkjʊəriəs/', pos: 'adj.' },
    { word: 'decide', meaning: '决定', phonetic: '/dɪˈsaɪd/', pos: 'v.' },
    { word: 'deliver', meaning: '递送', phonetic: '/dɪˈlɪvə(r)/', pos: 'v.' },
    { word: 'describe', meaning: '描述', phonetic: '/dɪˈskraɪb/', pos: 'v.' },
    { word: 'discover', meaning: '发现', phonetic: '/dɪˈskʌvə(r)/', pos: 'v.' },
    { word: 'effort', meaning: '努力', phonetic: '/ˈefət/', pos: 'n.' },
    { word: 'encourage', meaning: '鼓励', phonetic: '/ɪnˈkʌrɪdʒ/', pos: 'v.' },
    { word: 'familiar', meaning: '熟悉的', phonetic: '/fəˈmɪliə(r)/', pos: 'adj.' },
    { word: 'generous', meaning: '慷慨的', phonetic: '/ˈdʒenərəs/', pos: 'adj.' },
    { word: 'honest', meaning: '诚实的', phonetic: '/ˈɒnɪst/', pos: 'adj.' },
    { word: 'improve', meaning: '改善', phonetic: '/ɪmˈpruːv/', pos: 'v.' },
    { word: 'ignore', meaning: '忽视', phonetic: '/ɪɡˈnɔː(r)/', pos: 'v.' },
    { word: 'imagine', meaning: '想象', phonetic: '/ɪˈmædʒɪn/', pos: 'v.' },
    { word: 'invent', meaning: '发明', phonetic: '/ɪnˈvent/', pos: 'v.' },
    { word: 'journey', meaning: '旅程', phonetic: '/ˈdʒɜːni/', pos: 'n.' },
    { word: 'protect', meaning: '保护', phonetic: '/prəˈtekt/', pos: 'v.' },
    { word: 'realize', meaning: '意识到', phonetic: '/ˈriːəlaɪz/', pos: 'v.' },
    { word: 'respect', meaning: '尊重', phonetic: '/rɪˈspekt/', pos: 'v.' },
    { word: 'satisfy', meaning: '使满意', phonetic: '/ˈsætɪsfaɪ/', pos: 'v.' },
    { word: 'suggest', meaning: '建议', phonetic: '/səˈdʒest/', pos: 'v.' },
    { word: 'survive', meaning: '幸存', phonetic: '/səˈvaɪv/', pos: 'v.' },
    { word: 'valuable', meaning: '宝贵的', phonetic: '/ˈvæljuəbl/', pos: 'adj.' },
    { word: 'look after', meaning: '照顾', phonetic: '/lʊk ˈɑːftə(r)/', pos: 'phr.' },
    { word: 'take part in', meaning: '参加', phonetic: '/teɪk pɑːt ɪn/', pos: 'phr.' },
    { word: 'run out of', meaning: '用完', phonetic: '/rʌn aʊt əv/', pos: 'phr.' },
    { word: 'look forward to', meaning: '期待', phonetic: '/lʊk ˈfɔːwəd tuː/', pos: 'phr.' },
    { word: 'put off', meaning: '推迟', phonetic: '/pʊt ɒf/', pos: 'phr.' }
  ]);

  /* ------------------------------------------------------------------ */
  /* 通用小工具                                                          */
  /* ------------------------------------------------------------------ */

  function shuffle(list, rng) {
    const random = typeof rng === 'function' ? rng : Math.random;
    const array = list.slice();
    for (let i = array.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = array[i];
      array[i] = array[j];
      array[j] = tmp;
    }
    return array;
  }

  function stripBom(text) {
    return String(text == null ? '' : text).replace(/^\uFEFF/, '');
  }

  function normalizeWordKey(word) {
    return String(word == null ? '' : word).trim().toLowerCase();
  }

  function normalizeMeaningKey(meaning) {
    return String(meaning == null ? '' : meaning).trim().toLowerCase();
  }

  function normalizePhonetic(value) {
    let text = String(value == null ? '' : value).trim().replace(/／/g, '/').replace(/\s+/g, ' ');
    if (!text) return '';
    if (text[0] !== '/') text = '/' + text;
    if (text[text.length - 1] !== '/') text += '/';
    return text;
  }

  function normalizePos(value) {
    return String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
  }

  function validateFields(word, meaning, phonetic, pos) {
    const cleanWord = String(word == null ? '' : word).trim();
    const cleanMeaning = String(meaning == null ? '' : meaning).trim();
    if (!cleanWord || !cleanMeaning) {
      return { error: '缺少单词或释义' };
    }
    if (cleanWord.length > MAX_WORD_LENGTH) {
      return { error: '单词过长（最多 ' + MAX_WORD_LENGTH + ' 个字符）' };
    }
    if (cleanMeaning.length > MAX_MEANING_LENGTH) {
      return { error: '释义过长（最多 ' + MAX_MEANING_LENGTH + ' 个字符）' };
    }
    const cleanPhonetic = normalizePhonetic(phonetic);
    const cleanPos = normalizePos(pos);
    if (cleanPhonetic.length > MAX_PHONETIC_LENGTH) {
      return { error: '音标过长（最多 ' + MAX_PHONETIC_LENGTH + ' 个字符）' };
    }
    if (cleanPos.length > MAX_POS_LENGTH) {
      return { error: '词性过长（最多 ' + MAX_POS_LENGTH + ' 个字符）' };
    }
    return { word: cleanWord, meaning: cleanMeaning, phonetic: cleanPhonetic, pos: cleanPos };
  }

  function buildEntry(fields) {
    const entry = { word: fields.word, meaning: fields.meaning };
    if (fields.phonetic) entry.phonetic = fields.phonetic;
    if (fields.pos) entry.pos = fields.pos;
    return entry;
  }

  /* ------------------------------------------------------------------ */
  /* 词库解析                                                            */
  /* ------------------------------------------------------------------ */

  const DELIMITERS = new Set(['\t', '|', '｜', ',', '，', ';', '；', ':', '：']);
  const HEADER_WORDS = new Set(['word', 'words', '单词', '英文', 'english', 'term']);
  const HEADER_MEANINGS = new Set([
    'meaning', 'meanings', '释义', '意思', '中文', '中文释义', '翻译', 'definition', 'translation', 'explanation'
  ]);
  const WORD_KEYS = ['word', 'term', 'english', 'en', '单词', '英文'];
  const MEANING_KEYS = ['meaning', 'definition', 'translation', 'explanation', 'zh', 'cn', '释义', '意思', '中文', '翻译'];
  const PHONETIC_KEYS = ['phonetic', 'phonetics', 'ipa', '音标'];
  const POS_KEYS = ['pos', 'partOfSpeech', 'part_of_speech', '词性'];
  const MEANING_SPLIT = /[,，;；|｜\t]/;

  /**
   * 找到第一个不在引号内的分隔符；如果引号不配对，则退回第一个分隔符。
   */
  function findDelimiter(line) {
    let inQuotes = false;
    let fallback = -1;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }
      if (DELIMITERS.has(ch)) {
        if (fallback === -1) fallback = i;
        if (!inQuotes) return i;
      }
    }
    return fallback;
  }

  function unquoteField(value) {
    let field = String(value == null ? '' : value).trim();
    if (field.length >= 2) {
      const first = field[0];
      const last = field[field.length - 1];
      const pairs = [['"', '"'], ['“', '”'], ["'", "'"]];
      for (let i = 0; i < pairs.length; i += 1) {
        if (first === pairs[i][0] && last === pairs[i][1]) {
          field = field.slice(1, -1).trim();
          break;
        }
      }
    }
    return field.replace(/""/g, '"').trim();
  }

  function parseLine(line) {
    const index = findDelimiter(line);
    if (index < 0) return null;
    const word = unquoteField(line.slice(0, index));
    const meaning = unquoteField(line.slice(index + 1));
    if (!word || !meaning) return null;
    return { word: word, meaning: meaning };
  }

  function isHeader(parsed) {
    const word = normalizeWordKey(parsed.word);
    const firstMeaningToken = normalizeMeaningKey(String(parsed.meaning).split(MEANING_SPLIT)[0]);
    return HEADER_WORDS.has(word) && HEADER_MEANINGS.has(firstMeaningToken);
  }

  function dedupeEntries(list) {
    const seen = new Set();
    const entries = [];
    let duplicates = 0;
    (Array.isArray(list) ? list : []).forEach(function (item) {
      if (!item) return;
      const word = String(item.word == null ? '' : item.word).trim();
      const meaning = String(item.meaning == null ? '' : item.meaning).trim();
      const key = normalizeWordKey(word);
      if (!word || !meaning) return;
      if (seen.has(key)) {
        duplicates += 1;
        return;
      }
      seen.add(key);
      entries.push(buildEntry({
        word: word,
        meaning: meaning,
        phonetic: normalizePhonetic(item.phonetic),
        pos: normalizePos(item.pos)
      }));
    });
    return { entries: entries, duplicates: duplicates };
  }

  function isUsableBank(entries) {
    if (!Array.isArray(entries)) return false;
    const words = new Set();
    const meanings = new Set();
    entries.forEach(function (item) {
      if (!item) return;
      const word = normalizeWordKey(item.word);
      const meaning = normalizeMeaningKey(item.meaning);
      if (!word || !meaning) return;
      words.add(word);
      meanings.add(meaning);
    });
    return words.size >= 2 && meanings.size >= 2;
  }

  function parseEntries(raw) {
    const text = stripBom(typeof raw === 'string' ? raw : String(raw == null ? '' : raw)).replace(/\r\n?/g, '\n');
    const result = { entries: [], errors: [], duplicates: 0, format: 'lines' };
    const trimmed = text.trim();
    if (!trimmed) return result;

    if (trimmed[0] === '[' || trimmed[0] === '{') {
      return parseJsonEntries(trimmed);
    }

    const rawEntries = [];
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) continue;
      const parsed = parseLine(line);
      if (!parsed) {
        result.errors.push({ line: i + 1, message: '无法识别为「单词, 释义」' });
        continue;
      }
      if (isHeader(parsed)) continue;
      const checked = validateFields(parsed.word, parsed.meaning);
      if (checked.error) {
        result.errors.push({ line: i + 1, message: checked.error });
        continue;
      }
      rawEntries.push(buildEntry(checked));
    }

    const deduped = dedupeEntries(rawEntries);
    result.entries = deduped.entries;
    result.duplicates = deduped.duplicates;
    return result;
  }

  function pickFirst(object, keys) {
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (Object.prototype.hasOwnProperty.call(object, key) && object[key] != null && String(object[key]).trim() !== '') {
        return object[key];
      }
    }
    return undefined;
  }

  function looksLikeEntry(object) {
    return pickFirst(object, WORD_KEYS) !== undefined && pickFirst(object, MEANING_KEYS) !== undefined;
  }

  function parseJsonItem(item) {
    if (Array.isArray(item)) {
      if (item.length < 2) return { error: '需要 [单词, 释义] 两个字段' };
      let meaning = item.length > 2 ? item.slice(1).join(', ') : item[1];
      if (meaning && typeof meaning === 'object' && !Array.isArray(meaning)) {
        const nested = pickFirst(meaning, MEANING_KEYS);
        if (nested !== undefined) meaning = nested;
      }
      if (Array.isArray(meaning)) meaning = meaning.join('；');
      return {
        word: item[0] == null ? '' : String(item[0]),
        meaning: meaning == null ? '' : String(meaning),
        phonetic: item[2] == null ? '' : String(item[2]),
        pos: item[3] == null ? '' : String(item[3])
      };
    }
    if (item && typeof item === 'object') {
      const word = pickFirst(item, WORD_KEYS);
      let meaning = pickFirst(item, MEANING_KEYS);
      if (Array.isArray(meaning)) meaning = meaning.join('；');
      if (word === undefined || meaning === undefined) {
        return { error: '缺少 word 或 meaning 字段' };
      }
      const phonetic = pickFirst(item, PHONETIC_KEYS);
      const pos = pickFirst(item, POS_KEYS);
      return {
        word: String(word),
        meaning: String(meaning),
        phonetic: phonetic === undefined ? '' : String(phonetic),
        pos: pos === undefined ? '' : String(pos)
      };
    }
    return { error: '每个条目需要是对象或 [单词, 释义] 数组' };
  }

  function parseJsonEntries(text) {
    const result = { entries: [], errors: [], duplicates: 0, format: 'json' };
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      result.errors.push({ line: 1, message: 'JSON 格式错误，请检查括号、引号和逗号' });
      return result;
    }

    let items = null;
    if (Array.isArray(data)) {
      items = data;
    } else if (data && typeof data === 'object') {
      if (looksLikeEntry(data)) {
        items = [data];
      } else if (Array.isArray(data.words)) {
        items = data.words;
      } else if (Array.isArray(data.entries)) {
        items = data.entries;
      } else if (Array.isArray(data.items)) {
        items = data.items;
      } else {
        items = Object.keys(data).map(function (key) {
          return [key, data[key]];
        });
      }
    } else {
      result.errors.push({ line: 1, message: 'JSON 需要是对象或数组' });
      return result;
    }

    const rawEntries = [];
    items.forEach(function (item, index) {
      const parsed = parseJsonItem(item);
      if (parsed.error) {
        result.errors.push({ line: index + 1, message: '第 ' + (index + 1) + ' 项：' + parsed.error });
        return;
      }
      if (index === 0 && isHeader({ word: parsed.word, meaning: parsed.meaning })) return;
      const checked = validateFields(parsed.word, parsed.meaning, parsed.phonetic, parsed.pos);
      if (checked.error) {
        result.errors.push({ line: index + 1, message: '第 ' + (index + 1) + ' 项：' + checked.error });
        return;
      }
      rawEntries.push(buildEntry(checked));
    });

    const deduped = dedupeEntries(rawEntries);
    result.entries = deduped.entries;
    result.duplicates = deduped.duplicates;
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* 出题与胜负判定                                                      */
  /* ------------------------------------------------------------------ */

  function sampleQuestionWords(bank, count, rng) {
    const selected = [];
    let pool = [];
    while (selected.length < count) {
      if (pool.length === 0) pool = shuffle(bank, rng);
      let next = pool.pop();
      const last = selected[selected.length - 1];
      if (last && normalizeWordKey(next.word) === normalizeWordKey(last.word)) {
        if (pool.length > 0) {
          const alternative = pool.pop();
          pool.push(next);
          next = alternative;
        } else {
          const alternatives = bank.filter(function (entry) {
            return normalizeWordKey(entry.word) !== normalizeWordKey(last.word);
          });
          if (alternatives.length > 0) {
            const index = Math.min(alternatives.length - 1, Math.floor(rng() * alternatives.length));
            next = alternatives[index];
          }
        }
      }
      selected.push(next);
    }
    return selected;
  }

  /* ------------------------------------------------------------------ */
  /* 拼写补全题目：给出释义与音标，隐藏单词中一段连续字母，四选一补全    */
  /* ------------------------------------------------------------------ */

  const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';
  const LETTER_RE = /[a-z]/i;
  // 常见易混字母：优先用形近/音近字母做干扰项
  const CONFUSIONS = {
    a: 'eio', e: 'ai', i: 'ey', o: 'au', u: 'o', y: 'ie',
    b: 'pd', d: 'bt', p: 'bd', q: 'g', g: 'qjc', c: 'ks', k: 'c',
    s: 'cz', z: 's', m: 'n', n: 'm', l: 'r', r: 'l', t: 'd', f: 'v',
    v: 'f', w: 'v', h: 'n', j: 'g'
  };

  function randomUnit(rng) {
    const value = Number(rng());
    if (!isFinite(value) || value <= 0) return 0;
    if (value >= 1) return 0.999999999;
    return value;
  }

  function letterRuns(word) {
    const runs = [];
    let start = -1;
    for (let i = 0; i < word.length; i += 1) {
      if (LETTER_RE.test(word[i])) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        runs.push({ start: start, length: i - start });
        start = -1;
      }
    }
    if (start >= 0) runs.push({ start: start, length: word.length - start });
    return runs;
  }

  // 按正确片段的字母大小写形态（全大写 / 首字母大写 / 小写）套用干扰项
  function applyLetterCase(template, letters) {
    let out = '';
    for (let i = 0; i < letters.length; i += 1) {
      const sample = template[i] || template[template.length - 1] || '';
      const upper = sample && sample === sample.toUpperCase() && sample !== sample.toLowerCase();
      out += upper ? letters[i].toUpperCase() : letters[i].toLowerCase();
    }
    return out;
  }

  function shiftLetter(ch, delta) {
    const index = ALPHABET.indexOf(String(ch).toLowerCase());
    if (index < 0) return ch;
    return ALPHABET[(index + delta + ALPHABET.length) % ALPHABET.length];
  }

  /**
   * 在单词里随机挑 1 个字母作为空缺；短语只在同一个单词内部挖空，不跨空格。
   * 只空 1 个字母，配合四选一降低拼写负担。
   */
  function pickBlank(word, rng) {
    const runs = letterRuns(word);
    if (runs.length === 0) {
      // 极端词条（不含英文字母）：退化为隐藏 1 个字符
      const start = Math.min(word.length - 1, Math.floor(randomUnit(rng) * word.length));
      return { start: Math.max(0, start), length: 1 };
    }
    const totalLetters = runs.reduce(function (sum, run) { return sum + run.length; }, 0);
    let pick = Math.floor(randomUnit(rng) * totalLetters);
    for (let i = 0; i < runs.length; i += 1) {
      const run = runs[i];
      if (pick < run.length) return { start: run.start + pick, length: 1 };
      pick -= run.length;
    }
    return { start: runs[0].start, length: 1 };
  }

  function buildSpellingDistractors(word, blankStart, blankLength, rng) {
    const correct = word.slice(blankStart, blankStart + blankLength);
    const needs = MAX_OPTIONS - 1;
    const seen = new Set([correct.toLowerCase()]);
    const distractors = [];

    function consider(raw) {
      if (distractors.length >= needs) return;
      if (typeof raw !== 'string' || raw.length !== blankLength) return;
      const normalized = raw.toLowerCase();
      if (!/^[a-z]+$/.test(normalized) || seen.has(normalized)) return;
      seen.add(normalized);
      distractors.push(applyLetterCase(correct, normalized));
    }

    const chars = correct.toLowerCase().split('');
    const candidates = [];
    if (/^[a-z]+$/.test(correct.toLowerCase())) {
      for (let i = 0; i < chars.length; i += 1) {
        const ch = chars[i];
        const confusions = CONFUSIONS[ch] || '';
        for (let j = 0; j < confusions.length; j += 1) {
          const copy = chars.slice();
          copy[i] = confusions[j];
          candidates.push(copy.join(''));
        }
        [-1, 1, -2, 2].forEach(function (delta) {
          const copy = chars.slice();
          copy[i] = shiftLetter(ch, delta);
          candidates.push(copy.join(''));
        });
      }
      if (chars.length > 1) {
        candidates.push(chars.slice().reverse().join(''));
        for (let i = 0; i < chars.length - 1; i += 1) {
          if (chars[i] === chars[i + 1]) continue;
          const copy = chars.slice();
          const tmp = copy[i];
          copy[i] = copy[i + 1];
          copy[i + 1] = tmp;
          candidates.push(copy.join(''));
        }
      }
      shuffle(candidates, rng).forEach(consider);
    }

    // 干扰项不足时用随机字母补齐，保证始终有 3 个互不相同且不同于正确答案的选项
    let guard = 0;
    while (distractors.length < needs && guard < 200) {
      guard += 1;
      let raw = '';
      for (let i = 0; i < blankLength; i += 1) {
        raw += ALPHABET[Math.floor(randomUnit(rng) * ALPHABET.length)];
      }
      consider(raw);
    }
    // 确定性兜底（正常流程不会走到这里）
    if (distractors.length < needs) {
      const letters = ALPHABET.split('');
      if (blankLength === 1) {
        for (let i = 0; i < letters.length && distractors.length < needs; i += 1) consider(letters[i]);
      } else {
        for (let i = 0; i < letters.length && distractors.length < needs; i += 1) {
          for (let j = 0; j < letters.length && distractors.length < needs; j += 1) {
            consider(letters[i] + letters[j]);
          }
        }
      }
    }
    return distractors;
  }

  function buildSpellQuestion(entry, rng) {
    const blank = pickBlank(entry.word, rng);
    const correct = entry.word.slice(blank.start, blank.start + blank.length);
    const distractors = buildSpellingDistractors(entry.word, blank.start, blank.length, rng);
    const optionObjects = shuffle(
      [{ text: correct, correct: true }].concat(distractors.map(function (text) {
        return { text: text, correct: false };
      })),
      rng
    );
    return {
      mode: 'spell',
      word: entry.word,
      meaning: entry.meaning,
      phonetic: entry.phonetic,
      pos: entry.pos,
      blank: { start: blank.start, length: blank.length },
      options: optionObjects.map(function (option) { return option.text; }),
      answerIndex: optionObjects.findIndex(function (option) { return option.correct; })
    };
  }

  /**
   * 根据词库生成题目。
   * @param {Array<{word:string, meaning:string}>} entries
   * @param {number} [count=5]
   * @param {() => number} [rng=Math.random]
   * @param {{mode?: 'meaning'|'spell'}} [options] 默认 'meaning'（看单词选释义）；'spell' 为看释义/音标补全缺失字母
   * @returns {Array<object>}
   */
  function buildQuestions(entries, count, rng, options) {
    const total = count == null ? ROUNDS : Math.max(1, Math.floor(Number(count) || 0));
    const random = typeof rng === 'function' ? rng : Math.random;
    const mode = options && options.mode === 'spell' ? 'spell' : 'meaning';
    const cleaned = [];
    const seenWords = new Set();

    (Array.isArray(entries) ? entries : []).forEach(function (item) {
      if (!item) return;
      const word = String(item.word == null ? '' : item.word).trim();
      const meaning = String(item.meaning == null ? '' : item.meaning).trim();
      const key = normalizeWordKey(word);
      if (!word || !meaning || seenWords.has(key)) return;
      seenWords.add(key);
      cleaned.push({
        word: word,
        meaning: meaning,
        phonetic: normalizePhonetic(item.phonetic),
        pos: normalizePos(item.pos)
      });
    });

    if (cleaned.length < 2) return [];
    const meaningfulKeys = new Set(cleaned.map(function (item) { return normalizeMeaningKey(item.meaning); }));
    if (meaningfulKeys.size < 2) return [];

    const words = sampleQuestionWords(cleaned, total, random);
    if (mode === 'spell') {
      return words.map(function (entry) {
        return buildSpellQuestion(entry, random);
      });
    }
    return words.map(function (entry) {
      const correctKey = normalizeMeaningKey(entry.meaning);
      const usedKeys = new Set([correctKey]);
      const distractors = [];
      const candidates = shuffle(cleaned, random);
      for (let i = 0; i < candidates.length && distractors.length < MAX_OPTIONS - 1; i += 1) {
        const candidateKey = normalizeMeaningKey(candidates[i].meaning);
        if (usedKeys.has(candidateKey)) continue;
        usedKeys.add(candidateKey);
        distractors.push(candidates[i].meaning);
      }

      const optionObjects = shuffle(
        [{ text: entry.meaning, correct: true }].concat(distractors.map(function (text) {
          return { text: text, correct: false };
        })),
        random
      );

      return {
        mode: 'meaning',
        word: entry.word,
        meaning: entry.meaning,
        phonetic: entry.phonetic,
        pos: entry.pos,
        options: optionObjects.map(function (option) { return option.text; }),
        answerIndex: optionObjects.findIndex(function (option) { return option.correct; })
      };
    });
  }

  /**
   * 判定胜负。
   * 规则：HP 高者胜；HP 相同则命中次数多者胜；仍相同则抢答总用时更短者胜；双方都未命中则平局。
   * @param {Array<{hp:number, correct:number, totalTime:number}>} players
   * @returns {{winner: 0|1|null, reason: 'hp'|'correct'|'speed'|'draw'}}
   */
  function determineWinner(players) {
    if (!Array.isArray(players) || players.length < 2) return { winner: null, reason: 'draw' };
    const p1 = players[0];
    const p2 = players[1];
    if (p1.hp !== p2.hp) return { winner: p1.hp > p2.hp ? 0 : 1, reason: 'hp' };
    if (p1.correct !== p2.correct) return { winner: p1.correct > p2.correct ? 0 : 1, reason: 'correct' };
    if (!p1.correct && !p2.correct) return { winner: null, reason: 'draw' };
    const diff = p1.totalTime - p2.totalTime;
    if (Math.abs(diff) < 0.5) return { winner: null, reason: 'draw' };
    return { winner: diff < 0 ? 0 : 1, reason: 'speed' };
  }

  return {
    ROUNDS: ROUNDS,
    ROUND_TIME_MS: ROUND_TIME_MS,
    SPELL_ROUND_TIME_MS: SPELL_ROUND_TIME_MS,
    MODE_TIME_MS: MODE_TIME_MS,
    roundTimeMs: function (mode) {
      return mode === 'spell' ? SPELL_ROUND_TIME_MS : ROUND_TIME_MS;
    },
    MAX_HP: MAX_HP,
    DAMAGE_PER_HIT: DAMAGE_PER_HIT,
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_WORD_LENGTH: MAX_WORD_LENGTH,
    MAX_MEANING_LENGTH: MAX_MEANING_LENGTH,
    MAX_OPTIONS: MAX_OPTIONS,
    MAX_PHONETIC_LENGTH: MAX_PHONETIC_LENGTH,
    MAX_POS_LENGTH: MAX_POS_LENGTH,
    QUESTION_MODES: Object.freeze(['meaning', 'spell']),
    DEFAULT_BANK: DEFAULT_BANK,
    shuffle: shuffle,
    dedupeEntries: dedupeEntries,
    isUsableBank: isUsableBank,
    parseEntries: parseEntries,
    buildQuestions: buildQuestions,
    determineWinner: determineWinner
  };
});
