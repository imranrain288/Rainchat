import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMessageSegments, normalizeSafeUrl } from './linkify.js';

test('parseMessageSegments extracts https, http, and www links cleanly', () => {
  const segments = parseMessageSegments(
    'Check https://example.com/docs?q=1 and www.google.com, plus http://localhost:5173/chat!'
  );
  const links = segments.filter((s) => s.type === 'link');
  assert.equal(links.length, 3);
  assert.equal(links[0].href, 'https://example.com/docs?q=1');
  assert.equal(links[1].text, 'www.google.com');
  assert.equal(links[1].href, 'https://www.google.com/');
  assert.equal(links[2].href, 'http://localhost:5173/chat');
});

test('parseMessageSegments preserves balanced parentheses and trims trailing punctuation', () => {
  const segments = parseMessageSegments('(see https://en.wikipedia.org/wiki/WebRTC_(API).)');
  const links = segments.filter((s) => s.type === 'link');
  assert.equal(links.length, 1);
  assert.equal(links[0].text, 'https://en.wikipedia.org/wiki/WebRTC_(API)');
  assert.equal(links[0].href, 'https://en.wikipedia.org/wiki/WebRTC_(API)');
});

test('normalizeSafeUrl rejects unsafe schemes like javascript: and data:', () => {
  assert.equal(normalizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSafeUrl('data:text/html,<script>alert(1)</script>'), null);
  const segments = parseMessageSegments('Do not run javascript:alert(1)');
  assert.equal(segments.filter((s) => s.type === 'link').length, 0);
});
