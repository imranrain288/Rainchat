import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../services/api';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';
import { useEncryption } from './EncryptionContext';
import {
  encodePollPayload,
  encodePollVotePayload,
  parsePollVotePayload,
  applyVoteToPoll,
  saveLocalPollOverride,
  hydrateSinglePollMessage,
  hydrateMessagesWithPolls,
  formatSpecialPreviewContent,
  getLocalScheduledMessagesForTarget,
  addLocalScheduledMessage,
  removeLocalScheduledMessage,
  claimDueLocalScheduledMessages,
} from '../services/pollAndSchedule.service';
import {
  getNotifiedMessageIds,
  markMessagesNotified,
  findUnnotifiedOfflineConversations,
  showBrowserMessageNotification,
} from '../services/messageNotification.service';

const ChatContext = createContext(null);

const appendMessageUnique = (list, newMsg) => {
  if (!newMsg || !newMsg._id) return list;
  const targetId = String(newMsg._id);
  if (list.some((m) => String(m._id) === targetId)) {
    return list.map((m) => (String(m._id) === targetId ? newMsg : m));
  }
  return [...list, newMsg];
};

const sortConversations = (conversations) => [...conversations].sort((a, b) => {
  if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
  const timeA = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
  const timeB = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
  return timeB - timeA || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
});

