const DEVANAGARI_REGEX = /[\u0900-\u0963\u0970-\u097F]/;
const ROMAN_REGEX = /[a-zA-Z]/;

export function isDevanagariWord(word) {
  return DEVANAGARI_REGEX.test(word) && !ROMAN_REGEX.test(word);
}

export function isRomanWord(word) {
  return ROMAN_REGEX.test(word) && !DEVANAGARI_REGEX.test(word);
}

const ENGLISH_CONTRACTION_REGEX = /^[a-zA-Z]+'(s|t|re|ve|ll|d|m)$/i;
const ENGLISH_SUFFIX_REGEX = /^[a-zA-Z]{3,}(tion|sion|ment|ness|ship|able|ible|fully|ously|ively|ing|ings)$/i;
const ENGLISH_CLUSTER_REGEX = /(ck|qu|ght|str|spr|scr|spl|thr|phl|chr|dge|tch)/i;
const ENGLISH_CONSONANT_Y_END_REGEX = /[bcdfghjklmnpqrstvwxz]y$/i;
const ALL_CAPS_ACRONYM_REGEX = /^[A-Z]{2,6}$/;

/**
 * Returns true if an unlisted Roman word has English morphology, acronym casing,
 * or non-Indo-Aryan phonotactics where we should safely fall back to the original word.
 */
export function shouldFallbackToOriginalRoman(word) {
  if (!word || word.length <= 1) return true;
  if (ALL_CAPS_ACRONYM_REGEX.test(word)) return true;
  if (ENGLISH_CONTRACTION_REGEX.test(word)) return true;
  if (ENGLISH_SUFFIX_REGEX.test(word)) return true;
  if (ENGLISH_CLUSTER_REGEX.test(word)) return true;
  if (ENGLISH_CONSONANT_Y_END_REGEX.test(word)) return true;
  // Must contain at least one standard vowel (a, e, i, o, u) to form valid Devanagari syllables
  if (!/[aeiou]/i.test(word)) return true;
  // Words with 4+ consecutive consonants are unlikely to be clean Romanized Nepali/Hindi
  if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(word)) return true;
  return false;
}

