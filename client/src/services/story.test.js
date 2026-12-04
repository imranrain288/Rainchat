import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyStoryFile,
  validateStoryAudioFile,
  validateStoryVideoDuration,
  formatStoryTimeAgo,
  mergeStoryGroups,
  getStoryFilterCss,
  resolveStoryMediaUrl,
  clampOverlayPoint,
  MAX_STORY_VIDEO_SECONDS,
} from './story.service.js';

describe('Client story helpers', () => {
  it('classifies valid photo and short video files', () => {
    assert.deepEqual(classifyStoryFile({ type: 'image/jpeg', size: 500_000 }), {
      valid: true,
      mediaType: 'image',
    });
    assert.deepEqual(classifyStoryFile({ type: 'video/mp4', size: 3_000_000 }), {
      valid: true,
      mediaType: 'video',
    });
  });

  it('rejects oversized or unsupported files', () => {
    assert.equal(classifyStoryFile({ type: 'video/mp4', size: 55 * 1024 * 1024 }).valid, false);
    assert.equal(classifyStoryFile({ type: 'image/png', size: 16 * 1024 * 1024 }).valid, false);
    assert.equal(classifyStoryFile({ type: 'application/pdf', size: 10_000 }).valid, false);
  });

  it('allows videos up to 50 MB and photos up to 15 MB', () => {
    assert.equal(classifyStoryFile({ type: 'video/mp4', size: 49 * 1024 * 1024 }).valid, true);
    assert.equal(classifyStoryFile({ type: 'image/jpeg', size: 14 * 1024 * 1024 }).valid, true);
  });

  it('resolves filters, media URLs, and overlay bounds', () => {
    assert.equal(getStoryFilterCss('none'), 'none');
    assert.match(getStoryFilterCss('mono'), /grayscale/);
    assert.equal(getStoryFilterCss('unknown'), 'none');
    assert.equal(resolveStoryMediaUrl('data:image/png;base64,AA'), 'data:image/png;base64,AA');
    assert.equal(resolveStoryMediaUrl('/uploads/stories/a.mp4'), '/uploads/stories/a.mp4');
    assert.equal(clampOverlayPoint(-5), 4);
    assert.equal(clampOverlayPoint(150), 96);
  });

  it('validates custom music audio files up to 5 MB', () => {
    assert.equal(validateStoryAudioFile({ name: 'clip.mp3', type: 'audio/mpeg', size: 1_500_000 }).valid, true);
    assert.equal(validateStoryAudioFile({ name: 'clip.mp3', type: 'audio/mpeg', size: 7_000_000 }).valid, false);
    assert.equal(validateStoryAudioFile({ name: 'doc.pdf', type: 'application/pdf', size: 10_000 }).valid, false);
  });

  it('enforces the 20-second video limit', () => {
    assert.equal(validateStoryVideoDuration(19.8).valid, true);
    assert.equal(validateStoryVideoDuration(MAX_STORY_VIDEO_SECONDS).valid, true);
    const over = validateStoryVideoDuration(25);
    assert.equal(over.valid, false);
    assert.match(over.message, /20 seconds/i);
  });

  it('formats story relative timestamps cleanly', () => {
    const now = 1_700_000_000_000;
    assert.equal(formatStoryTimeAgo(now - 20_000, now), 'Just now');
    assert.equal(formatStoryTimeAgo(now - 5 * 60_000, now), '5m ago');
    assert.equal(formatStoryTimeAgo(now - 3 * 3600_000, now), '3h ago');
  });

  it('merges server and local story groups without duplicating story IDs', () => {
    const merged = mergeStoryGroups(
      [{ user: { _id: 'u1', fullName: 'Me' }, isOwn: true, hasUnviewed: false, stories: [{ _id: 's1', createdAt: '2026-01-01T10:00:00Z', viewedByMe: true }] }],
      [{ user: { _id: 'u1', fullName: 'Me' }, isOwn: true, hasUnviewed: false, stories: [{ _id: 's1', createdAt: '2026-01-01T10:00:00Z', viewedByMe: true }, { _id: 'local-story-1', createdAt: '2026-01-01T11:00:00Z', viewedByMe: true }] }]
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].stories.length, 2);
  });
});
