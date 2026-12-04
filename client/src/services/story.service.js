export const MAX_STORY_VIDEO_SECONDS = 20;
export const DEFAULT_STORY_IMAGE_SECONDS = 5;
export const DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS = 12;
export const MAX_STORY_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_STORY_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_STORY_AUDIO_BYTES = 5 * 1024 * 1024;
export const MAX_STORY_COMMENT_LENGTH = 300;

export const STORY_REACTIONS = [
  { type: 'heart', emoji: '❤️', label: 'Heart' },
  { type: 'thumb', emoji: '👍', label: 'Thumb' },
  { type: 'laughing', emoji: '😂', label: 'Laughing' },
  { type: 'care', emoji: '🤗', label: 'Care' },
];

export const getReactionMeta = (type) =>
  STORY_REACTIONS.find((item) => item.type === type) || null;

/* Photo / video filters (applied with CSS filter in preview and viewer) */
export const STORY_FILTERS = [
  { id: 'none', label: 'Original', css: 'none' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.55) contrast(1.1)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.28) saturate(1.3) hue-rotate(-12deg) brightness(1.05)' },
  { id: 'cool', label: 'Cool', css: 'saturate(1.1) hue-rotate(16deg) brightness(1.03) contrast(1.05)' },
  { id: 'mono', label: 'Mono', css: 'grayscale(1) contrast(1.1)' },
  { id: 'sepia', label: 'Sepia', css: 'sepia(0.85) contrast(1.05)' },
  { id: 'fade', label: 'Fade', css: 'contrast(0.85) brightness(1.15) saturate(0.82)' },
  { id: 'dramatic', label: 'Drama', css: 'contrast(1.4) brightness(0.9) saturate(1.2)' },
];

export const getStoryFilterCss = (filterId) =>
  STORY_FILTERS.find((f) => f.id === filterId)?.css || 'none';

const STORY_API_ORIGIN = String(
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || ''
).replace(/\/$/, '');

/** Server-hosted story media is stored as /uploads/stories/...; make it absolute for the deployed API. */
export const resolveStoryMediaUrl = (url) => {
  if (typeof url !== 'string' || !url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${STORY_API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const clampOverlayPoint = (value, min = 4, max = 96) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : 50));

export const computeReactionSummary = (reactions = [], currentUserId = '') => {
  const meId = String(currentUserId || '');
  const counts = { heart: 0, thumb: 0, laughing: 0, care: 0, total: 0 };
  let myReaction = null;

  for (const r of Array.isArray(reactions) ? reactions : []) {
    if (!r || !Object.prototype.hasOwnProperty.call(counts, r.type)) continue;
    counts[r.type] += 1;
    counts.total += 1;
    if (String(r.userId || '') === meId) {
      myReaction = r.type;
    }
  }
  return { reactionCounts: counts, myReaction };
};

export const ALLOWED_STORY_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
];

export const ALLOWED_STORY_VIDEO_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
];

export const ALLOWED_STORY_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'audio/x-m4a',
  'audio/m4a',
];

export const classifyStoryFile = (file) => {
  if (!file || typeof file.type !== 'string') {
    return { valid: false, message: 'Please choose a photo or short video.' };
  }

  const mime = file.type.toLowerCase();
  if (ALLOWED_STORY_IMAGE_TYPES.includes(mime)) {
    if (file.size > MAX_STORY_IMAGE_BYTES) {
      return { valid: false, message: 'Story photos must be 15 MB or smaller.' };
    }
    return { valid: true, mediaType: 'image' };
  }

  if (ALLOWED_STORY_VIDEO_TYPES.includes(mime)) {
    if (file.size > MAX_STORY_VIDEO_BYTES) {
      return { valid: false, message: 'Story videos must be 50 MB or smaller.' };
    }
    return { valid: true, mediaType: 'video' };
  }

  return {
    valid: false,
    message: 'Supported formats: JPG, PNG, GIF, WebP photos or MP4, WebM, MOV videos.',
  };
};

export const validateStoryAudioFile = (file) => {
  if (!file) {
    return { valid: false, message: 'Please choose an audio file.' };
  }
  const mime = (file.type || '').toLowerCase();
  const nameLower = (file.name || '').toLowerCase();
  const hasAudioExt = /\.(mp3|wav|m4a|ogg|aac|webm)$/i.test(nameLower);
  if (!ALLOWED_STORY_AUDIO_TYPES.includes(mime) && !hasAudioExt) {
    return {
      valid: false,
      message: 'Unsupported audio format. Please pick an MP3, WAV, M4A, or OGG song.',
    };
  }
  if (file.size > MAX_STORY_AUDIO_BYTES) {
    return { valid: false, message: 'Music file must be 5 MB or smaller.' };
  }
  return { valid: true };
};

