import {
  DEVANAGARI_TO_ROMAN,
  ENGLISH_WORDS,
  ROMAN_TO_DEVANAGARI,
} from './dictionary.js';
import {
  devanagariToRomanRule,
  isDevanagariWord,
  isRomanWord,
  romanToDevanagariRule,
  shouldFallbackToOriginalRoman,
} from './rules.js';
import { translateText, translateTextAsync } from './translator.js';

export const VALID_DISPLAY_PREFERENCES = [
  'original',
  'devanagari',
  'roman',
  'english',
  'nepali',
  'hindi',
];

// Tokenization pattern matching:
// 1. URLs (http/https/www)
// 2. @mentions
// 3. Numbers / Times / Currency (e.g. 10am, 500, Rs.500, 100%)
// 4. Emojis
// 5. Devanagari words (excluding danda । ॥ and digits ०-९)
// 6. Roman words (including internal apostrophes like don't)
// 7. Whitespace
// 8. Punctuation / Symbols
const TOKEN_REGEX =
  /(https?:\/\/[^\s]*[^\s.,!?;:)\]]|https?:\/\/[^\s]+|www\.[^\s]*[^\s.,!?;:)\]])|((?<![a-zA-Z0-9])@[a-zA-Z0-9_.-]*[a-zA-Z0-9_])|((?:Rs\.?|NPR|\$)?\b(?:\d+|[\u0966-\u096F]+)(?:[:.]\d+)?(?:am|pm|AM|PM|st|nd|rd|th|k|K|M|%)?\b)|([\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{200D}\u{FE0F}]+)|([\u0900-\u0963\u0970-\u097F]+)|([a-zA-Z]+(?:'[a-zA-Z]+)?)|(\s+)|([^\s])/gu;

export function tokenizeMessage(text) {
  if (typeof text !== 'string' || !text) return [];

  const tokens = [];
  for (const match of text.matchAll(TOKEN_REGEX)) {
    const [
      fullMatch,
      urlGroup,
      mentionGroup,
      numberGroup,
      emojiGroup,
      devWordGroup,
      romanWordGroup,
      whitespaceGroup,
    ] = match;

    if (urlGroup !== undefined) {
      tokens.push({ raw: fullMatch, category: 'url' });
    } else if (mentionGroup !== undefined) {
      tokens.push({ raw: fullMatch, category: 'mention' });
    } else if (numberGroup !== undefined) {
      tokens.push({ raw: fullMatch, category: 'number' });
    } else if (emojiGroup !== undefined) {
      tokens.push({ raw: fullMatch, category: 'emoji' });
    } else if (devWordGroup !== undefined || romanWordGroup !== undefined) {
      tokens.push({ raw: fullMatch, category: 'word' });
    } else if (whitespaceGroup !== undefined) {
      tokens.push({ raw: fullMatch, category: 'whitespace' });
    } else {
      tokens.push({ raw: fullMatch, category: 'punctuation' });
    }
  }
  return tokens;
}

class DefaultRuleAndDictionaryEngine {
  constructor() {
    this.name = 'dictionary-and-rule-v1';
  }

  convert(text, targetPreference = 'original') {
    if (typeof text !== 'string' || !text) {
      return {
        text: text || '',
        originalText: text || '',
        targetPreference,
        isConverted: false,
        tokens: [],
      };
    }

    const normalizedPref = VALID_DISPLAY_PREFERENCES.includes(
      String(targetPreference).toLowerCase()
    )
      ? String(targetPreference).toLowerCase()
      : 'original';

    const rawTokens = tokenizeMessage(text);

    if (normalizedPref === 'original') {
      const tokens = rawTokens.map((t) => ({
        original: t.raw,
        converted: t.raw,
        category: t.category,
        confidence: 1.0,
        source: 'passthrough',
      }));
      return {
        text,
        originalText: text,
        targetPreference: normalizedPref,
        isConverted: false,
        tokens,
      };
    }

    if (['english', 'nepali', 'hindi'].includes(normalizedPref)) {
      return translateText(text, normalizedPref, tokenizeMessage);
    }

    const tokens = rawTokens.map((rawToken) => {
      const { raw, category } = rawToken;

      // URLs, @mentions, numbers, emojis, whitespace, and punctuation always pass through untouched
      if (category !== 'word') {
        return {
          original: raw,
          converted: raw,
          category,
          confidence: 1.0,
          source: 'passthrough',
        };
      }

      // Case 1: Word is in Roman script
      if (isRomanWord(raw)) {
        const lower = raw.toLowerCase();

        // If reader prefers Roman, Roman words are already in target script
        if (normalizedPref === 'roman') {
          return {
            original: raw,
            converted: raw,
            category: 'word',
            confidence: 1.0,
            source: 'passthrough',
          };
        }

        // Target is 'devanagari':
        // 1a. Check Nepali/Hindi dictionary first
        const dictMatch = ROMAN_TO_DEVANAGARI.get(lower);
        if (dictMatch) {
          return {
            original: raw,
            converted: dictMatch,
            category: 'word',
            confidence: 0.98,
            source: 'dictionary',
          };
        }

        // 1b. Keep English words in English
        if (ENGLISH_WORDS.has(lower) || shouldFallbackToOriginalRoman(raw)) {
          return {
            original: raw,
            converted: raw,
            category: 'english',
            confidence: 1.0,
            source: 'passthrough',
          };
        }

        // 1c. Apply rule-based Roman -> Devanagari mapper (falls back to raw if unsure)
        const ruleConverted = romanToDevanagariRule(raw);
        return {
          original: raw,
          converted: ruleConverted,
          category: 'word',
          confidence: ruleConverted !== raw ? 0.75 : 1.0,
          source: ruleConverted !== raw ? 'rule' : 'fallback',
        };
      }

      // Case 2: Word is in Devanagari script
      if (isDevanagariWord(raw)) {
        // If reader prefers Devanagari, Devanagari words are already in target script
        if (normalizedPref === 'devanagari') {
          return {
            original: raw,
            converted: raw,
            category: 'word',
            confidence: 1.0,
            source: 'passthrough',
          };
        }

        // Target is 'roman':
        // 2a. Check dictionary first
        const dictRoman = DEVANAGARI_TO_ROMAN.get(raw);
        if (dictRoman) {
          return {
            original: raw,
            converted: dictRoman,
            category: 'word',
            confidence: 0.98,
            source: 'dictionary',
          };
        }

        // 2b. Apply rule-based Devanagari -> Roman mapper
        const ruleRoman = devanagariToRomanRule(raw);
        return {
          original: raw,
          converted: ruleRoman,
          category: 'word',
          confidence: ruleRoman !== raw ? 0.78 : 1.0,
          source: ruleRoman !== raw ? 'rule' : 'fallback',
        };
      }

      // Fallback for any other word token
      return {
        original: raw,
        converted: raw,
        category: 'word',
        confidence: 1.0,
        source: 'fallback',
      };
    });

    const convertedText = tokens.map((t) => t.converted).join('');

    return {
      text: convertedText,
      originalText: text,
      targetPreference: normalizedPref,
      isConverted: convertedText !== text,
      tokens,
    };
  }
}

let activeEngine = new DefaultRuleAndDictionaryEngine();

/**
 * Allows swapping the transliteration engine (e.g., plugging in an ML/LLM engine later)
 * without changing any route or controller code.
 */
export function setTransliterationEngine(engine) {
  if (!engine || typeof engine.convert !== 'function') {
    throw new Error('Transliteration engine must implement convert(text, targetPreference)');
  }
  activeEngine = engine;
}

export function getTransliterationEngine() {
  return activeEngine;
}

/**
 * Primary service function to convert message text according to a reader's displayPreference.
 */
export function convert(text, targetPreference = 'original', options = {}) {
  return activeEngine.convert(text, targetPreference, options);
}

/**
 * Asynchronous conversion/translation function that supports full-sentence translation
 * for 'english', 'nepali', and 'hindi' with automatic fallback to the local dictionary/rule engine.
 */
export async function convertAsync(text, targetPreference = 'original', options = {}) {
  const normalizedPref = String(targetPreference || 'original').toLowerCase();
  if (['english', 'nepali', 'hindi'].includes(normalizedPref)) {
    return translateTextAsync(text, normalizedPref, (t, pref) =>
      activeEngine.convert(t, pref, options)
    );
  }
  if (normalizedPref === 'devanagari') {
    const words = text.toLowerCase().match(/[a-z]+/g) || [];
    const hasRomanIndicWords = words.some(
      (w) => ROMAN_TO_DEVANAGARI.has(w) && !ENGLISH_WORDS.has(w)
    );
    if (!hasRomanIndicWords && /[a-zA-Z]/.test(text) && !/[\u0900-\u097F]/.test(text)) {
      const nepaliRes = await translateTextAsync(text, 'nepali', (t, pref) =>
        activeEngine.convert(t, pref, options)
      );
      return {
        ...nepaliRes,
        targetPreference: 'devanagari',
      };
    }
    return activeEngine.convert(text, 'devanagari', options);
  }
  if (normalizedPref === 'roman') {
    const syncRes = activeEngine.convert(text, 'roman', options);
    if (!syncRes.isConverted && /[a-zA-Z]/.test(text)) {
      const words = text.toLowerCase().match(/[a-z]+/g) || [];
      const hasRomanIndicWords = words.some(
        (w) => ROMAN_TO_DEVANAGARI.has(w) && !ENGLISH_WORDS.has(w)
      );
      if (!hasRomanIndicWords) {
        const nepaliRes = await translateTextAsync(text, 'nepali', (t, pref) =>
          activeEngine.convert(t, pref, options)
        );
        if (nepaliRes?.text && nepaliRes.text !== text) {
          const romanized = activeEngine.convert(nepaliRes.text, 'roman', options);
          return {
            ...romanized,
            originalText: text,
            targetPreference: 'roman',
            isConverted: romanized.text.toLowerCase() !== text.trim().toLowerCase(),
          };
        }
      }
    }
    return syncRes;
  }
  return activeEngine.convert(text, targetPreference, options);
}

/**
 * Helper that safely decorates a plain or Mongoose message object with converted text for a reader,
 * preserving the original text untouched. Skips non-text messages and E2EE ciphertext payloads.
 */
export function applyMessageTransliteration(messageInput, targetPreference = 'original') {
  if (!messageInput) return messageInput;

  const msg =
    typeof messageInput.toObject === 'function'
      ? messageInput.toObject()
      : { ...messageInput };

  const isTextMessage = !msg.messageType || msg.messageType === 'text';
  const isEncryptedCiphertext = Boolean(msg.encryption?.version);

  const rawOriginal =
    typeof msg.originalContent === 'string' ? msg.originalContent : msg.content;

  if (!isTextMessage || isEncryptedCiphertext || typeof rawOriginal !== 'string') {
    return {
      ...msg,
      originalContent: rawOriginal,
      isTransliterated: false,
      appliedPreference: 'original',
    };
  }

  const result = convert(rawOriginal, targetPreference);

  const enriched = {
    ...msg,
    originalContent: rawOriginal,
    content: result.text,
    isTransliterated: result.isConverted,
    appliedPreference: result.targetPreference,
  };

  if (msg.replyTo && typeof msg.replyTo === 'object' && msg.replyTo.content) {
    enriched.replyTo = applyMessageTransliteration(msg.replyTo, targetPreference);
  }

  return enriched;
}

