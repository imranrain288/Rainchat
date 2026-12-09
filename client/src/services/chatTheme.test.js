import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAT_THEMES,
  getChatThemeById,
  getChatThemeCssVars,
  parseLinkCodeFromQrPayload,
} from './chatTheme.service.js';

test('getChatThemeById returns matching theme and falls back to default', () => {
  assert.equal(getChatThemeById('ocean').label, 'Ocean Blue');
  assert.equal(getChatThemeById('mint').light.bg, '#e2f6ed');
  assert.equal(getChatThemeById('unknown-theme').id, 'default');
  assert.ok(CHAT_THEMES.length >= 8);
});

test('getChatThemeCssVars provides coordinated background and bubble vars for light and dark', () => {
  const oceanVars = getChatThemeCssVars('ocean');
  assert.equal(oceanVars['--chat-theme-light-bg'], '#dde6ff');
  assert.match(oceanVars['--chat-theme-light-bubble-me'], /#1b42be/);
  assert.equal(oceanVars['--chat-theme-light-bubble-them'], '#f1f5ff');
  assert.equal(oceanVars['--chat-theme-dark-bg'], '#081326');
  assert.equal(oceanVars['--chat-theme-dark-bubble-them'], '#132444');

  // Default theme preserves app-level dark themes by omitting dark overrides
  const defaultVars = getChatThemeCssVars('default');
  assert.equal(defaultVars['--chat-theme-light-bg'], '#E5D3AF');
  assert.equal(defaultVars['--chat-theme-dark-bg'], undefined);
});

test('parseLinkCodeFromQrPayload extracts 8-char code from web URL, custom scheme, or raw text', () => {
  assert.equal(
    parseLinkCodeFromQrPayload('https://conversachat-front.vercel.app/?linkCode=ab12-cd34'),
    'AB12-CD34'
  );
  assert.equal(
    parseLinkCodeFromQrPayload('conversa://link?code=ZX98-QW76'),
    'ZX98-QW76'
  );
  assert.equal(parseLinkCodeFromQrPayload('  mn45-op67  '), 'MN45-OP67');
  assert.equal(parseLinkCodeFromQrPayload('ABCD1234'), 'ABCD1234');
  assert.equal(parseLinkCodeFromQrPayload('invalid'), '');
  assert.equal(parseLinkCodeFromQrPayload(''), '');
});
