import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __serviceDirname = path.dirname(fileURLToPath(import.meta.url));
export const STORY_UPLOADS_DIR = path.join(__serviceDirname, '../../uploads/stories');
export const STORY_UPLOADS_URL_PREFIX = '/uploads/stories/';

export const MAX_STORY_VIDEO_SECONDS = 20;
export const DEFAULT_STORY_IMAGE_SECONDS = 5;
export const STORY_FILTER_IDS = ['none', 'vivid', 'warm', 'cool', 'mono', 'sepia', 'fade', 'dramatic'];
export const MAX_STORY_CAPTION_LENGTH = 200;
export const MAX_STORY_OVERLAY_TEXT_LENGTH = 140;
export const MAX_STORY_COMMENT_LENGTH = 300;
export const STORY_REACTION_TYPES = ['heart', 'thumb', 'laughing', 'care'];
export const MAX_STORY_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_STORY_VIDEO_BYTES = 50 * 1024 * 1024;
// base64 text is ~4/3 the binary size (+ small data URL header)
export const MAX_STORY_IMAGE_URL_LENGTH = Math.ceil((MAX_STORY_IMAGE_BYTES * 4) / 3) + 200;
export const MAX_STORY_VIDEO_URL_LENGTH = Math.ceil((MAX_STORY_VIDEO_BYTES * 4) / 3) + 200;
export const MAX_STORY_AUDIO_URL_LENGTH = 7_000_000; // ~5 MB audio file encoded as base64

const STORY_FILE_EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
};

/**
 * Persist a (potentially large) story media data URL to disk so MongoDB documents stay small.
 * Returns a relative URL like /uploads/stories/<id>.mp4 (or the original data URL if the
 * filesystem is read-only and the media is small enough to be stored inline).
 */
export const saveStoryMediaFile = async (dataUrl) => {
  const match = /^data:([a-z]+\/[a-z0-9.+-]+)[^,]*;base64,/i.exec(dataUrl.slice(0, 200));
  if (!match) throw new Error('Invalid media data.');
  const mime = match[1].toLowerCase();
  const ext = STORY_FILE_EXT_BY_MIME[mime] || 'bin';
  const base64Body = dataUrl.slice(match[0].length);

  try {
    await fs.promises.mkdir(STORY_UPLOADS_DIR, { recursive: true });
    const fileName = `story-${crypto.randomUUID()}.${ext}`;
    await fs.promises.writeFile(path.join(STORY_UPLOADS_DIR, fileName), Buffer.from(base64Body, 'base64'));
    return `${STORY_UPLOADS_URL_PREFIX}${fileName}`;
  } catch (error) {
    if (dataUrl.length <= 12_000_000) return dataUrl;
    throw new Error('Could not store this media on the server. Please try a smaller file.');
  }
};

export const deleteStoryMediaFile = async (mediaUrl) => {
  if (typeof mediaUrl !== 'string' || !mediaUrl.startsWith(STORY_UPLOADS_URL_PREFIX)) return;
  const fileName = path.basename(mediaUrl);
  try {
    await fs.promises.unlink(path.join(STORY_UPLOADS_DIR, fileName));
  } catch {
    // Already removed
  }
};

export const cleanupOrphanStoryFiles = async (referencedMediaUrls = [], minAgeMs = 60 * 60 * 1000) => {
  let files = [];
  try {
    files = await fs.promises.readdir(STORY_UPLOADS_DIR);
  } catch {
    return 0;
  }
  const referenced = new Set(referencedMediaUrls.map((u) => path.basename(String(u))));
  let removed = 0;
  for (const file of files) {
    if (referenced.has(file)) continue;
    try {
      const fullPath = path.join(STORY_UPLOADS_DIR, file);
      const stat = await fs.promises.stat(fullPath);
      if (Date.now() - stat.mtimeMs < minAgeMs) continue;
      await fs.promises.unlink(fullPath);
      removed += 1;
    } catch {
      // Ignore
    }
  }
  return removed;
};

export const validateStoryReactionType = (type) => {
  if (typeof type !== 'string' || !STORY_REACTION_TYPES.includes(type)) {
    return {
      valid: false,
      message: 'Reaction must be one of: heart, thumb, laughing, or care.',
    };
  }
  return { valid: true, type };
};

