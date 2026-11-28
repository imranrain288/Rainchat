import { ScheduledMessage } from '../models/ScheduledMessage.js';
import { Message } from '../models/Message.js';
import { Conversation } from '../models/Conversation.js';
import { User } from '../models/User.js';
import { io, getUserRoom, isUserOnline } from '../socket/socket.js';
import { sendOfflineMessageEmail } from './email.service.js';
import { applyMessageTransliteration } from './transliteration/index.js';

/**
 * Dispatches a single scheduled message by ID.
 * Can be called by the background worker when due, or immediately by the "Send Now" button.
 */
export const dispatchScheduledMessage = async (scheduledMessageId) => {
    const scheduledMsg = await ScheduledMessage.findOne({
        _id: scheduledMessageId,
        status: 'pending',
    });

    if (!scheduledMsg) return null;

    // Atomically claim the message to prevent race conditions
    scheduledMsg.status = 'sent';
    scheduledMsg.sentAt = new Date();
    await scheduledMsg.save();

    try {
        let createdMessage = null;

        if (scheduledMsg.isGroup) {
            const conversation = await Conversation.findOne({
                _id: scheduledMsg.conversationId,
                isGroup: true,
            });

            if (!conversation) {
                scheduledMsg.status = 'failed';
                scheduledMsg.errorMessage = 'Group conversation no longer exists.';
                await scheduledMsg.save();
                return null;
            }

            createdMessage = await Message.create({
                senderId: scheduledMsg.senderId,
                conversationId: conversation._id,
                content: scheduledMsg.content,
                messageType: scheduledMsg.messageType || 'text',
                encryption: scheduledMsg.encryption,
                attachmentName: scheduledMsg.attachmentName,
                replyTo: scheduledMsg.replyTo || null,
            });

            if (scheduledMsg.replyTo) {
                await createdMessage.populate('replyTo', 'content senderId messageType attachmentName encryption callType');
            }

            conversation.lastMessage = createdMessage._id;
            conversation.hiddenFor = [];
            await conversation.save();

            const [sender, groupMembers] = await Promise.all([
                User.findById(scheduledMsg.senderId).select('fullName avatar displayPreference'),
                User.find({ _id: { $in: conversation.participants } }).select('_id displayPreference'),
            ]);

            const prefMap = new Map(groupMembers.map((u) => [u._id.toString(), u.displayPreference || 'original']));
            const messagePayload = {
                ...createdMessage.toObject(),
                senderName: sender?.fullName || 'Member',
                senderAvatar: sender?.avatar || null,
            };

            // Emit to each group member
            conversation.participants.forEach((participantId) => {
                const socketId = getUserRoom(participantId);
                const participantPref = prefMap.get(participantId.toString()) || 'original';
                if (socketId) {
                    io.to(socketId).emit('newMessage', applyMessageTransliteration(messagePayload, participantPref));
                }
            });
        } else {
            // Direct 1-on-1 message
            const [sender, receiver] = await Promise.all([
                User.findById(scheduledMsg.senderId).select('fullName displayPreference blockedUsers'),
                User.findById(scheduledMsg.receiverId).select('email fullName blockedUsers displayPreference'),
            ]);

            if (!receiver) {
                scheduledMsg.status = 'failed';
                scheduledMsg.errorMessage = 'Recipient user no longer exists.';
                await scheduledMsg.save();
                return null;
            }

            // Find or create conversation
            let conversation = await Conversation.findOne({
                participants: { $all: [scheduledMsg.senderId, scheduledMsg.receiverId] },
            });

            if (!conversation) {
                conversation = await Conversation.create({
                    participants: [scheduledMsg.senderId, scheduledMsg.receiverId],
                });
            }

            conversation.hiddenFor.pull(scheduledMsg.senderId);
            conversation.hiddenFor.pull(scheduledMsg.receiverId);

            createdMessage = new Message({
                senderId: scheduledMsg.senderId,
                receiverId: scheduledMsg.receiverId,
                content: scheduledMsg.content,
                messageType: scheduledMsg.messageType || 'text',
                encryption: scheduledMsg.encryption,
                attachmentName: scheduledMsg.attachmentName,
                replyTo: scheduledMsg.replyTo || null,
                read: false,
            });

            conversation.lastMessage = createdMessage._id;
            await Promise.all([conversation.save(), createdMessage.save()]);

            if (scheduledMsg.replyTo) {
                await createdMessage.populate('replyTo', 'content senderId messageType encryption callType');
            }

            // Real-time notification to receiver
            const receiverRoom = getUserRoom(scheduledMsg.receiverId);
            if (receiverRoom) {
                io.to(receiverRoom).emit(
                    'newMessage',
                    applyMessageTransliteration(createdMessage, receiver.displayPreference || 'original')
                );
            }

            // Real-time notification to sender so their chat window appends the message
            const senderRoom = getUserRoom(scheduledMsg.senderId);
            if (senderRoom) {
                io.to(senderRoom).emit(
                    'newMessage',
                    applyMessageTransliteration(createdMessage, sender.displayPreference || 'original')
                );
            }

            // Send email notification if receiver is offline
            if (!isUserOnline(scheduledMsg.receiverId)) {
                const emailText = scheduledMsg.messageType === 'image' ? 'You received a photo.'
                    : scheduledMsg.messageType === 'audio' ? 'You received a voice message.'
                    : scheduledMsg.messageType === 'document' ? 'You received a document.'
                    : (scheduledMsg.content && !scheduledMsg.encryption ? scheduledMsg.content.slice(0, 100) : 'You received a message.');

                sendOfflineMessageEmail({
                    recipient: receiver,
                    senderName: sender.fullName,
                    message: emailText,
                }).catch((error) => console.error('Failed to send offline message email for scheduled message:', error.message));
            }
        }

        // Finalize ScheduledMessage record
        scheduledMsg.createdMessageId = createdMessage._id;
        await scheduledMsg.save();

        // Notify sender via socket that the scheduled message was successfully executed
        const senderRoom = getUserRoom(scheduledMsg.senderId);
        if (senderRoom) {
            io.to(senderRoom).emit('scheduledMessageExecuted', {
                scheduledMessageId: scheduledMsg._id,
                message: createdMessage,
            });
        }

        return createdMessage;
    } catch (error) {
        console.error('Error dispatching scheduled message:', error);
        scheduledMsg.status = 'failed';
        scheduledMsg.errorMessage = error.message;
        await scheduledMsg.save();
        throw error;
    }
};

/**
 * Periodically checks for pending scheduled messages that have reached their scheduled time.
 */
export const processDueScheduledMessages = async () => {
    try {
        const now = new Date();
        const dueMessages = await ScheduledMessage.find({
            status: 'pending',
            scheduledFor: { $lte: now },
        })
            .sort({ scheduledFor: 1 })
            .limit(20);

        for (const msg of dueMessages) {
            try {
                await dispatchScheduledMessage(msg._id);
            } catch (err) {
                console.error(`Failed to dispatch scheduled message ${msg._id}:`, err);
            }
        }
    } catch (err) {
        console.error('Error processing due scheduled messages:', err);
    }
};

let workerInterval = null;

export const startScheduledMessageWorker = (intervalMs = 5000) => {
    if (workerInterval) return;
    // Immediate initial check
    processDueScheduledMessages();
    workerInterval = setInterval(processDueScheduledMessages, intervalMs);
    console.log(`\x1b[32m✔ Scheduled messages worker active (checking every ${intervalMs / 1000}s)\x1b[0m`);
};

export const stopScheduledMessageWorker = () => {
    if (workerInterval) {
        clearInterval(workerInterval);
        workerInterval = null;
    }
};

