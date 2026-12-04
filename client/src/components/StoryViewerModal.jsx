import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Trash2,
  Eye,
  MessageCircle,
  Plus,
  Music,
  Heart,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  DEFAULT_STORY_IMAGE_SECONDS,
  MAX_STORY_VIDEO_SECONDS,
  MAX_STORY_COMMENT_LENGTH,
  STORY_REACTIONS,
  getReactionMeta,
  formatStoryTimeAgo,
  deleteStoryResilient,
  reactToStoryResilient,
  addStoryCommentResilient,
  deleteStoryCommentResilient,
  getStoryFilterCss,
  resolveStoryMediaUrl,
} from '../services/story.service';
import { startPresetMusicLoop } from '../services/storyAudio.service';

export const StoryViewerModal = ({
  isOpen,
  storyGroups,
  initialGroupIndex = 0,
  onClose,
  onStoryViewed,
  onStoryDeleted,
  onStoryReacted,
  onStoryCommented,
  onStoryCommentDeleted,
  onOpenAddStory,
  onMessageUser,
}) => {
  const { user: currentUser } = useAuth();
  const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
  const [storyIndex, setStoryIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [reactionBurst, setReactionBurst] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const videoRef = useRef(null);
  const customAudioRef = useRef(null);
  const presetMusicRef = useRef(null);
  const viewedIdsRef = useRef(new Set());
  const burstTimeoutRef = useRef(null);

  const currentGroup = storyGroups[groupIndex] || null;
  const currentStories = currentGroup?.stories || [];
  const currentStory = currentStories[storyIndex] || null;
  const isSheetOpen = showViewers || showComments || showReactionPicker;

  const stopStoryMusic = useCallback(() => {
    if (presetMusicRef.current) {
      presetMusicRef.current.stop();
      presetMusicRef.current = null;
    }
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current.currentTime = 0;
      customAudioRef.current = null;
    }
  }, []);

  // Initialize starting group and jump to first unviewed story when opened
  useEffect(() => {
    if (!isOpen) {
      stopStoryMusic();
      setShowReactionPicker(false);
      setShowComments(false);
      setShowViewers(false);
      setCommentText('');
      setCommentError('');
      return;
    }
    const safeGroupIdx = Math.min(Math.max(0, initialGroupIndex), Math.max(0, storyGroups.length - 1));
    setGroupIndex(safeGroupIdx);
    const targetStories = storyGroups[safeGroupIdx]?.stories || [];
    const firstUnviewedIdx = targetStories.findIndex((s) => !s.viewedByMe);
    setStoryIndex(firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0);
    setProgress(0);
    setIsPaused(false);
    setShowViewers(false);
    setShowComments(false);
    setShowReactionPicker(false);
  }, [isOpen, initialGroupIndex, stopStoryMusic]);

  useEffect(() => () => {
    if (burstTimeoutRef.current) clearTimeout(burstTimeoutRef.current);
  }, []);

  // Keep indices valid if storyGroups shrink (e.g., after delete)
  useEffect(() => {
    if (!isOpen) return;
    if (!storyGroups.length) {
      onClose();
      return;
    }
    if (groupIndex >= storyGroups.length) {
      setGroupIndex(storyGroups.length - 1);
      setStoryIndex(0);
      return;
    }
    const len = storyGroups[groupIndex]?.stories?.length || 0;
    if (len === 0) {
      onClose();
    } else if (storyIndex >= len) {
      setStoryIndex(len - 1);
    }
  }, [isOpen, storyGroups, groupIndex, storyIndex, onClose]);

  const goNext = useCallback(() => {
    setShowViewers(false);
    setShowComments(false);
    setShowReactionPicker(false);
    setProgress(0);
    if (storyIndex + 1 < currentStories.length) {
      setStoryIndex((prev) => prev + 1);
    } else if (groupIndex + 1 < storyGroups.length) {
      const nextGroupIdx = groupIndex + 1;
      const nextStories = storyGroups[nextGroupIdx]?.stories || [];
      const firstUnviewed = nextStories.findIndex((s) => !s.viewedByMe);
      setGroupIndex(nextGroupIdx);
      setStoryIndex(firstUnviewed >= 0 ? firstUnviewed : 0);
    } else {
      onClose();
    }
  }, [storyIndex, currentStories.length, groupIndex, storyGroups, onClose]);

  const goPrev = useCallback(() => {
    setShowViewers(false);
    setShowComments(false);
    setShowReactionPicker(false);
    setProgress(0);
    if (storyIndex > 0) {
      setStoryIndex((prev) => prev - 1);
    } else if (groupIndex > 0) {
      const prevGroupIdx = groupIndex - 1;
      const prevStories = storyGroups[prevGroupIdx]?.stories || [];
      setGroupIndex(prevGroupIdx);
      setStoryIndex(Math.max(0, prevStories.length - 1));
    }
  }, [storyIndex, groupIndex, storyGroups]);

  // Mark story viewed when displayed
  useEffect(() => {
    if (!isOpen || !currentStory || currentGroup?.isOwn) return;
    if (String(currentStory._id).startsWith('local-story-')) return;
    if (currentStory.viewedByMe || viewedIdsRef.current.has(currentStory._id)) return;
    viewedIdsRef.current.add(currentStory._id);

    api
      .markStoryViewed(currentStory._id)
      .then(() => {
        onStoryViewed?.(currentStory._id);
      })
      .catch(() => {
        // Non-fatal view tracking error
      });
  }, [isOpen, currentStory?._id, currentGroup?.isOwn]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') {
        if (event.key === 'Escape') {
          setShowComments(false);
        }
        return;
      }
      if (event.key === 'Escape') {
        if (showComments || showViewers || showReactionPicker) {
          setShowComments(false);
          setShowViewers(false);
          setShowReactionPicker(false);
        } else {
          onClose();
        }
      } else if (event.key === 'ArrowRight') {
        goNext();
      } else if (event.key === 'ArrowLeft') {
        goPrev();
      } else if (event.key === ' ') {
        event.preventDefault();
        setIsPaused((prev) => !prev);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showComments, showViewers, showReactionPicker, goNext, goPrev, onClose]);

  // Reset progress when story changes
  useEffect(() => {
    setProgress(0);
    setCommentError('');
  }, [currentStory?._id]);

  // Play/stop story background music (built-in preset or custom audio clip)
  useEffect(() => {
    stopStoryMusic();
    if (!isOpen || !currentStory?.music?.type || isPaused || showViewers || showComments) {
      return undefined;
    }

    const music = currentStory.music;
    if (music.type === 'preset' && music.presetId) {
      presetMusicRef.current = startPresetMusicLoop(music.presetId, { muted: isMuted });
    } else if (music.type === 'custom' && music.audioUrl) {
      const audio = new Audio(music.audioUrl);
      audio.loop = true;
      audio.muted = isMuted;
      customAudioRef.current = audio;
      audio.play().catch(() => {});
    }

    return () => {
      stopStoryMusic();
    };
  }, [isOpen, currentStory?._id, isPaused, showViewers, showComments, stopStoryMusic]);

  // Live mute sync for running story music
  useEffect(() => {
    if (presetMusicRef.current) {
      presetMusicRef.current.setMuted(isMuted);
    }
    if (customAudioRef.current) {
      customAudioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Photo timer progress loop
  useEffect(() => {
    if (!isOpen || !currentStory || currentStory.mediaType !== 'image' || isPaused || isSheetOpen) {
      return undefined;
    }

    const durationMs = (currentStory.durationSeconds || DEFAULT_STORY_IMAGE_SECONDS) * 1000;
    const tickMs = 50;
    const step = (tickMs / durationMs) * 100;

    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev + step;
        if (next >= 100) {
          clearInterval(timer);
          setTimeout(goNext, 0);
          return 100;
        }
        return next;
      });
    }, tickMs);

    return () => clearInterval(timer);
  }, [isOpen, currentStory?._id, currentStory?.mediaType, currentStory?.durationSeconds, isPaused, isSheetOpen, goNext]);

  // Video play/pause sync
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!isOpen || !videoEl || currentStory?.mediaType !== 'video') return;
    videoEl.muted = isMuted || Boolean(currentStory?.music?.type);
    if (isPaused || isSheetOpen) {
      videoEl.pause();
    } else {
      videoEl.play().catch(() => {
        videoEl.muted = true;
        setIsMuted(true);
        videoEl.play().catch(() => {});
      });
    }
  }, [isOpen, currentStory?._id, currentStory?.music?.type, isPaused, isSheetOpen, isMuted]);

  if (!isOpen || !currentGroup || !currentStory) return null;

  const owner = currentGroup.user;
  const avatarSrc =
    owner?.avatar ||
    `https://api.dicebear.com/7.x/notionists/svg?seed=${owner?.username || owner?.fullName}&backgroundColor=b6e3f4`;

  const hasAudio = currentStory.mediaType === 'video' || Boolean(currentStory.music?.type);
  const myReactionMeta = getReactionMeta(currentStory.myReaction);
  const reactionTotal = currentStory.reactionCounts?.total ?? (currentStory.reactions?.length || 0);
  const commentList = currentStory.comments || [];
  const commentTotal = currentStory.commentCount ?? commentList.length;

  const handleVideoTimeUpdate = () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const maxDur = Math.min(
      MAX_STORY_VIDEO_SECONDS,
      Number.isFinite(videoEl.duration) && videoEl.duration > 0
        ? videoEl.duration
        : currentStory.durationSeconds || MAX_STORY_VIDEO_SECONDS
    );
    const pct = Math.min(100, (videoEl.currentTime / maxDur) * 100);
    setProgress(pct);
    if (videoEl.currentTime >= MAX_STORY_VIDEO_SECONDS) {
      goNext();
    }
  };

  const handleDeleteCurrent = async () => {
    if (deleting) return;
    if (!window.confirm('Delete this story?')) return;
    try {
      setDeleting(true);
      await deleteStoryResilient(api, currentStory._id);
      onStoryDeleted?.(currentStory._id);
    } catch (err) {
      console.error('Failed to delete story:', err);
    } finally {
      setDeleting(false);
    }
  };

  const handleSelectReaction = async (reactionType) => {
    setShowReactionPicker(false);
    const meta = getReactionMeta(reactionType);
    const isRemoving = currentStory.myReaction === reactionType;

    if (!isRemoving && meta) {
      setReactionBurst(meta.emoji);
      if (burstTimeoutRef.current) clearTimeout(burstTimeoutRef.current);
      burstTimeoutRef.current = setTimeout(() => setReactionBurst(''), 900);
    }

    try {
      const updated = await reactToStoryResilient(
        api,
        currentStory._id,
        reactionType,
        currentUser,
        currentStory.reactions || []
      );
      onStoryReacted?.(updated);
    } catch (err) {
      console.error('Failed to react to story:', err);
    }
  };

  const handleSubmitComment = async (event) => {
    event.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || commentSubmitting) return;

    setCommentError('');
    setCommentSubmitting(true);
    try {
      const res = await addStoryCommentResilient(api, currentStory._id, trimmed, currentUser);
      setCommentText('');
      onStoryCommented?.(res);
    } catch (err) {
      setCommentError(err.message || 'Could not post comment.');
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await deleteStoryCommentResilient(api, currentStory._id, commentId);
      onStoryCommentDeleted?.({ storyId: currentStory._id, commentId });
    } catch (err) {
      setCommentError(err.message || 'Could not delete comment.');
    }
  };

  const handleStageClick = (event) => {
    if (isSheetOpen) {
      setShowViewers(false);
      setShowComments(false);
      setShowReactionPicker(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    if (clickX < rect.width * 0.33) {
      goPrev();
    } else {
      goNext();
    }
  };

  const canGoPrev = storyIndex > 0 || groupIndex > 0;
  const canGoNext = storyIndex + 1 < currentStories.length || groupIndex + 1 < storyGroups.length;

  // Active reaction emojis present on this story (for mini summary pills)
  const activeReactionSummary = STORY_REACTIONS.filter(
    (item) => (currentStory.reactionCounts?.[item.type] || 0) > 0
  );

  return createPortal(
    <div
      className="story-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${owner?.fullName}'s story`}
      onClick={onClose}
    >
      {canGoPrev && (
        <button
          type="button"
          className="story-viewer-nav prev"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          aria-label="Previous story"
        >
          <ChevronLeft size={26} />
        </button>
      )}

      <div className="story-viewer-frame" onClick={(e) => e.stopPropagation()}>
        {/* Segmented Progress Bars */}
        <div className="story-progress-row">
          {currentStories.map((st, idx) => {
            let fill = 0;
            if (idx < storyIndex) fill = 100;
            else if (idx === storyIndex) fill = progress;
            return (
              <div key={st._id} className="story-progress-track">
                <div className="story-progress-fill" style={{ width: `${fill}%` }} />
              </div>
            );
          })}
        </div>

        {/* Top Overlay Header */}
        <div className="story-viewer-header">
          <div className="story-viewer-user">
            <img src={avatarSrc} alt={owner?.fullName} className="story-viewer-avatar" />
            <div className="story-viewer-user-meta">
              <span className="story-viewer-name">
                {currentGroup.isOwn ? 'Your Story' : owner?.fullName}
              </span>
              <span className="story-viewer-time">
                {formatStoryTimeAgo(currentStory.createdAt)}
              </span>
            </div>
          </div>

          <div className="story-viewer-controls">
            <button
              type="button"
              className="story-viewer-icon-btn"
              onClick={() => setIsPaused((prev) => !prev)}
              title={isPaused ? 'Resume' : 'Pause'}
              aria-label={isPaused ? 'Resume story' : 'Pause story'}
            >
              {isPaused ? <Play size={17} /> : <Pause size={17} />}
            </button>

            {hasAudio && (
              <button
                type="button"
                className="story-viewer-icon-btn"
                onClick={() => setIsMuted((prev) => !prev)}
                title={isMuted ? 'Unmute' : 'Mute'}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              >
                {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
            )}

            {currentGroup.isOwn && (
              <>
                <button
                  type="button"
                  className="story-viewer-icon-btn"
                  onClick={() => {
                    onClose();
                    onOpenAddStory?.();
                  }}
                  title="Add another story"
                  aria-label="Add another story"
                >
                  <Plus size={18} />
                </button>
                <button
                  type="button"
                  className="story-viewer-icon-btn danger"
                  onClick={handleDeleteCurrent}
                  disabled={deleting}
                  title="Delete story"
                  aria-label="Delete story"
                >
                  <Trash2 size={17} />
                </button>
              </>
            )}

            <button
              type="button"
              className="story-viewer-icon-btn"
              onClick={onClose}
              title="Close"
              aria-label="Close story viewer"
            >
              <X size={19} />
            </button>
          </div>
        </div>

        {/* Media Stage (tap left/right to navigate) */}
        <div className="story-viewer-stage" onClick={handleStageClick}>
          {currentStory.mediaType === 'video' ? (
            <video
              key={currentStory._id}
              ref={videoRef}
              src={resolveStoryMediaUrl(currentStory.mediaUrl)}
              className="story-viewer-media"
              style={{ filter: getStoryFilterCss(currentStory.filter) }}
              playsInline
              autoPlay
              muted={isMuted || Boolean(currentStory.music?.type)}
              onTimeUpdate={handleVideoTimeUpdate}
              onEnded={goNext}
            />
          ) : (
            <img
              key={currentStory._id}
              src={resolveStoryMediaUrl(currentStory.mediaUrl)}
              alt={currentStory.caption || 'Story photo'}
              className="story-viewer-media"
              style={{ filter: getStoryFilterCss(currentStory.filter) }}
            />
          )}

          {/* Instagram-style Text Overlay (positioned where the author dragged it) */}
          {currentStory.textOverlay?.text && (() => {
            const overlay = currentStory.textOverlay;
            const fallbackY = overlay.position === 'top' ? 16 : overlay.position === 'bottom' ? 84 : 50;
            const overlayX = Number.isFinite(overlay.x) ? overlay.x : 50;
            const overlayY = Number.isFinite(overlay.y) ? overlay.y : fallbackY;
            const overlayScale = Number.isFinite(overlay.scale) ? overlay.scale : 1;
            return (
              <div
                className="story-text-free"
                style={{ left: `${overlayX}%`, top: `${overlayY}%`, '--text-scale': overlayScale }}
              >
                <span
                  className={`story-text-overlay-pill style-${overlay.bgStyle || 'glass'}`}
                  style={{ color: overlay.color || '#ffffff' }}
                >
                  {overlay.text}
                </span>
              </div>
            );
          })()}

          {/* Instagram-style Music Badge */}
          {currentStory.music?.type && (
            <div className={`story-music-pill viewer-pos ${!isPaused && !isMuted ? 'playing' : ''}`}>
              <Music size={13} />
              <span>
                {currentStory.music.title} · {currentStory.music.artist}
              </span>
              {!isPaused && !isMuted && (
                <span className="story-eq-bars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </div>
          )}

          {/* Floating Emoji Burst on React */}
          {reactionBurst && (
            <div className="story-reaction-burst" aria-hidden="true">
              {reactionBurst}
            </div>
          )}
        </div>

        {/* Bottom Caption, Like (4-emoji picker) & Comment Controls */}
        <div className="story-viewer-footer">
          {currentStory.caption && (
            <p className="story-viewer-caption">{currentStory.caption}</p>
          )}

          {/* 4-Variant Reaction Picker Popover */}
          {showReactionPicker && (
            <div
              className="story-reaction-picker"
              role="group"
              aria-label="Choose a reaction"
              onClick={(e) => e.stopPropagation()}
            >
              {STORY_REACTIONS.map((reaction) => {
                const isSelected = currentStory.myReaction === reaction.type;
                const count = currentStory.reactionCounts?.[reaction.type] || 0;
                return (
                  <button
                    key={reaction.type}
                    type="button"
                    className={`story-reaction-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleSelectReaction(reaction.type)}
                    title={reaction.label}
                    aria-label={`${reaction.label} reaction`}
                    aria-pressed={isSelected}
                  >
                    <span className="story-reaction-emoji">{reaction.emoji}</span>
                    <span className="story-reaction-name">{reaction.label}</span>
                    {count > 0 && <span className="story-reaction-badge">{count}</span>}
                  </button>
                );
              })}
            </div>
          )}

          <div className="story-viewer-footer-row">
            {/* Like Button with 4 Emoji Variants */}
            <button
              type="button"
              className={`story-action-pill like-btn ${myReactionMeta ? 'reacted' : ''}`}
              onClick={() => {
                setShowComments(false);
                setShowViewers(false);
                setShowReactionPicker((prev) => !prev);
              }}
              aria-expanded={showReactionPicker}
              aria-label="React to story"
            >
              {myReactionMeta ? (
                <span className="story-like-active-emoji">{myReactionMeta.emoji}</span>
              ) : (
                <Heart size={15} />
              )}
              <span>{myReactionMeta ? myReactionMeta.label : 'Like'}</span>
              {reactionTotal > 0 && (
                <span className="story-pill-count">
                  {activeReactionSummary.slice(0, 3).map((r) => r.emoji).join('')} {reactionTotal}
                </span>
              )}
            </button>

            {/* Comment Button */}
            <button
              type="button"
              className={`story-action-pill comment-btn ${showComments ? 'active' : ''}`}
              onClick={() => {
                setShowReactionPicker(false);
                setShowViewers(false);
                setShowComments((prev) => !prev);
              }}
              aria-expanded={showComments}
              aria-label="Comment on story"
            >
              <MessageCircle size={15} />
              <span>Comment</span>
              {commentTotal > 0 && <span className="story-pill-count">{commentTotal}</span>}
            </button>

            {currentGroup.isOwn ? (
              <button
                type="button"
                className="story-views-btn"
                onClick={() => {
                  setShowComments(false);
                  setShowReactionPicker(false);
                  setShowViewers((prev) => !prev);
                }}
              >
                <Eye size={15} />
                <span>{currentStory.viewCount || 0}</span>
              </button>
            ) : (
              <button
                type="button"
                className="story-message-btn"
                onClick={() => {
                  onClose();
                  onMessageUser?.(owner);
                }}
                title={`Message ${owner?.fullName?.split(' ')[0]}`}
              >
                <Send size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Comments Slide-Up Drawer */}
        {showComments && (
          <div className="story-viewers-sheet story-comments-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="story-viewers-sheet-header">
              <span>
                <MessageCircle size={15} /> Comments ({commentTotal})
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowComments(false)}
                aria-label="Close comments"
              >
                <X size={16} />
              </button>
            </div>

            <div className="story-viewers-list">
              {commentList.length === 0 ? (
                <p className="story-viewers-empty">No comments yet. Be the first to comment!</p>
              ) : (
                commentList.map((comment) => {
                  const canDeleteComment =
                    currentGroup.isOwn || String(comment.userId) === String(currentUser?._id);
                  return (
                    <div key={comment._id} className="story-comment-row">
                      <img
                        src={
                          comment.avatar ||
                          `https://api.dicebear.com/7.x/notionists/svg?seed=${comment.username || comment.fullName}&backgroundColor=b6e3f4`
                        }
                        alt={comment.fullName}
                        className="story-viewer-row-avatar"
                      />
                      <div className="story-comment-content">
                        <div className="story-comment-meta">
                          <strong>{comment.fullName}</strong>
                          <span>{formatStoryTimeAgo(comment.createdAt)}</span>
                        </div>
                        <p className="story-comment-text">{comment.text}</p>
                      </div>
                      {canDeleteComment && (
                        <button
                          type="button"
                          className="story-comment-del-btn"
                          onClick={() => handleDeleteComment(comment._id)}
                          title="Delete comment"
                          aria-label="Delete comment"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {commentError && (
              <p className="story-comment-error" role="alert">
                {commentError}
              </p>
            )}

            <form className="story-comment-form" onSubmit={handleSubmitComment}>
              <input
                type="text"
                className="story-comment-input"
                placeholder="Write a comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={MAX_STORY_COMMENT_LENGTH}
                disabled={commentSubmitting}
                autoFocus
              />
              <button
                type="submit"
                className="story-comment-send-btn"
                disabled={!commentText.trim() || commentSubmitting}
                aria-label="Send comment"
              >
                <Send size={15} />
              </button>
            </form>
          </div>
        )}

        {/* Owner Viewer List Drawer (also shows who reacted!) */}
        {currentGroup.isOwn && showViewers && (
          <div className="story-viewers-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="story-viewers-sheet-header">
              <span>
                <Eye size={15} /> Viewed by ({currentStory.viewCount || 0})
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowViewers(false)}
                aria-label="Close viewers list"
              >
                <X size={16} />
              </button>
            </div>
            <div className="story-viewers-list">
              {(currentStory.viewers || []).length === 0 ? (
                <p className="story-viewers-empty">No views yet.</p>
              ) : (
                currentStory.viewers.map((viewer) => {
                  const viewerReaction = (currentStory.reactions || []).find(
                    (r) => String(r.userId) === String(viewer.userId)
                  );
                  const reactionEmoji = viewerReaction
                    ? getReactionMeta(viewerReaction.type)?.emoji
                    : '';
                  return (
                    <div key={viewer.userId} className="story-viewer-row">
                      <img
                        src={
                          viewer.avatar ||
                          `https://api.dicebear.com/7.x/notionists/svg?seed=${viewer.username || viewer.fullName}&backgroundColor=b6e3f4`
                        }
                        alt={viewer.fullName}
                        className="story-viewer-row-avatar"
                      />
                      <div className="story-viewer-row-info">
                        <strong>{viewer.fullName}</strong>
                        {viewer.username && <span>@{viewer.username}</span>}
                      </div>
                      {reactionEmoji && (
                        <span className="story-viewer-reaction-tag" title={viewerReaction.type}>
                          {reactionEmoji}
                        </span>
                      )}
                      <span className="story-viewer-row-time">
                        {formatStoryTimeAgo(viewer.viewedAt)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {canGoNext && (
        <button
          type="button"
          className="story-viewer-nav next"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          aria-label="Next story"
        >
          <ChevronRight size={26} />
        </button>
      )}
    </div>,
    document.body
  );
};
