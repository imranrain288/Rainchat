const CONTACTS_STORAGE_PREFIX = 'conversa_contacts_v1_';
const PHONE_ACCOUNT_MAP_KEY = 'conversa_phone_accounts_v1';

const safeReadJson = (key, fallback) => {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const safeWriteJson = (key, value) => {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
};

export function normalizePhone(rawPhone) {
  if (typeof rawPhone !== 'string' || !rawPhone.trim()) return '';
  let cleaned = rawPhone.trim().replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function extractPhoneDigits(rawPhone) {
  if (typeof rawPhone !== 'string') return '';
  return rawPhone.replace(/\D/g, '');
}

export function isValidPhone(rawPhone) {
  const digits = extractPhoneDigits(rawPhone);
  return digits.length >= 7 && digits.length <= 15;
}

export function looksLikePhoneIdentifier(identifier) {
  if (typeof identifier !== 'string') return false;
  const trimmed = identifier.trim();
  if (!trimmed || trimmed.includes('@') || /[a-zA-Z]/.test(trimmed)) return false;
  return isValidPhone(trimmed);
}

export function phonesMatch(phoneA, phoneB) {
  const digitsA = extractPhoneDigits(phoneA || '');
  const digitsB = extractPhoneDigits(phoneB || '');
  if (!digitsA || !digitsB) return false;
  if (digitsA === digitsB) return true;
  if (digitsA.length >= 10 && digitsB.length >= 10) {
    return digitsA.slice(-10) === digitsB.slice(-10);
  }
  return false;
}

// Local phone-to-email/username mapping so phone sign-in works seamlessly even against older backends
export function saveLocalPhoneAccount(phone, identifier) {
  const digits = extractPhoneDigits(phone);
  if (!digits || digits.length < 7 || !identifier) return;
  const map = safeReadJson(PHONE_ACCOUNT_MAP_KEY, {});
  const value = String(identifier).trim().toLowerCase();
  map[digits] = value;
  if (digits.length >= 10) {
    map[digits.slice(-10)] = value;
  }
  safeWriteJson(PHONE_ACCOUNT_MAP_KEY, map);
}

export function resolveLocalPhoneAccount(phone) {
  const digits = extractPhoneDigits(phone);
  if (!digits || digits.length < 7) return null;
  const map = safeReadJson(PHONE_ACCOUNT_MAP_KEY, {});
  if (map[digits]) return map[digits];
  if (digits.length >= 10 && map[digits.slice(-10)]) {
    return map[digits.slice(-10)];
  }
  return null;
}

export function getLocalContacts(userId) {
  if (!userId) return [];
  const list = safeReadJson(`${CONTACTS_STORAGE_PREFIX}${userId}`, []);
  return Array.isArray(list) ? list : [];
}

export function saveLocalContact(userId, contactInput) {
  if (!userId || !contactInput) return null;
  const list = getLocalContacts(userId);
  const phone = normalizePhone(contactInput.phone || '');
  const phoneNormalized = extractPhoneDigits(phone);
  const email = String(contactInput.email || '').trim().toLowerCase();
  const name = String(contactInput.name || '').trim();

  const existingIdx = list.findIndex((c) => {
    if (phoneNormalized && c.phoneNormalized && phonesMatch(c.phoneNormalized, phoneNormalized)) return true;
    if (email && c.email && c.email === email) return true;
    return false;
  });

  const entry = {
    _id:
      contactInput._id ||
      (existingIdx !== -1 ? list[existingIdx]._id : `local_contact_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    name: name || (existingIdx !== -1 ? list[existingIdx].name : phone || email),
    phone,
    phoneNormalized,
    email,
    invited: Boolean(contactInput.invited),
    createdAt: existingIdx !== -1 ? list[existingIdx].createdAt : new Date().toISOString(),
  };

  const nextList =
    existingIdx !== -1
      ? list.map((item, idx) => (idx === existingIdx ? entry : item))
      : [entry, ...list];

  safeWriteJson(`${CONTACTS_STORAGE_PREFIX}${userId}`, nextList);
  return entry;
}

export function removeLocalContact(userId, contactId) {
  if (!userId || !contactId) return;
  const list = getLocalContacts(userId);
  const nextList = list.filter((c) => String(c._id) !== String(contactId));
  safeWriteJson(`${CONTACTS_STORAGE_PREFIX}${userId}`, nextList);
}

export function findMatchingRegisteredUser(contact, registeredUsers = []) {
  if (!contact || !Array.isArray(registeredUsers)) return null;
  const email = String(contact.email || '').trim().toLowerCase();
  const phone = contact.phone || contact.phoneNormalized || '';
  const nameQuery = String(contact.username || '').trim().toLowerCase();

  return (
    registeredUsers.find((u) => {
      if (!u || u.isGroup) return false;
      if (phone && (phonesMatch(u.phone, phone) || phonesMatch(u.phoneNormalized, phone))) return true;
      if (email && String(u.email || '').toLowerCase() === email) return true;
      if (nameQuery && String(u.username || '').toLowerCase() === nameQuery) return true;
      return false;
    }) || null
  );
}

export function reconcileContactsWithUsers(contacts = [], registeredUsers = []) {
  return contacts.map((contact) => {
    const matchedUser = contact.matchedUser || findMatchingRegisteredUser(contact, registeredUsers);
    return {
      ...contact,
      isRegistered: Boolean(matchedUser),
      matchedUser: matchedUser || null,
    };
  });
}

export function mergeContactsLists(remoteContacts = [], localContacts = [], registeredUsers = []) {
  const merged = [];
  const seenKeys = new Set();

  const pushUnique = (item) => {
    if (!item) return;
    const phoneKey = extractPhoneDigits(item.phone || item.phoneNormalized || '');
    const emailKey = String(item.email || '').trim().toLowerCase();
    const dedupeKey = phoneKey ? `p:${phoneKey.slice(-10)}` : emailKey ? `e:${emailKey}` : `id:${item._id}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    merged.push(item);
  };

  remoteContacts.forEach(pushUnique);
  localContacts.forEach(pushUnique);
  return reconcileContactsWithUsers(merged, registeredUsers);
}

export function buildInviteMessage({ contactName = '', inviterName = 'A friend', appUrl = '' } = {}) {
  const resolvedUrl =
    appUrl ||
    (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
      ? window.location.origin
      : 'https://rainchat-1.onrender.com');
  const greeting = contactName ? `Hey ${contactName}!` : 'Hey!';
  return `${greeting} ${inviterName} invited you to chat on Conversa — fast, encrypted messaging & video calls. Join here: ${resolvedUrl}`;
}

export function buildSmsInviteUrl(phone, messageText) {
  const normalized = normalizePhone(phone);
  const encoded = encodeURIComponent(messageText);
  return `sms:${normalized}?body=${encoded}`;
}

export function buildEmailInviteUrl(email, messageText) {
  const subject = encodeURIComponent('Join me on Conversa!');
  const body = encodeURIComponent(messageText);
  return `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}
