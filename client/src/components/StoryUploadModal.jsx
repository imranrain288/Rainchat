import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Upload,
  Camera,
  Video,
  CircleStop,
  RotateCcw,
  Send,
  AlertCircle,
  Clock,
  Image as ImageIcon,
  Type,
  Music,
  SwitchCamera,
  SlidersHorizontal,
  Move,
  Play,
  Pause,
  Check,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  MAX_STORY_VIDEO_SECONDS,
  DEFAULT_STORY_IMAGE_SECONDS,
  DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS,
  classifyStoryFile,
  validateStoryAudioFile,
  validateStoryVideoDuration,
  readVideoDurationFromFile,
  readFileAsDataUrl,
  prepareStoryImageDataUrl,
  publishStoryResilient,
  STORY_FILTERS,
  getStoryFilterCss,
  clampOverlayPoint,
} from '../services/story.service';
import { STORY_MUSIC_PRESETS, startPresetMusicLoop } from '../services/storyAudio.service';

const OVERLAY_COLORS = [
  { value: '#ffffff', label: 'White' },
  { value: '#111827', label: 'Black' },
  { value: '#1b42be', label: 'Blue' },
  { value: '#facc15', label: 'Yellow' },
  { value: '#ec4899', label: 'Pink' },
  { value: '#10b981', label: 'Green' },
];

