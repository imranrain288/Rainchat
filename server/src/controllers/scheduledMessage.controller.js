import { ScheduledMessage } from '../models/ScheduledMessage.js';
import { User } from '../models/User.js';
import { Conversation } from '../models/Conversation.js';
import { dispatchScheduledMessage } from '../services/scheduledMessage.service.js';

export const scheduleMessage = async (req, res) => {
    try {
        const { id: targetId } = req.params;
        const {
            content,
            scheduledFor,
            messageType = 'text',
            attachmentName,
            replyTo,
            encryption,
            isGroup = false,
        } = req.body;
        const senderId = req.user._id;

        if (typeof content !== 'string' || !content.trim()) {
            return res.status(400).json({ success: false, message: 'Message content cannot be empty.' });
        }

        if (!scheduledFor) {
            return res.status(400).json({ success: false, message: 'Please specify a future date and time to schedule the message.' });
        }

        const scheduledDate = new Date(scheduledFor);
        if (isNaN(scheduledDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid date/time provided for scheduling.' });
        }

        // Must be at least 5 seconds in the future
        if (scheduledDate.getTime() <= Date.now() + 5000) {
            return res.status(400).json({ success: false, message: 'Scheduled time must be at least in the next few seconds.' });
        }

        if (isGroup) {
            const conversation = await Conversation.findOne({
                _id: targetId,
                isGroup: true,
                participants: senderId,
            });
            if (!conversation) {
                return res.status(404).json({ success: false, message: 'Group not found or you are not a member.' });
            }

            const scheduledMsg = await ScheduledMessage.create({
                senderId,
                conversationId: conversation._id,
                isGroup: true,
                content: content.trim(),
                messageType,
                attachmentName: messageType === 'document' ? String(attachmentName || 'Document').slice(0, 255) : undefined,
                replyTo: replyTo || null,
                encryption,
                scheduledFor: scheduledDate,
                status: 'pending',
            });

            return res.status(201).json({
                success: true,
                message: 'Message scheduled successfully.',
                scheduledMessage: scheduledMsg,
            });
        } else {
            const [sender, receiver] = await Promise.all([
                User.findById(senderId).select('blockedUsers'),
                User.findById(targetId).select('blockedUsers'),
            ]);

            if (!receiver) {
                return res.status(404).json({ success: false, message: 'Recipient user not found.' });
            }

            const senderBlockedReceiver = sender.blockedUsers?.some((id) => id.equals(targetId));
            const receiverBlockedSender = receiver.blockedUsers?.some((id) => id.equals(senderId));
            if (senderBlockedReceiver || receiverBlockedSender) {
                return res.status(403).json({
                    success: false,
                    message: 'Messages cannot be scheduled because one of you has blocked the other.',
                });
            }

            const scheduledMsg = await ScheduledMessage.create({
                senderId,
                receiverId: targetId,
                isGroup: false,
                content: content.trim(),
                messageType,
                attachmentName: messageType === 'document' ? String(attachmentName || 'Document').slice(0, 255) : undefined,
                replyTo: replyTo || null,
                encryption,
                scheduledFor: scheduledDate,
                status: 'pending',
            });

            return res.status(201).json({
                success: true,
                message: 'Message scheduled successfully.',
                scheduledMessage: scheduledMsg,
            });
        }
    } catch (error) {
        console.error('Error in scheduleMessage controller:', error);
        return res.status(500).json({ success: false, message: 'Failed to schedule message.', error: error.message });
    }
};

export const getScheduledMessages = async (req, res) => {
    try {
        const { targetId } = req.query;
        const senderId = req.user._id;

        const query = {
            senderId,
            status: 'pending',
        };

        if (targetId) {
            query.$or = [
                { receiverId: targetId },
                { conversationId: targetId },
            ];
        }

        const scheduledMessages = await ScheduledMessage.find(query)
            .sort({ scheduledFor: 1 })
            .populate('replyTo', 'content senderId messageType');

        return res.status(200).json({
            success: true,
            scheduledMessages,
        });
    } catch (error) {
        console.error('Error in getScheduledMessages controller:', error);
        return res.status(500).json({ success: false, message: 'Failed to fetch scheduled messages.', error: error.message });
    }
};

export const cancelScheduledMessage = async (req, res) => {
    try {
        const { id } = req.params;
        const senderId = req.user._id;

        const scheduledMsg = await ScheduledMessage.findOne({
            _id: id,
            senderId,
            status: 'pending',
        });

        if (!scheduledMsg) {
            return res.status(404).json({ success: false, message: 'Scheduled message not found or already processed.' });
        }

        await ScheduledMessage.deleteOne({ _id: scheduledMsg._id });

        return res.status(200).json({
            success: true,
            message: 'Scheduled message has been cancelled.',
            cancelledId: id,
        });
    } catch (error) {
        console.error('Error in cancelScheduledMessage controller:', error);
        return res.status(500).json({ success: false, message: 'Failed to cancel scheduled message.', error: error.message });
    }
};

export const sendScheduledMessageNow = async (req, res) => {
    try {
        const { id } = req.params;
        const senderId = req.user._id;

        const scheduledMsg = await ScheduledMessage.findOne({
            _id: id,
            senderId,
            status: 'pending',
        });

        if (!scheduledMsg) {
            return res.status(404).json({ success: false, message: 'Scheduled message not found or already processed.' });
        }

        const sentMessage = await dispatchScheduledMessage(scheduledMsg._id);

        return res.status(200).json({
            success: true,
            message: 'Scheduled message sent now.',
            sentMessage,
        });
    } catch (error) {
        console.error('Error in sendScheduledMessageNow controller:', error);
        return res.status(500).json({ success: false, message: 'Failed to send scheduled message now.', error: error.message });
    }
};

