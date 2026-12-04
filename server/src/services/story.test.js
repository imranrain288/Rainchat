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

  it('accepts photos up to 15 MB and videos up to 50 MB, with text position and filter', () => {
    const bigImage = `data:image/jpeg;base64,${'A'.repeat(19_000_000)}`; // ~14 MB binary
    const okImage = validateStoryPayload({
      mediaType: 'image',
      mediaUrl: bigImage,
      filter: 'mono',
      textOverlay: { text: 'Hi', x: 120, y: -4, scale: 5, color: '#fff' },
    });
    assert.equal(okImage.valid, true);
    assert.equal(okImage.data.filter, 'mono');
    assert.equal(okImage.data.textOverlay.x, 96);
    assert.equal(okImage.data.textOverlay.y, 4);
    assert.equal(okImage.data.textOverlay.scale, 2.6);

    const tooBigImage = `data:image/jpeg;base64,${'A'.repeat(21_000_000)}`; // > 15 MB binary
    assert.equal(validateStoryPayload({ mediaType: 'image', mediaUrl: tooBigImage }).valid, false);

    const bigVideo = `data:video/mp4;base64,${'A'.repeat(60_000_000)}`; // ~45 MB binary
    assert.equal(validateStoryPayload({ mediaType: 'video', mediaUrl: bigVideo, durationSeconds: 12 }).valid, true);

    const tooBigVideo = `data:video/mp4;base64,${'A'.repeat(72_000_000)}`; // > 50 MB binary
    assert.equal(validateStoryPayload({ mediaType: 'video', mediaUrl: tooBigVideo, durationSeconds: 12 }).valid, false);
  });

  it('falls back to no filter for unknown filter ids', () => {
    const result = validateStoryPayload({ mediaType: 'image', mediaUrl: sampleImage, filter: 'bogus' });
    assert.equal(result.data.filter, 'none');
  });

  it('validates story comments', () => {
    assert.equal(validateStoryCommentText('Nice shot!').valid, true);
    assert.equal(validateStoryCommentText('   ').valid, false);
    assert.equal(validateStoryCommentText('a'.repeat(301)).valid, false);
  });
});
