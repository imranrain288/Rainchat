import { Server } from 'socket.io';
import http from 'http';
import express from 'express';
import { User } from '../models/User.js';
import { Message } from '../models/Message.js';

const app = express();
const server = http.createServer(app);
const allowedOrigins = [
  ...(process.env.CLIENT_ORIGIN || process.env.CLIENT_URL || [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ].join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  'https://localhost',
];

const io = new Server(server, {
  path: process.env.VERCEL ? '/api/socket-io/socket.io' : '/socket.io',
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  },
});

const userSocketMap = new Map();
const backgroundStreamMap = new Map(); // userId -> Set<Express.Response> (native Android background SSE)
const pendingCallsMap = new Map(); // calleeId -> { callId, from, payload, candidates: [], timer }

const currentAppRelease = {
  version: process.env.APP_VERSION || '2.1.0',
  message: process.env.APP_UPDATE_MESSAGE || 'Conversa has been updated with new features and improvements.',
  updatedAt: new Date().toISOString(),
};

export const getCurrentAppRelease = () => ({ ...currentAppRelease });

export const broadcastAppUpdate = ({ version, message } = {}) => {
  if (version) currentAppRelease.version = String(version).trim();
  if (message) currentAppRelease.message = String(message).trim();
  currentAppRelease.updatedAt = new Date().toISOString();
  const payload = getCurrentAppRelease();
  io.emit('appUpdated', payload);
  for (const streams of backgroundStreamMap.values()) {
    streams.forEach((res) => writeSseEvent(res, 'app_update', payload));
  }
  return payload;
};

const PENDING_CALL_TTL_MS = 38_000;

export const getUserRoom = (userId) => {
  const normalizedUserId = userId?.toString();
  return normalizedUserId ? `user:${normalizedUserId}` : null;
};

export const getOnlineUserIds = () => {
  const ids = new Set();
  for (const uid of userSocketMap.keys()) ids.add(uid);
  for (const uid of backgroundStreamMap.keys()) ids.add(uid);
  return [...ids];
};

export const isUserOnline = (userId) => {
  const normalizedUserId = userId?.toString();
  if (!normalizedUserId) return false;
  return (
    (userSocketMap.get(normalizedUserId)?.size || 0) > 0 ||
    (backgroundStreamMap.get(normalizedUserId)?.size || 0) > 0
  );
};

export const hasActiveForegroundSocket = (userId) => {
  const normalizedUserId = userId?.toString();
  if (!normalizedUserId) return false;
  return (userSocketMap.get(normalizedUserId)?.size || 0) > 0;
};

const markUserOfflineIfDisconnected = (userId) => {
  const normalizedUserId = userId?.toString();
  if (!normalizedUserId || isUserOnline(normalizedUserId)) return;
  const lastSeen = new Date();
  User.findByIdAndUpdate(normalizedUserId, { status: 'offline', lastSeen }).catch(() => {});
  io.emit('userLastSeen', { userId: normalizedUserId, lastSeen: lastSeen.toISOString() });
};

const notifyCallerRinging = (callerId, calleeId, callId, isGroup = false) => {
  const callerRoom = getUserRoom(callerId);
  if (callerRoom) {
    io.to(callerRoom).emit('call:ringing', {
      callId,
      from: calleeId?.toString(),
      isGroup: Boolean(isGroup),
    });
  }
};

export const broadcastOnlineUsers = () => {
  io.emit('getOnlineUsers', getOnlineUserIds());
};

