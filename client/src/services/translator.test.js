import test from 'node:test';
import assert from 'node:assert/strict';
import {
  translateTextResilient,
  transliterateBatchResilient,
} from './translator.service.js';

test('translateTextResilient translates gracefully when backend fails with 404', async () => {
  const failingBackend = async () => {
    throw new Error('Cannot POST /api/messages/transliterate (404)');
  };

  const res1 = await translateTextResilient('kasto chha', 'english', failingBackend);
  assert.equal(res1.success, true);
  assert.equal(res1.targetPreference, 'english');
  assert.match(res1.translatedText.toLowerCase(), /how (is|are)/);
  assert.equal(res1.result.isTransliterated, true);

  const res2 = await translateTextResilient('namaste', 'devanagari', failingBackend);
  assert.equal(res2.success, true);
  assert.equal(res2.translatedText, 'नमस्ते');

  const res3 = await translateTextResilient('नमस्ते', 'roman', failingBackend);
  assert.equal(res3.success, true);
  assert.equal(res3.translatedText.toLowerCase(), 'namaste');
});

test('translateTextResilient preserves URLs, emojis, and numbers untouched', async () => {
  const failingBackend = async () => {
    throw new Error('Network error');
  };

  const input = 'kal meeting xa at 10am https://meet.google.com/xyz 🔥';
  const res = await translateTextResilient(input, 'devanagari', failingBackend);
  assert.equal(res.success, true);
  assert.match(res.translatedText, /https:\/\/meet\.google\.com\/xyz/);
  assert.match(res.translatedText, /10am/);
  assert.match(res.translatedText, /🔥/);
});

test('transliterateBatchResilient converts array of items without backend', async () => {
  const failingBackend = async () => {
    throw new Error('Offline');
  };

  const items = [
    { id: '1', text: 'kasto chha' },
    { id: '2', text: 'sabai thik xa' },
  ];

  const batchRes = await transliterateBatchResilient(items, 'english', failingBackend);
  assert.equal(batchRes.success, true);
  assert.equal(batchRes.results.length, 2);
  assert.equal(batchRes.results[0].id, '1');
  assert.match(batchRes.results[0].content.toLowerCase(), /how/);
  assert.match(batchRes.results[1].content.toLowerCase(), /everything|fine|ok/);
});

