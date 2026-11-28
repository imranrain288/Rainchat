import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone,
  isValidPhone,
  looksLikePhoneIdentifier,
  phonesMatch,
  saveLocalPhoneAccount,
  resolveLocalPhoneAccount,
  saveLocalContact,
  getLocalContacts,
  removeLocalContact,
  reconcileContactsWithUsers,
  buildInviteMessage,
} from './contacts.service.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

test('Phone normalization and matching handles country codes and formatting', () => {
  assert.equal(normalizePhone('+977 981-234-5678'), '+9779812345678');
  assert.equal(normalizePhone('00977 (981) 2345678'), '+9779812345678');
  assert.equal(isValidPhone('+977 9812345678'), true);
  assert.equal(isValidPhone('12345'), false);
  assert.equal(looksLikePhoneIdentifier('+977 9812345678'), true);
  assert.equal(looksLikePhoneIdentifier('imran@example.com'), false);
  assert.equal(phonesMatch('+9779812345678', '9812345678'), true);
  assert.equal(phonesMatch('9812345678', '9800000000'), false);
});

test('Local phone account mapping resolves phone numbers to email/username', () => {
  store.clear();
  saveLocalPhoneAccount('+977 9812345678', 'imran@example.com');
  assert.equal(resolveLocalPhoneAccount('9812345678'), 'imran@example.com');
  assert.equal(resolveLocalPhoneAccount('+977-9812345678'), 'imran@example.com');
});

test('Contacts store saves, reconciles registered users, builds invites, and removes contacts', () => {
  store.clear();
  const c1 = saveLocalContact('me_1', { name: 'Sita', phone: '+977 9811112222' });
  const c2 = saveLocalContact('me_1', { name: 'Ramesh', phone: '+977 9899998888' });
  assert.equal(getLocalContacts('me_1').length, 2);

  const reconciled = reconcileContactsWithUsers(getLocalContacts('me_1'), [
    { _id: 'u_sita', fullName: 'Sita Sharma', phone: '9811112222', email: 'sita@example.com' },
  ]);
  const sitaEntry = reconciled.find((c) => c._id === c1._id);
  const rameshEntry = reconciled.find((c) => c._id === c2._id);

  assert.equal(sitaEntry.isRegistered, true);
  assert.equal(sitaEntry.matchedUser._id, 'u_sita');
  assert.equal(rameshEntry.isRegistered, false);

  const inviteText = buildInviteMessage({ contactName: 'Ramesh', inviterName: 'Imran', appUrl: 'https://conversa.app' });
  assert.ok(inviteText.includes('Hey Ramesh!'));
  assert.ok(inviteText.includes('https://conversa.app'));

  removeLocalContact('me_1', c2._id);
  assert.equal(getLocalContacts('me_1').length, 1);
});