const ROMAN_CONSONANTS = [
  ['ksh', 'क्ष'],
  ['chh', 'छ'],
  ['gy', 'ज्ञ'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['ng', 'ङ'],
  ['ch', 'च'],
  ['jh', 'झ'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['ph', 'फ'],
  ['bh', 'भ'],
  ['sh', 'श'],
  ['tr', 'त्र'],
  ['k', 'क'],
  ['g', 'ग'],
  ['j', 'ज'],
  ['t', 'त'],
  ['d', 'द'],
  ['n', 'न'],
  ['p', 'प'],
  ['f', 'फ'],
  ['b', 'ब'],
  ['m', 'म'],
  ['y', 'य'],
  ['r', 'र'],
  ['l', 'ल'],
  ['v', 'व'],
  ['w', 'व'],
  ['s', 'स'],
  ['h', 'ह'],
  ['x', 'छ'],
  ['z', 'ज'],
];

const ROMAN_VOWELS = [
  // [roman, standaloneVowel, matraAfterConsonant]
  ['aa', 'आ', 'ा'],
  ['ai', 'ऐ', 'ै'],
  ['au', 'औ', 'ौ'],
  ['ee', 'ई', 'ी'],
  ['ii', 'ई', 'ी'],
  ['oo', 'ऊ', 'ू'],
  ['uu', 'ऊ', 'ू'],
  ['ri', 'ऋ', 'ृ'],
  ['a', 'अ', ''],
  ['i', 'इ', 'ि'],
  ['u', 'उ', 'ु'],
  ['e', 'ए', 'े'],
  ['o', 'ओ', 'ो'],
];

/**
 * Rule-based Roman -> Devanagari phonetic mapper.
 * Falls back to the original word if any character cannot be cleanly mapped.
 */
export function romanToDevanagariRule(word) {
  try {
    const lower = word.toLowerCase();
    if (!lower) return word;

    let result = '';
    let i = 0;

    while (i < lower.length) {
      let matchedConsonant = null;
      for (const entry of ROMAN_CONSONANTS) {
        if (lower.startsWith(entry[0], i)) {
          matchedConsonant = entry;
          break;
        }
      }

      if (matchedConsonant) {
        const [romanCons, devCons] = matchedConsonant;
        i += romanCons.length;

        let matchedVowel = null;
        for (const vEntry of ROMAN_VOWELS) {
          if (lower.startsWith(vEntry[0], i)) {
            matchedVowel = vEntry;
            break;
          }
        }

        if (matchedVowel) {
          const [romanVowel, , matra] = matchedVowel;
          i += romanVowel.length;
          if (romanVowel === 'a' && i === lower.length && lower.length > 2) {
            result += devCons + 'ा';
          } else {
            result += devCons + matra;
          }
        } else if (i < lower.length) {
          result += devCons + '्';
        } else {
          result += devCons;
        }
        continue;
      }

      let matchedStandaloneVowel = null;
      for (const vEntry of ROMAN_VOWELS) {
        if (lower.startsWith(vEntry[0], i)) {
          matchedStandaloneVowel = vEntry;
          break;
        }
      }

      if (matchedStandaloneVowel) {
        result += matchedStandaloneVowel[1];
        i += matchedStandaloneVowel[0].length;
        continue;
      }

      // Unmapped character (e.g. 'c' alone or 'q') -> fall back to original word
      return word;
    }

    return result || word;
  } catch {
    return word;
  }
}

const DEV_STANDALONE_VOWELS = {
  'अ': 'a',
  'आ': 'aa',
  'इ': 'i',
  'ई': 'i',
  'उ': 'u',
  'ऊ': 'u',
  'ऋ': 'ri',
  'ए': 'e',
  'ऐ': 'ai',
  'ओ': 'o',
  'औ': 'au',
};

const DEV_CONSONANTS = {
  'क': 'k',
  'ख': 'kh',
  'ग': 'g',
  'घ': 'gh',
  'ङ': 'ng',
  'च': 'ch',
  'छ': 'chh',
  'ज': 'j',
  'झ': 'jh',
  'ञ': 'ny',
  'ट': 't',
  'ठ': 'th',
  'ड': 'd',
  'ढ': 'dh',
  'ण': 'n',
  'त': 't',
  'थ': 'th',
  'द': 'd',
  'ध': 'dh',
  'न': 'n',
  'प': 'p',
  'फ': 'ph',
  'ब': 'b',
  'भ': 'bh',
  'म': 'm',
  'य': 'y',
  'र': 'r',
  'ल': 'l',
  'व': 'w',
  'श': 'sh',
  'ष': 'sh',
  'स': 's',
  'ह': 'h',
};

const DEV_MATRAS = {
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'u',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
};

const DEV_MODIFIERS = {
  'ं': 'n',
  'ँ': 'n',
  'ः': 'h',
};

const DEV_DIGITS = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const HALANT = '्';
const NUKTA = '़';

/**
 * Rule-based Devanagari -> Roman phonetic mapper.
 * Falls back to the original word if conversion fails.
 */
export function devanagariToRomanRule(word) {
  try {
    const chars = Array.from(word);
    let result = '';
    let i = 0;

    while (i < chars.length) {
      const ch = chars[i];

      if (ch === NUKTA) {
        i += 1;
        continue;
      }

      if (DEV_DIGITS[ch] !== undefined) {
        result += DEV_DIGITS[ch];
        i += 1;
        continue;
      }

      if (DEV_STANDALONE_VOWELS[ch] !== undefined) {
        result += DEV_STANDALONE_VOWELS[ch];
        i += 1;
        continue;
      }

      if (DEV_MODIFIERS[ch] !== undefined) {
        result += DEV_MODIFIERS[ch];
        i += 1;
        continue;
      }

      if (DEV_CONSONANTS[ch] !== undefined) {
        const base = DEV_CONSONANTS[ch];
        let nextIdx = i + 1;
        if (chars[nextIdx] === NUKTA) {
          nextIdx += 1;
        }

        const nextChar = chars[nextIdx];

        if (nextChar === HALANT) {
          result += base;
          i = nextIdx + 1;
          continue;
        }

        if (nextChar !== undefined && DEV_MATRAS[nextChar] !== undefined) {
          result += base + DEV_MATRAS[nextChar];
          i = nextIdx + 1;
          continue;
        }

        const isAtEnd = nextIdx >= chars.length;
        if (isAtEnd && chars.length > 1) {
          result += base;
        } else {
          result += base + 'a';
        }
        i = nextIdx;
        continue;
      }

      result += ch;
      i += 1;
    }

    return result || word;
  } catch {
    return word;
  }
}
