export const POLL_PREFIX = '__CONVERSA_POLL__:';
export const POLL_VOTE_PREFIX = '__CONVERSA_POLL_VOTE__:';

const POLL_OVERRIDES_STORAGE_KEY = 'conversa_poll_overrides_v1';
const SCHEDULED_STORAGE_PREFIX = 'conversa_scheduled_messages_';

const safeGetStorage = (key, fallback) => {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const safeSetStorage = (key, value) => {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
};

export function encodePollPayload(poll) {
  return `${POLL_PREFIX}${JSON.stringify(poll)}`;
}

export function parsePollPayload(text) {
  if (typeof text !== 'string' || !text.startsWith(POLL_PREFIX)) return null;
  try {
    const parsed = JSON.parse(text.slice(POLL_PREFIX.length));
    if (!parsed || typeof parsed.question !== 'string' || !Array.isArray(parsed.options)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function encodePollVotePayload(votePacket) {
  return `${POLL_VOTE_PREFIX}${JSON.stringify(votePacket)}`;
}

export function parsePollVotePayload(text) {
  if (typeof text !== 'string' || !text.startsWith(POLL_VOTE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(text.slice(POLL_VOTE_PREFIX.length));
    if (!parsed || !parsed.pollMessageId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function applyVoteToPoll(poll, optionId, voter) {
  if (!poll || poll.closed || !optionId || !voter?._id) return poll;
  const voterIdStr = String(voter._id);
  const allowMultiple = Boolean(poll.allowMultipleAnswers);

  const updatedOptions = (poll.options || []).map((opt) => {
    const voters = Array.isArray(opt.voters) ? opt.voters : [];
    const hasVotedThis = voters.some((v) => String(v?._id || v) === voterIdStr);

    if (opt.id === optionId) {
      if (hasVotedThis) {
        return {
          ...opt,
          voters: voters.filter((v) => String(v?._id || v) !== voterIdStr),
        };
      }
      return {
        ...opt,
        voters: [
          ...voters,
          {
            _id: voter._id,
            fullName: voter.fullName || 'Member',
            avatar: voter.avatar || null,
          },
        ],
      };
    }

    if (!allowMultiple && hasVotedThis) {
      return {
        ...opt,
        voters: voters.filter((v) => String(v?._id || v) !== voterIdStr),
      };
    }

    return opt;
  });

  return {
    ...poll,
    options: updatedOptions,
  };
}

export function getLocalPollOverride(messageId) {
  if (!messageId) return null;
  const map = safeGetStorage(POLL_OVERRIDES_STORAGE_KEY, {});
  return map[String(messageId)] || null;
}

export function saveLocalPollOverride(messageId, poll) {
  if (!messageId || !poll) return;
  const map = safeGetStorage(POLL_OVERRIDES_STORAGE_KEY, {});
  map[String(messageId)] = poll;
  safeSetStorage(POLL_OVERRIDES_STORAGE_KEY, map);
}

export function hydrateSinglePollMessage(msg) {
  if (!msg) return msg;
  const rawText = msg.originalContent ?? msg.content;
  const parsedPoll = parsePollPayload(rawText) || parsePollPayload(msg.content);

  if (parsedPoll) {
    const override = getLocalPollOverride(msg._id);
    const effectivePoll = override || parsedPoll;
    return {
      ...msg,
      messageType: 'poll',
      content: effectivePoll.question || 'Poll',
      originalContent: effectivePoll.question || 'Poll',
      poll: effectivePoll,
    };
  }

  if (msg.messageType === 'poll' && msg.poll) {
    const override = getLocalPollOverride(msg._id);
    if (override) {
      return {
        ...msg,
        poll: override,
      };
    }
  }

  return msg;
}

export function hydrateMessagesWithPolls(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return messages;

  const votePackets = [];
  const visibleMessages = [];

  for (const msg of messages) {
    if (!msg) continue;
    const rawText = msg.originalContent ?? msg.content;
    const votePacket = parsePollVotePayload(rawText) || parsePollVotePayload(msg.content);
    if (votePacket) {
      votePackets.push(votePacket);
      continue;
    }
    visibleMessages.push(hydrateSinglePollMessage(msg));
  }

  if (votePackets.length === 0) {
    return visibleMessages;
  }

  const pollMap = new Map();
  visibleMessages.forEach((m) => {
    if (m.messageType === 'poll' && m.poll) {
      pollMap.set(String(m._id), m.poll);
    }
  });

  for (const packet of votePackets) {
    const targetId = String(packet.pollMessageId);
    const currentPoll = pollMap.get(targetId);
    if (!currentPoll) continue;

    let nextPoll = currentPoll;
    if (packet.action === 'close') {
      nextPoll = { ...currentPoll, closed: true };
    } else if (packet.optionId && packet.voter) {
      nextPoll = applyVoteToPoll(currentPoll, packet.optionId, packet.voter);
    }
    pollMap.set(targetId, nextPoll);
    saveLocalPollOverride(targetId, nextPoll);
  }

  return visibleMessages.map((m) => {
    if (m.messageType === 'poll' && pollMap.has(String(m._id))) {
      return {
        ...m,
        poll: pollMap.get(String(m._id)),
      };
    }
    return m;
  });
}

export function formatSpecialPreviewContent(content, messageType) {
  if (messageType === 'poll') {
    const parsed = parsePollPayload(content);
    return `📊 Poll: ${parsed?.question || content || 'Poll'}`;
  }
  const parsedPoll = parsePollPayload(content);
  if (parsedPoll) {
    return `📊 Poll: ${parsedPoll.question}`;
  }
  const parsedVote = parsePollVotePayload(content);
  if (parsedVote) {
    return '📊 Poll vote updated';
  }
  return content;
}

// ============================================================================
// Client-Side Resilient Scheduled Messages Store
// ============================================================================

export function getAllLocalScheduledMessages(userId) {
  if (!userId) return [];
  const list = safeGetStorage(`${SCHEDULED_STORAGE_PREFIX}${userId}`, []);
  return Array.isArray(list) ? list : [];
}

export function getLocalScheduledMessagesForTarget(userId, targetId) {
  const all = getAllLocalScheduledMessages(userId).filter((m) => m.status === 'pending');
  if (!targetId) return all;
  return all.filter(
    (m) =>
      String(m.receiverId || '') === String(targetId) ||
      String(m.conversationId || '') === String(targetId)
  );
}

export function addLocalScheduledMessage(userId, item) {
  if (!userId || !item) return null;
  const all = getAllLocalScheduledMessages(userId);
  const created = {
    _id: item._id || `local_sched_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    senderId: String(userId),
    receiverId: item.isGroup ? null : String(item.targetId),
    conversationId: item.isGroup ? String(item.targetId) : null,
    isGroup: Boolean(item.isGroup),
    content: item.content,
    messageType: item.messageType || 'text',
    attachmentName: item.attachmentName || '',
    replyTo: item.replyTo || null,
    scheduledFor: new Date(item.scheduledFor).toISOString(),
    status: 'pending',
    createdAt: new Date().toISOString(),
    isLocalFallback: true,
  };
  const updated = [...all, created].sort(
    (a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
  );
  safeSetStorage(`${SCHEDULED_STORAGE_PREFIX}${userId}`, updated);
  return created;
}

export function removeLocalScheduledMessage(userId, id) {
  if (!userId || !id) return null;
  const all = getAllLocalScheduledMessages(userId);
  const target = all.find((m) => String(m._id) === String(id)) || null;
  const remaining = all.filter((m) => String(m._id) !== String(id));
  safeSetStorage(`${SCHEDULED_STORAGE_PREFIX}${userId}`, remaining);
  return target;
}

export function claimDueLocalScheduledMessages(userId, nowMs = Date.now()) {
  if (!userId) return [];
  const all = getAllLocalScheduledMessages(userId);
  const due = [];
  const remaining = [];

  for (const item of all) {
    const dueTime = new Date(item.scheduledFor).getTime();
    if (item.status === 'pending' && !isNaN(dueTime) && dueTime <= nowMs) {
      due.push(item);
    } else if (item.status === 'pending') {
      remaining.push(item);
    }
  }

  if (due.length > 0) {
    safeSetStorage(`${SCHEDULED_STORAGE_PREFIX}${userId}`, remaining);
  }
  return due;
}