export const validateStoryVideoDuration = (durationSeconds) => {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return {
      valid: false,
      message: 'Could not read video duration. Please try another short video.',
    };
  }
  if (durationSeconds > MAX_STORY_VIDEO_SECONDS + 0.5) {
    return {
      valid: false,
      message: `Video is ${Math.ceil(durationSeconds)}s long. Story videos must be ${MAX_STORY_VIDEO_SECONDS} seconds or shorter.`,
    };
  }
  return {
    valid: true,
    durationSeconds: Math.min(
      MAX_STORY_VIDEO_SECONDS,
      Math.max(1, Math.round(durationSeconds * 10) / 10)
    ),
  };
};

export const readVideoDurationFromFile = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();
      if (Number.isFinite(duration) && duration > 0) {
        resolve(duration);
      } else {
        reject(new Error('Could not read video duration.'));
      }
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Could not read this video file.'));
    };

    video.src = url;
  });

export const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });

export const prepareStoryImageDataUrl = async (file) => {
  // Preserve animated GIFs directly
  if (file.type === 'image/gif' || typeof document === 'undefined') {
    return readFileAsDataUrl(file);
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxWidth = 1080;
      const maxHeight = 1920;
      let { width, height } = img;

      const scale = Math.min(1, maxWidth / width, maxHeight / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        readFileAsDataUrl(file).then(resolve).catch(reject);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const outputMime = file.type === 'image/png' ? 'image/jpeg' : file.type;
      const dataUrl = canvas.toDataURL(
        outputMime === 'image/webp' ? 'image/webp' : 'image/jpeg',
        0.84
      );
      resolve(dataUrl);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      readFileAsDataUrl(file).then(resolve).catch(reject);
    };

    img.src = objectUrl;
  });
};

export const formatStoryTimeAgo = (dateInput, nowMs = Date.now()) => {
  if (!dateInput) return '';
  const ts = new Date(dateInput).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return '1d ago';
};

/* ==========================================================================
   Resilient Local Fallback Store (IndexedDB)
   Ensures stories work seamlessly even if the deployed backend doesn't have
   /api/stories yet or is temporarily unreachable ("Failed to fetch").
   ========================================================================== */
const STORY_DB_NAME = 'conversa_stories_local_db';
const STORY_STORE_NAME = 'stories';
const STORY_TTL_MS = 24 * 60 * 60 * 1000;

const openStoryDb = () =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(STORY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORY_STORE_NAME)) {
        db.createObjectStore(STORY_STORE_NAME, { keyPath: '_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open story storage'));
  });

export const saveLocalStory = async (storyRecord) => {
  try {
    const db = await openStoryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORY_STORE_NAME, 'readwrite');
      tx.objectStore(STORY_STORE_NAME).put(storyRecord);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback ignored if IndexedDB is blocked
  }
  return storyRecord;
};

export const loadLocalStories = async () => {
  try {
    const db = await openStoryDb();
    const all = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORY_STORE_NAME, 'readonly');
      const req = tx.objectStore(STORY_STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });

    const nowMs = Date.now();
    const active = [];
    const expiredIds = [];
    for (const item of all) {
      if (new Date(item.expiresAt || 0).getTime() > nowMs) {
        active.push(item);
      } else {
        expiredIds.push(item._id);
      }
    }

    if (expiredIds.length > 0) {
      const tx = db.transaction(STORY_STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORY_STORE_NAME);
      expiredIds.forEach((id) => store.delete(id));
    }

    return active.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  } catch {
    return [];
  }
};

export const deleteLocalStory = async (storyId) => {
  try {
    const db = await openStoryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORY_STORE_NAME, 'readwrite');
      tx.objectStore(STORY_STORE_NAME).delete(storyId);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
};

