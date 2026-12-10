import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLastSeen,
  findUnnotifiedOfflineConversations,
} from './messageNotification.service.js';

test('formatLastSeen formats just now, minutes ago, today, yesterday, and older timestamps', () => {
  const now = new Date('2026-12-10T12:00:00');
  assert.equal(formatLastSeen(null, now), 'Offline');
  assert.equal(formatLastSeen('invalid-date', now), 'Offline');
  assert.equal(formatLastSeen(new Date('2026-12-10T11:59:30'), now), 'Last seen just now');
  assert.equal(formatLastSeen(new Date('2026-12-10T11:48:00'), now), 'Last seen 12m ago');
  assert.match(formatLastSeen(new Date('2026-12-10T09:15:00'), now), /^Last seen today at /);
  assert.match(formatLastSeen(new Date('2026-12-09T20:30:00'), now), /^Last seen yesterday at /);
  assert.match(formatLastSeen(new Date('2026-12-05T10:05:00'), now), /^Last seen Dec 5 at /);
});

test('findUnnotifiedOfflineConversations returns only unread conversations sent by others that have not been notified', () => {
  const me = 'u_me';
  const conversations = [
    { _id: 'u1', fullName: 'Alice', unreadCount: 2, lastMessage: { _id: 'm1', senderId: 'u1', content: 'Hi!' } },
    { _id: 'u2', fullName: 'Bob', unreadCount: 1, lastMessage: { _id: 'm2', senderId: 'u2', content: 'Already seen' } },
    { _id: 'u3', fullName: 'Cara', unreadCount: 0, lastMessage: { _id: 'm3', senderId: 'u3', content: 'Read' } },
    { _id: 'u4', fullName: 'Dan', unreadCount: 1, lastMessage: { _id: 'm4', senderId: me, content: 'Sent by me' } },
    { _id: 'u5', fullName: 'Eve', unreadCount: 3, lastMessage: { _id: 'm5', senderId: 'u5', content: 'Active chat' } },
  ];

  const result = findUnnotifiedOfflineConversations(conversations, me, new Set(['m2']), 'u5');
  assert.equal(result.length, 1);
  assert.equal(result[0]._id, 'u1');
});