const writeSseEvent = (res, eventName, data) => {
  try {
    if (!res.writableEnded) {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  } catch {
    // Ignore closed stream writes
  }
};

export const pushBackgroundEvent = (userId, eventName, data) => {
  const normalizedUserId = userId?.toString();
  const streams = normalizedUserId ? backgroundStreamMap.get(normalizedUserId) : null;
  if (!streams || streams.size === 0) return false;
  streams.forEach((res) => writeSseEvent(res, eventName, data));
  return true;
};

export const registerBackgroundStream = (userId, res) => {
  const normalizedUserId = userId?.toString();
  if (!normalizedUserId) return;
  const wasOffline = !isUserOnline(normalizedUserId);
  const streams = backgroundStreamMap.get(normalizedUserId) || new Set();
  streams.add(res);
  backgroundStreamMap.set(normalizedUserId, streams);
  User.findByIdAndUpdate(normalizedUserId, { status: 'online' }).catch(() => {});
  broadcastOnlineUsers();

  // If a call is already waiting/ringing for this user, notify immediately and switch caller to Ringing
  const pending = pendingCallsMap.get(normalizedUserId);
  if (pending) {
    writeSseEvent(res, 'incoming_call', {
      callId: pending.callId,
      from: pending.from,
      callerName: pending.payload.callerName || pending.payload.displayName || 'Conversa user',
      callType: pending.payload.callType || 'audio',
      isGroup: Boolean(pending.payload.isGroup),
    });
    notifyCallerRinging(pending.from, normalizedUserId, pending.callId, pending.payload.isGroup);
  }

  // If the device just came back online in the background, notify about unread messages sent while offline
  if (wasOffline && !hasActiveForegroundSocket(normalizedUserId)) {
    Message.find({ receiverId: normalizedUserId, read: false })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('senderId', 'fullName')
      .then((unreadMessages) => {
        if (!unreadMessages.length || res.writableEnded) return;
        const latest = unreadMessages[0];
        const senderName = latest.senderId?.fullName || 'Conversa';
        const preview =
          unreadMessages.length > 1
            ? `${unreadMessages.length} new messages while you were offline`
            : latest.messageType === 'image'
            ? 'Sent a photo'
            : latest.messageType === 'audio'
            ? 'Sent a voice message'
            : latest.messageType === 'document'
            ? 'Sent a document'
            : latest.messageType === 'call'
            ? `Missed ${latest.callType || 'audio'} call`
            : latest.encryption
            ? 'New encrypted message'
            : String(latest.content || 'New message').slice(0, 100);
        writeSseEvent(res, 'new_message', {
          messageId: latest._id.toString(),
          senderId: latest.senderId?._id?.toString() || '',
          senderName: unreadMessages.length > 1 ? 'Conversa' : senderName,
          preview,
          unreadCount: unreadMessages.length,
        });
      })
      .catch(() => {});
  }
};

export const unregisterBackgroundStream = (userId, res) => {
  const normalizedUserId = userId?.toString();
  if (!normalizedUserId) return;
  const streams = backgroundStreamMap.get(normalizedUserId);
  if (!streams) return;
  streams.delete(res);
  if (streams.size === 0) {
    backgroundStreamMap.delete(normalizedUserId);
  }
  markUserOfflineIfDisconnected(normalizedUserId);
  broadcastOnlineUsers();
};

export const getPendingCallForUser = (userId) => {
  const normalizedUserId = userId?.toString();
  const entry = normalizedUserId ? pendingCallsMap.get(normalizedUserId) : null;
  if (!entry) return null;
  return {
    offerPayload: { ...entry.payload, from: entry.from },
    candidates: entry.candidates,
  };
};

export const clearPendingCallForUser = (userId, callId = null) => {
  const normalizedUserId = userId?.toString();
  if (!normalizedUserId) return null;
  const entry = pendingCallsMap.get(normalizedUserId);
  if (!entry) return null;
  if (callId && entry.callId !== callId) return null;
  if (entry.timer) clearTimeout(entry.timer);
  pendingCallsMap.delete(normalizedUserId);
  return entry;
};

export const declinePendingCallFromBackground = (calleeUserId, callId = null) => {
  const cleared = clearPendingCallForUser(calleeUserId, callId);
  if (!cleared) return false;
  const callerRoom = getUserRoom(cleared.from);
  if (callerRoom) {
    io.to(callerRoom).emit('call:decline', {
      callId: cleared.callId,
      from: calleeUserId.toString(),
      isGroup: Boolean(cleared.payload.isGroup),
    });
  }
  pushBackgroundEvent(calleeUserId, 'call_ended', { callId: cleared.callId });
  return true;
};

io.on('connection', (socket) => {
  const userId = socket.handshake.query.userId;
  socket.data.userId = userId && userId !== 'undefined' ? userId : null;

  if (socket.data.userId) {
    socket.join(getUserRoom(userId));
    const sockets = userSocketMap.get(userId) || new Set();
    sockets.add(socket.id);
    userSocketMap.set(userId, sockets);
    User.findByIdAndUpdate(userId, { status: 'online' }).catch(() => {});
    console.log(`\x1b[36m⚡ Socket connected: User ${userId} (Socket: ${socket.id})\x1b[0m`);

    // Replay any pending background/offline call offer + buffered ICE candidates to the newly opened app
    const pending = pendingCallsMap.get(socket.data.userId);
    if (pending) {
      notifyCallerRinging(pending.from, socket.data.userId, pending.callId, pending.payload.isGroup);
      setTimeout(() => {
        if (!socket.connected) return;
        const stillPending = pendingCallsMap.get(socket.data.userId);
        if (!stillPending || stillPending.callId !== pending.callId) return;
        socket.emit('call:offer', { ...stillPending.payload, from: stillPending.from });
        stillPending.candidates.forEach((candidate) => {
          socket.emit('call:ice-candidate', {
            callId: stillPending.callId,
            isGroup: Boolean(stillPending.payload.isGroup),
            candidate,
            from: stillPending.from,
          });
        });
      }, 250);
    }
  }
  broadcastOnlineUsers();

  socket.on('typing', ({ senderId, receiverId }) => {
    const receiverRoom = getUserRoom(receiverId);
    if (receiverRoom) io.to(receiverRoom).emit('userTyping', { senderId });
  });

  socket.on('stopTyping', ({ senderId, receiverId }) => {
    const receiverRoom = getUserRoom(receiverId);
    if (receiverRoom) io.to(receiverRoom).emit('userStoppedTyping', { senderId });
  });

  socket.on('markAsRead', ({ senderId, receiverId }) => {
    const senderRoom = getUserRoom(senderId);
    if (senderRoom) io.to(senderRoom).emit('messagesReadNotification', { readBy: receiverId });
  });

  const relayCallSignal = async (eventName, payload = {}) => {
    const recipientId = payload.to?.toString();
    const recipientRoom = getUserRoom(recipientId);
    if (!socket.data.userId || !recipientRoom) {
      if (socket.data.userId && payload.callId && !payload.isGroup) {
        socket.emit('call:unavailable', { callId: payload.callId });
      }
      return;
    }

    const recipientSockets = await io.in(recipientRoom).fetchSockets();
    const hasBackgroundStream = (backgroundStreamMap.get(recipientId)?.size || 0) > 0;
    const { to, ...signal } = payload;

    // Clear pending buffer when callee answers or declines
    if (eventName === 'call:answer' || eventName === 'call:decline') {
      clearPendingCallForUser(socket.data.userId, payload.callId);
      pushBackgroundEvent(socket.data.userId, 'call_ended', { callId: payload.callId });
    }

    // If caller cancels/ends a call while callee was still waking up from background
    if (eventName === 'call:end') {
      clearPendingCallForUser(recipientId, payload.callId);
      pushBackgroundEvent(recipientId, 'call_ended', { callId: payload.callId });
    }

    if (!recipientSockets.length) {
      if (eventName === 'call:offer') {
        clearPendingCallForUser(recipientId);
        const timer = setTimeout(() => {
          const expired = pendingCallsMap.get(recipientId);
          if (expired?.callId === payload.callId) {
            pendingCallsMap.delete(recipientId);
            pushBackgroundEvent(recipientId, 'call_ended', { callId: payload.callId });
          }
        }, PENDING_CALL_TTL_MS);

        pendingCallsMap.set(recipientId, {
          callId: payload.callId,
          from: socket.data.userId,
          payload: signal,
          candidates: [],
          timer,
        });

        if (hasBackgroundStream) {
          pushBackgroundEvent(recipientId, 'incoming_call', {
            callId: payload.callId,
            from: socket.data.userId,
            callerName: payload.callerName || payload.displayName || 'Conversa user',
            callType: payload.callType || 'audio',
            isGroup: Boolean(payload.isGroup),
          });
          // Callee is reachable in background -> notify caller that phone is Ringing
          notifyCallerRinging(socket.data.userId, recipientId, payload.callId, payload.isGroup);
        } else {
          // Callee is currently offline -> keep caller in Calling state while waiting for reconnect
          socket.emit('call:calling', {
            callId: payload.callId,
            to: recipientId,
            isGroup: Boolean(payload.isGroup),
          });
        }
        return;
      }

      if (eventName === 'call:ice-candidate') {
        const pending = pendingCallsMap.get(recipientId);
        if (pending && pending.callId === payload.callId && payload.candidate && pending.candidates.length < 40) {
          pending.candidates.push(payload.candidate);
        }
        return;
      }

      return;
    }

    io.to(recipientRoom).emit(eventName, { ...signal, from: socket.data.userId });
    if (eventName === 'call:offer') {
      notifyCallerRinging(socket.data.userId, recipientId, payload.callId, payload.isGroup);
    }
  };

  ['call:offer', 'call:answer', 'call:ice-candidate', 'call:decline', 'call:end', 'call:busy', 'call:screen-share'].forEach((eventName) => {
    socket.on(eventName, (payload) => {
      relayCallSignal(eventName, payload)
        .catch((error) => console.error(`Failed to relay ${eventName}:`, error.message));
    });
  });

  socket.on('disconnect', () => {
    if (socket.data.userId) {
      const sockets = userSocketMap.get(socket.data.userId);
      sockets?.delete(socket.id);
      if (!sockets?.size) userSocketMap.delete(socket.data.userId);
      markUserOfflineIfDisconnected(socket.data.userId);
      console.log(`\x1b[33m⚡ Socket disconnected: User ${userId} (Socket: ${socket.id})\x1b[0m`);
    }
    broadcastOnlineUsers();
  });
});

export { app, io, server };
