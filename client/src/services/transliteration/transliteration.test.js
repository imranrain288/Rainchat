import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMessageTransliteration,
  convert,
  getTransliterationEngine,
  setTransliterationEngine,
} from './index.js';

const MIXED_SENTENCES = [
  {
    id: 1,
    input: 'kal meeting xa, send garidinu please',
    target: 'devanagari',
    expected: 'कल meeting छ, send गरिदिनु please',
  },
  {
    id: 2,
    input: 'bholi morning 10am ma call garnu hai',
    target: 'devanagari',
    expected: 'भोलि morning 10am म call गर्नु है',
  },
  {
    id: 3,
    input: '@suman project report ready bhayo?',
    target: 'devanagari',
    expected: '@suman project report ready भयो?',
  },
  {
    id: 4,
    input: 'huncha bro, ma file email garxu 🙏',
    target: 'devanagari',
    expected: 'हुन्छ bro, म file email गर्छु 🙏',
  },
  {
    id: 5,
    input: 'aaja office aaunu pardaina, work from home ho',
    target: 'devanagari',
    expected: 'आज office आउनु पर्दैन, work from home हो',
  },
  {
    id: 6,
    input: 'please check https://meet.google.com/abc-def ra join garnuhos',
    target: 'devanagari',
    expected: 'please check https://meet.google.com/abc-def र join गर्नुहोस्',
  },
  {
    id: 7,
    input: 'yaar client le urgent update magyo, xittai pathaidinu',
    target: 'devanagari',
    expected: 'यार client ले urgent update माग्यो, छिट्टै पठाइदिनु',
  },
  {
    id: 8,
    input: 'namaste sir, tapaiko ticket fix bhayo',
    target: 'devanagari',
    expected: 'नमस्ते sir, तपाईंको ticket fix भयो',
  },
  {
    id: 9,
    input: 'kasto ramro feature xa, good job team!',
    target: 'devanagari',
    expected: 'कस्तो राम्रो feature छ, good job team!',
  },
  {
    id: 10,
    input: 'ahile server down xaina, sabai thik xa',
    target: 'devanagari',
    expected: 'अहिले server down छैन, सबै ठिक छ',
  },
  {
    id: 11,
    input: 'bhai lunch paxi PR review garidinu la',
    target: 'devanagari',
    expected: 'भाइ lunch पछि PR review गरिदिनु ल',
  },
  {
    id: 12,
    input: 'भोलि meeting छ, please join समयमा',
    target: 'roman',
    expected: 'bholi meeting xa, please join samayama',
  },
  {
    id: 13,
    input: 'नमस्ते @anita, आज office आउनु हुन्छ?',
    target: 'roman',
    expected: 'namaste @anita, aaja office aaunu huncha?',
  },
  {
    id: 14,
    input: 'मैले file पठाएको छु, check गरिदिनु है 🚀',
    target: 'roman',
    expected: 'maile file pathayeko xu, check garidinu hai 🚀',
  },
  {
    id: 15,
    input: 'सबै ठिक छ bro, deploy भयो https://app.example.com',
    target: 'roman',
    expected: 'sabai thik xa bro, deploy bhayo https://app.example.com',
  },
  {
    id: 16,
    input: 'kal meeting xa, send garidinu please',
    target: 'original',
    expected: 'kal meeting xa, send garidinu please',
  },
];

for (const sample of MIXED_SENTENCES) {
  test(`Mixed-language sentence #${sample.id} (${sample.target}): "${sample.input}"`, () => {
    const res = convert(sample.input, sample.target);
    assert.equal(res.text, sample.expected);
    assert.equal(res.originalText, sample.input);
    assert.equal(
      res.tokens.map((t) => t.converted).join(''),
      res.text,
      'Joined converted tokens must equal output text'
    );
  });
}

test('Falls back safely to original word when encountering uncertain or English morphology', () => {
  const res = convert("don't worry about strings or API", 'devanagari');
  assert.equal(res.text, "don't worry about strings or API");
  assert.equal(res.isConverted, false);
});

test('applyMessageTransliteration preserves originalContent and never mutates original input', () => {
  const originalMsg = {
    _id: 'msg1',
    content: 'kal meeting xa, send garidinu please',
    messageType: 'text',
  };
  const decorated = applyMessageTransliteration(originalMsg, 'devanagari');

  assert.equal(originalMsg.content, 'kal meeting xa, send garidinu please');
  assert.equal(decorated.originalContent, 'kal meeting xa, send garidinu please');
  assert.equal(decorated.content, 'कल meeting छ, send गरिदिनु please');
  assert.equal(decorated.isTransliterated, true);
});

test('Supports swapping the transliteration engine dynamically', () => {
  const defaultEngine = getTransliterationEngine();
  try {
    setTransliterationEngine({
      name: 'custom-mock-engine',
      convert(text, targetPreference) {
        return {
          text: `[${targetPreference}] ${text}`,
          originalText: text,
          targetPreference,
          isConverted: true,
          tokens: [],
        };
      },
    });
    const res = convert('kal meeting xa', 'devanagari');
    assert.equal(res.text, '[devanagari] kal meeting xa');
  } finally {
    setTransliterationEngine(defaultEngine);
  }
});

test('Translates mixed Nepali/Hindi (Roman & Devanagari) to English', () => {
  const r1 = convert('kal meeting xa, send garidinu please', 'english');
  assert.equal(r1.text, 'tomorrow there is a meeting, please send');
  assert.equal(r1.isConverted, true);

  const r2 = convert('भोलि meeting छ, please join समयमा', 'english');
  assert.equal(r2.text, 'tomorrow there is a meeting, please join on time');

  const r3 = convert('नमस्ते sir, तपाईंको ticket fix भयो', 'english');
  assert.equal(r3.text, 'hello sir, your ticket is fixed');
});

test('Translates English and mixed messages to Nepali (Devanagari)', () => {
  const r1 = convert('Hello friend, tomorrow there is a meeting, please join on time', 'nepali');
  assert.equal(r1.text, 'नमस्ते साथी, भोलि बैठक छ, कृपया सामेल हुनुहोस् समयमा');
  assert.equal(r1.isConverted, true);

  const r2 = convert('kal meeting xa, send garidinu please', 'nepali');
  assert.equal(r2.text, 'भोलि बैठक छ, कृपया पठाइदिनुहोस्');
});

test('Translates English and mixed messages to Hindi (Devanagari)', () => {
  const r1 = convert('Hello friend, tomorrow there is a meeting, please join on time', 'hindi');
  assert.equal(r1.text, 'नमस्ते दोस्त, कल मीटिंग है, कृपया जुड़ें समय पर');
  assert.equal(r1.isConverted, true);

  const r2 = convert('bholi meeting xa, please send file', 'hindi');
  assert.equal(r2.text, 'कल मीटिंग है, कृपया भेज दीजिए फ़ाइल');
});


