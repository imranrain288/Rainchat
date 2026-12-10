import express from 'express';
import {
  getMessages,
  getFavoriteMessages,
  sendMessage,
  getGroupMessages,
  sendGroupMessage,
  uploadMessageAttachment,
  editMessage,
  deleteMessage,
  deleteConversation,
  clearChat,
  markMessagesAsRead,
  toggleFavoriteMessage,
  transliterateMessages,
  reportMessage,
} from '../controllers/message.controller.js';
import {
  scheduleMessage,
  getScheduledMessages,
  cancelScheduledMessage,
  sendScheduledMessageNow,
} from '../controllers/scheduledMessage.controller.js';
import {
  createPoll,
  votePoll,
  closePoll,
} from '../controllers/poll.controller.js';
import {
  generateSmartRepliesFromText,
  getConversationSmartReplies,
} from '../controllers/smartReply.controller.js';
import { protectRoute } from '../middleware/auth.middleware.js';

const router = express.Router();

router.post('/upload-attachment', protectRoute, uploadMessageAttachment);
router.post('/transliterate', protectRoute, transliterateMessages);
router.get('/favorites', protectRoute, getFavoriteMessages);

// Smart Replies routes (must precede /:id)
router.post('/smart-replies/generate', protectRoute, generateSmartRepliesFromText);
router.get('/smart-replies/:targetId', protectRoute, getConversationSmartReplies);

// Poll routes (must precede /:id)
router.post('/poll/:targetId', protectRoute, createPoll);
router.put('/poll/:messageId/vote', protectRoute, votePoll);
router.put('/poll/:messageId/close', protectRoute, closePoll);

// Scheduled messages routes (must precede /:id)
router.post('/schedule/:id', protectRoute, scheduleMessage);
router.get('/scheduled', protectRoute, getScheduledMessages);
router.delete('/scheduled/:id', protectRoute, cancelScheduledMessage);
router.post('/scheduled/:id/send-now', protectRoute, sendScheduledMessageNow);

router.get('/group/:id', protectRoute, getGroupMessages);
router.post('/group/:id', protectRoute, sendGroupMessage);
router.get('/:id', protectRoute, getMessages);
router.post('/send/:id', protectRoute, sendMessage);
router.put('/:id', protectRoute, editMessage);
router.put('/:id/favorite', protectRoute, toggleFavoriteMessage);
router.put('/:id/report', protectRoute, reportMessage);
router.delete('/conversation/:id/history', protectRoute, clearChat);
router.delete('/conversation/:id', protectRoute, deleteConversation);
router.delete('/:id', protectRoute, deleteMessage);
router.put('/read/:id', protectRoute, markMessagesAsRead);

export default router;
