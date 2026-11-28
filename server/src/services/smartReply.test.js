import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSmartReplies, detectLanguageMode } from './smartReply.service.js';

test('Smart Reply Service - Language Mode Detection', () => {
  assert.equal(detectLanguageMode('Hello, how are you?'), 'english');
  assert.equal(detectLanguageMode('नमस्ते! के छ खबर?'), 'devanagari');
  assert.equal(detectLanguageMode('kasto cha timro khabar?'), 'roman_nep');
  assert.equal(detectLanguageMode('sanchai chau bro?'), 'roman_nep');
});

test('Smart Reply Service - English Intents', () => {
  // Greetings
  const greetingReplies = generateSmartReplies('Hey buddy!');
  assert.equal(greetingReplies.length, 3);
  assert.ok(greetingReplies.some((r) => r.toLowerCase().includes('how are you') || r.toLowerCase().includes('what’s up') || r.toLowerCase().includes('hi')));

  // Question on availability
  const freeReplies = generateSmartReplies('Are you free right now?');
  assert.equal(freeReplies.length, 3);
  assert.ok(freeReplies.some((r) => r.includes('free') || r.includes('meeting') || r.includes('connect')));

  // Gratitude
  const thanksReplies = generateSmartReplies('Thank you so much for the help!');
  assert.equal(thanksReplies.length, 3);
  assert.ok(thanksReplies.some((r) => r.toLowerCase().includes('welcome') || r.toLowerCase().includes('help') || r.toLowerCase().includes('problem')));

  // Arrival / Location
  const arrivalReplies = generateSmartReplies('Where are you right now?');
  assert.equal(arrivalReplies.length, 3);
  assert.ok(arrivalReplies.some((r) => r.includes('way') || r.includes('mins') || r.includes('late')));

  // Fallback
  const fallbackReplies = generateSmartReplies('Random unstructured message 123');
  assert.equal(fallbackReplies.length, 3);
  assert.ok(fallbackReplies[0].length > 0);
});

test('Smart Reply Service - Devanagari Intents', () => {
  // Devanagari Greeting
  const nepGreeting = generateSmartReplies('नमस्ते साथी!');
  assert.equal(nepGreeting.length, 3);
  assert.ok(nepGreeting.some((r) => r.includes('नमस्ते') || r.includes('खबर')));

  // Devanagari inquiry
  const nepInquiry = generateSmartReplies('कस्तो छ खबर?');
  assert.equal(nepInquiry.length, 3);
  assert.ok(nepInquiry.some((r) => r.includes('ठीक') || r.includes('व्यस्त')));

  // Devanagari gratitude
  const nepThanks = generateSmartReplies('धेरै धेरै धन्यवाद!');
  assert.equal(nepThanks.length, 3);
  assert.ok(nepThanks.some((r) => r.includes('स्वागत') || r.includes('खुशी')));
});

test('Smart Reply Service - Romanized Nepali Intents', () => {
  // Romanized status inquiry
  const romanInquiry = generateSmartReplies('kasto cha aaja?');
  assert.equal(romanInquiry.length, 3);
  assert.ok(romanInquiry.some((r) => r.includes('Thik') || r.includes('Sab thik') || r.includes('busy')));

  // Romanized gratitude
  const romanThanks = generateSmartReplies('dhanyabad bro!');
  assert.equal(romanThanks.length, 3);
  assert.ok(romanThanks.some((r) => r.includes('Swagatam') || r.includes('Khusi') || r.includes('problem')));

  // Romanized availability
  const romanFree = generateSmartReplies('aaja bhetaun na free chau?');
  assert.equal(romanFree.length, 3);
  assert.ok(romanFree.some((r) => r.includes('free') || r.includes('busy') || r.includes('kura')));
});

test('Smart Reply Service - Edge cases and Empty Input', () => {
  const emptyReplies = generateSmartReplies('');
  assert.equal(emptyReplies.length, 3);

  const nullReplies = generateSmartReplies(null);
  assert.equal(nullReplies.length, 3);

  const whitespaceReplies = generateSmartReplies('     ');
  assert.equal(whitespaceReplies.length, 3);
});

