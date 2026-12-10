import {
  translateTextResilient,
  transliterateBatchResilient,
} from './translator.service.js';

export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API_BASE_URL = `${API_ORIGIN}/api`;

export const apiRequest = async (endpoint, options = {}) => {
  const token = localStorage.getItem('token');

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    const error = new Error(networkErr?.message || 'You appear to be offline.');
    error.isNetworkError = true;
    throw error;
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || 'An unexpected error occurred');
    error.status = response.status;
    throw error;
  }

  return data;
};

export const api = {
  // Auth
  signup: (userData) =>
    apiRequest('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(userData),
    }),

  login: (credentials) =>
    apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),

  forgotPassword: (email) =>
    apiRequest('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: ({ email, otp, newPassword }) =>
    apiRequest('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, otp, newPassword }),
    }),

  getMe: () => apiRequest('/auth/me'),

  updateProfile: (profileData) =>
    apiRequest('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(profileData),
    }),

  deleteAccount: () => apiRequest('/auth/account', { method: 'DELETE' }),

  getLinkedDevices: () => apiRequest('/auth/devices'),
  createDeviceLinkCode: () => apiRequest('/auth/devices/link-code', { method: 'POST' }),
  linkDevice: (deviceData) => apiRequest('/auth/devices/link', { method: 'POST', body: JSON.stringify(deviceData) }),
  unlinkDevice: (deviceId) => apiRequest(`/auth/devices/${deviceId}`, { method: 'DELETE' }),

  // Users & Conversations
  getUsers: (search = '') =>
    apiRequest(`/users${search ? `?search=${encodeURIComponent(search)}` : ''}`),

  getContacts: () => apiRequest('/users/contacts'),

  addContact: (contactData) =>
    apiRequest('/users/contacts', {
      method: 'POST',
      body: JSON.stringify(contactData),
    }),

  removeContact: (contactId) =>
    apiRequest(`/users/contacts/${contactId}`, {
      method: 'DELETE',
    }),

  createGroup: (name, memberIds) =>
    apiRequest('/users/groups', {
      method: 'POST',
      body: JSON.stringify({ name, memberIds }),
    }),

  getEncryptionKey: () => apiRequest('/users/encryption-key'),

  registerEncryptionKey: (publicKey) =>
    apiRequest('/users/encryption-key', {
      method: 'PUT',
      body: JSON.stringify({ publicKey }),
    }),

  resetEncryptionKey: (publicKey) =>
    apiRequest('/users/encryption-key/reset', {
      method: 'POST',
      body: JSON.stringify({ publicKey, confirmReset: true }),
    }),

  getUserProfile: (id) => apiRequest(`/users/${id}`),

  setUserBlocked: (id, blocked) =>
    apiRequest(`/users/${id}/block`, {
      method: 'PUT',
      body: JSON.stringify({ blocked }),
    }),

  // Messages
  getMessages: (userId, isGroup = false) => apiRequest(`/messages/${isGroup ? 'group/' : ''}${userId}`),

  transliterateMessages: (items, targetPreference) =>
    transliterateBatchResilient(items, targetPreference, apiRequest),

  translateText: (text, targetPreference) =>
    translateTextResilient(text, targetPreference, apiRequest),

  getFavoriteMessages: () => apiRequest('/messages/favorites'),

  scheduleMessage: (targetId, messageData, isGroup = false) =>
    apiRequest(`/messages/schedule/${targetId}`, {
      method: 'POST',
      body: JSON.stringify({ ...messageData, isGroup }),
    }),

  getScheduledMessages: (targetId) =>
    apiRequest(`/messages/scheduled${targetId ? `?targetId=${targetId}` : ''}`),

  cancelScheduledMessage: (scheduledMessageId) =>
    apiRequest(`/messages/scheduled/${scheduledMessageId}`, { method: 'DELETE' }),

  sendScheduledMessageNow: (scheduledMessageId) =>
    apiRequest(`/messages/scheduled/${scheduledMessageId}/send-now`, { method: 'POST' }),

  createPoll: (targetId, pollData, isGroup = true) =>
    apiRequest(`/messages/poll/${targetId}`, {
      method: 'POST',
      body: JSON.stringify({ ...pollData, isGroup }),
    }),

  votePoll: (messageId, optionId) =>
    apiRequest(`/messages/poll/${messageId}/vote`, {
      method: 'PUT',
      body: JSON.stringify({ optionId }),
    }),

  closePoll: (messageId) =>
    apiRequest(`/messages/poll/${messageId}/close`, {
      method: 'PUT',
    }),

  sendMessage: (userId, messageData, isGroup = false) =>
    apiRequest(`/messages/${isGroup ? 'group/' : 'send/'}${userId}`, {
      method: 'POST',
      body: JSON.stringify(messageData),
    }),

  editMessage: (messageId, messageData) =>
    apiRequest(`/messages/${messageId}`, {
      method: 'PUT',
      body: JSON.stringify(messageData),
    }),

  deleteMessage: (messageId) =>
    apiRequest(`/messages/${messageId}`, { method: 'DELETE' }),

  toggleFavoriteMessage: (messageId) =>
    apiRequest(`/messages/${messageId}/favorite`, { method: 'PUT' }),

  reportMessage: (messageId, reason = '') =>
    apiRequest(`/messages/${messageId}/report`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    }),

  toggleConversationPin: (userId) =>
    apiRequest(`/users/${userId}/conversation/pin`, { method: 'PUT' }),

  removeConversationFromList: (userId) =>
    apiRequest(`/users/${userId}/conversation`, { method: 'DELETE' }),

  clearChatHistory: (userId) =>
    apiRequest(`/messages/conversation/${userId}/history`, { method: 'DELETE' }),

  deleteConversationHistory: (userId) =>
    apiRequest(`/messages/conversation/${userId}`, { method: 'DELETE' }),

  markAsRead: (userId) =>
    apiRequest(`/messages/read/${userId}`, {
      method: 'PUT',
    }),

  // Stories (24h photos & <=20s short videos)
  getStories: () => apiRequest('/stories'),

  createStory: (storyData) =>
    apiRequest('/stories', {
      method: 'POST',
      body: JSON.stringify(storyData),
    }),

  markStoryViewed: (storyId) =>
    apiRequest(`/stories/${storyId}/view`, {
      method: 'POST',
    }),

  reactToStory: (storyId, type) =>
    apiRequest(`/stories/${storyId}/react`, {
      method: 'POST',
      body: JSON.stringify({ type }),
    }),

  addStoryComment: (storyId, text) =>
    apiRequest(`/stories/${storyId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  deleteStoryComment: (storyId, commentId) =>
    apiRequest(`/stories/${storyId}/comments/${commentId}`, {
      method: 'DELETE',
    }),

  deleteStory: (storyId) =>
    apiRequest(`/stories/${storyId}`, {
      method: 'DELETE',
    }),

  // Background presence / pending incoming call wakeup
  getPendingBackgroundCall: () => apiRequest('/users/presence/pending-call'),

  declineBackgroundCall: (callId) =>
    apiRequest('/users/presence/decline-call', {
      method: 'POST',
      body: JSON.stringify({ callId }),
    }),

  // Stream-upload APK, app packages, or large attachments (up to 100 MB) with progress
  uploadAttachment: (file, { onProgress } = {}) =>
    new Promise((resolve, reject) => {
      const token = localStorage.getItem('token');
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/messages/upload-attachment`, true);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file?.name || 'app-package.apk'));

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && typeof onProgress === 'function') {
          const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {
          data = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && data.success) {
          resolve(data);
        } else {
          reject(new Error(data.message || `Upload failed (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading file.'));
      xhr.onabort = () => reject(new Error('Upload was cancelled.'));
      xhr.send(file);
    }),
};