export const buildLocalStoryGroups = (localStories, currentUserId) => {
  const meId = String(currentUserId || '');
  const map = new Map();

  for (const item of localStories) {
    const owner = item.user || {};
    const ownerId = String(owner._id || item.userId || '');
    if (!ownerId) continue;

    if (!map.has(ownerId)) {
      map.set(ownerId, {
        user: {
          _id: ownerId,
          fullName: owner.fullName || 'You',
          username: owner.username || '',
          avatar: owner.avatar || '',
        },
        isOwn: ownerId === meId,
        stories: [],
        hasUnviewed: false,
        latestCreatedAt: item.createdAt,
      });
    }

    const group = map.get(ownerId);
    group.stories.push({
      ...item,
      viewedByMe: ownerId === meId ? true : Boolean(item.viewedByMe),
    });
    if (ownerId !== meId && !item.viewedByMe) {
      group.hasUnviewed = true;
    }
    if (new Date(item.createdAt) > new Date(group.latestCreatedAt || 0)) {
      group.latestCreatedAt = item.createdAt;
    }
  }

  return Array.from(map.values());
};

export const mergeStoryGroups = (serverGroups = [], localGroups = []) => {
  const byUserId = new Map();

  for (const group of serverGroups) {
    const uid = String(group.user?._id || '');
    if (!uid) continue;
    byUserId.set(uid, {
      ...group,
      stories: [...(group.stories || [])],
    });
  }

  for (const lGroup of localGroups) {
    const uid = String(lGroup.user?._id || '');
    if (!uid) continue;
    if (!byUserId.has(uid)) {
      byUserId.set(uid, {
        ...lGroup,
        stories: [...(lGroup.stories || [])],
      });
    } else {
      const existing = byUserId.get(uid);
      const seenIds = new Set(existing.stories.map((s) => s._id));
      for (const st of lGroup.stories || []) {
        if (!seenIds.has(st._id)) {
          existing.stories.push(st);
        }
      }
      existing.stories.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      existing.hasUnviewed = existing.stories.some((s) => !s.viewedByMe);
    }
  }

  return Array.from(byUserId.values()).sort((a, b) => {
    if (a.isOwn && !b.isOwn) return -1;
    if (!a.isOwn && b.isOwn) return 1;
    if (a.hasUnviewed && !b.hasUnviewed) return -1;
    if (!a.hasUnviewed && b.hasUnviewed) return 1;
    return new Date(b.latestCreatedAt || 0) - new Date(a.latestCreatedAt || 0);
  });
};

const isNetworkOrMissingRouteError = (err) => {
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('unexpected error') ||
    msg.includes('cannot post') ||
    msg.includes('cannot get') ||
    msg.includes('not found') ||
    msg.includes('404') ||
    msg.includes('503')
  );
};

export const fetchStoriesResilient = async (apiClient, currentUserId) => {
  let serverGroups = [];
  try {
    const res = await apiClient.getStories();
    if (res?.success && Array.isArray(res.storyGroups)) {
      serverGroups = res.storyGroups;
    }
  } catch {
    // Fall back gracefully to local stories
  }
  const localStories = await loadLocalStories();
  const localGroups = buildLocalStoryGroups(localStories, currentUserId);
  return mergeStoryGroups(serverGroups, localGroups);
};