export const validateStoryCommentText = (text) => {
  if (typeof text !== 'string' || !text.trim()) {
    return { valid: false, message: 'Comment cannot be empty.' };
  }
  const trimmed = text.trim();
  if (trimmed.length > MAX_STORY_COMMENT_LENGTH) {
    return {
      valid: false,
      message: `Comment must be ${MAX_STORY_COMMENT_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, text: trimmed };
};

export const summarizeStoryReactions = (rawReactions = [], currentUserId = '') => {
  const meId = String(currentUserId || '');
  const counts = { heart: 0, thumb: 0, laughing: 0, care: 0, total: 0 };
  let myReaction = null;

  const reactions = (Array.isArray(rawReactions) ? rawReactions : [])
    .filter((r) => r && STORY_REACTION_TYPES.includes(r.type))
    .map((r) => {
      const u = r.userId && typeof r.userId === 'object' ? r.userId : null;
      const uid = String(u?._id || r.userId || '');
      counts[r.type] += 1;
      counts.total += 1;
      if (uid && uid === meId) {
        myReaction = r.type;
      }
      return {
        userId: uid,
        fullName: u?.fullName || 'User',
        username: u?.username || '',
        avatar: u?.avatar || '',
        type: r.type,
        reactedAt: r.reactedAt,
      };
    });

  return { reactions, reactionCounts: counts, myReaction };
};

// Large media data URLs are validated by header only (avoids running a regex across tens of MB)
const IMAGE_DATA_URL_HEADER_REGEX = /^data:image\/(jpeg|jpg|png|gif|webp);base64,/i;
const VIDEO_DATA_URL_HEADER_REGEX = /^data:video\/(mp4|webm|quicktime|ogg)(?:;[a-z0-9=.,\s-]+)?;base64,/i;
const AUDIO_DATA_URL_REGEX = /^data:audio\/(mpeg|mp3|wav|ogg|webm|mp4|aac|x-m4a|m4a)(?:;[a-z0-9=.,\s-]+)?;base64,[A-Za-z0-9+/=]+$/i;
const HEX_COLOR_REGEX = /^#[0-9a-f]{3,8}$/i;

const clampNumber = (value, min, max, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const POSITION_DEFAULT_Y = { top: 16, center: 50, bottom: 84 };

const sanitizeTextOverlay = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return { text: '', color: '#ffffff', bgStyle: 'glass', position: 'center', x: 50, y: 50, scale: 1 };
  }
  const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, MAX_STORY_OVERLAY_TEXT_LENGTH) : '';
  const color = typeof raw.color === 'string' && HEX_COLOR_REGEX.test(raw.color.trim())
    ? raw.color.trim()
    : '#ffffff';
  const bgStyle = ['none', 'glass', 'solid'].includes(raw.bgStyle) ? raw.bgStyle : 'glass';
  const position = ['top', 'center', 'bottom'].includes(raw.position) ? raw.position : 'center';
  const x = Math.round(clampNumber(raw.x, 4, 96, 50) * 10) / 10;
  const y = Math.round(clampNumber(raw.y, 4, 96, POSITION_DEFAULT_Y[position]) * 10) / 10;
  const scale = Math.round(clampNumber(raw.scale, 0.6, 2.6, 1) * 100) / 100;
  return { text, color, bgStyle, position, x, y, scale };
};

const sanitizeMusic = (raw) => {
  if (!raw || typeof raw !== 'object' || !raw.type) {
    return { valid: true, value: { type: '', presetId: '', title: '', artist: '', audioUrl: '' } };
  }
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
  const artist = typeof raw.artist === 'string' ? raw.artist.trim().slice(0, 80) : '';

  if (raw.type === 'preset') {
    const presetId = typeof raw.presetId === 'string' ? raw.presetId.trim().slice(0, 40) : '';
    if (!presetId) {
      return { valid: false, message: 'Invalid music preset selected.' };
    }
    return {
      valid: true,
      value: { type: 'preset', presetId, title: title || 'Story Track', artist: artist || 'Conversa', audioUrl: '' },
    };
  }

  if (raw.type === 'custom') {
    const audioUrl = typeof raw.audioUrl === 'string' ? raw.audioUrl.trim() : '';
    if (!audioUrl || !AUDIO_DATA_URL_REGEX.test(audioUrl)) {
      return { valid: false, message: 'Unsupported audio format. Please choose an MP3, WAV, M4A, or OGG track.' };
    }
    if (audioUrl.length > MAX_STORY_AUDIO_URL_LENGTH) {
      return { valid: false, message: 'Music clip must be 5 MB or smaller.' };
    }
    return {
      valid: true,
      value: { type: 'custom', presetId: '', title: title || 'Custom Audio', artist: artist || 'My Music', audioUrl },
    };
  }

  return { valid: false, message: 'Invalid story music type.' };
};

export const validateStoryPayload = ({
  mediaType,
  mediaUrl,
  caption = '',
  durationSeconds,
  textOverlay,
  music,
  filter,
} = {}) => {
  if (!['image', 'video'].includes(mediaType)) {
    return { valid: false, message: 'Story mediaType must be "image" or "video".' };
  }

  if (typeof mediaUrl !== 'string' || !mediaUrl.trim()) {
    return { valid: false, message: 'Story media is required.' };
  }

  const trimmedMedia = mediaUrl.trim();
  const header = trimmedMedia.slice(0, 200);

  if (mediaType === 'image') {
    if (!IMAGE_DATA_URL_HEADER_REGEX.test(header)) {
      return {
        valid: false,
        message: 'Unsupported image format. Please upload a JPG, PNG, GIF, or WebP photo.',
      };
    }
    if (trimmedMedia.length > MAX_STORY_IMAGE_URL_LENGTH) {
      return {
        valid: false,
        message: 'Story photo is too large. Please keep photos under 15 MB.',
      };
    }
  }

  if (mediaType === 'video') {
    if (!VIDEO_DATA_URL_HEADER_REGEX.test(header)) {
      return {
        valid: false,
        message: 'Unsupported video format. Please upload an MP4, WebM, or MOV video.',
      };
    }
    if (trimmedMedia.length > MAX_STORY_VIDEO_URL_LENGTH) {
      return {
        valid: false,
        message: 'Story video is too large. Please keep video clips under 50 MB.',
      };
    }
  }

  const cleanCaption = typeof caption === 'string' ? caption.trim() : '';
  if (cleanCaption.length > MAX_STORY_CAPTION_LENGTH) {
    return {
      valid: false,
      message: `Story caption must be ${MAX_STORY_CAPTION_LENGTH} characters or fewer.`,
    };
  }

  const cleanTextOverlay = sanitizeTextOverlay(textOverlay);
  const musicResult = sanitizeMusic(music);
  if (!musicResult.valid) {
    return { valid: false, message: musicResult.message };
  }

  const cleanFilter = STORY_FILTER_IDS.includes(filter) ? filter : 'none';

  let normalizedDuration = musicResult.value.type ? 12 : DEFAULT_STORY_IMAGE_SECONDS;
  if (mediaType === 'video') {
    const parsed = Number(durationSeconds);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return {
        valid: false,
        message: 'Could not verify video duration. Please choose a valid short video.',
      };
    }
    if (parsed > MAX_STORY_VIDEO_SECONDS + 0.5) {
      return {
        valid: false,
        message: `Story videos must be ${MAX_STORY_VIDEO_SECONDS} seconds or shorter.`,
      };
    }
    normalizedDuration = Math.min(
      MAX_STORY_VIDEO_SECONDS,
      Math.max(1, Math.round(parsed * 10) / 10)
    );
  } else if (Number.isFinite(Number(durationSeconds)) && Number(durationSeconds) >= 3) {
    normalizedDuration = Math.min(MAX_STORY_VIDEO_SECONDS, Math.round(Number(durationSeconds)));
  }

  return {
    valid: true,
    data: {
      mediaType,
      mediaUrl: trimmedMedia,
      caption: cleanCaption,
      textOverlay: cleanTextOverlay,
      music: musicResult.value,
      filter: cleanFilter,
      durationSeconds: normalizedDuration,
    },
  };
};

export const formatStoryForViewer = (storyDoc, currentUserId) => {
  const story = typeof storyDoc.toObject === 'function' ? storyDoc.toObject() : storyDoc;
  const owner = story.userId || {};
  const ownerId = String(owner._id || story.userId || '');
  const meId = String(currentUserId || '');
  const isOwner = ownerId === meId;

  const rawViewers = Array.isArray(story.viewers) ? story.viewers : [];
  const viewedByMe = isOwner || rawViewers.some((v) => String(v.userId?._id || v.userId) === meId);

  const viewers = isOwner
    ? rawViewers
        .map((v) => {
          const viewerUser = v.userId && typeof v.userId === 'object' ? v.userId : null;
          return {
            userId: String(viewerUser?._id || v.userId || ''),
            fullName: viewerUser?.fullName || 'User',
            username: viewerUser?.username || '',
            avatar: viewerUser?.avatar || '',
            viewedAt: v.viewedAt,
          };
        })
        .sort((a, b) => new Date(b.viewedAt || 0) - new Date(a.viewedAt || 0))
    : [];

  const { reactions, reactionCounts, myReaction } = summarizeStoryReactions(
    story.reactions,
    meId
  );

  const comments = (Array.isArray(story.comments) ? story.comments : []).map((c) => {
    const u = c.userId && typeof c.userId === 'object' ? c.userId : null;
    return {
      _id: String(c._id || ''),
      userId: String(u?._id || c.userId || ''),
      fullName: u?.fullName || 'User',
      username: u?.username || '',
      avatar: u?.avatar || '',
      text: c.text || '',
      createdAt: c.createdAt,
    };
  });

  return {
    _id: String(story._id),
    userId: ownerId,
    mediaType: story.mediaType,
    mediaUrl: story.mediaUrl,
    caption: story.caption || '',
    textOverlay: story.textOverlay?.text ? story.textOverlay : null,
    music: story.music?.type ? story.music : null,
    filter: STORY_FILTER_IDS.includes(story.filter) ? story.filter : 'none',
    durationSeconds: story.durationSeconds || (story.mediaType === 'video' ? 10 : DEFAULT_STORY_IMAGE_SECONDS),
    createdAt: story.createdAt,
    expiresAt: story.expiresAt,
    viewedByMe,
    viewCount: rawViewers.length,
    viewers,
    reactions,
    reactionCounts,
    myReaction,
    comments,
    commentCount: comments.length,
  };
};

export const groupStoriesByUser = (stories, currentUserId) => {
  const meId = String(currentUserId || '');
  const groupMap = new Map();

  for (const storyDoc of stories) {
    const owner = storyDoc.userId && typeof storyDoc.userId === 'object' ? storyDoc.userId : null;
    const ownerId = String(owner?._id || storyDoc.userId || '');
    if (!ownerId) continue;

    if (!groupMap.has(ownerId)) {
      groupMap.set(ownerId, {
        user: {
          _id: ownerId,
          fullName: owner?.fullName || 'User',
          username: owner?.username || '',
          avatar: owner?.avatar || '',
        },
        isOwn: ownerId === meId,
        stories: [],
        hasUnviewed: false,
        latestCreatedAt: storyDoc.createdAt,
      });
    }

    const formatted = formatStoryForViewer(storyDoc, meId);
    const group = groupMap.get(ownerId);
    group.stories.push(formatted);
    if (!formatted.viewedByMe) {
      group.hasUnviewed = true;
    }
    if (new Date(storyDoc.createdAt) > new Date(group.latestCreatedAt || 0)) {
      group.latestCreatedAt = storyDoc.createdAt;
    }
  }

  return Array.from(groupMap.values()).sort((a, b) => {
    if (a.isOwn && !b.isOwn) return -1;
    if (!a.isOwn && b.isOwn) return 1;
    if (a.hasUnviewed && !b.hasUnviewed) return -1;
    if (!a.hasUnviewed && b.hasUnviewed) return 1;
    return new Date(b.latestCreatedAt || 0) - new Date(a.latestCreatedAt || 0);
  });
};
