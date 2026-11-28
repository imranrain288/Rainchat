import mongoose from 'mongoose';

const scheduledMessageSchema = new mongoose.Schema(
    {
        senderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        receiverId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
            index: true,
        },
        conversationId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Conversation',
            default: null,
            index: true,
        },
        isGroup: {
            type: Boolean,
            default: false,
        },
        content: {
            type: String,
            required: [true, 'Message content cannot be empty'],
            trim: true,
        },
        originalContent: {
            type: String,
            default: null,
        },
        messageType: {
            type: String,
            enum: ['text', 'image', 'document', 'audio', 'emoji'],
            default: 'text',
        },
        attachmentName: {
            type: String,
            trim: true,
            maxlength: 255,
        },
        replyTo: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Message',
            default: null,
        },
        encryption: {
            version: Number,
            iv: String,
            keys: [{
                userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
                wrappedKey: { type: String, required: true },
            }],
        },
        scheduledFor: {
            type: Date,
            required: true,
            index: true,
        },
        status: {
            type: String,
            enum: ['pending', 'sent', 'failed', 'cancelled'],
            default: 'pending',
            index: true,
        },
        sentAt: {
            type: Date,
            default: null,
        },
        createdMessageId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Message',
            default: null,
        },
        errorMessage: {
            type: String,
            default: null,
        },
    },
    { timestamps: true }
);

scheduledMessageSchema.index({ status: 1, scheduledFor: 1 });
scheduledMessageSchema.index({ senderId: 1, status: 1, scheduledFor: 1 });

export const ScheduledMessage = mongoose.model('ScheduledMessage', scheduledMessageSchema);

