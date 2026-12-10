const NOTIFIED_IDS_PREFIX = 'conversa_notified_msg_ids_';
const MAX_STORED_NOTIFIED_IDS = 120;

export const formatLastSeen = (lastSeenValue, now = new Date()) => {
  if (!lastSeenValue) return 'Offline';
  const date = new Date(lastSeenValue);
  if (Number.isNaN(date.getTime())) return 'Offline';

  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000) return 'Last seen just now';

  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) {
    return `Last seen ${diffMinutes}m ago`;
  }

  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86_400_000);

  if (dayDiff === 0) {
    return `Last seen today at ${timeStr}`;
  }
  if (dayDiff === 1) {
    return `Last seen yesterday at ${timeStr}`;
  }

  const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `Last seen ${dateStr} at ${timeStr}`;
};

export const getNotifiedMessageIds = (userId) => {
  if (!userId) return new Set();
  try {
    const raw = localStorage.getItem(`${NOTIFIED_IDS_PREFIX}${userId}`);
    const parsed = JSON.parse(raw || '[]');
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
};

export const markMessagesNotified = (userId, ids = []) => {
  if (!userId || !ids.length) return;
  try {
    const existing = Array.from(getNotifiedMessageIds(userId));
    const merged = Array.from(new Set([...existing, ...ids.map(String)])).slice(-MAX_STORED_NOTIFIED_IDS);
    localStorage.setItem(`${NOTIFIED_IDS_PREFIX}${userId}`, JSON.stringify(merged));
  } catch {
    // Ignore storage errors
  }
};

export const findUnnotifiedOfflineConversations = (conversations = [], currentUserId, notifiedIds = new Set(), activeChatId = null) => {
  if (!Array.isArray(conversations)) return [];
  return conversations.filter((conv) => {
    if (!conv?._id || !conv.lastMessage?._id) return false;
    if ((conv.unreadCount || 0) <= 0) return false;
    if (String(conv._id) === String(activeChatId || '')) return false;
    const senderId = String(conv.lastMessage.senderId?._id || conv.lastMessage.senderId || '');
    if (currentUserId && senderId === String(currentUserId)) return false;
    return !notifiedIds.has(String(conv.lastMessage._id));
  });
};

export const showBrowserMessageNotification = ({ title, body, tag, onClick }) => {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return null;
    if (Notification.permission !== 'granted') return null;
    const notification = new Notification(title || 'Conversa', {
      body: body || 'You have a new message',
      tag: tag || `conversa-msg-${Date.now()}`,
      renotify: true,
    });
    notification.onclick = () => {
      try {
        window.focus();
        onClick?.();
      } catch {
        // Ignore focus errors
      }
      notification.close();
    };
    return notification;
  } catch {
    return null;
  }
};
