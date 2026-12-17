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
  const MAX_HP = 100;
  const DAMAGE_PER_HIT = 20;
  const MAX_ENTRIES = 2000;
  const MAX_WORD_LENGTH = 80;
  const MAX_MEANING_LENGTH = 160;
  const MAX_OPTIONS = 4;

  const DEFAULT_BANK = Object.freeze([
    { word: 'abandon', meaning: '放弃' },
    { word: 'ability', meaning: '能力' },
    { word: 'absorb', meaning: '吸收' },
    { word: 'accurate', meaning: '准确的' },
    { word: 'achieve', meaning: '实现' },
    { word: 'adapt', meaning: '适应' },
    { word: 'admire', meaning: '钦佩' },
    { word: 'ancient', meaning: '古代的' },
    { word: 'anxious', meaning: '焦虑的' },
    { word: 'apologize', meaning: '道歉' },
    { word: 'approach', meaning: '接近' },
    { word: 'argue', meaning: '争论' },
    { word: 'assume', meaning: '假定' },
    { word: 'attitude', meaning: '态度' },
    { word: 'benefit', meaning: '益处' },
    { word: 'brave', meaning: '勇敢的' },
    { word: 'celebrate', meaning: '庆祝' },
    { word: 'challenge', meaning: '挑战' },
    { word: 'curious', meaning: '好奇的' },
    { word: 'decide', meaning: '决定' },
    { word: 'deliver', meaning: '递送' },
    { word: 'describe', meaning: '描述' },
    { word: 'discover', meaning: '发现' },
    { word: 'effort', meaning: '努力' },
    { word: 'encourage', meaning: '鼓励' },
    { word: 'familiar', meaning: '熟悉的' },
    { word: 'generous', meaning: '慷慨的' },
    { word: 'honest', meaning: '诚实的' },
    { word: 'improve', meaning: '改善' },
    { word: 'ignore', meaning: '忽视' },
    { word: 'imagine', meaning: '想象' },
    { word: 'invent', meaning: '发明' },
    { word: 'journey', meaning: '旅程' },
    { word: 'protect', meaning: '保护' },
    { word: 'realize', meaning: '意识到' },
    { word: 'respect', meaning: '尊重' },
    { word: 'satisfy', meaning: '使满意' },
    { word: 'suggest', meaning: '建议' },
    { word: 'survive', meaning: '幸存' },
    { word: 'valuable', meaning: '宝贵的' },
    { word: 'look after', meaning: '照顾' },
    { word: 'take part in', meaning: '参加' },
    { word: 'run out of', meaning: '用完' },
    { word: 'look forward to', meaning: '期待' },
    { word: 'put off', meaning: '推迟' }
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

  function validateFields(word, meaning) {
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
    return { word: cleanWord, meaning: cleanMeaning };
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
      entries.push({ word: word, meaning: meaning });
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
      rawEntries.push({ word: checked.word, meaning: checked.meaning });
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
      return { word: item[0] == null ? '' : String(item[0]), meaning: meaning == null ? '' : String(meaning) };
    }
    if (item && typeof item === 'object') {
      const word = pickFirst(item, WORD_KEYS);
      let meaning = pickFirst(item, MEANING_KEYS);
      if (Array.isArray(meaning)) meaning = meaning.join('；');
      if (word === undefined || meaning === undefined) {
        return { error: '缺少 word 或 meaning 字段' };
      }
      return { word: String(word), meaning: String(meaning) };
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
      const checked = validateFields(parsed.word, parsed.meaning);
      if (checked.error) {
        result.errors.push({ line: index + 1, message: '第 ' + (index + 1) + ' 项：' + checked.error });
        return;
      }
      rawEntries.push({ word: checked.word, meaning: checked.meaning });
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

  /**
   * 根据词库生成题目。
   * @param {Array<{word:string, meaning:string}>} entries
   * @param {number} [count=5]
   * @param {() => number} [rng=Math.random]
   * @returns {Array<{word:string, meaning:string, options:string[], answerIndex:number}>}
   */
  function buildQuestions(entries, count, rng) {
    const total = count == null ? ROUNDS : Math.max(1, Math.floor(Number(count) || 0));
    const random = typeof rng === 'function' ? rng : Math.random;
    const cleaned = [];
    const seenWords = new Set();

    (Array.isArray(entries) ? entries : []).forEach(function (item) {
      if (!item) return;
      const word = String(item.word == null ? '' : item.word).trim();
      const meaning = String(item.meaning == null ? '' : item.meaning).trim();
      const key = normalizeWordKey(word);
      if (!word || !meaning || seenWords.has(key)) return;
      seenWords.add(key);
      cleaned.push({ word: word, meaning: meaning });
    });

    if (cleaned.length < 2) return [];
    const meaningfulKeys = new Set(cleaned.map(function (item) { return normalizeMeaningKey(item.meaning); }));
    if (meaningfulKeys.size < 2) return [];

    const words = sampleQuestionWords(cleaned, total, random);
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
        word: entry.word,
        meaning: entry.meaning,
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
    MAX_HP: MAX_HP,
    DAMAGE_PER_HIT: DAMAGE_PER_HIT,
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_WORD_LENGTH: MAX_WORD_LENGTH,
    MAX_MEANING_LENGTH: MAX_MEANING_LENGTH,
    MAX_OPTIONS: MAX_OPTIONS,
    DEFAULT_BANK: DEFAULT_BANK,
    shuffle: shuffle,
    dedupeEntries: dedupeEntries,
    isUsableBank: isUsableBank,
    parseEntries: parseEntries,
    buildQuestions: buildQuestions,
    determineWinner: determineWinner
  };
});
