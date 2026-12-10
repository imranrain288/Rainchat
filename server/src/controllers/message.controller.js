import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Message } from '../models/Message.js';
import { Conversation } from '../models/Conversation.js';
import { getUserRoom, hasActiveForegroundSocket, isUserOnline, pushBackgroundEvent, io } from '../socket/socket.js';
import { User } from '../models/User.js';
import { sendOfflineMessageEmail } from '../services/email.service.js';
import { applyMessageTransliteration, convert, convertAsync } from '../services/transliteration/index.js';
import { analyzeMessageContent } from '../services/spamFilter.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APPS_UPLOAD_DIR = path.join(__dirname, '../../uploads/apps');
const MAX_APP_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'apk', 'xapk', 'apks', 'aab', 'ipa', 'exe', 'msi', 'dmg', 'appimage', 'deb', 'rpm', 'zip',
  'pdf', 'txt', 'doc', 'docx', 'xls', 'xlsx',
]);

// @desc Stream-upload an APK, app package, or large document to disk (up to 100 MB)
// @route POST /api/messages/upload-attachment
export const uploadMessageAttachment = (req, res) => {
  try {
    let rawName = 'app-package.apk';
    if (typeof req.headers['x-file-name'] === 'string' && req.headers['x-file-name'].trim()) {
      try {
        rawName = decodeURIComponent(req.headers['x-file-name'].trim());
      } catch {
        rawName = req.headers['x-file-name'].trim();
      }
    }
    const baseName = path.basename(rawName).slice(0, 180) || 'app-package.apk';
    const ext = path.extname(baseName).replace(/^\./, '').toLowerCase();
    if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported file type. Upload APK, XAPK, AAB, IPA, EXE, MSI, DMG, ZIP, or standard documents.',
      });
    }

    const declaredLength = Number(req.headers['content-length'] || 0);
    if (declaredLength > MAX_APP_UPLOAD_BYTES) {
      return res.status(413).json({
        success: false,
        message: 'App / APK file must be 100 MB or smaller.',
      });
    }

    fs.mkdirSync(APPS_UPLOAD_DIR, { recursive: true });
    const safeStem = path
      .basename(baseName, path.extname(baseName))
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'app';
    const storedName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeStem}.${ext}`;
    const destPath = path.join(APPS_UPLOAD_DIR, storedName);
    const writeStream = fs.createWriteStream(destPath);

    let totalBytes = 0;
    let settled = false;

    const failUpload = (status, message) => {
      if (settled) return;
      settled = true;
      writeStream.destroy();
      fs.unlink(destPath, () => {});
      if (!res.headersSent) {
        res.status(status).json({ success: false, message });
      }
    };

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_APP_UPLOAD_BYTES) {
        failUpload(413, 'App / APK file must be 100 MB or smaller.');
        req.pause();
        return;
      }
      writeStream.write(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      writeStream.end(() => {
        if (settled) return;
        if (totalBytes === 0) {
          failUpload(400, 'Uploaded file was empty.');
          return;
        }
        settled = true;
        res.status(201).json({
          success: true,
          fileUrl: `/uploads/apps/${storedName}`,
          fileName: baseName,
          fileSize: totalBytes,
          extension: ext,
        });
      });
    });

    req.on('error', () => failUpload(500, 'Upload interrupted. Please try again.'));
    writeStream.on('error', () => failUpload(500, 'Failed to save uploaded file.'));
  } catch (error) {
    console.error('Error in uploadMessageAttachment:', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Failed to upload app package.' });
    }
  }
};

const emitToMessageParticipants = (message, event, payload) => {
  [message.senderId, message.receiverId].filter(Boolean).forEach((participantId) => {
    const socketId = getUserRoom(participantId);
    if (socketId) io.to(socketId).emit(event, payload);
  });
  if (message.conversationId) {
    Conversation.findById(message.conversationId).then((conversation) => {
      conversation?.participants.forEach((participantId) => {
        const socketId = getUserRoom(participantId);
        if (socketId) io.to(socketId).emit(event, payload);
      });
    }).catch((error) => console.error('Failed to notify group members:', error.message));
  }
};

const hasValidEncryption = (content, encryption, participantIds) => {
  if (typeof content !== 'string' || content.length > 12_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) return false;
  if (encryption?.version !== 1 || typeof encryption.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(encryption.iv)) return false;
  if (!Array.isArray(encryption.keys) || encryption.keys.length !== participantIds.length) return false;
  const requiredIds = new Set(participantIds.map((id) => id.toString()));
  for (const entry of encryption.keys) {
    if (typeof entry.userId !== 'string' && !entry.userId) return false;
    const userId = entry.userId.toString();
    if (!requiredIds.delete(userId) || typeof entry.wrappedKey !== 'string' || entry.wrappedKey.length > 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(entry.wrappedKey)) return false;
  }
  return requiredIds.size === 0;
};


// @desc Get all messages for a specific conversation
// @route GET /api/messages/:id
export const getMessages = async (req, res) => {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    const messages = await Message.find({
      $or: [
        { senderId: myId, receiverId: userToChatId },
        { senderId: userToChatId, receiverId: myId },
      ],
    })
      .populate('replyTo', 'content senderId messageType encryption callType')
      .populate('poll.options.voters', 'fullName avatar')
      .sort({ createdAt: 1 });

    // Mark unread messages sent by userToChatId as read
    const updateResult = await Message.updateMany(
      {
        senderId: userToChatId,
        receiverId: myId,
        read: false,
      },
      {
        $set: { read: true, readAt: new Date() },
      }
    );

    if (updateResult.modifiedCount > 0) {
      const senderSocketId = getUserRoom(userToChatId);
      if (senderSocketId) {
        io.to(senderSocketId).emit('messagesReadNotification', {
          readBy: myId,
        });
      }
    }

    const readerPref = req.user.displayPreference || 'original';
    return res.status(200).json({
      success: true,
      messages: messages.map((m) => applyMessageTransliteration(m, readerPref)),
    });
  } catch (error) {
    console.error('Error in getMessages:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve messages.',
      error: error.message,
    });
  }
};

export const getGroupMessages = async (req, res) => {
  try {
    const conversation = await Conversation.findOne({ _id: req.params.id, isGroup: true, participants: req.user._id });
    if (!conversation) return res.status(404).json({ success: false, message: 'Group not found.' });
    const messages = await Message.find({ conversationId: conversation._id })
      .populate('replyTo', 'content senderId messageType attachmentName encryption callType')
      .populate('poll.options.voters', 'fullName avatar')
      .sort({ createdAt: 1 });
    const readerPref = req.user.displayPreference || 'original';
    return res.status(200).json({
      success: true,
      messages: messages.map((m) => applyMessageTransliteration(m, readerPref)),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve group messages.' });
  }
};

export const sendGroupMessage = async (req, res) => {
  try {
    const { content, messageType = 'text', replyTo, attachmentName, encryption } = req.body;
    const conversation = await Conversation.findOne({ _id: req.params.id, isGroup: true, participants: req.user._id });
    if (!conversation) return res.status(404).json({ success: false, message: 'Group not found.' });
    if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ success: false, message: 'Message content cannot be empty.' });
    if (!['text', 'image', 'document', 'audio', 'emoji'].includes(messageType)) {
      return res.status(400).json({ success: false, message: 'Unsupported or invalid attachment.' });
    }
    if (encryption && !hasValidEncryption(content, encryption, conversation.participants)) {
      return res.status(400).json({ success: false, message: 'The encrypted message is invalid or missing a group member key.' });
    }
    let replyMessage = null;
    if (replyTo) {
      replyMessage = await Message.findOne({ _id: replyTo, conversationId: conversation._id });
      if (!replyMessage) return res.status(400).json({ success: false, message: 'The reply target is not in this group.' });
    }
    const safetyEvaluation = (!encryption && messageType === 'text') ? analyzeMessageContent(content.trim()) : null;
    const safetyAlert = safetyEvaluation?.isHarmful ? {
      isFlagged: true,
      category: safetyEvaluation.category,
      severity: safetyEvaluation.severity,
      reason: safetyEvaluation.reason,
      label: safetyEvaluation.label,
    } : undefined;

    const newMessage = await Message.create({
      senderId: req.user._id,
      conversationId: conversation._id,
      content: content.trim(),
      messageType,
      encryption,
      attachmentName: messageType === 'document' ? String(attachmentName || 'Document').slice(0, 255) : undefined,
      replyTo: replyMessage?._id || null,
      safetyAlert,
    });
    if (replyMessage) await newMessage.populate('replyTo', 'content senderId messageType attachmentName encryption callType');
    conversation.lastMessage = newMessage._id;
    conversation.hiddenFor = [];
    await conversation.save();
    const [sender, groupMembers] = await Promise.all([
      User.findById(req.user._id).select('fullName avatar displayPreference'),
      User.find({ _id: { $in: conversation.participants } }).select('_id displayPreference'),
    ]);
    const prefMap = new Map(groupMembers.map((u) => [u._id.toString(), u.displayPreference || 'original']));
    const messagePayload = { ...newMessage.toObject(), senderName: sender.fullName, senderAvatar: sender.avatar };
    conversation.participants.forEach((participantId) => {
      if (participantId.equals(req.user._id)) return;
      const socketId = getUserRoom(participantId);
      const participantPref = prefMap.get(participantId.toString()) || 'original';
      if (socketId) {
        io.to(socketId).emit('newMessage', applyMessageTransliteration(messagePayload, participantPref));
      }
      if (!hasActiveForegroundSocket(participantId)) {
        const preview =
          messageType === 'image' ? 'Sent a photo'
            : messageType === 'audio' ? 'Sent a voice message'
              : messageType === 'document' ? 'Sent a document'
                : encryption ? 'Sent a new message' : content.trim().slice(0, 100);
        pushBackgroundEvent(participantId, 'new_message', {
          messageId: newMessage._id.toString(),
          senderId: req.user._id.toString(),
          senderName: `${sender.fullName} (${conversation.groupName || 'Group'})`,
          preview,
          isGroup: true,
          conversationId: conversation._id.toString(),
        });
      }
    });
    return res.status(201).json({
      success: true,
      message: applyMessageTransliteration(messagePayload, req.user.displayPreference || 'original'),
    });
  } catch (error) {
    console.error('Error sending group message:', error);
    return res.status(500).json({ success: false, message: 'Failed to send group message.' });
  }
};

export const getFavoriteMessages = async (req, res) => {
  try {
    const messages = await Message.find({ favoritedBy: req.user._id })
      .populate('senderId', 'fullName username avatar')
      .populate('receiverId', 'fullName username avatar')
      .populate('replyTo', 'content senderId messageType encryption callType')
      .sort({ updatedAt: -1 });

    const readerPref = req.user.displayPreference || 'original';
    return res.status(200).json({
      success: true,
      messages: messages.map((m) => applyMessageTransliteration(m, readerPref)),
    });
  } catch (error) {
    console.error('Error in getFavoriteMessages:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve favorites.' });
  }
};

// @desc Send a new message to a registered user
// @route POST /api/messages/send/:id
export const sendMessage = async (req, res) => {
  try {
    const { content, messageType = 'text', replyTo, attachmentName, callType, encryption } = req.body;
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    const [sender, receiver] = await Promise.all([
      User.findById(senderId).select('blockedUsers fullName displayPreference'),
      User.findById(receiverId).select('email fullName blockedUsers displayPreference'),
    ]);
    if (!receiver) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    const senderBlockedReceiver = sender.blockedUsers.some((id) => id.equals(receiverId));
    const receiverBlockedSender = receiver.blockedUsers.some((id) => id.equals(senderId));
    if (senderBlockedReceiver || receiverBlockedSender) {
      return res.status(403).json({ success: false, message: 'Messages cannot be sent because one of you has blocked the other.' });
    }

    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Message content cannot be empty.',
      });
    }
    if (!['text', 'image', 'document', 'audio', 'call', 'emoji'].includes(messageType)) {
      return res.status(400).json({ success: false, message: 'Unsupported message type.' });
    }
    if (messageType === 'call' && !['audio', 'video'].includes(callType)) {
      return res.status(400).json({ success: false, message: 'Choose an audio or video call type.' });
    }
    if (encryption && !hasValidEncryption(content, encryption, [senderId, receiverId])) {
      return res.status(400).json({ success: false, message: 'The encrypted message is invalid or missing a participant key.' });
    }

    let replyMessage = null;
    if (replyTo) {
      replyMessage = await Message.findById(replyTo);
      const sameConversation = replyMessage && (
        (replyMessage.senderId.equals(senderId) && replyMessage.receiverId?.equals(receiverId)) ||
        (replyMessage.senderId.equals(receiverId) && replyMessage.receiverId?.equals(senderId))
      );
      if (!sameConversation) {
        return res.status(400).json({ success: false, message: 'The reply target is not in this conversation.' });
      }
    }

    // Find or create 1-on-1 conversation (never match a group chat)
    let conversation = await Conversation.findOne({
      isGroup: { $ne: true },
      participants: { $all: [senderId, receiverId], $size: 2 },
    });

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [senderId, receiverId],
      });
    }
    conversation.hiddenFor.pull(senderId);
    conversation.hiddenFor.pull(receiverId);

    const safetyEvaluation = (!encryption && messageType === 'text') ? analyzeMessageContent(content.trim()) : null;
    const safetyAlert = safetyEvaluation?.isHarmful ? {
      isFlagged: true,
      category: safetyEvaluation.category,
      severity: safetyEvaluation.severity,
      reason: safetyEvaluation.reason,
      label: safetyEvaluation.label,
    } : undefined;

    const newMessage = new Message({
      senderId,
      receiverId,
      content: content.trim(),
      messageType,
      callType: messageType === 'call' ? callType : undefined,
      encryption,
      attachmentName: messageType === 'document' ? String(attachmentName || 'Document').slice(0, 255) : undefined,
      replyTo: replyMessage?._id || null,
      read: false,
      safetyAlert,
    });

    if (newMessage) {
      conversation.lastMessage = newMessage._id;
    }

    // Save both conversation and message in parallel
    await Promise.all([conversation.save(), newMessage.save()]);
    if (replyMessage) await newMessage.populate('replyTo', 'content senderId messageType encryption callType');

    // Real-time notification via Socket.io (converted to receiver's displayPreference)
    const receiverRoom = getUserRoom(receiverId);
    if (receiverRoom) {
      io.to(receiverRoom).emit(
        'newMessage',
        applyMessageTransliteration(newMessage, receiver.displayPreference || 'original')
      );
    }

    const previewText = messageType === 'image' ? 'Sent a photo'
      : messageType === 'audio' ? 'Sent a voice message'
        : messageType === 'document' ? 'Sent a document'
          : messageType === 'call' ? `Missed ${callType || 'audio'} call`
            : (content && !encryption ? content.trim().slice(0, 100) : 'New message');

    // Push instant Android background notification when the recipient's app is closed
    if (!hasActiveForegroundSocket(receiverId)) {
      pushBackgroundEvent(receiverId, 'new_message', {
        messageId: newMessage._id.toString(),
        senderId: senderId.toString(),
        senderName: sender.fullName || 'Conversa',
        preview: previewText,
        isGroup: false,
      });
    }

    // Send email notification if receiver is completely offline
    if (!isUserOnline(receiverId)) {
      const emailText = messageType === 'image' ? 'You received a photo.'
        : messageType === 'audio' ? 'You received a voice message.'
          : messageType === 'document' ? 'You received a document.'
            : messageType === 'call' ? 'You received a missed call.'
              : (content && !encryption ? content.slice(0, 100) : 'You received a message.');

      sendOfflineMessageEmail({ recipient: receiver, senderName: sender.fullName, message: emailText })
        .catch((error) => console.error('Failed to send offline message email:', error.message));
    }

    return res.status(201).json({
      success: true,
      message: applyMessageTransliteration(newMessage, req.user.displayPreference || 'original'),
    });
  } catch (error) {
    console.error('Error in sendMessage:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to send message.',
      error: error.message,
    });
  }
};

// @desc Transliterate or translate one or more message texts for the reader's preference or target language
// @route POST /api/messages/transliterate
export const transliterateMessages = async (req, res) => {
  try {
    const preference = req.body.targetPreference || req.user?.displayPreference || 'original';
    if (Array.isArray(req.body.items)) {
      const slice = req.body.items.slice(0, 250);
      const useAsync =
        ['english', 'nepali', 'hindi'].includes(String(preference).toLowerCase()) &&
        slice.length <= 100;

      const results = await Promise.all(
        slice.map(async (item) => {
          const text = typeof item?.text === 'string' ? item.text : '';
          const converted = useAsync
            ? await convertAsync(text, preference)
            : convert(text, preference);
          return {
            id: item?.id,
            originalContent: text,
            content: converted.text,
            isTransliterated: converted.isConverted,
            appliedPreference: converted.targetPreference,
          };
        })
      );
      return res.status(200).json({
        success: true,
        targetPreference: preference,
        results,
      });
    }

    const text = typeof req.body.text === 'string' ? req.body.text : '';
    const converted = await convertAsync(text, preference);
    return res.status(200).json({
      success: true,
      targetPreference: preference,
      translatedText: converted.text,
      result: {
        originalContent: text,
        content: converted.text,
        isTransliterated: converted.isConverted,
        appliedPreference: converted.targetPreference,
      },
    });
  } catch (error) {
    console.error('Error in transliterateMessages:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to transliterate messages.',
    });
  }
};

// @desc Mark messages as read explicitly
// @route PUT /api/messages/read/:id
export const markMessagesAsRead = async (req, res) => {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    await Message.updateMany(
      {
        senderId: userToChatId,
        receiverId: myId,
        read: false,
      },
      {
        $set: { read: true, readAt: new Date() },
      }
    );

    const senderSocketId = getUserRoom(userToChatId);
    if (senderSocketId) {
      io.to(senderSocketId).emit('messagesReadNotification', {
        readBy: myId,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Messages marked as read.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to mark messages as read.',
      error: error.message,
    });
  }
};
export const deleteConversation = async (req, res) => {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    await Message.deleteMany({
      $or: [
        { senderId: myId, receiverId: userToChatId },
        { senderId: userToChatId, receiverId: myId },
      ],
    });

    let conversation = await Conversation.findOne({
      isGroup: { $ne: true },
      participants: { $all: [myId, userToChatId], $size: 2 },
    });
    if (!conversation) {
      conversation = await Conversation.create({ participants: [myId, userToChatId] });
    }
    conversation.lastMessage = null;
    conversation.hiddenFor.addToSet(myId);
    conversation.pinnedBy.pull(myId);
    await conversation.save();

    [myId, userToChatId].forEach((participantId) => {
      const socketId = getUserRoom(participantId);
      if (socketId) {
        io.to(socketId).emit('chatHistoryDeleted', {
          actorId: myId.toString(),
          chatWithId: String(participantId) === String(myId) ? userToChatId.toString() : myId.toString(),
        });
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Conversation history deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to delete conversation.',
      error: error.message,
    });
  }
};
export const deleteMessage = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    if (message.senderId.toString() !== myId.toString()) {
      return res.status(401).json({
        success: false,
        message: 'You are not authorized to delete this message.',
      });
    }

    message.content = 'This message was deleted';
    message.messageType = 'deleted';
    message.callType = undefined;
    message.encryption = undefined;
    message.attachmentName = undefined;
    message.replyTo = null;
    message.favoritedBy = [];
    await message.save();
    emitToMessageParticipants(message, 'messageDeleted', { messageId, message });

    return res.status(200).json({
      success: true,
      message,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to delete message.',
      error: error.message,
    });
  }
};
export const clearChat = async (req, res) => {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    await Message.deleteMany({
      $or: [
        { senderId: myId, receiverId: userToChatId },
        { senderId: userToChatId, receiverId: myId },
      ],
    });

    const conversation = await Conversation.findOne({
      isGroup: { $ne: true },
      participants: { $all: [myId, userToChatId], $size: 2 },
    });
    if (conversation) {
      conversation.lastMessage = null;
      await conversation.save();
    }

    [myId, userToChatId].forEach((participantId) => {
      const socketId = getUserRoom(participantId);
      if (socketId) {
        io.to(socketId).emit('chatHistoryCleared', {
          chatWithId: participantId.equals(myId) ? userToChatId.toString() : myId.toString(),
        });
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Chat cleared successfully.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to clear chat.',
      error: error.message,
    });
  }
};
export const copyMessage = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    if (message.senderId.toString() !== myId.toString()) {
      return res.status(401).json({
        success: false,
        message: 'You are not authorized to copy this message.',
      });
    }

    await message.clone();

    return res.status(200).json({
      success: true,
      message: 'Message copied successfully.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to copy message.',
      error: error.message,
    });
  }
};

export const pinMessage = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    if (message.senderId.toString() !== myId.toString()) {
      return res.status(401).json({
        success: false,
        message: 'You are not authorized to pin this message.',
      });
    }

    await message.updateOne({ pinned: !message.pinned });

    return res.status(200).json({
      success: true,
      message: `Message ${message.pinned ? 'unpinned' : 'pinned'} successfully.`,
      message: message,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to pin message.',
      error: error.message,
    });
  }
};
export const unpinMessage = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    if (message.senderId.toString() !== myId.toString()) {
      return res.status(401).json({
        success: false,
        message: 'You are not authorized to unpin this message.',
      });
    }

    await message.updateOne({ pinned: false });

    return res.status(200).json({
      success: true,
      message: 'Message unpinned successfully.',
      message: message,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to unpin message.',
      error: error.message,
    });
  }
};
export const editMessage = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    if (message.senderId.toString() !== myId.toString()) {
      return res.status(401).json({
        success: false,
        message: 'You are not authorized to edit this message.',
      });
    }

    if (typeof req.body.content !== 'string' || !req.body.content.trim()) {
      return res.status(400).json({ success: false, message: 'Message content cannot be empty.' });
    }
    if (!['text', 'emoji'].includes(message.messageType)) {
      return res.status(400).json({ success: false, message: 'This message type cannot be edited.' });
    }

    const conversation = message.conversationId
      ? await Conversation.findOne({ _id: message.conversationId, participants: myId })
      : null;
    const participantIds = conversation?.participants || [message.senderId, message.receiverId].filter(Boolean);
    if (!hasValidEncryption(req.body.content, req.body.encryption, participantIds)) {
      return res.status(400).json({ success: false, message: 'The encrypted edit is invalid or missing a participant key.' });
    }

    message.content = req.body.content.trim();
    message.encryption = req.body.encryption;
    message.edited = true;
    await message.save();
    emitToMessageParticipants(message, 'messageUpdated', message);

    return res.status(200).json({
      success: true,
      message: message,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to edit message.',
      error: error.message,
    });
  }
};
export const toggleFavoriteMessage = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    const isFavorite = message.favoritedBy.some((userId) => userId.equals(myId));
    if (isFavorite) {
      message.favoritedBy.pull(myId);
    } else {
      message.favoritedBy.addToSet(myId);
    }
    await message.save();
    emitToMessageParticipants(message, 'messageUpdated', message);

    return res.status(200).json({
      success: true,
      message,
      isFavorite: !isFavorite,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to update message favorite.',
      error: error.message,
    });
  }
};

export const reportMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const message = await Message.findById(id);
    if (!message) return res.status(404).json({ success: false, message: 'Message not found.' });

    message.safetyAlert = {
      isFlagged: true,
      category: message.safetyAlert?.category && message.safetyAlert.category !== 'none' ? message.safetyAlert.category : 'abuse',
      severity: 'high',
      reason: reason || 'Reported by user as harmful, abusive, or spam.',
      label: 'Reported Content',
      reportedBy: Array.from(new Set([...(message.safetyAlert?.reportedBy || []), req.user._id])),
    };

    await message.save();
    emitToMessageParticipants(message, 'messageUpdated', message);

    return res.status(200).json({
      success: true,
      message: 'Message reported successfully.',
      safetyAlert: message.safetyAlert,
    });
  } catch (error) {
    console.error('Error reporting message:', error);
    return res.status(500).json({ success: false, message: 'Could not report message.' });
  }
};

