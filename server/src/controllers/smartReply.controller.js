import { Message } from '../models/Message.js';
import { generateSmartReplies } from '../services/smartReply.service.js';

/**
 * Controller to generate smart replies given an explicit text payload
 * POST /api/messages/smart-replies/generate
 */
export const generateSmartRepliesFromText = async (req, res) => {
  try {
    const { text, language } = req.body || {};
    const replies = generateSmartReplies(text, { forcedLanguage: language });
    return res.status(200).json({ success: true, replies });
  } catch (error) {
    console.error('Error generating smart replies from text:', error);
    return res.status(500).json({ success: false, message: 'Could not generate smart replies.' });
  }
};

/**
 * Controller to get smart replies for the active conversation
 * GET /api/messages/smart-replies/:targetId
 */
export const getConversationSmartReplies = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const { targetId } = req.params;

    // Look for the most recent message received from the other party in this conversation
    const lastMessage = await Message.findOne({
      $or: [
        { senderId: targetId, receiverId: currentUserId },
        { receiverId: targetId, senderId: { $ne: currentUserId } },
      ],
      messageType: { $nin: ['deleted', 'call'] },
    })
      .sort({ createdAt: -1 })
      .lean();

    if (!lastMessage || !lastMessage.content) {
      return res.status(200).json({
        success: true,
        replies: generateSmartReplies(''),
      });
    }

    // If it's encrypted ciphertext, return generic starters, since decryption happens on-device
    if (lastMessage.encryption?.hasCiphertext) {
      return res.status(200).json({
        success: true,
        encrypted: true,
        replies: generateSmartReplies(''),
      });
    }

    const replies = generateSmartReplies(lastMessage.content);
    return res.status(200).json({
      success: true,
      lastMessageId: lastMessage._id,
      replies,
    });
  } catch (error) {
    console.error('Error getting conversation smart replies:', error);
    return res.status(500).json({ success: false, message: 'Could not retrieve smart replies.' });
  }
};
