import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodePollPayload,
  parsePollPayload,
  encodePollVotePayload,
  parsePollVotePayload,
  applyVoteToPoll,
  hydrateMessagesWithPolls,
  formatSpecialPreviewContent,
  addLocalScheduledMessage,
  getLocalScheduledMessagesForTarget,
  claimDueLocalScheduledMessages,
} from './pollAndSchedule.service.js';

// Mock localStorage in Node test environment
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

test('Poll payload encode/decode and vote hydration works end-to-end', () => {
  store.clear();
  const initialPoll = {
    question: 'Where should we meet?',
    options: [
      { id: 'opt_1', text: 'Kathmandu', voters: [] },
      { id: 'opt_2', text: 'Pokhara', voters: [] },
    ],
    allowMultipleAnswers: false,
    closed: false,
  };

  const encoded = encodePollPayload(initialPoll);
  const decoded = parsePollPayload(encoded);
  assert.equal(decoded.question, 'Where should we meet?');
  assert.equal(decoded.options.length, 2);

  const votePacket = encodePollVotePayload({
    pollMessageId: 'msg_100',
    optionId: 'opt_2',
    voter: { _id: 'user_2', fullName: 'Sita' },
  });
  assert.equal(parsePollVotePayload(votePacket).optionId, 'opt_2');

  const messages = [
    {
      _id: 'msg_100',
      senderId: 'user_1',
      content: encoded,
      originalContent: encoded,
      messageType: 'text',
    },
    {
      _id: 'msg_101',
      senderId: 'user_2',
      content: votePacket,
      originalContent: votePacket,
      messageType: 'text',
    },
  ];

  const hydrated = hydrateMessagesWithPolls(messages);
  assert.equal(hydrated.length, 1, 'Vote packet should be folded into poll and hidden');
  assert.equal(hydrated[0].messageType, 'poll');
  assert.equal(hydrated[0].poll.options[1].voters.length, 1);
  assert.equal(hydrated[0].poll.options[1].voters[0].fullName, 'Sita');
  assert.equal(formatSpecialPreviewContent(encoded, 'text'), '📊 Poll: Where should we meet?');
});

test('applyVoteToPoll handles single-choice switching and retraction', () => {
  const poll = {
    question: 'Lunch?',
    options: [
      { id: 'a', text: 'Momo', voters: [] },
      { id: 'b', text: 'Pizza', voters: [] },
    ],
    allowMultipleAnswers: false,
    closed: false,
  };

  const voter = { _id: 'u1', fullName: 'Aarav' };
  const afterVoteA = applyVoteToPoll(poll, 'a', voter);
  assert.equal(afterVoteA.options[0].voters.length, 1);
  assert.equal(afterVoteA.options[1].voters.length, 0);

  const afterSwitchB = applyVoteToPoll(afterVoteA, 'b', voter);
  assert.equal(afterSwitchB.options[0].voters.length, 0);
  assert.equal(afterSwitchB.options[1].voters.length, 1);

  const afterRetractB = applyVoteToPoll(afterSwitchB, 'b', voter);
  assert.equal(afterRetractB.options[1].voters.length, 0);
});

test('Local scheduled messages store adds, filters by target, and claims due messages', () => {
  store.clear();
  const pastIso = new Date(Date.now() - 5000).toISOString();
  const futureIso = new Date(Date.now() + 60000).toISOString();

  addLocalScheduledMessage('u_me', {
    targetId: 'u_friend',
    isGroup: false,
    content: 'Due message now',
    scheduledFor: pastIso,
  });

  addLocalScheduledMessage('u_me', {
    targetId: 'u_friend',
    isGroup: false,
    content: 'Future message',
    scheduledFor: futureIso,
  });

  const beforeClaim = getLocalScheduledMessagesForTarget('u_me', 'u_friend');
  assert.equal(beforeClaim.length, 2);

  const due = claimDueLocalScheduledMessages('u_me', Date.now());
  assert.equal(due.length, 1);
  assert.equal(due[0].content, 'Due message now');

  const afterClaim = getLocalScheduledMessagesForTarget('u_me', 'u_friend');
  assert.equal(afterClaim.length, 1);
  assert.equal(afterClaim[0].content, 'Future message');
});