export const ChatProvider = ({ children }) => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { encryptContent, decryptMessage, status: encryptionStatus } = useEncryption();

  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [scheduledMessages, setScheduledMessages] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingUsers, setTypingUsers] = useState({}); // { [userId]: boolean }
  const [messageNotification, setMessageNotification] = useState(null);
  const notifTimeoutRef = useRef(null);
  const selectedUserRef = useRef(null);

  const dismissMessageNotification = useCallback(() => {
    if (notifTimeoutRef.current) {
      clearTimeout(notifTimeoutRef.current);
      notifTimeoutRef.current = null;
    }
    setMessageNotification(null);
  }, []);

  const triggerMessageNotification = useCallback((payload) => {
    if (!payload) return;
    if (notifTimeoutRef.current) clearTimeout(notifTimeoutRef.current);
    setMessageNotification(payload);
    notifTimeoutRef.current = setTimeout(() => {
      setMessageNotification(null);
      notifTimeoutRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    selectedUserRef.current = selectedUser;
  }, [selectedUser]);

  useEffect(() => () => {
    if (notifTimeoutRef.current) clearTimeout(notifTimeoutRef.current);
  }, []);

  const displayPreference = user?.displayPreference || 'original';
  const messagesRef = useRef([]);
  const usersRef = useRef([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  const applyPreferenceToMessages = useCallback(
    async (decryptedList, targetPref = displayPreference) => {
      if (!Array.isArray(decryptedList) || decryptedList.length === 0) {
        return decryptedList;
      }

      if (!targetPref || targetPref === 'original') {
        return decryptedList.map((m) => {
          const orig = m.originalContent ?? m.content;
          return {
            ...m,
            originalContent: orig,
            content: orig,
            isTransliterated: false,
            appliedPreference: 'original',
          };
        });
      }

      const itemsToConvert = decryptedList
        .filter(
          (m) =>
            (!m.messageType || m.messageType === 'text') &&
            !m.decryptionFailed &&
            typeof (m.originalContent ?? m.content) === 'string'
        )
        .map((m) => ({
          id: String(m._id),
          text: m.originalContent ?? m.content,
        }));

      if (itemsToConvert.length === 0) {
        return decryptedList;
      }

      try {
        const res = await api.transliterateMessages(itemsToConvert, targetPref);
        if (res.success && Array.isArray(res.results)) {
          const byId = new Map(res.results.map((r) => [String(r.id), r]));
          return decryptedList.map((m) => {
            const match = byId.get(String(m._id));
            if (!match) return m;
            return {
              ...m,
              originalContent: match.originalContent,
              content: match.content,
              isTransliterated: match.isTransliterated,
              appliedPreference: match.appliedPreference,
            };
          });
        }
      } catch (err) {
        console.warn('Transliteration fallback to original:', err.message);
      }

      return decryptedList;
    },
    [displayPreference]
  );

  const getHiddenChatStorageKey = useCallback(
    () => (user?._id ? `conversa_hidden_chats_${user._id}` : null),
    [user?._id]
  );

  const readHiddenChatIds = useCallback(() => {
    const key = getHiddenChatStorageKey();
    if (!key) return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }, [getHiddenChatStorageKey]);

  const markChatHiddenLocally = useCallback(
    (targetId) => {
      const key = getHiddenChatStorageKey();
      if (!key || !targetId) return;
      const next = Array.from(new Set([...readHiddenChatIds(), String(targetId)]));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    },
    [getHiddenChatStorageKey, readHiddenChatIds]
  );

  const unhideChatLocally = useCallback(
    (targetId) => {
      const key = getHiddenChatStorageKey();
      if (!key || !targetId) return;
      const next = readHiddenChatIds().filter((id) => id !== String(targetId));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    },
    [getHiddenChatStorageKey, readHiddenChatIds]
  );

  const getCachedUsersKey = useCallback(
    () => (user?._id ? `conversa_cached_users_${user._id}` : null),
    [user?._id]
  );

  const getCachedMessagesKey = useCallback(
    (targetId) => (user?._id && targetId ? `conversa_cached_msgs_${user._id}_${targetId}` : null),
    [user?._id]
  );

  const saveCachedMessages = useCallback(
    (targetId, list) => {
      const key = getCachedMessagesKey(targetId);
      if (!key || !Array.isArray(list)) return;
      try {
        // Keep last 50 lightweight messages (skip huge inline base64 media to avoid quota errors)
        const compact = list.slice(-50).map((m) => {
          if (typeof m?.content === 'string' && m.content.startsWith('data:') && m.content.length > 50_000) {
            return { ...m, content: '[Media unavailable offline]' };
          }
          return m;
        });
        localStorage.setItem(key, JSON.stringify(compact));
      } catch {
        // Ignore storage quota errors
      }
    },
    [getCachedMessagesKey]
  );

  const readCachedMessages = useCallback(
    (targetId) => {
      const key = getCachedMessagesKey(targetId);
      if (!key) return [];
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    },
    [getCachedMessagesKey]
  );

  // Fetch registered users with conversation snippet
  const loadUsers = useCallback(async (search = '', { silent = false } = {}) => {
    if (!user) return;
    const cacheKey = getCachedUsersKey();

    // Hydrate cached conversation list immediately when offline or before first fetch
    if (!search && cacheKey && usersRef.current.length === 0) {
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
        if (Array.isArray(cached) && cached.length > 0) {
          const hiddenIds = new Set(readHiddenChatIds());
          setUsers(sortConversations(cached.filter((u) => !hiddenIds.has(String(u._id)))));
        }
      } catch {
        // Ignore corrupt cache
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (!silent) setLoadingUsers(false);
      return;
    }

    try {
      if (!silent) setLoadingUsers(true);
      const res = await api.getUsers(search);
      if (res.success) {
        const hiddenIds = new Set(readHiddenChatIds());
        const filtered = search && search.trim()
          ? res.users
          : res.users.filter((u) => !hiddenIds.has(String(u._id)));
        const sorted = sortConversations(filtered);
        setUsers(sorted);
        if (!search && cacheKey) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(sorted));
          } catch {
            // Ignore quota errors
          }
        }

        // Notify user about unread messages received while offline
        if (!search && user?._id) {
          const notifiedIds = getNotifiedMessageIds(user._id);
          const unnotified = findUnnotifiedOfflineConversations(
            sorted,
            user._id,
            notifiedIds,
            selectedUserRef.current?._id
          );
          if (unnotified.length > 0) {
            markMessagesNotified(
              user._id,
              unnotified.map((c) => c.lastMessage._id)
            );
            const topConv = unnotified[0];
            const totalUnread = unnotified.reduce((sum, c) => sum + (c.unreadCount || 1), 0);
            const title =
              unnotified.length === 1
                ? topConv.fullName || 'New message'
                : `${totalUnread} new messages received`;
            const body =
              unnotified.length === 1
                ? (topConv.unreadCount > 1
                    ? `${topConv.unreadCount} new messages • ${topConv.lastMessage.content || 'New message'}`
                    : topConv.lastMessage.content || 'You received a message')
                : `From ${unnotified.slice(0, 2).map((c) => c.fullName).join(', ')}${unnotified.length > 2 ? ` +${unnotified.length - 2} more` : ''}`;

            triggerMessageNotification({
              id: String(topConv.lastMessage._id),
              title,
              body,
              conversation: topConv,
              unreadCount: totalUnread,
            });
            showBrowserMessageNotification({
              title,
              body,
              tag: `conversa-offline-${topConv._id}`,
              onClick: () => setSelectedUser(topConv),
            });
          }
        }
      }
    } catch (err) {
      console.error('Failed to load registered users:', err);
    } finally {
      if (!silent) setLoadingUsers(false);
    }
  }, [user, readHiddenChatIds, getCachedUsersKey, triggerMessageNotification]);

  // Initial fetch & automatic background refresh of registered users
  useEffect(() => {
    if (!user?._id) {
      if (!user) {
        setUsers([]);
        setSelectedUser(null);
        setMessages([]);
        setScheduledMessages([]);
      }
      return undefined;
    }

    loadUsers();

    const silentRefresh = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      loadUsers('', { silent: true });
    };

    const intervalId = setInterval(silentRefresh, 30000);
    window.addEventListener('focus', silentRefresh);
    window.addEventListener('online', silentRefresh);
    document.addEventListener('visibilitychange', silentRefresh);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', silentRefresh);
      window.removeEventListener('online', silentRefresh);
      document.removeEventListener('visibilitychange', silentRefresh);
    };
  }, [user?._id, loadUsers]);

  const loadScheduledMessages = useCallback(async (targetId) => {
    if (!targetId) {
      setScheduledMessages([]);
      return;
    }
    const localItems = getLocalScheduledMessagesForTarget(user?._id, targetId);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setScheduledMessages(localItems);
      return;
    }
    try {
      const res = await api.getScheduledMessages(targetId);
      if (res.success && Array.isArray(res.scheduledMessages)) {
        const decryptedList = await Promise.all(
          res.scheduledMessages.map(async (msg) => {
            try {
              if (msg.encryption) {
                return await decryptMessage(msg);
              }
              return msg;
            } catch {
              return msg;
            }
          })
        );
        const combined = [...decryptedList, ...localItems].sort(
          (a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
        );
        setScheduledMessages(combined);
        return;
      }
    } catch {
      // Remote backend may not have /api/messages/scheduled endpoint; use local scheduled store
    }
    setScheduledMessages(localItems);
  }, [decryptMessage, user?._id]);

  // Load messages when selectedUser changes (with offline cache fallback)
  useEffect(() => {
    if (!selectedUser?._id) {
      setMessages([]);
      setScheduledMessages([]);
      return;
    }
    if (encryptionStatus === 'loading') return;

    const loadConversationMessages = async () => {
      const cached = readCachedMessages(selectedUser._id);
      if (cached.length > 0) {
        setMessages(cached);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setLoadingMessages(false);
        return;
      }

      try {
        if (cached.length === 0) setLoadingMessages(true);
        const res = await api.getMessages(selectedUser._id, selectedUser.isGroup);
        if (res.success) {
          const decryptedList = await Promise.all(res.messages.map(decryptMessage));
          const pollHydratedList = hydrateMessagesWithPolls(decryptedList);
          const convertedList = await applyPreferenceToMessages(pollHydratedList);
          setMessages(convertedList);
          saveCachedMessages(selectedUser._id, convertedList);

          // Clear unread count for this user in sidebar list
          setUsers((prevUsers) =>
            prevUsers.map((u) =>
              u._id === selectedUser._id ? { ...u, unreadCount: 0 } : u
            )
          );
        }
      } catch (err) {
        console.error('Error fetching messages (using cache if available):', err);
      } finally {
        setLoadingMessages(false);
      }
    };

    loadConversationMessages();
    loadScheduledMessages(selectedUser._id);

    const handleReconnect = () => {
      loadConversationMessages();
    };
    window.addEventListener('online', handleReconnect);
    return () => window.removeEventListener('online', handleReconnect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUser?._id, selectedUser?.isGroup, encryptionStatus, decryptMessage, loadScheduledMessages]);

  // Re-apply transliteration/translation whenever the user switches their displayPreference
  useEffect(() => {
    let active = true;
    const currentMessages = messagesRef.current;
    if (currentMessages.length > 0) {
      applyPreferenceToMessages(currentMessages, displayPreference).then((updated) => {
        if (active) setMessages(updated);
      });
    }

    const currentUsers = usersRef.current;
    if (currentUsers.length > 0) {
      const lastMsgItems = currentUsers
        .filter(
          (u) =>
            u.lastMessage &&
            (!u.lastMessage.messageType || u.lastMessage.messageType === 'text') &&
            !u.lastMessage.encryption?.version &&
            typeof (u.lastMessage.originalContent ?? u.lastMessage.content) === 'string'
        )
        .map((u) => ({
          _id: String(u._id),
          messageType: 'text',
          originalContent: u.lastMessage.originalContent ?? u.lastMessage.content,
          content: u.lastMessage.originalContent ?? u.lastMessage.content,
        }));

      if (lastMsgItems.length > 0) {
        applyPreferenceToMessages(lastMsgItems, displayPreference).then((convertedSnippets) => {
          if (!active) return;
          const byConvId = new Map(convertedSnippets.map((item) => [String(item._id), item]));
          setUsers((prev) =>
            prev.map((u) => {
              const match = byConvId.get(String(u._id));
              if (!match || !u.lastMessage) return u;
              return {
                ...u,
                lastMessage: {
                  ...u.lastMessage,
                  originalContent: match.originalContent,
                  content: match.content,
                },
              };
            })
          );
        });
      }
    }

    return () => {
      active = false;
    };
  }, [displayPreference, applyPreferenceToMessages]);

  // Socket.io Real-time Event Subscriptions
  useEffect(() => {
    if (!socket || encryptionStatus !== 'ready') return;

    // Handle incoming new message
    const handleNewMessage = async (incomingMessage) => {
      const decryptedMsg = await decryptMessage(incomingMessage);
      const rawText = decryptedMsg.originalContent ?? decryptedMsg.content;
      const votePacket = parsePollVotePayload(rawText) || parsePollVotePayload(decryptedMsg.content);

      if (votePacket) {
        const targetPollId = String(votePacket.pollMessageId);
        setMessages((prev) =>
          prev.map((m) => {
            if (String(m._id) !== targetPollId || !m.poll) return m;
            const nextPoll =
              votePacket.action === 'close'
                ? { ...m.poll, closed: true }
                : applyVoteToPoll(m.poll, votePacket.optionId, votePacket.voter);
            saveLocalPollOverride(targetPollId, nextPoll);
            return { ...m, poll: nextPoll };
          })
        );
        return;
      }

      const hydratedMsg = hydrateSinglePollMessage(decryptedMsg);
      const [newMsg] = await applyPreferenceToMessages([hydratedMsg]);
      // If message is from currently open chat partner, or sent by me to currently open partner
      const msgSenderId = String(newMsg.senderId?._id || newMsg.senderId || '');
      const msgReceiverId = String(newMsg.receiverId?._id || newMsg.receiverId || '');
      const msgConversationId = String(newMsg.conversationId?._id || newMsg.conversationId || '');
      const selectedId = String(selectedUser?._id || '');
      const myId = String(user?._id || '');

      if (selectedUser && !selectedUser.isGroup && selectedId === msgSenderId) {
        setMessages((prev) => appendMessageUnique(prev, newMsg));
        // Notify sender that message is read
        socket.emit('markAsRead', {
          senderId: msgSenderId,
          receiverId: myId,
        });
      } else if (selectedUser && !selectedUser.isGroup && selectedId === msgReceiverId && msgSenderId === myId) {
        setMessages((prev) => appendMessageUnique(prev, newMsg));
      } else if (selectedUser?.isGroup && selectedId === msgConversationId) {
        setMessages((prev) => appendMessageUnique(prev, newMsg));
      }

      if (msgSenderId && msgSenderId !== myId) {
        unhideChatLocally(msgSenderId);
      }

      // Show notification when receiving a message while tab is hidden or another chat is open
      if (msgSenderId && msgSenderId !== myId) {
        const targetChatId = msgConversationId || msgSenderId;
        const isViewingSenderChat = selectedId && (selectedId === msgSenderId || selectedId === msgConversationId);
        const isPageHidden = typeof document !== 'undefined' && document.hidden;
        if (!isViewingSenderChat || isPageHidden) {
          markMessagesNotified(myId, [newMsg._id]);
          const matchedConv = usersRef.current.find(
            (u) => String(u._id) === targetChatId || String(u._id) === msgSenderId
          );
          const notifTitle = matchedConv?.fullName || newMsg.senderName || 'New message';
          const notifBody =
            newMsg.messageType === 'image'
              ? 'Sent a photo'
              : newMsg.messageType === 'document'
              ? 'Sent a document'
              : newMsg.messageType === 'audio'
              ? 'Sent a voice message'
              : newMsg.messageType === 'call'
              ? `Missed ${newMsg.callType || 'audio'} call`
              : formatSpecialPreviewContent(newMsg.content, newMsg.messageType) || 'New message';

          if (!isViewingSenderChat) {
            triggerMessageNotification({
              id: String(newMsg._id),
              title: notifTitle,
              body: notifBody,
              conversation: matchedConv || null,
              unreadCount: 1,
            });
          }
          if (isPageHidden) {
            showBrowserMessageNotification({
              title: notifTitle,
              body: notifBody,
              tag: `conversa-msg-${targetChatId}`,
              onClick: () => {
                if (matchedConv) setSelectedUser(matchedConv);
              },
            });
          }
        }
      }

      // Update sidebar conversation list order and snippet
      setUsers((prevUsers) => {
        const userIndex = prevUsers.findIndex(
          (u) => u._id === newMsg.conversationId || u._id === newMsg.senderId || u._id === newMsg.receiverId
        );

        if (userIndex !== -1) {
          const targetUser = prevUsers[userIndex];
          const isCurrentlyActiveChat = selectedUser?._id === targetUser._id;

          const previewContent =
            newMsg.messageType === 'image'
              ? 'Photo'
              : newMsg.messageType === 'document'
              ? 'Document'
              : newMsg.messageType === 'audio'
              ? 'Voice message'
              : newMsg.messageType === 'call'
              ? `Missed ${newMsg.callType} call`
              : newMsg.messageType === 'deleted'
              ? 'Message deleted'
              : formatSpecialPreviewContent(newMsg.content, newMsg.messageType);

          const updatedTargetUser = {
            ...targetUser,
            lastMessage: {
              _id: newMsg._id,
              content: previewContent,
              senderId: newMsg.senderId,
              createdAt: newMsg.createdAt,
              read: newMsg.read,
              messageType: newMsg.messageType,
              callType: newMsg.callType,
              favoritedBy: newMsg.favoritedBy,
            },
            unreadCount:
              !isCurrentlyActiveChat && (targetUser.isGroup || newMsg.senderId === targetUser._id)
                ? (targetUser.unreadCount || 0) + 1
                : 0,
          };

          return sortConversations(prevUsers.map((existingUser) => (
            existingUser._id === updatedTargetUser._id ? updatedTargetUser : existingUser
          )));
        }

        // If new registered user sent message not in state yet, refresh list
        loadUsers();
        return prevUsers;
      });
    };

    const handleGroupCreated = (group) => {
      setUsers((previous) => sortConversations([group, ...previous.filter((entry) => entry._id !== group._id)]));
    };

    const handleUserRegistered = (newUser) => {
      if (!newUser || !newUser._id) return;
      if (newUser._id === user?._id) return;
      setUsers((prev) => {
        if (prev.some((u) => u._id === newUser._id)) return prev;
        return sortConversations([
          {
            ...newUser,
            isBlockedByMe: false,
            hasBlockedMe: false,
            isPinned: false,
            lastMessage: null,
            unreadCount: 0,
          },
          ...prev,
        ]);
      });
    };

    const handleSocketConnect = () => {
      loadUsers();
    };

    // Handle real-time read receipt notification
    const handleMessagesRead = ({ readBy }) => {
      if (selectedUser && selectedUser._id === readBy) {
        setMessages((prev) =>
          prev.map((m) => (m.senderId === user._id ? { ...m, read: true } : m))
        );
      }
      setUsers((prevUsers) =>
        prevUsers.map((u) =>
          u._id === readBy && u.lastMessage && u.lastMessage.senderId === user._id
            ? { ...u, lastMessage: { ...u.lastMessage, read: true } }
            : u
        )
      );
    };

    const handleMessageUpdated = async (encryptedMessage) => {
      const decryptedUpdated = await decryptMessage(encryptedMessage);
      const hydratedUpdated = hydrateSinglePollMessage(decryptedUpdated);
      if (hydratedUpdated.messageType === 'poll' && hydratedUpdated.poll) {
        saveLocalPollOverride(hydratedUpdated._id, hydratedUpdated.poll);
      }
      const [updatedMessage] = await applyPreferenceToMessages([hydratedUpdated]);
      setMessages((prev) => prev.map((message) =>
        String(message._id) === String(updatedMessage._id) ? updatedMessage : message
      ));
      const otherUserId = updatedMessage.conversationId || (updatedMessage.senderId === user?._id
        ? updatedMessage.receiverId
        : updatedMessage.senderId);
      setUsers((prev) => prev.map((conversationUser) => {
        if (conversationUser._id !== otherUserId || conversationUser.lastMessage?._id !== updatedMessage._id) {
          return conversationUser;
        }
        return {
          ...conversationUser,
          lastMessage: {
            ...conversationUser.lastMessage,
              content: updatedMessage.messageType === 'image' ? 'Photo' : updatedMessage.messageType === 'document' ? 'Document' : updatedMessage.messageType === 'audio' ? 'Voice message' : updatedMessage.messageType === 'call' ? `Missed ${updatedMessage.callType} call` : updatedMessage.messageType === 'deleted' ? 'Message deleted' : formatSpecialPreviewContent(updatedMessage.content, updatedMessage.messageType),
            edited: updatedMessage.edited,
            favoritedBy: updatedMessage.favoritedBy,
          },
        };
      }));
    };

    const handleMessageDeleted = ({ messageId, message: deletedMessage }) => {
      if (deletedMessage) {
        setMessages((prev) => prev.map((message) => message._id === messageId ? deletedMessage : message));
      } else {
        setMessages((prev) => prev.filter((message) => message._id !== messageId));
      }
      loadUsers();
    };

    const handleConversationPinUpdated = ({ userId, isPinned }) => {
      setUsers((prev) => sortConversations(prev.map((conversationUser) => (
        conversationUser._id === userId ? { ...conversationUser, isPinned } : conversationUser
      ))));
      setSelectedUser((prev) => (prev?._id === userId ? { ...prev, isPinned } : prev));
    };

    const handleConversationRemovedFromList = ({ userId }) => {
      setUsers((prev) => prev.filter((conversationUser) => conversationUser._id !== userId));
      setSelectedUser((prev) => prev?._id === userId ? null : prev);
      if (selectedUser?._id === userId) setMessages([]);
    };

    const handleUserBlockStatusUpdated = ({ userId, blocked }) => {
      setUsers((prev) => prev.map((conversationUser) => (
        conversationUser._id === userId ? { ...conversationUser, hasBlockedMe: blocked } : conversationUser
      )));
      setSelectedUser((prev) => prev?._id === userId ? { ...prev, hasBlockedMe: blocked } : prev);
    };

    const handleChatHistoryCleared = ({ chatWithId }) => {
      if (selectedUser?._id === chatWithId) setMessages([]);
      setUsers((prev) => prev.map((conversationUser) => (
        conversationUser._id === chatWithId
          ? { ...conversationUser, lastMessage: null, unreadCount: 0 }
          : conversationUser
      )));
    };

    const handleChatHistoryDeleted = ({ actorId, chatWithId }) => {
      if (String(selectedUser?._id) === String(chatWithId)) setMessages([]);
      if (String(actorId) === String(user?._id)) {
        markChatHiddenLocally(chatWithId);
        setUsers((prev) => prev.filter((conversationUser) => String(conversationUser._id) !== String(chatWithId)));
        setSelectedUser((prev) => (String(prev?._id) === String(chatWithId) ? null : prev));
      } else {
        setUsers((prev) => prev.map((conversationUser) => (
          String(conversationUser._id) === String(chatWithId)
            ? { ...conversationUser, lastMessage: null, unreadCount: 0 }
            : conversationUser
        )));
      }
    };

    // Handle typing indicators
    const handleUserTyping = ({ senderId }) => {
      setTypingUsers((prev) => ({ ...prev, [senderId]: true }));
    };

    const handleUserStoppedTyping = ({ senderId }) => {
      setTypingUsers((prev) => {
        const next = { ...prev };
        delete next[senderId];
        return next;
      });
    };

    const handleScheduledMessageExecuted = ({ scheduledMessageId }) => {
      removeLocalScheduledMessage(user?._id, scheduledMessageId);
      setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(scheduledMessageId)));
    };

    const handlePollUpdated = ({ messageId, poll }) => {
      if (messageId && poll) {
        saveLocalPollOverride(messageId, poll);
      }
      setMessages((prevMessages) =>
        prevMessages.map((m) => (String(m._id) === String(messageId) ? { ...m, poll } : m))
      );
    };

    const handleUserLastSeen = ({ userId: targetUserId, lastSeen }) => {
      if (!targetUserId || !lastSeen) return;
      const targetStr = String(targetUserId);
      setUsers((prev) =>
        prev.map((u) => (String(u._id) === targetStr ? { ...u, lastSeen, status: 'offline' } : u))
      );
      setSelectedUser((current) =>
        current && String(current._id) === targetStr
          ? { ...current, lastSeen, status: 'offline' }
          : current
      );
    };

    const handleUserProfileUpdated = ({ userId: targetUserId, fullName, username, email, phone, bio, avatar }) => {
      if (!targetUserId) return;
      const targetStr = String(targetUserId);
      const patch = {
        ...(fullName !== undefined ? { fullName } : {}),
        ...(username !== undefined ? { username } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(bio !== undefined ? { bio } : {}),
        ...(avatar !== undefined ? { avatar } : {}),
      };
      setUsers((prev) =>
        prev.map((u) => (String(u._id) === targetStr ? { ...u, ...patch } : u))
      );
      setSelectedUser((current) =>
        current && String(current._id) === targetStr ? { ...current, ...patch } : current
      );
    };

    socket.on('newMessage', handleNewMessage);
    socket.on('userLastSeen', handleUserLastSeen);
    socket.on('userProfileUpdated', handleUserProfileUpdated);
    socket.on('scheduledMessageExecuted', handleScheduledMessageExecuted);
    socket.on('pollUpdated', handlePollUpdated);
    socket.on('groupCreated', handleGroupCreated);
    socket.on('userRegistered', handleUserRegistered);
    socket.on('connect', handleSocketConnect);
    socket.on('messagesReadNotification', handleMessagesRead);
    socket.on('messageUpdated', handleMessageUpdated);
    socket.on('messageDeleted', handleMessageDeleted);
    socket.on('conversationPinUpdated', handleConversationPinUpdated);
    socket.on('conversationRemovedFromList', handleConversationRemovedFromList);
    socket.on('userBlockStatusUpdated', handleUserBlockStatusUpdated);
    socket.on('chatHistoryCleared', handleChatHistoryCleared);
    socket.on('chatHistoryDeleted', handleChatHistoryDeleted);
    socket.on('userTyping', handleUserTyping);
    socket.on('userStoppedTyping', handleUserStoppedTyping);

    return () => {
      socket.off('newMessage', handleNewMessage);
      socket.off('userLastSeen', handleUserLastSeen);
      socket.off('userProfileUpdated', handleUserProfileUpdated);
      socket.off('scheduledMessageExecuted', handleScheduledMessageExecuted);
      socket.off('pollUpdated', handlePollUpdated);
      socket.off('groupCreated', handleGroupCreated);
      socket.off('userRegistered', handleUserRegistered);
      socket.off('connect', handleSocketConnect);
      socket.off('messagesReadNotification', handleMessagesRead);
      socket.off('messageUpdated', handleMessageUpdated);
      socket.off('messageDeleted', handleMessageDeleted);
      socket.off('conversationPinUpdated', handleConversationPinUpdated);
      socket.off('conversationRemovedFromList', handleConversationRemovedFromList);
      socket.off('userBlockStatusUpdated', handleUserBlockStatusUpdated);
      socket.off('chatHistoryCleared', handleChatHistoryCleared);
      socket.off('chatHistoryDeleted', handleChatHistoryDeleted);
      socket.off('userTyping', handleUserTyping);
      socket.off('userStoppedTyping', handleUserStoppedTyping);
    };
  }, [socket, selectedUser, user, loadUsers, encryptionStatus, decryptMessage, applyPreferenceToMessages]);

  const resolveConversationRecipients = useCallback(async (targetConversation) => {
    let conversation = targetConversation;
    if (!conversation?._id) throw new Error('No conversation selected.');
    let recipients = conversation.isGroup ? conversation.participants || [] : [conversation];

    if (!conversation.isGroup) {
      if (!conversation.encryptionPublicKey) {
        const response = await api.getUserProfile(conversation._id);
        if (!response.success || !response.user?.encryptionPublicKey) {
          throw new Error('Could not load the recipient’s current encryption key. Please retry.');
        }
        conversation = { ...conversation, encryptionPublicKey: response.user.encryptionPublicKey };
        recipients = [conversation];
        setSelectedUser((current) => (
          current?._id === conversation._id
            ? { ...current, encryptionPublicKey: conversation.encryptionPublicKey }
            : current
        ));
        setUsers((current) => current.map((entry) => (
          entry._id === conversation._id
            ? { ...entry, encryptionPublicKey: conversation.encryptionPublicKey }
            : entry
        )));
      }
    } else if (recipients.length === 0 || recipients.some((participant) => !participant.encryptionPublicKey)) {
      const response = await api.getUsers();
      const refreshedGroup = response.users?.find((entry) => String(entry._id) === String(conversation._id));
      if (refreshedGroup) {
        conversation = { ...conversation, participants: refreshedGroup.participants };
        recipients = conversation.participants || [];
        setSelectedUser((current) => (current?._id === conversation._id ? conversation : current));
        setUsers((current) => current.map((entry) => (
          entry._id === conversation._id
            ? { ...entry, participants: conversation.participants }
            : entry
        )));
      }
    }

    return { conversation, recipients };
  }, []);

  // Send message function
  const sendMessage = async (content, messageType = 'text', replyTo = null, attachmentName = '') => {
    if (!selectedUser?._id || !content.trim()) return;

    try {
      const { conversation, recipients } = await resolveConversationRecipients(selectedUser);
      const encryptedMessage = await encryptContent(content.trim(), recipients, attachmentName);
      const res = await api.sendMessage(conversation._id, {
        ...encryptedMessage,
        messageType,
        replyTo: replyTo?._id || (typeof replyTo === 'string' ? replyTo : undefined),
      }, conversation.isGroup);

      if (res.success && res.message) {
        const decryptedMsg = await decryptMessage(res.message);
        const hydratedMsg = hydrateSinglePollMessage(decryptedMsg);
        const [newMsg] = await applyPreferenceToMessages([hydratedMsg]);
        setMessages((prev) => appendMessageUnique(prev, newMsg));

        // Update sidebar list with newest message snippet and move to top
        setUsers((prevUsers) => {
          const index = prevUsers.findIndex((u) => u._id === conversation._id);
          if (index !== -1) {
            const updatedUser = {
              ...prevUsers[index],
              lastMessage: {
                _id: newMsg._id,
                content: newMsg.messageType === 'image' ? 'Photo' : newMsg.messageType === 'document' ? 'Document' : newMsg.messageType === 'audio' ? 'Voice message' : newMsg.messageType === 'call' ? `Missed ${newMsg.callType} call` : newMsg.messageType === 'deleted' ? 'Message deleted' : formatSpecialPreviewContent(newMsg.content, newMsg.messageType),
                senderId: newMsg.senderId,
                createdAt: newMsg.createdAt,
                read: false,
                messageType: newMsg.messageType,
                callType: newMsg.callType,
                favoritedBy: newMsg.favoritedBy,
              },
            };
            return sortConversations(prevUsers.map((conversationUser) => (
              conversationUser._id === conversation._id ? updatedUser : conversationUser
            )));
          }
          return prevUsers;
        });

        return newMsg;
      }
    } catch (err) {
      console.error('Failed to send message:', err);
      throw err;
    }
  };

  const dispatchLocalScheduledItem = useCallback(async (item) => {
    if (!item || !user?._id) return null;
    const targetId = item.isGroup ? item.conversationId : item.receiverId;
    if (!targetId) return null;

    let targetConv =
      (selectedUser && String(selectedUser._id) === String(targetId) ? selectedUser : null) ||
      usersRef.current.find((u) => String(u._id) === String(targetId)) || {
        _id: targetId,
        isGroup: Boolean(item.isGroup),
      };

    const { conversation, recipients } = await resolveConversationRecipients(targetConv);
    const encryptedMessage = await encryptContent(item.content.trim(), recipients, item.attachmentName || '');
    const res = await api.sendMessage(
      conversation._id,
      {
        ...encryptedMessage,
        messageType: item.messageType || 'text',
        replyTo: item.replyTo?._id || item.replyTo || undefined,
      },
      Boolean(item.isGroup)
    );

    if (res.success && res.message) {
      const decryptedMsg = await decryptMessage(res.message);
      const [newMsg] = await applyPreferenceToMessages([decryptedMsg]);
      if (selectedUser && String(selectedUser._id) === String(conversation._id)) {
        setMessages((prev) => appendMessageUnique(prev, newMsg));
      }
      setUsers((prevUsers) => {
        const index = prevUsers.findIndex((u) => String(u._id) === String(conversation._id));
        if (index === -1) return prevUsers;
        const updatedUser = {
          ...prevUsers[index],
          lastMessage: {
            _id: newMsg._id,
            content: newMsg.content,
            senderId: newMsg.senderId,
            createdAt: newMsg.createdAt,
            read: false,
            messageType: newMsg.messageType,
          },
        };
        return sortConversations(
          prevUsers.map((u) => (String(u._id) === String(conversation._id) ? updatedUser : u))
        );
      });
      return newMsg;
    }
    return null;
  }, [user?._id, selectedUser, resolveConversationRecipients, encryptContent, decryptMessage, applyPreferenceToMessages]);

  // Background worker for client-side scheduled messages (handles Render fallback seamlessly)
  useEffect(() => {
    if (!user?._id || encryptionStatus !== 'ready') return undefined;

    const checkDue = async () => {
      const dueItems = claimDueLocalScheduledMessages(user._id, Date.now());
      if (!dueItems.length) return;

      for (const item of dueItems) {
        try {
          const sent = await dispatchLocalScheduledItem(item);
          if (sent) {
            removeLocalScheduledMessage(user._id, item._id);
            setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(item._id)));
          } else {
            failLocalScheduledMessage(user._id, item._id);
          }
        } catch (err) {
          console.error('Failed to dispatch due scheduled message:', err);
          failLocalScheduledMessage(user._id, item._id);
        }
      }
    };

    const intervalId = setInterval(checkDue, 3000);
    checkDue();
    return () => clearInterval(intervalId);
  }, [user?._id, encryptionStatus, dispatchLocalScheduledItem]);

  const scheduleMessage = async (content, scheduledFor, messageType = 'text', replyTo = null, attachmentName = '') => {
    if (!selectedUser?._id || !content?.trim() || !scheduledFor) return null;

    const trimmedContent = content.trim();
    try {
      const { conversation, recipients } = await resolveConversationRecipients(selectedUser);
      const encryptedMessage = await encryptContent(trimmedContent, recipients, attachmentName);
      const res = await api.scheduleMessage(
        conversation._id,
        {
          ...encryptedMessage,
          scheduledFor,
          messageType,
          attachmentName,
          replyTo: replyTo?._id,
        },
        conversation.isGroup
      );

      if (res.success && res.scheduledMessage) {
        const item = {
          ...res.scheduledMessage,
          content: trimmedContent,
        };
        setScheduledMessages((prev) =>
          [...prev, item].sort((a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime())
        );
        return item;
      }
    } catch {
      // Fallback to resilient client-side scheduler when remote backend does not have /api/messages/schedule
      const localItem = addLocalScheduledMessage(user?._id, {
        targetId: selectedUser._id,
        isGroup: Boolean(selectedUser.isGroup),
        content: trimmedContent,
        scheduledFor,
        messageType,
        attachmentName,
        replyTo: replyTo?._id || null,
      });
      if (localItem) {
        setScheduledMessages((prev) =>
          [...prev, localItem].sort((a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime())
        );
        return localItem;
      }
    }
    return null;
  };

  const cancelScheduledMessage = async (id) => {
    const isLocal = String(id).startsWith('local_sched_');
    removeLocalScheduledMessage(user?._id, id);
    setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(id)));

    if (isLocal) {
      return { success: true, cancelledId: id };
    }

    try {
      const res = await api.cancelScheduledMessage(id);
      return res;
    } catch {
      return { success: true, cancelledId: id };
    }
  };

  const sendScheduledMessageNow = async (id) => {
    const targetItem =
      scheduledMessages.find((m) => String(m._id) === String(id)) ||
      getAllLocalScheduledMessages(user?._id).find((m) => String(m._id) === String(id));

    if (String(id).startsWith('local_sched_') || targetItem?.isLocalFallback) {
      if (targetItem) {
        const sentMessage = await dispatchLocalScheduledItem(targetItem);
        removeLocalScheduledMessage(user?._id, id);
        setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(id)));
        return { success: true, sentMessage };
      }
      removeLocalScheduledMessage(user?._id, id);
      setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(id)));
      return { success: true };
    }

    try {
      const res = await api.sendScheduledMessageNow(id);
      if (res.success && res.sentMessage) {
        const decryptedMsg = await decryptMessage(res.sentMessage);
        const [newMsg] = await applyPreferenceToMessages([decryptedMsg]);
        setMessages((prev) => appendMessageUnique(prev, newMsg));
      }
      removeLocalScheduledMessage(user?._id, id);
      setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(id)));
      return res;
    } catch (err) {
      if (targetItem) {
        const sentMessage = await dispatchLocalScheduledItem(targetItem);
        removeLocalScheduledMessage(user?._id, id);
        setScheduledMessages((prev) => prev.filter((m) => String(m._id) !== String(id)));
        return { success: true, sentMessage };
      }
      console.error('Failed to send scheduled message now:', err);
      throw err;
    }
  };

  const createPoll = async (question, options, allowMultipleAnswers = false) => {
    if (!selectedUser?._id || !question?.trim()) return null;
    const trimmedQuestion = question.trim();
    const cleanedOptions = (options || [])
      .map((opt) => (typeof opt === 'string' ? opt.trim() : opt?.text?.trim()))
      .filter(Boolean);

    if (cleanedOptions.length < 2) {
      throw new Error('Please provide at least 2 non-empty options.');
    }

    const updateSidebarWithPoll = (pollMsg, pollQuestionText) => {
      setUsers((prevUsers) => {
        const index = prevUsers.findIndex((u) => String(u._id) === String(selectedUser._id));
        if (index !== -1) {
          const updatedUser = {
            ...prevUsers[index],
            lastMessage: {
              _id: pollMsg._id,
              content: `📊 Poll: ${pollQuestionText}`,
              senderId: pollMsg.senderId,
              createdAt: pollMsg.createdAt,
              read: false,
              messageType: 'poll',
            },
          };
          return sortConversations(
            prevUsers.map((u) => (String(u._id) === String(selectedUser._id) ? updatedUser : u))
          );
        }
        return prevUsers;
      });
    };

    try {
      const res = await api.createPoll(
        selectedUser._id,
        {
          question: trimmedQuestion,
          options: cleanedOptions,
          allowMultipleAnswers,
        },
        selectedUser.isGroup
      );

      if (res.success && res.message) {
        saveLocalPollOverride(res.message._id, res.message.poll);
        setMessages((prev) => appendMessageUnique(prev, res.message));
        updateSidebarWithPoll(res.message, res.message.poll?.question || trimmedQuestion);
        return res.message;
      }
    } catch {
      // Fallback when remote backend does not have /api/messages/poll/:targetId deployed:
      // Send E2EE structured poll message via the group/conversation message endpoint.
      const pollObj = {
        question: trimmedQuestion,
        options: cleanedOptions.map((text, idx) => ({
          id: `opt_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          text,
          voters: [],
        })),
        allowMultipleAnswers: Boolean(allowMultipleAnswers),
        closed: false,
      };

      const encodedPoll = encodePollPayload(pollObj);
      const { conversation, recipients } = await resolveConversationRecipients(selectedUser);
      const encryptedMessage = await encryptContent(encodedPoll, recipients);
      const fallbackRes = await api.sendMessage(
        conversation._id,
        {
          ...encryptedMessage,
          messageType: 'text',
        },
        conversation.isGroup
      );

      if (fallbackRes.success && fallbackRes.message) {
        const decrypted = await decryptMessage(fallbackRes.message);
        const pollMsg = {
          ...hydrateSinglePollMessage(decrypted),
          messageType: 'poll',
          content: trimmedQuestion,
          originalContent: trimmedQuestion,
          poll: pollObj,
        };
        saveLocalPollOverride(pollMsg._id, pollObj);
        setMessages((prev) => appendMessageUnique(prev, pollMsg));
        updateSidebarWithPoll(pollMsg, trimmedQuestion);
        return pollMsg;
      }
    }
    throw new Error('Could not create poll. Please check your connection and try again.');
  };

  const votePoll = async (messageId, optionId) => {
    if (!user?._id || !messageId || !optionId) return;
    const targetMsg = messagesRef.current.find((m) => String(m._id) === String(messageId));
    if (!targetMsg?.poll || targetMsg.poll.closed) return;

    const voterInfo = {
      _id: user._id,
      fullName: user.fullName || 'Member',
      avatar: user.avatar || null,
    };
    const updatedPoll = applyVoteToPoll(targetMsg.poll, optionId, voterInfo);
    saveLocalPollOverride(messageId, updatedPoll);

    // Optimistic local update
    setMessages((prevMessages) =>
      prevMessages.map((msg) =>
        String(msg._id) === String(messageId) ? { ...msg, poll: updatedPoll } : msg
      )
    );

    try {
      const res = await api.votePoll(messageId, optionId);
      if (res.success && res.poll) {
        saveLocalPollOverride(messageId, res.poll);
        setMessages((prevMessages) =>
          prevMessages.map((m) => (String(m._id) === String(messageId) ? { ...m, poll: res.poll } : m))
        );
      }
    } catch {
      // Fallback when remote server does not have PUT /api/messages/poll/:messageId/vote:
      try {
        if (!selectedUser?._id) return;
        const { conversation, recipients } = await resolveConversationRecipients(selectedUser);
        const isCreator = String(targetMsg.senderId?._id || targetMsg.senderId) === String(user._id);
        if (isCreator) {
          const encryptedUpdate = await encryptContent(encodePollPayload(updatedPoll), recipients);
          await api.editMessage(messageId, encryptedUpdate);
        } else {
          const votePacket = encodePollVotePayload({
            pollMessageId: String(messageId),
            optionId,
            voter: voterInfo,
          });
          const encryptedVote = await encryptContent(votePacket, recipients);
          await api.sendMessage(
            conversation._id,
            { ...encryptedVote, messageType: 'text' },
            conversation.isGroup
          );
        }
      } catch (fallbackErr) {
        console.warn('Poll vote sync fallback:', fallbackErr.message);
      }
    }
  };

  const closePoll = async (messageId) => {
    if (!user?._id || !messageId) return null;
    const targetMsg = messagesRef.current.find((m) => String(m._id) === String(messageId));
    if (!targetMsg?.poll) return null;

    const closedPoll = { ...targetMsg.poll, closed: true };
    saveLocalPollOverride(messageId, closedPoll);
    setMessages((prevMessages) =>
      prevMessages.map((m) => (String(m._id) === String(messageId) ? { ...m, poll: closedPoll } : m))
    );

    try {
      const res = await api.closePoll(messageId);
      if (res.success && res.poll) {
        saveLocalPollOverride(messageId, res.poll);
        setMessages((prevMessages) =>
          prevMessages.map((m) => (String(m._id) === String(messageId) ? { ...m, poll: res.poll } : m))
        );
      }
      return res;
    } catch {
      try {
        if (selectedUser?._id && String(targetMsg.senderId?._id || targetMsg.senderId) === String(user._id)) {
          const { recipients } = await resolveConversationRecipients(selectedUser);
          const encryptedUpdate = await encryptContent(encodePollPayload(closedPoll), recipients);
          await api.editMessage(messageId, encryptedUpdate);
        }
      } catch (fallbackErr) {
        console.warn('Poll close sync fallback:', fallbackErr.message);
      }
      return { success: true, poll: closedPoll };
    }
  };

  const createGroup = async (name, memberIds) => {
    const response = await api.createGroup(name, memberIds);
    if (response.success && response.group) {
      setUsers((previous) => sortConversations([response.group, ...previous]));
      setSelectedUser(response.group);
      setMessages([]);
    }
    return response;
  };

  const recordMissedCall = useCallback(async (userId, callType) => {
    const recipient = users.find((entry) => entry._id === userId);
    if (!recipient) throw new Error('Could not find this conversation to save the missed call.');
    const encryptedMessage = await encryptContent(`Missed ${callType} call`, [recipient]);
    const response = await api.sendMessage(userId, {
      ...encryptedMessage,
      messageType: 'call',
      callType,
    });
    if (response.success && response.message) {
      const callMessage = await decryptMessage(response.message);
      if (selectedUser?._id === userId) setMessages((previous) => [...previous, callMessage]);
      setUsers((previous) => sortConversations(previous.map((conversationUser) => (
        conversationUser._id === userId
          ? { ...conversationUser, lastMessage: { ...callMessage, content: `Missed ${callType} call` } }
          : conversationUser
      ))));
    }
    return response;
  }, [decryptMessage, encryptContent, selectedUser?._id, users]);

  const editMessage = async (messageId, content) => {
    const recipients = selectedUser?.isGroup ? selectedUser.participants || [] : [selectedUser].filter(Boolean);
    const encryptedMessage = await encryptContent(content.trim(), recipients);
    const response = await api.editMessage(messageId, encryptedMessage);
    let res = response;
    if (response.success) {
      const decryptedEdited = await decryptMessage(response.message);
      const [convertedEdited] = await applyPreferenceToMessages([decryptedEdited]);
      res = { ...response, message: convertedEdited };
    }
    if (res.success) {
      setMessages((prev) => prev.map((message) => message._id === messageId ? res.message : message));
      const otherUserId = res.message.senderId === user?._id ? res.message.receiverId : res.message.senderId;
      setUsers((prev) => prev.map((conversationUser) => (
        conversationUser._id === otherUserId && conversationUser.lastMessage?._id === messageId
          ? { ...conversationUser, lastMessage: { ...conversationUser.lastMessage, content: res.message.content, edited: true } }
          : conversationUser
      )));
    }
    return res;
  };

  const deleteMessage = async (messageId) => {
    const res = await api.deleteMessage(messageId);
    if (res.success) {
      if (res.message) {
        setMessages((prev) => prev.map((message) => message._id === messageId ? res.message : message));
      }
      await loadUsers();
    }
    return res;
  };

  const toggleFavoriteMessage = async (messageId) => {
    const response = await api.toggleFavoriteMessage(messageId);
    const res = response.success ? { ...response, message: await decryptMessage(response.message) } : response;
    if (res.success) {
      setMessages((prev) => prev.map((message) => message._id === messageId ? res.message : message));
      const otherUserId = res.message.senderId === user?._id ? res.message.receiverId : res.message.senderId;
      setUsers((prev) => prev.map((conversationUser) => (
        conversationUser._id === otherUserId && conversationUser.lastMessage?._id === messageId
          ? { ...conversationUser, lastMessage: { ...conversationUser.lastMessage, favoritedBy: res.message.favoritedBy } }
          : conversationUser
      )));
    }
    return res;
  };

  const reportMessage = async (messageId, reason = '') => {
    const response = await api.reportMessage(messageId, reason);
    if (response.success && response.safetyAlert) {
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === messageId
            ? { ...msg, safetyAlert: response.safetyAlert }
            : msg
        )
      );
    }
    return response;
  };

  const toggleConversationPin = async (userId) => {
    const res = await api.toggleConversationPin(userId);
    if (res.success) {
      setUsers((prev) => sortConversations(prev.map((conversationUser) => (
        conversationUser._id === userId ? { ...conversationUser, isPinned: res.isPinned } : conversationUser
      ))));
      setSelectedUser((prev) => (prev?._id === userId ? { ...prev, isPinned: res.isPinned } : prev));
    }
    return res;
  };

  const removeConversationFromList = async (userId) => {
    const res = await api.removeConversationFromList(userId);
    if (res.success) {
      markChatHiddenLocally(userId);
      setUsers((prev) => prev.filter((conversationUser) => String(conversationUser._id) !== String(userId)));
      if (String(selectedUser?._id) === String(userId)) {
        setSelectedUser(null);
        setMessages([]);
      }
    }
    return res;
  };

  const setUserBlocked = async (userId, blocked) => {
    const res = await api.setUserBlocked(userId, blocked);
    if (res.success) {
      const updateBlockState = (target) => target?._id === userId
        ? { ...target, isBlockedByMe: res.isBlockedByMe }
        : target;
      setUsers((prev) => prev.map(updateBlockState));
      setSelectedUser((prev) => updateBlockState(prev));
    }
    return res;
  };

  const clearChatHistory = async (userId) => {
    const res = await api.clearChatHistory(userId);
    if (res.success) {
      if (selectedUser?._id === userId) setMessages([]);
      setUsers((prev) => prev.map((conversationUser) => (
        conversationUser._id === userId
          ? { ...conversationUser, lastMessage: null, unreadCount: 0 }
          : conversationUser
      )));
    }
    return res;
  };

  const deleteConversationHistory = async (userId) => {
    const res = await api.deleteConversationHistory(userId);
    if (res.success) {
      markChatHiddenLocally(userId);
      setUsers((prev) => prev.filter((conversationUser) => String(conversationUser._id) !== String(userId)));
      if (String(selectedUser?._id) === String(userId)) {
        setSelectedUser(null);
        setMessages([]);
      }
    }
    return res;
  };

  // Emit typing status
  const sendTypingStatus = (isTyping) => {
    if (!socket || !selectedUser?._id || !user?._id) return;
    if (isTyping) {
      socket.emit('typing', { senderId: user._id, receiverId: selectedUser._id });
    } else {
      socket.emit('stopTyping', { senderId: user._id, receiverId: selectedUser._id });
    }
  };

  return (
    <ChatContext.Provider
      value={{
        users,
        selectedUser,
        setSelectedUser,
        messages,
        loadingUsers,
        loadingMessages,
        typingUsers,
        messageNotification,
        dismissMessageNotification,
        loadUsers,
        createGroup,
        recordMissedCall,
        sendMessage,
        scheduledMessages,
        loadScheduledMessages,
        scheduleMessage,
        cancelScheduledMessage,
        sendScheduledMessageNow,
        createPoll,
        votePoll,
        closePoll,
        editMessage,
        deleteMessage,
        toggleFavoriteMessage,
        reportMessage,
        toggleConversationPin,
        removeConversationFromList,
        setUserBlocked,
        clearChatHistory,
        deleteConversationHistory,
        sendTypingStatus,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
};