export const StoryUploadModal = ({ isOpen, onClose, onPublished }) => {
  const { user } = useAuth();
  const [mode, setMode] = useState('upload'); // 'upload' | 'camera'
  const [cameraCaptureType, setCameraCaptureType] = useState('photo'); // 'photo' | 'video'
  const [mediaType, setMediaType] = useState(null); // 'image' | 'video'
  const [mediaFile, setMediaFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(DEFAULT_STORY_IMAGE_SECONDS);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);

  // Story creative tools: Text Overlay & Music
  const [activeTool, setActiveTool] = useState(null); // null | 'text' | 'music'
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [overlayBgStyle, setOverlayBgStyle] = useState('glass'); // 'none' | 'glass' | 'solid'
  const [overlayPosition, setOverlayPosition] = useState('center'); // 'top' | 'center' | 'bottom' (quick presets)
  const [overlayX, setOverlayX] = useState(50); // % across the story (drag anywhere)
  const [overlayY, setOverlayY] = useState(50); // % down the story (drag anywhere)
  const [overlayScale, setOverlayScale] = useState(1);
  const [isDraggingText, setIsDraggingText] = useState(false);
  const [filterId, setFilterId] = useState('none');

  const [selectedMusic, setSelectedMusic] = useState(null); // { type: 'preset'|'custom', presetId, title, artist, audioUrl }
  const [previewingMusicId, setPreviewingMusicId] = useState(null);

  // Live camera / 20s recorder state
  const [cameraReady, setCameraReady] = useState(false);
  const [facingMode, setFacingMode] = useState('user'); // 'user' = front, 'environment' = back
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const fileInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const recorderRef = useRef(null);
  const recordIntervalRef = useRef(null);
  const recordStartMsRef = useRef(0);
  const cancelRecordingRef = useRef(false);
  const presetMusicControllerRef = useRef(null);
  const customAudioPreviewRef = useRef(null);
  const previewStageRef = useRef(null);
  const textDragRef = useRef({ active: false, startX: 0, startY: 0, originX: 50, originY: 50 });

  const stopMusicPreview = () => {
    if (presetMusicControllerRef.current) {
      presetMusicControllerRef.current.stop();
      presetMusicControllerRef.current = null;
    }
    if (customAudioPreviewRef.current) {
      customAudioPreviewRef.current.pause();
      customAudioPreviewRef.current.currentTime = 0;
      customAudioPreviewRef.current = null;
    }
    setPreviewingMusicId(null);
  };

  const stopCameraStream = () => {
    cancelRecordingRef.current = true;
    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (recorderRef.current?.state === 'recording') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    recorderRef.current = null;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraReady(false);
    setIsRecording(false);
    setRecordSeconds(0);
  };

  const resetPreview = () => {
    stopMusicPreview();
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setMediaType(null);
    setMediaFile(null);
    setPreviewUrl('');
    setDurationSeconds(DEFAULT_STORY_IMAGE_SECONDS);
    setActiveTool(null);
    setOverlayText('');
    setOverlayX(50);
    setOverlayY(50);
    setOverlayScale(1);
    setOverlayPosition('center');
    setFilterId('none');
    setSelectedMusic(null);
    setError('');
  };

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      resetPreview();
      setCaption('');
      setMode('upload');
      setCameraCaptureType('photo');
      setOverlayColor('#ffffff');
      setOverlayBgStyle('glass');
      setOverlayPosition('center');
    }
    return () => {
      stopCameraStream();
      stopMusicPreview();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape' && !publishing) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, publishing, onClose]);

  useEffect(() => {
    if (!isOpen || mode !== 'camera' || previewUrl) {
      stopCameraStream();
      return undefined;
    }

    let cancelled = false;
    setError('');

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera is not supported on this browser/device.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 720 }, height: { ideal: 1280 } },
          audio: cameraCaptureType === 'video',
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
        }
        setCameraReady(true);
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cameraCount = devices.filter((d) => d.kind === 'videoinput').length;
          if (!cancelled) {
            setHasMultipleCameras(cameraCount > 1 || (navigator.maxTouchPoints || 0) > 0);
          }
        } catch {
          if (!cancelled) setHasMultipleCameras((navigator.maxTouchPoints || 0) > 0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.name === 'NotAllowedError'
              ? 'Please allow camera/microphone permission to capture a story.'
              : 'Could not open the camera on this device.'
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [isOpen, mode, cameraCaptureType, previewUrl, facingMode]);

  if (!isOpen) return null;

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setError('');
    if (!file) return;

    const check = classifyStoryFile(file);
    if (!check.valid) {
      setError(check.message);
      return;
    }

    if (check.mediaType === 'video') {
      try {
        const rawDuration = await readVideoDurationFromFile(file);
        const durationCheck = validateStoryVideoDuration(rawDuration);
        if (!durationCheck.valid) {
          setError(durationCheck.message);
          return;
        }
        resetPreview();
        setMediaType('video');
        setMediaFile(file);
        setDurationSeconds(durationCheck.durationSeconds);
        setPreviewUrl(URL.createObjectURL(file));
      } catch (err) {
        setError(err.message || 'Could not inspect video duration.');
      }
      return;
    }

    resetPreview();
    setMediaType('image');
    setMediaFile(file);
    setDurationSeconds(DEFAULT_STORY_IMAGE_SECONDS);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleTogglePresetPreview = (preset) => {
    if (previewingMusicId === preset.id) {
      stopMusicPreview();
      return;
    }
    stopMusicPreview();
    presetMusicControllerRef.current = startPresetMusicLoop(preset.id, { muted: false });
    setPreviewingMusicId(preset.id);
  };

  const handleSelectPresetMusic = (preset) => {
    setSelectedMusic({
      type: 'preset',
      presetId: preset.id,
      title: preset.title,
      artist: preset.artist,
      audioUrl: '',
    });
    if (mediaType === 'image') {
      setDurationSeconds(DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS);
    }
    stopMusicPreview();
    presetMusicControllerRef.current = startPresetMusicLoop(preset.id, { muted: false });
    setPreviewingMusicId(preset.id);
  };

  const handleCustomAudioUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setError('');
    if (!file) return;

    const check = validateStoryAudioFile(file);
    if (!check.valid) {
      setError(check.message);
      return;
    }

    try {
      const audioDataUrl = await readFileAsDataUrl(file);
      const cleanName = (file.name || 'Custom Audio').replace(/\.[^/.]+$/, '').slice(0, 60);
      const nextMusic = {
        type: 'custom',
        presetId: '',
        title: cleanName,
        artist: 'My Audio',
        audioUrl: audioDataUrl,
      };
      setSelectedMusic(nextMusic);
      if (mediaType === 'image') {
        setDurationSeconds(DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS);
      }

      stopMusicPreview();
      const audio = new Audio(audioDataUrl);
      audio.loop = true;
      customAudioPreviewRef.current = audio;
      setPreviewingMusicId('custom');
      audio.play().catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not read that audio file.');
    }
  };

  const handleRemoveMusic = () => {
    stopMusicPreview();
    setSelectedMusic(null);
    if (mediaType === 'image') {
      setDurationSeconds(DEFAULT_STORY_IMAGE_SECONDS);
    }
  };

  const handleCapturePhoto = () => {
    const video = cameraVideoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      setError('Camera is still loading…');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const captureCtx = canvas.getContext('2d');
    if (captureCtx) {
      if (facingMode === 'user') {
        // Match the mirrored selfie preview
        captureCtx.translate(canvas.width, 0);
        captureCtx.scale(-1, 1);
      }
      captureCtx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Could not capture photo.');
          return;
        }
        const photoFile = new File([blob], `story-${Date.now()}.jpg`, { type: 'image/jpeg' });
        stopCameraStream();
        setMediaType('image');
        setMediaFile(photoFile);
        setDurationSeconds(DEFAULT_STORY_IMAGE_SECONDS);
        setPreviewUrl(URL.createObjectURL(photoFile));
      },
      'image/jpeg',
      0.88
    );
  };

  const handleStartVideoRecording = () => {
    const stream = cameraStreamRef.current;
    if (!stream || typeof window.MediaRecorder === 'undefined') {
      setError('Video recording is not supported in this browser.');
      return;
    }

    setError('');
    const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(
      (type) => window.MediaRecorder.isTypeSupported?.(type)
    );

    try {
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      cancelRecordingRef.current = false;
      recorderRef.current = recorder;
      recordStartMsRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data?.size) chunks.push(ev.data);
      };

      recorder.onerror = () => {
        setError('Video recording failed. Please try uploading a short video instead.');
        setIsRecording(false);
      };

      recorder.onstop = () => {
        if (recordIntervalRef.current) {
          clearInterval(recordIntervalRef.current);
          recordIntervalRef.current = null;
        }
        setIsRecording(false);
        if (cancelRecordingRef.current) return;

        const elapsedSec = Math.min(
          MAX_STORY_VIDEO_SECONDS,
          Math.max(1, Math.round(((Date.now() - recordStartMsRef.current) / 1000) * 10) / 10)
        );
        const rawMime = (recorder.mimeType || mimeType || 'video/webm').split(';')[0];
        const videoBlob = new Blob(chunks, { type: rawMime });
        if (!videoBlob.size) {
          setError('Recorded video was empty. Please try again.');
          return;
        }
        const ext = rawMime.includes('mp4') ? 'mp4' : 'webm';
        const videoFile = new File([videoBlob], `story-${Date.now()}.${ext}`, { type: rawMime });
        const check = classifyStoryFile(videoFile);
        if (!check.valid) {
          setError(check.message);
          return;
        }

        stopCameraStream();
        setMediaType('video');
        setMediaFile(videoFile);
        setDurationSeconds(elapsedSec);
        setPreviewUrl(URL.createObjectURL(videoFile));
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);

      recordIntervalRef.current = setInterval(() => {
        const elapsed = (Date.now() - recordStartMsRef.current) / 1000;
        setRecordSeconds(Math.min(MAX_STORY_VIDEO_SECONDS, elapsed));
        if (elapsed >= MAX_STORY_VIDEO_SECONDS && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 100);
    } catch (err) {
      setError(err.message || 'Could not start video recording.');
    }
  };

  const handleStopVideoRecording = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handlePublish = async (event) => {
    event.preventDefault();
    if (!mediaFile || !mediaType || publishing) return;

    stopMusicPreview();
    setError('');
    setPublishing(true);
    try {
      const mediaUrl =
        mediaType === 'image'
          ? await prepareStoryImageDataUrl(mediaFile)
          : await readFileAsDataUrl(mediaFile);

      const finalDuration =
        mediaType === 'image' && selectedMusic
          ? DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS
          : durationSeconds;

      const payload = {
        mediaType,
        mediaUrl,
        caption: caption.trim(),
        durationSeconds: finalDuration,
        textOverlay: overlayText.trim()
          ? {
              text: overlayText.trim(),
              color: overlayColor,
              bgStyle: overlayBgStyle,
              position: overlayPosition,
              x: overlayX,
              y: overlayY,
              scale: overlayScale,
            }
          : null,
        music: selectedMusic || null,
        filter: filterId,
      };

      const { story } = await publishStoryResilient(api, payload, user);
      onPublished?.(story);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not publish story. Please try again.');
    } finally {
      setPublishing(false);
    }
  };

  const handleTextPointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    textDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: overlayX,
      originY: overlayY,
    };
    setIsDraggingText(true);
  };

  const handleTextPointerMove = (e) => {
    const drag = textDragRef.current;
    if (!drag.active) return;
    const rect = previewStageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    setOverlayX(clampOverlayPoint(drag.originX + ((e.clientX - drag.startX) / rect.width) * 100));
    setOverlayY(clampOverlayPoint(drag.originY + ((e.clientY - drag.startY) / rect.height) * 100));
  };

  const handleTextPointerUp = (e) => {
    if (!textDragRef.current.active) return;
    textDragRef.current.active = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setIsDraggingText(false);
  };

  const applyTextPositionPreset = (presetKey) => {
    setOverlayPosition(presetKey);
    setOverlayX(50);
    setOverlayY(presetKey === 'top' ? 16 : presetKey === 'bottom' ? 84 : 50);
  };

  const previewFilterCss = getStoryFilterCss(filterId);

  return createPortal(
    <div
      className="camera-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !publishing) onClose();
      }}
    >
      <div
        className="story-upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-upload-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="story-upload-header">
          <div className="story-upload-title" id="story-upload-title">
            <Camera size={19} />
            <span>Add to Your Story</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={publishing}
            aria-label="Close story uploader"
          >
            <X size={18} />
          </button>
        </div>

        {!previewUrl && (
          <div className="story-upload-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'upload'}
              className={mode === 'upload' ? 'active' : ''}
              onClick={() => {
                setError('');
                setMode('upload');
              }}
            >
              <Upload size={15} />
              <span>Gallery / File</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'camera'}
              className={mode === 'camera' ? 'active' : ''}
              onClick={() => {
                setError('');
                setMode('camera');
              }}
            >
              <Camera size={15} />
              <span>Camera</span>
            </button>
          </div>
        )}

        {error && (
          <div className="alert-box alert-error story-upload-alert" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form className="story-upload-body" onSubmit={handlePublish}>
          {previewUrl ? (
            <>
              <div className="story-preview-stage" ref={previewStageRef}>
                {mediaType === 'video' ? (
                  <video
                    src={previewUrl}
                    className="story-preview-media"
                    style={{ filter: previewFilterCss }}
                    autoPlay
                    loop
                    muted
                    playsInline
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Story preview"
                    className="story-preview-media"
                    style={{ filter: previewFilterCss }}
                  />
                )}

                <div className="story-preview-badges">
                  <span className="story-duration-badge">
                    <Clock size={12} />
                    {mediaType === 'video'
                      ? `${durationSeconds.toFixed(1)}s / ${MAX_STORY_VIDEO_SECONDS}s`
                      : selectedMusic
                        ? `Photo · ${DEFAULT_STORY_IMAGE_WITH_MUSIC_SECONDS}s`
                        : 'Photo · 5s'}
                  </span>
                  <button
                    type="button"
                    className="story-retake-btn"
                    onClick={resetPreview}
                    disabled={publishing}
                  >
                    <RotateCcw size={13} />
                    <span>Change</span>
                  </button>
                </div>

                {/* Draggable Text Overlay: press & drag to move it anywhere */}
                {overlayText.trim() && (
                  <div
                    className={`story-text-free draggable ${isDraggingText ? 'dragging' : ''}`}
                    style={{ left: `${overlayX}%`, top: `${overlayY}%`, '--text-scale': overlayScale }}
                    onPointerDown={handleTextPointerDown}
                    onPointerMove={handleTextPointerMove}
                    onPointerUp={handleTextPointerUp}
                    onPointerCancel={handleTextPointerUp}
                    role="button"
                    aria-label="Drag to move text"
                  >
                    <span
                      className={`story-text-overlay-pill style-${overlayBgStyle}`}
                      style={{ color: overlayColor }}
                    >
                      {overlayText}
                    </span>
                  </div>
                )}

                {/* Live Music Pill Preview */}
                {selectedMusic && (
                  <div className="story-music-pill preview-pos">
                    <Music size={12} />
                    <span>
                      {selectedMusic.title} · {selectedMusic.artist}
                    </span>
                  </div>
                )}
              </div>

              {/* Instagram-style Add Text & Add Music Toolbar */}
              <div className="story-creative-toolbar">
                <button
                  type="button"
                  className={`story-tool-btn ${activeTool === 'text' ? 'active' : ''} ${overlayText.trim() ? 'has-value' : ''}`}
                  onClick={() => setActiveTool((prev) => (prev === 'text' ? null : 'text'))}
                >
                  <Type size={15} />
                  <span>{overlayText.trim() ? 'Edit Text' : 'Add Text'}</span>
                </button>
                <button
                  type="button"
                  className={`story-tool-btn ${activeTool === 'filter' ? 'active' : ''} ${filterId !== 'none' ? 'has-value' : ''}`}
                  onClick={() => setActiveTool((prev) => (prev === 'filter' ? null : 'filter'))}
                >
                  <SlidersHorizontal size={15} />
                  <span>{filterId !== 'none' ? STORY_FILTERS.find((f) => f.id === filterId)?.label : 'Filter'}</span>
                </button>
                <button
                  type="button"
                  className={`story-tool-btn ${activeTool === 'music' ? 'active' : ''} ${selectedMusic ? 'has-value' : ''}`}
                  onClick={() => setActiveTool((prev) => (prev === 'music' ? null : 'music'))}
                >
                  <Music size={15} />
                  <span>{selectedMusic ? selectedMusic.title : 'Add Music'}</span>
                </button>
              </div>

              {/* Add Text Editor Panel */}
              {activeTool === 'text' && (
                <div className="story-tool-panel">
                  <div className="story-tool-panel-row">
                    <input
                      type="text"
                      className="text-input"
                      placeholder="Write text on your story..."
                      value={overlayText}
                      onChange={(e) => setOverlayText(e.target.value)}
                      maxLength={140}
                      autoFocus
                    />
                    {overlayText && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setOverlayText('')}
                        title="Clear text"
                        aria-label="Clear story text"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>

                  <div className="story-text-options-row">
                    <div className="story-color-swatches" role="group" aria-label="Text color">
                      {OVERLAY_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          className={`story-color-swatch ${overlayColor === c.value ? 'active' : ''}`}
                          style={{ backgroundColor: c.value }}
                          onClick={() => setOverlayColor(c.value)}
                          title={c.label}
                          aria-label={`Text color ${c.label}`}
                        />
                      ))}
                    </div>

                    <div className="story-chip-group">
                      {['glass', 'solid', 'none'].map((styleKey) => (
                        <button
                          key={styleKey}
                          type="button"
                          className={`story-mini-chip ${overlayBgStyle === styleKey ? 'active' : ''}`}
                          onClick={() => setOverlayBgStyle(styleKey)}
                        >
                          {styleKey === 'glass' ? 'Glass' : styleKey === 'solid' ? 'Box' : 'Plain'}
                        </button>
                      ))}
                    </div>

                    <div className="story-chip-group">
                      {['top', 'center', 'bottom'].map((posKey) => (
                        <button
                          key={posKey}
                          type="button"
                          className={`story-mini-chip ${overlayPosition === posKey && overlayX === 50 ? 'active' : ''}`}
                          onClick={() => applyTextPositionPreset(posKey)}
                        >
                          {posKey.charAt(0).toUpperCase() + posKey.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="story-text-size-row">
                    <span className="story-text-size-label">A</span>
                    <input
                      type="range"
                      className="avatar-zoom-slider"
                      min="0.6"
                      max="2.6"
                      step="0.05"
                      value={overlayScale}
                      onChange={(e) => setOverlayScale(Number(e.target.value))}
                      aria-label="Text size"
                    />
                    <span className="story-text-size-label big">A</span>
                  </div>
                  <p className="story-drag-hint">
                    <Move size={12} /> Press &amp; drag the text on the photo/video to move it anywhere.
                  </p>
                </div>
              )}

              {/* Filter Picker Panel */}
              {activeTool === 'filter' && (
                <div className="story-tool-panel">
                  <div className="story-music-panel-header">
                    <span>Choose a filter</span>
                    {filterId !== 'none' && (
                      <button type="button" className="story-mini-chip" onClick={() => setFilterId('none')}>
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="story-filter-strip" role="listbox" aria-label="Story filters">
                    {STORY_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        role="option"
                        aria-selected={filterId === f.id}
                        className={`story-filter-chip ${filterId === f.id ? 'active' : ''}`}
                        onClick={() => setFilterId(f.id)}
                      >
                        <span className="story-filter-thumb">
                          {mediaType === 'image' ? (
                            <img src={previewUrl} alt="" style={{ filter: f.css }} />
                          ) : (
                            <span className="story-filter-thumb-video" style={{ filter: f.css }} />
                          )}
                        </span>
                        <span>{f.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Music Picker Panel */}
              {activeTool === 'music' && (
                <div className="story-tool-panel">
                  <div className="story-music-panel-header">
                    <span>Choose a song or upload audio</span>
                    <div className="story-music-panel-actions">
                      <input
                        ref={audioInputRef}
                        type="file"
                        accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/x-m4a,audio/webm,.mp3,.wav,.m4a,.ogg"
                        onChange={handleCustomAudioUpload}
                        hidden
                      />
                      <button
                        type="button"
                        className="story-mini-chip active"
                        onClick={() => audioInputRef.current?.click()}
                      >
                        <Upload size={12} />
                        <span>My Audio</span>
                      </button>
                      {selectedMusic && (
                        <button
                          type="button"
                          className="story-mini-chip danger"
                          onClick={handleRemoveMusic}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedMusic?.type === 'custom' && (
                    <div className="story-music-track selected">
                      <div className="story-music-track-info">
                        <strong>{selectedMusic.title}</strong>
                        <span>Uploaded audio clip</span>
                      </div>
                      <Check size={16} className="story-music-check" />
                    </div>
                  )}

                  <div className="story-music-list">
                    {STORY_MUSIC_PRESETS.map((preset) => {
                      const isPicked =
                        selectedMusic?.type === 'preset' && selectedMusic?.presetId === preset.id;
                      const isPlaying = previewingMusicId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className={`story-music-track ${isPicked ? 'selected' : ''}`}
                        >
                          <button
                            type="button"
                            className="story-music-play-btn"
                            onClick={() => handleTogglePresetPreview(preset)}
                            aria-label={isPlaying ? `Pause ${preset.title}` : `Preview ${preset.title}`}
                          >
                            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                          </button>
                          <button
                            type="button"
                            className="story-music-select-btn"
                            onClick={() => handleSelectPresetMusic(preset)}
                          >
                            <strong>{preset.title}</strong>
                            <span>
                              {preset.artist} · {preset.mood}
                            </span>
                          </button>
                          {isPicked && <Check size={16} className="story-music-check" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="story-caption-field">
                <input
                  type="text"
                  className="text-input"
                  placeholder="Add a caption (optional)..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={200}
                  disabled={publishing}
                />
                <span className="story-caption-count">{caption.length}/200</span>
              </div>

              <button
                type="submit"
                className="story-primary-btn story-publish-btn"
                disabled={publishing}
              >
                <Send size={16} />
                <span>{publishing ? 'Sharing story...' : 'Share to Story'}</span>
              </button>
            </>
          ) : mode === 'upload' ? (
            <div className="story-dropzone">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime"
                onChange={handleFileChange}
                hidden
              />
              <div className="story-dropzone-icons">
                <ImageIcon size={26} />
                <Video size={26} />
              </div>
              <h4>Upload a Photo or Short Video</h4>
              <p>
                Photos (JPG, PNG, GIF, WebP) or short videos up to{' '}
                <strong>{MAX_STORY_VIDEO_SECONDS} seconds</strong> (video clips up to 50 MB, photos up to 15 MB). Add text, filters &amp; music right on your story!
              </p>
              <button
                type="button"
                className="story-primary-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                <span>Choose Photo or Video</span>
              </button>
            </div>
          ) : (
            <div className="story-camera-stage">
              <div className="story-camera-mode-switch">
                <button
                  type="button"
                  className={cameraCaptureType === 'photo' ? 'active' : ''}
                  disabled={isRecording}
                  onClick={() => setCameraCaptureType('photo')}
                >
                  <Camera size={14} />
                  <span>Photo</span>
                </button>
                <button
                  type="button"
                  className={cameraCaptureType === 'video' ? 'active' : ''}
                  disabled={isRecording}
                  onClick={() => setCameraCaptureType('video')}
                >
                  <Video size={14} />
                  <span>Video (max 20s)</span>
                </button>
              </div>

              <div className="story-camera-feed">
                <video
                  ref={cameraVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="story-preview-media"
                  style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : 'none' }}
                />
                {hasMultipleCameras && !isRecording && (
                  <button
                    type="button"
                    className="story-camera-flip-btn"
                    onClick={() => setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))}
                    title="Switch between front and back camera"
                    aria-label="Switch camera"
                  >
                    <SwitchCamera size={18} />
                    <span>{facingMode === 'user' ? 'Front' : 'Back'}</span>
                  </button>
                )}
                {isRecording && (
                  <div className="story-recording-indicator">
                    <span className="story-rec-dot" />
                    <span>
                      {recordSeconds.toFixed(1)}s / {MAX_STORY_VIDEO_SECONDS}s
                    </span>
                    <div className="story-rec-progress">
                      <div
                        className="story-rec-progress-fill"
                        style={{
                          width: `${Math.min(100, (recordSeconds / MAX_STORY_VIDEO_SECONDS) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="story-camera-controls">
                {cameraCaptureType === 'photo' ? (
                  <button
                    type="button"
                    className="story-primary-btn"
                    disabled={!cameraReady}
                    onClick={handleCapturePhoto}
                  >
                    <Camera size={16} />
                    <span>Capture Photo</span>
                  </button>
                ) : isRecording ? (
                  <button
                    type="button"
                    className="story-record-stop-btn"
                    onClick={handleStopVideoRecording}
                  >
                    <CircleStop size={17} />
                    <span>Stop Recording</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="story-primary-btn"
                    disabled={!cameraReady}
                    onClick={handleStartVideoRecording}
                  >
                    <Video size={16} />
                    <span>Record Short Video (20s max)</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>,
    document.body
  );
};
