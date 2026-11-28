import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateStoryPayload,
  validateStoryReactionType,
  validateStoryCommentText,
  summarizeStoryReactions,
  groupStoriesByUser,
  MAX_STORY_VIDEO_SECONDS,
} from './story.service.js';

describe('Story validation & grouping service', () => {
  const sampleImage = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=';
  const sampleVideo = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28y';

  it('accepts a valid photo story with caption, text overlay, and preset music', () => {
    const result = validateStoryPayload({
      mediaType: 'image',
      mediaUrl: sampleImage,
      caption: 'Sunny afternoon!',
      textOverlay: {
        text: 'Good vibes ✨',
        color: '#facc15',
        bgStyle: 'solid',
        position: 'top',
      },
      music: {
        type: 'preset',
        presetId: 'chill-lofi',
        title: 'Chill Lo-Fi',
        artist: 'Conversa Beats',
      },
    });
    assert.equal(result.valid, true);
    assert.equal(result.data.mediaType, 'image');
    assert.equal(result.data.durationSeconds, 12);
    assert.equal(result.data.caption, 'Sunny afternoon!');
    assert.equal(result.data.textOverlay.text, 'Good vibes ✨');
    assert.equal(result.data.music.presetId, 'chill-lofi');
  });

  it('accepts a valid short video story up to 20 seconds', () => {
    const result = validateStoryPayload({
      mediaType: 'video',
      mediaUrl: sampleVideo,
      durationSeconds: 18.4,
      caption: 'Quick clip',
    });
    assert.equal(result.valid, true);
    assert.equal(result.data.mediaType, 'video');
    assert.equal(result.data.durationSeconds, 18.4);
  });

  it('rejects a video story longer than 20 seconds', () => {
    const result = validateStoryPayload({
      mediaType: 'video',
      mediaUrl: sampleVideo,
      durationSeconds: MAX_STORY_VIDEO_SECONDS + 2,
    });
    assert.equal(result.valid, false);
    assert.match(result.message, /20 seconds/i);
  });

  it('rejects unsupported media MIME types', () => {
    const result = validateStoryPayload({
      mediaType: 'image',
      mediaUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
    });
    assert.equal(result.valid, false);
  });

  it('groups stories putting current user first and unviewed others before viewed', () => {
    const now = new Date();
    const earlier = new Date(now.getTime() - 60_000);
    const stories = [
      {
        _id: 's1',
        userId: { _id: 'u_viewed', fullName: 'Viewed User', username: 'viewed' },
        mediaType: 'image',
        mediaUrl: sampleImage,
        viewers: [{ userId: 'u_me', viewedAt: now }],
        createdAt: now,
        expiresAt: new Date(now.getTime() + 86_400_000),
      },
      {
        _id: 's2',
        userId: { _id: 'u_unviewed', fullName: 'Unviewed User', username: 'unviewed' },
        mediaType: 'video',
        mediaUrl: sampleVideo,
        durationSeconds: 12,
        viewers: [],
        createdAt: earlier,
        expiresAt: new Date(now.getTime() + 86_400_000),
      },
      {
        _id: 's3',
        userId: { _id: 'u_me', fullName: 'Me', username: 'me' },
        mediaType: 'image',
        mediaUrl: sampleImage,
        viewers: [{ userId: { _id: 'u_other', fullName: 'Other' }, viewedAt: now }],
        createdAt: earlier,
        expiresAt: new Date(now.getTime() + 86_400_000),
      },
    ];

    const groups = groupStoriesByUser(stories, 'u_me');
    assert.equal(groups.length, 3);
    assert.equal(groups[0].user._id, 'u_me');
    assert.equal(groups[0].isOwn, true);
    assert.equal(groups[0].stories[0].viewers.length, 1);
    assert.equal(groups[1].user._id, 'u_unviewed');
    assert.equal(groups[1].hasUnviewed, true);
    assert.equal(groups[2].user._id, 'u_viewed');
    assert.equal(groups[2].hasUnviewed, false);
    assert.equal(groups[2].stories[0].viewers.length, 0); // non-owner does not receive viewer list
  });

  it('validates the 4 story reaction variants and summarizes counts', () => {
    for (const variant of ['heart', 'thumb', 'laughing', 'care']) {
      assert.equal(validateStoryReactionType(variant).valid, true);
    }
    assert.equal(validateStoryReactionType('angry').valid, false);

    const summary = summarizeStoryReactions(
      [
        { userId: { _id: 'u1', fullName: 'A' }, type: 'heart' },
        { userId: { _id: 'u2', fullName: 'B' }, type: 'laughing' },
        { userId: { _id: 'u3', fullName: 'C' }, type: 'care' },
        { userId: { _id: 'u4', fullName: 'D' }, type: 'thumb' },
      ],
      'u3'
    );
    assert.equal(summary.reactionCounts.total, 4);
    assert.equal(summary.reactionCounts.heart, 1);
    assert.equal(summary.reactionCounts.thumb, 1);
    assert.equal(summary.reactionCounts.laughing, 1);
    assert.equal(summary.reactionCounts.care, 1);
    assert.equal(summary.myReaction, 'care');
  });

  it('validates story comments', () => {
    assert.equal(validateStoryCommentText('Nice shot!').valid, true);
    assert.equal(validateStoryCommentText('   ').valid, false);
    assert.equal(validateStoryCommentText('a'.repeat(301)).valid, false);
  });
});
