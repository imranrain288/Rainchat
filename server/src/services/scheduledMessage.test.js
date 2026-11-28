import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { ScheduledMessage } from '../models/ScheduledMessage.js';

describe('ScheduledMessage Model Validation', () => {
    test('Validates required fields for a scheduled message', () => {
        const dummySender = new mongoose.Types.ObjectId();
        const dummyReceiver = new mongoose.Types.ObjectId();
        const futureDate = new Date(Date.now() + 3600 * 1000);

        const scheduledMsg = new ScheduledMessage({
            senderId: dummySender,
            receiverId: dummyReceiver,
            content: 'Hello, this is a scheduled message',
            scheduledFor: futureDate,
        });

        const validationError = scheduledMsg.validateSync();
        assert.equal(validationError, undefined, 'Validation should pass for valid scheduled message');
        assert.equal(scheduledMsg.status, 'pending');
        assert.equal(scheduledMsg.isGroup, false);
        assert.equal(scheduledMsg.messageType, 'text');
    });

    test('Rejects missing content or missing scheduledFor', () => {
        const dummySender = new mongoose.Types.ObjectId();
        const invalidMsg = new ScheduledMessage({
            senderId: dummySender,
        });

        const error = invalidMsg.validateSync();
        assert.ok(error, 'Should produce validation error');
        assert.ok(error.errors.content, 'Content should be required');
        assert.ok(error.errors.scheduledFor, 'ScheduledFor should be required');
    });

    test('Accepts encryption parameters when scheduling an encrypted message', () => {
        const dummySender = new mongoose.Types.ObjectId();
        const dummyReceiver = new mongoose.Types.ObjectId();
        const futureDate = new Date(Date.now() + 1800 * 1000);

        const scheduledMsg = new ScheduledMessage({
            senderId: dummySender,
            receiverId: dummyReceiver,
            content: 'U2FsdGVkX1+encryptedCiphertextData',
            scheduledFor: futureDate,
            encryption: {
                version: 1,
                iv: 'dGVzdEl2VmFsdWU=',
                keys: [
                    { userId: dummySender, wrappedKey: 'wrappedKeyForSender' },
                    { userId: dummyReceiver, wrappedKey: 'wrappedKeyForReceiver' },
                ],
            },
        });

        const validationError = scheduledMsg.validateSync();
        assert.equal(validationError, undefined);
        assert.equal(scheduledMsg.encryption.keys.length, 2);
    });
});

