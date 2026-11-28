import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMessageContent } from './spamFilter.service.js';

test('SpamFilter Service - Benign Messages', () => {
  const normalText = analyzeMessageContent('Hello, how are you doing today?');
  assert.equal(normalText.isHarmful, false);
  assert.equal(normalText.category, 'none');

  const nepaliText = analyzeMessageContent('नमस्ते, सन्चै हुनुहुन्छ? भोलि भेटौँला।');
  assert.equal(nepaliText.isHarmful, false);

  const workText = analyzeMessageContent('Please check the updated report on Google Docs: https://docs.google.com/document/d/123');
  assert.equal(workText.isHarmful, false);

  const emptyResult = analyzeMessageContent('');
  assert.equal(emptyResult.isHarmful, false);
});

test('SpamFilter Service - Phishing Link Detection', () => {
  // Direct IP address link
  const ipResult = analyzeMessageContent('Click here immediately: http://192.168.1.1/login');
  assert.equal(ipResult.isHarmful, true);
  assert.equal(ipResult.category, 'phishing');

  // Impersonating subdomain
  const brandSpoof = analyzeMessageContent('Urgent notice: paypal.com.verify-security.xyz/update');
  assert.equal(brandSpoof.isHarmful, true);
  assert.equal(brandSpoof.category, 'phishing');

  // Suspicious TLD with login keyword
  const keywordSpoof = analyzeMessageContent('Login to verify your account: https://banking-alert.xyz');
  assert.equal(keywordSpoof.isHarmful, true);
  assert.equal(keywordSpoof.category, 'phishing');
});

test('SpamFilter Service - Financial Scam Detection', () => {
  // Doubling money
  const doubleMoney = analyzeMessageContent('Send me $100 and get $1000 guaranteed returns today!');
  assert.equal(doubleMoney.isHarmful, true);
  assert.equal(doubleMoney.category, 'scam');

  // Lottery winner
  const lottery = analyzeMessageContent('Congratulations! You won $50,000 in the international lottery. Claim your prize now!');
  assert.equal(lottery.isHarmful, true);
  assert.equal(lottery.category, 'scam');

  // OTP solicitation
  const otpRequest = analyzeMessageContent('Quick, please share your OTP to unlock your card');
  assert.equal(otpRequest.isHarmful, true);
  assert.equal(otpRequest.category, 'scam');

  const nepaliOtp = analyzeMessageContent('Hurry, bank verification ko lagi OTP pathaunu');
  assert.equal(nepaliOtp.isHarmful, true);
  assert.equal(nepaliOtp.category, 'scam');
});

test('SpamFilter Service - Abusive & Threatening Content', () => {
  // Direct physical threat
  const directThreat = analyzeMessageContent('I will kill you if you ever talk to me again');
  assert.equal(directThreat.isHarmful, true);
  assert.equal(directThreat.category, 'abuse');

  // Self-harm incitement
  const selfHarm = analyzeMessageContent('Go die nobody likes you');
  assert.equal(selfHarm.isHarmful, true);
  assert.equal(selfHarm.category, 'abuse');

  // Nepali threat
  const nepaliThreat = analyzeMessageContent('ta lai maridinchu bujhis?');
  assert.equal(nepaliThreat.isHarmful, true);
  assert.equal(nepaliThreat.category, 'abuse');
});

test('SpamFilter Service - Repetitive Spam & Flood Detection', () => {
  // Character repetition
  const floodText = analyzeMessageContent('HELLLOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO');
  assert.equal(floodText.isHarmful, true);
  assert.equal(floodText.category, 'spam');

  // Phrase repetition
  const phraseSpam = analyzeMessageContent('buy now buy now buy now buy now buy now buy now');
  assert.equal(phraseSpam.isHarmful, true);
  assert.equal(phraseSpam.category, 'spam');
});

