import { Message } from '../models/Message.js';
import { Conversation } from '../models/Conversation.js';
import { User } from '../models/User.js';
import { io, getUserRoom } from '../socket/socket.js';
import { applyMessageTransliteration } from '../services/transliteration/index.js';

export const createPoll = async (req, res) => {
    try {
        const { targetId } = req.params;
        const { question, options, allowMultipleAnswers = false, isGroup = true } = req.body;
        const senderId = req.user._id;

        if (typeof question !== 'string' || !question.trim()) {
            return res.status(400).json({ success: false, message: 'Poll question cannot be empty.' });
        }

        if (!Array.isArray(options) || options.length < 2) {
            return res.status(400).json({ success: false, message: 'A poll must have at least 2 options.' });
        }

        const cleanedOptions = options
            .map((opt) => (typeof opt === 'string' ? opt.trim() : opt?.text?.trim()))
            .filter((text) => Boolean(text));

        if (cleanedOptions.length < 2) {
            return res.status(400).json({ success: false, message: 'Please provide at least 2 non-empty options.' });
        }

        if (cleanedOptions.length > 10) {
            return res.status(400).json({ success: false, message: 'A poll can have at most 10 options.' });
        }

        const formattedOptions = cleanedOptions.map((text, idx) => ({
            id: `opt_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
            text,
            voters: [],
        }));

        const conversation = await Conversation.findOne({
            _id: targetId,
            isGroup: true,
            participants: senderId,
        });

        if (!conversation) {
            return res.status(400).json({ success: false, message: 'Polls can only be created inside group chats.' });
        }

        const newPollMessage = new Message({
            senderId,
            conversationId: conversation._id,
            content: question.trim(),
            messageType: 'poll',
            poll: {
                question: question.trim(),
                options: formattedOptions,
                allowMultipleAnswers: Boolean(allowMultipleAnswers),
                closed: false,
            },
            read: false,
        });

        conversation.lastMessage = newPollMessage._id;
        conversation.hiddenFor = [];

        await Promise.all([conversation.save(), newPollMessage.save()]);
        await newPollMessage.populate('poll.options.voters', 'fullName avatar');

        const sender = await User.findById(senderId).select('fullName avatar displayPreference');
        const messagePayload = {
            ...newPollMessage.toObject(),
            senderName: sender?.fullName || 'Member',
            senderAvatar: sender?.avatar || null,
        };

        const groupMembers = await User.find({ _id: { $in: conversation.participants } }).select('_id displayPreference');
        const prefMap = new Map(groupMembers.map((u) => [u._id.toString(), u.displayPreference || 'original']));

        conversation.participants.forEach((participantId) => {
            if (participantId.equals(senderId)) return;
            const socketId = getUserRoom(participantId);
            const participantPref = prefMap.get(participantId.toString()) || 'original';
            if (socketId) {
                io.to(socketId).emit('newMessage', applyMessageTransliteration(messagePayload, participantPref));
            }
        });

        return res.status(201).json({
            success: true,
            message: messagePayload,
        });
    } catch (error) {
        console.error('Error creating poll:', error);
        return res.status(500).json({ success: false, message: 'Failed to create poll.', error: error.message });
    }
};

export const votePoll = async (req, res) => {
    try {
        const { messageId } = req.params;
        const { optionId } = req.body;
        const userId = req.user._id;

        if (!optionId) {
            return res.status(400).json({ success: false, message: 'Option ID is required.' });
        }

        const message = await Message.findOne({ _id: messageId, messageType: 'poll' });
        if (!message || !message.poll) {
            return res.status(404).json({ success: false, message: 'Poll message not found.' });
        }

        if (message.poll.closed) {
            return res.status(400).json({ success: false, message: 'This poll has been closed.' });
        }

        // Verify user is in conversation
        if (message.conversationId) {
            const conv = await Conversation.findOne({ _id: message.conversationId, participants: userId });
            if (!conv) {
                return res.status(403).json({ success: false, message: 'You are not a participant in this conversation.' });
            }
        }

        const targetOption = message.poll.options.find((opt) => opt.id === optionId);
        if (!targetOption) {
            return res.status(404).json({ success: false, message: 'Option not found in this poll.' });
        }

        const userAlreadyVotedThisOption = targetOption.voters.some((voterId) => voterId.equals(userId));

        if (!message.poll.allowMultipleAnswers) {
            if (userAlreadyVotedThisOption) {
                // Retract vote
                targetOption.voters = targetOption.voters.filter((voterId) => !voterId.equals(userId));
            } else {
                // Clear from all options and set on this one
                message.poll.options.forEach((opt) => {
                    opt.voters = opt.voters.filter((voterId) => !voterId.equals(userId));
                });
                targetOption.voters.push(userId);
            }
        } else {
            // Multiple answers allowed: toggle
            if (userAlreadyVotedThisOption) {
                targetOption.voters = targetOption.voters.filter((voterId) => !voterId.equals(userId));
            } else {
                targetOption.voters.push(userId);
            }
        }

        await message.save();
        await message.populate('poll.options.voters', 'fullName avatar');

        const pollPayload = {
            messageId: message._id,
            poll: message.poll,
        };

        // Broadcast real-time update
        if (message.conversationId) {
            const conv = await Conversation.findById(message.conversationId).select('participants');
            if (conv) {
                conv.participants.forEach((participantId) => {
                    const socketId = getUserRoom(participantId);
                    if (socketId) {
                        io.to(socketId).emit('pollUpdated', pollPayload);
                    }
                });
            }
        } else if (message.receiverId) {
            const receiverRoom = getUserRoom(message.receiverId);
            const senderRoom = getUserRoom(message.senderId);
            if (receiverRoom) io.to(receiverRoom).emit('pollUpdated', pollPayload);
            if (senderRoom) io.to(senderRoom).emit('pollUpdated', pollPayload);
        }

        return res.status(200).json({
            success: true,
            messageId: message._id,
            poll: message.poll,
        });
    } catch (error) {
        console.error('Error voting on poll:', error);
        return res.status(500).json({ success: false, message: 'Failed to record vote.', error: error.message });
    }
};

export const closePoll = async (req, res) => {
    try {
        const { messageId } = req.params;
        const userId = req.user._id;

        const message = await Message.findOne({ _id: messageId, messageType: 'poll' });
        if (!message || !message.poll) {
            return res.status(404).json({ success: false, message: 'Poll message not found.' });
        }

        if (!message.senderId.equals(userId)) {
            return res.status(403).json({ success: false, message: 'Only the creator of this poll can close it.' });
        }

        message.poll.closed = true;
        await message.save();
        await message.populate('poll.options.voters', 'fullName avatar');

        const pollPayload = {
            messageId: message._id,
            poll: message.poll,
        };

        if (message.conversationId) {
            const conv = await Conversation.findById(message.conversationId).select('participants');
            if (conv) {
                conv.participants.forEach((participantId) => {
                    const socketId = getUserRoom(participantId);
                    if (socketId) {
                        io.to(socketId).emit('pollUpdated', pollPayload);
                    }
                });
            }
        } else if (message.receiverId) {
            const receiverRoom = getUserRoom(message.receiverId);
            const senderRoom = getUserRoom(message.senderId);
            if (receiverRoom) io.to(receiverRoom).emit('pollUpdated', pollPayload);
            if (senderRoom) io.to(senderRoom).emit('pollUpdated', pollPayload);
        }

        return res.status(200).json({
            success: true,
            messageId: message._id,
            poll: message.poll,
        });
    } catch (error) {
        console.error('Error closing poll:', error);
        return res.status(500).json({ success: false, message: 'Failed to close poll.', error: error.message });
    }
};