export const publishStoryResilient = async (apiClient, storyPayload, currentUser) => {
  try {
    const res = await apiClient.createStory(storyPayload);
    if (res?.success && res.story) {
      return { story: res.story, savedLocally: false };
    }
  } catch (err) {
    if (!isNetworkOrMissingRouteError(err)) {
      throw err;
    }
  }

  // Fallback: save directly to IndexedDB so upload succeeds without "Failed to fetch"
  const now = new Date();
  const localStory = {
    _id: `local-story-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId: String(currentUser?._id || 'me'),
    user: {
      _id: String(currentUser?._id || 'me'),
      fullName: currentUser?.fullName || 'You',
      username: currentUser?.username || '',
      avatar: currentUser?.avatar || '',
    },
    mediaType: storyPayload.mediaType,
    mediaUrl: storyPayload.mediaUrl,
    caption: storyPayload.caption || '',
    textOverlay: storyPayload.textOverlay?.text ? storyPayload.textOverlay : null,
    music: storyPayload.music?.type ? storyPayload.music : null,
    filter: storyPayload.filter || 'none',
    durationSeconds:
      storyPayload.durationSeconds ||
      (storyPayload.music?.type
        ? DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS
        : DEFAULT_STORY_IMAGE_SECONDS),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + STORY_TTL_MS).toISOString(),
    viewedByMe: true,
    viewCount: 0,
    viewers: [],
    isLocalFallback: true,
  };

  await saveLocalStory(localStory);
  return { story: localStory, savedLocally: true };
};

export const deleteStoryResilient = async (apiClient, storyId) => {
  if (String(storyId).startsWith('local-story-')) {
    await deleteLocalStory(storyId);
    return { success: true };
  }
  try {
    return await apiClient.deleteStory(storyId);
  } catch (err) {
    if (isNetworkOrMissingRouteError(err)) {
      await deleteLocalStory(storyId);
      return { success: true };
    }
    throw err;
  }
};

const getLocalStoryById = async (storyId) => {
  const all = await loadLocalStories();
  return all.find((s) => String(s._id) === String(storyId)) || null;
};

export const reactToStoryResilient = async (apiClient, storyId, reactionType, currentUser, currentReactions = []) => {
  const isLocal = String(storyId).startsWith('local-story-');
  if (!isLocal) {
    try {
      const res = await apiClient.reactToStory(storyId, reactionType);
      if (res?.success) {
        return {
          storyId: String(storyId),
          reactions: res.reactions || [],
          reactionCounts: res.reactionCounts || { heart: 0, thumb: 0, laughing: 0, care: 0, total: 0 },
          myReaction: res.myReaction || null,
        };
      }
    } catch (err) {
      if (!isNetworkOrMissingRouteError(err)) {
        throw err;
      }
    }
  }

  // Local fallback toggle
  const meId = String(currentUser?._id || 'me');
  const existing = (await getLocalStoryById(storyId)) || null;
  const list = [...(existing?.reactions || currentReactions || [])];
  const idx = list.findIndex((r) => String(r.userId) === meId);
  if (idx >= 0) {
    if (list[idx].type === reactionType) {
      list.splice(idx, 1);
    } else {
      list[idx] = { ...list[idx], type: reactionType, reactedAt: new Date().toISOString() };
    }
  } else {
    list.push({
      userId: meId,
      fullName: currentUser?.fullName || 'You',
      username: currentUser?.username || '',
      avatar: currentUser?.avatar || '',
      type: reactionType,
      reactedAt: new Date().toISOString(),
    });
  }

  const { reactionCounts, myReaction } = computeReactionSummary(list, meId);
  if (existing) {
    await saveLocalStory({ ...existing, reactions: list, reactionCounts, myReaction });
  }
  return { storyId: String(storyId), reactions: list, reactionCounts, myReaction };
};

export const addStoryCommentResilient = async (apiClient, storyId, text, currentUser) => {
  const cleanText = String(text || '').trim().slice(0, MAX_STORY_COMMENT_LENGTH);
  if (!cleanText) {
    throw new Error('Comment cannot be empty.');
  }

  const isLocal = String(storyId).startsWith('local-story-');
  if (!isLocal) {
    try {
      const res = await apiClient.addStoryComment(storyId, cleanText);
      if (res?.success && res.comment) {
        return {
          storyId: String(storyId),
          comment: res.comment,
          commentCount: res.commentCount,
        };
      }
    } catch (err) {
      if (!isNetworkOrMissingRouteError(err)) {
        throw err;
      }
    }
  }

  const newComment = {
    _id: `local-comment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: String(currentUser?._id || 'me'),
    fullName: currentUser?.fullName || 'You',
    username: currentUser?.username || '',
    avatar: currentUser?.avatar || '',
    text: cleanText,
    createdAt: new Date().toISOString(),
  };

  const existing = await getLocalStoryById(storyId);
  const nextComments = [...(existing?.comments || []), newComment];
  if (existing) {
    await saveLocalStory({ ...existing, comments: nextComments, commentCount: nextComments.length });
  }
  return {
    storyId: String(storyId),
    comment: newComment,
    commentCount: nextComments.length,
  };
};

export const deleteStoryCommentResilient = async (apiClient, storyId, commentId) => {
  const isLocal =
    String(storyId).startsWith('local-story-') || String(commentId).startsWith('local-comment-');
  if (!isLocal) {
    try {
      const res = await apiClient.deleteStoryComment(storyId, commentId);
      if (res?.success) {
        return res;
      }
    } catch (err) {
      if (!isNetworkOrMissingRouteError(err)) {
        throw err;
      }
    }
  }

  const existing = await getLocalStoryById(storyId);
  if (existing) {
    const nextComments = (existing.comments || []).filter(
      (c) => String(c._id) !== String(commentId)
    );
    await saveLocalStory({ ...existing, comments: nextComments, commentCount: nextComments.length });
  }
  return { success: true, storyId: String(storyId), commentId: String(commentId) };
};
