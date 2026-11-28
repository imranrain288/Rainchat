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
} from 'lucide-react';
import { api } from '../services/api';
import {
  DEFAULT_STORY_IMAGE_SECONDS,
  MAX_STORY_VIDEO_SECONDS,
  formatStoryTimeAgo,
  deleteStoryResilient,
} from '../services/story.service';
import { startPresetMusicLoop } from '../services/storyAudio.service';

export const StoryViewerModal = ({
  isOpen,
  storyGroups,
  initialGroupIndex = 0,
  onClose,
  onStoryViewed,
  onStoryDeleted,
  onOpenAddStory,
  onMessageUser,
}) => {
  const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
  const [storyIndex, setStoryIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const videoRef = useRef(null);
  const customAudioRef = useRef(null);
  const presetMusicRef = useRef(null);
  const viewedIdsRef = useRef(new Set());

  const currentGroup = storyGroups[groupIndex] || null;
  const currentStories = currentGroup?.stories || [];
  const currentStory = currentStories[storyIndex] || null;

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
  }, [isOpen, initialGroupIndex, stopStoryMusic]);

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
      if (event.key === 'Escape') {
        if (showViewers) {
          setShowViewers(false);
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
  }, [isOpen, showViewers, goNext, goPrev, onClose]);

  // Reset progress when story changes
  useEffect(() => {
    setProgress(0);
  }, [currentStory?._id]);

  // Play/stop story background music (built-in preset or custom audio clip)
  useEffect(() => {
    stopStoryMusic();
    if (!isOpen || !currentStory?.music?.type || isPaused || showViewers) {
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
  }, [isOpen, currentStory?._id, isPaused, showViewers, stopStoryMusic]);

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
    if (!isOpen || !currentStory || currentStory.mediaType !== 'image' || isPaused || showViewers) {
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
  }, [isOpen, currentStory?._id, currentStory?.mediaType, currentStory?.durationSeconds, isPaused, showViewers, goNext]);

  // Video play/pause sync
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!isOpen || !videoEl || currentStory?.mediaType !== 'video') return;
    videoEl.muted = isMuted || Boolean(currentStory?.music?.type);
    if (isPaused || showViewers) {
      videoEl.pause();
    } else {
      videoEl.play().catch(() => {
        videoEl.muted = true;
        setIsMuted(true);
        videoEl.play().catch(() => {});
      });
    }
  }, [isOpen, currentStory?._id, currentStory?.music?.type, isPaused, showViewers, isMuted]);

  if (!isOpen || !currentGroup || !currentStory) return null;

  const owner = currentGroup.user;
  const avatarSrc =
    owner?.avatar ||
    `https://api.dicebear.com/7.x/notionists/svg?seed=${owner?.username || owner?.fullName}&backgroundColor=b6e3f4`;

  const hasAudio = currentStory.mediaType === 'video' || Boolean(currentStory.music?.type);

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

  const handleStageClick = (event) => {
    if (showViewers) {
      setShowViewers(false);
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
              src={currentStory.mediaUrl}
              className="story-viewer-media"
              playsInline
              autoPlay
              muted={isMuted || Boolean(currentStory.music?.type)}
              onTimeUpdate={handleVideoTimeUpdate}
              onEnded={goNext}
            />
          ) : (
            <img
              key={currentStory._id}
              src={currentStory.mediaUrl}
              alt={currentStory.caption || 'Story photo'}
              className="story-viewer-media"
            />
          )}

          {/* Instagram-style Text Overlay */}
          {currentStory.textOverlay?.text && (
            <div className={`story-text-overlay pos-${currentStory.textOverlay.position || 'center'}`}>
              <span
                className={`story-text-overlay-pill style-${currentStory.textOverlay.bgStyle || 'glass'}`}
                style={{ color: currentStory.textOverlay.color || '#ffffff' }}
              >
                {currentStory.textOverlay.text}
              </span>
            </div>
          )}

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
        </div>

        {/* Bottom Caption & Actions */}
        <div className="story-viewer-footer">
          {currentStory.caption && (
            <p className="story-viewer-caption">{currentStory.caption}</p>
          )}

          <div className="story-viewer-footer-row">
            {currentGroup.isOwn ? (
              <button
                type="button"
                className="story-views-btn"
                onClick={() => setShowViewers((prev) => !prev)}
              >
                <Eye size={15} />
                <span>
                  {currentStory.viewCount || 0}{' '}
                  {currentStory.viewCount === 1 ? 'view' : 'views'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="story-message-btn"
                onClick={() => {
                  onClose();
                  onMessageUser?.(owner);
                }}
              >
                <MessageCircle size={15} />
                <span>Message {owner?.fullName?.split(' ')[0]}</span>
              </button>
            )}
          </div>
        </div>

        {/* Owner Viewer List Drawer */}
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
                currentStory.viewers.map((viewer) => (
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
                    <span className="story-viewer-row-time">
                      {formatStoryTimeAgo(viewer.viewedAt)}
                    </span>
                  </div>
                ))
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
