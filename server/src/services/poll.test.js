import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Message } from '../models/Message.js';

describe('Poll Message Model Validation', () => {
    test('Validates a poll message with question and options', () => {
        const dummySender = new mongoose.Types.ObjectId();
        const dummyConversation = new mongoose.Types.ObjectId();

        const pollMsg = new Message({
            senderId: dummySender,
            conversationId: dummyConversation,
            content: 'What is your favorite lunch?',
            messageType: 'poll',
            poll: {
                question: 'What is your favorite lunch?',
                options: [
                    { id: 'opt_1', text: 'Pizza', voters: [] },
                    { id: 'opt_2', text: 'Momo', voters: [] },
                    { id: 'opt_3', text: 'Burger', voters: [] },
                ],
                allowMultipleAnswers: false,
                closed: false,
            },
        });

        const validationError = pollMsg.validateSync();
        assert.equal(validationError, undefined, 'Validation should pass for valid poll message');
        assert.equal(pollMsg.messageType, 'poll');
        assert.equal(pollMsg.poll.options.length, 3);
        assert.equal(pollMsg.poll.closed, false);
    });

    test('Records voter ObjectIds inside poll options', () => {
        const dummySender = new mongoose.Types.ObjectId();
        const dummyVoter = new mongoose.Types.ObjectId();

        const pollMsg = new Message({
            senderId: dummySender,
            content: 'Team outing destination?',
            messageType: 'poll',
            poll: {
                question: 'Team outing destination?',
                options: [
                    { id: 'opt_1', text: 'Pokhara', voters: [dummyVoter] },
                    { id: 'opt_2', text: 'Nagarkot', voters: [] },
                ],
                allowMultipleAnswers: true,
                closed: false,
            },
        });

        const validationError = pollMsg.validateSync();
        assert.equal(validationError, undefined);
        assert.equal(pollMsg.poll.options[0].voters.length, 1);
        assert.equal(pollMsg.poll.options[0].voters[0].toString(), dummyVoter.toString());
    });
});

