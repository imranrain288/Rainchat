import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, MonitorOff, MonitorUp, Phone, PhoneOff, Video, VideoOff, LockKeyhole, UsersRound, SwitchCamera, Maximize2, X } from 'lucide-react';
import { useCall } from '../context/CallContext';

export const CallOverlay = () => {
  const {
    call,
    localStream,
    remoteStream,
    callError,
    clearCallError,
    isMuted,
    cameraEnabled,
    cameraFacingMode,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    isScreenSharing,
    remoteScreenSharer,
    screenShareNotice,
    startScreenShare,
    stopScreenShare,
  } = useCall();
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);
  const expandedLocalVideoRef = useRef(null);
  const dragStartRef = useRef(null);
  const [callDuration, setCallDuration] = useState(0);
  const [localPreviewPosition, setLocalPreviewPosition] = useState(null);
  const [isLocalVideoExpanded, setIsLocalVideoExpanded] = useState(false);

  // Live call duration timer starting upon acceptance/connection
  useEffect(() => {
    let timerId = null;
    if (call?.status === 'connected') {
      timerId = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setCallDuration(0);
    }
    return () => {
      if (timerId) clearInterval(timerId);
    };
  }, [call?.status]);

  const formatDuration = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) {
      const remainingMins = mins % 60;
      return `${hrs.toString().padStart(2, '0')}:${remainingMins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const bindVideoElement = useCallback((videoEl, stream, { mute = false } = {}) => {
    if (!videoEl || !stream) return;
    if (mute) {
      videoEl.muted = true;
    }
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    const playPromise = videoEl.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
  }, []);

  // Callback refs ensure streams bind immediately when <video> mounts (e.g. after accepting an incoming call)
  const setRemoteVideoNode = useCallback((node) => {
    remoteVideoRef.current = node;
    if (node && remoteStream) {
      bindVideoElement(node, remoteStream);
    }
  }, [remoteStream, bindVideoElement]);

  const setLocalVideoNode = useCallback((node) => {
    localVideoRef.current = node;
    if (node && localStream) {
      bindVideoElement(node, localStream, { mute: true });
    }
  }, [localStream, bindVideoElement]);

  const setExpandedLocalVideoNode = useCallback((node) => {
    expandedLocalVideoRef.current = node;
    if (node && localStream) bindVideoElement(node, localStream, { mute: true });
  }, [localStream, bindVideoElement]);

  // Remote video stream binding & auto-play
  useEffect(() => {
    bindVideoElement(remoteVideoRef.current, remoteStream);
  }, [remoteStream, call?.callType, call?.direction, call?.status, bindVideoElement]);

  // Listen for track addition or unmute events to ensure remote stream renders
  useEffect(() => {
    if (!remoteStream) return undefined;
    const handleTrackEvent = () => {
      bindVideoElement(remoteVideoRef.current, remoteStream);
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play().catch(() => {});
      }
    };
    remoteStream.getTracks().forEach((track) => {
      track.addEventListener('unmute', handleTrackEvent);
    });
    remoteStream.addEventListener('addtrack', handleTrackEvent);
    return () => {
      remoteStream.removeEventListener('addtrack', handleTrackEvent);
      remoteStream.getTracks().forEach((track) => {
        track.removeEventListener('unmute', handleTrackEvent);
      });
    };
  }, [remoteStream, bindVideoElement]);

  // Local video stream binding (re-runs on direction/status/camera changes so laptop/desktop webcams never stay black)
  useEffect(() => {
    bindVideoElement(localVideoRef.current, localStream, { mute: true });
    bindVideoElement(expandedLocalVideoRef.current, localStream, { mute: true });
    if (!localStream) return undefined;
    const handleLocalTrackEvent = () => {
      bindVideoElement(localVideoRef.current, localStream, { mute: true });
      bindVideoElement(expandedLocalVideoRef.current, localStream, { mute: true });
    };
    localStream.getTracks().forEach((track) => {
      track.addEventListener('unmute', handleLocalTrackEvent);
    });
    localStream.addEventListener('addtrack', handleLocalTrackEvent);
    return () => {
      localStream.removeEventListener('addtrack', handleLocalTrackEvent);
      localStream.getTracks().forEach((track) => {
        track.removeEventListener('unmute', handleLocalTrackEvent);
      });
    };
  }, [localStream, call?.callType, call?.direction, call?.status, cameraEnabled, bindVideoElement]);

  useEffect(() => {
    setLocalPreviewPosition(null);
    setIsLocalVideoExpanded(false);
  }, [call?.callId]);

  const beginPreviewDrag = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragStartRef.current = {
      pointerId: event.pointerId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const movePreviewDrag = (event) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.pointerX;
    const deltaY = event.clientY - drag.pointerY;
    // Allow slight finger jitter (~14px) on mobile touchscreens so taps reliably open full screen
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 14) return;
    drag.moved = true;
    const width = event.currentTarget.offsetWidth;
    const height = event.currentTarget.offsetHeight;
    setLocalPreviewPosition({
      left: Math.min(Math.max(8, drag.left + deltaX), window.innerWidth - width - 8),
      top: Math.min(Math.max(8, drag.top + deltaY), window.innerHeight - height - 8),
    });
  };

  const endPreviewDrag = (event) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved;
    dragStartRef.current = null;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    if (!moved) {
      setIsLocalVideoExpanded(true);
    }
  };

  const cancelPreviewDrag = (event) => {
    if (dragStartRef.current?.pointerId === event.pointerId) {
      dragStartRef.current = null;
    }
  };

  // Remote audio binding for audio-only calls
  useEffect(() => {
    const remoteAudio = remoteAudioRef.current;
    if (remoteAudio && remoteStream) {
      if (remoteAudio.srcObject !== remoteStream) {
        remoteAudio.srcObject = remoteStream;
      }
      remoteAudio.play().catch(() => {});
    }
  }, [remoteStream, call?.callType, call?.direction]);

  if (callError && !call) {
    return (
      <div className="call-error-toast" role="status">
        <span>{callError}</span>
        <button type="button" onClick={clearCallError} aria-label="Dismiss call message">×</button>
      </div>
    );
  }
  if (!call) return null;

  const isIncoming = call.direction === 'incoming';
  const isVideo = call.callType === 'video';
  const isConnected = call.status === 'connected';
  const isActiveVideoCall = isVideo && !isIncoming;

  return (
    <section
      className={`call-overlay ${isActiveVideoCall ? 'video-call' : ''} ${isIncoming ? 'call-incoming' : ''} ${isConnected ? 'call-connected' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${isIncoming ? 'Incoming' : 'Active'} ${call.callType} call`}
    >
      {isActiveVideoCall ? (
        <>
          <video
            ref={setRemoteVideoNode}
            className={`call-remote-video ${remoteScreenSharer ? 'screen-share-video' : ''}`}
            autoPlay
            playsInline
          />

          <div className="video-call-top-bar">
            <div className="video-call-peer-pill">
              <span className="video-call-peer-name">{call.displayName}</span>
              {isConnected ? (
                <div className="call-timer-badge">
                  <span className="call-live-dot" />
                  <span>{call.isGroup ? 'Group • ' : ''}{formatDuration(callDuration)}</span>
                </div>
              ) : (
                <span className="video-call-peer-status">
                  {call.status === 'calling'
                    ? 'Calling…'
                    : call.status === 'ringing'
                      ? 'Ringing…'
                      : 'Connecting…'}
                </span>
              )}
            </div>
          </div>

          {(isScreenSharing || remoteScreenSharer) && (
            <div className="screen-share-status" role="status">
              <MonitorUp size={15} />
              <span>{isScreenSharing ? 'You are sharing your screen' : `${remoteScreenSharer.name} is sharing a screen`}</span>
            </div>
          )}

          {screenShareNotice && <div className="screen-share-notice" role="status">{screenShareNotice}</div>}

          <div
            className={`call-local-video-wrap ${!cameraEnabled ? 'camera-off' : ''}`}
            style={localPreviewPosition ? { left: localPreviewPosition.left, top: localPreviewPosition.top, right: 'auto' } : undefined}
            onPointerDown={beginPreviewDrag}
            onPointerMove={movePreviewDrag}
            onPointerUp={endPreviewDrag}
            onPointerCancel={cancelPreviewDrag}
            title="Tap to open full screen. Drag to move."
            role="button"
            tabIndex={0}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setIsLocalVideoExpanded(true); }}
            aria-label="Your video. Tap to view full screen or drag to move"
          >
            <video
              ref={setLocalVideoNode}
              className={`call-local-video ${cameraFacingMode === 'user' ? 'is-mirrored' : ''}`}
              autoPlay
              muted
              playsInline
            />
            {cameraEnabled && (
              <span className="call-local-expand-badge" aria-hidden="true">
                <Maximize2 size={12} />
              </span>
            )}
            {!cameraEnabled && (
              <div className="call-local-video-off">
                <VideoOff size={20} />
                <span>Camera off</span>
              </div>
            )}
          </div>

          {isLocalVideoExpanded && (
            <div className="local-video-fullscreen" role="dialog" aria-modal="true" aria-label="Your full-screen video" onClick={() => setIsLocalVideoExpanded(false)}>
              <video
                ref={setExpandedLocalVideoNode}
                className={`local-video-fullscreen-feed ${cameraFacingMode === 'user' ? 'is-mirrored' : ''}`}
                autoPlay
                muted
                playsInline
              />
              <button
                type="button"
                className="local-video-fullscreen-close"
                onClick={(event) => {
                  event.stopPropagation();
                  setIsLocalVideoExpanded(false);
                }}
                aria-label="Close full-screen video"
              >
                <X size={22} />
              </button>
              <span>Tap anywhere to return to the call</span>
            </div>
          )}

          <div className="video-call-controls-bar">
            <button
              type="button"
              className={`call-control ${isMuted ? 'is-off' : ''}`}
              onClick={toggleMute}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <button
              type="button"
              className={`call-control ${!cameraEnabled ? 'is-off' : ''}`}
              onClick={toggleCamera}
              title={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
              aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            >
              {cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
            </button>
            <button
              type="button"
              className="call-control"
              onClick={switchCamera}
              title="Switch front or back camera"
              aria-label="Switch front or back camera"
            >
              <SwitchCamera size={20} />
            </button>
            <button
              type="button"
              className={`call-control ${isScreenSharing ? 'is-sharing' : ''}`}
              onClick={isScreenSharing ? () => stopScreenShare() : startScreenShare}
              title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
              aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
            >
              {isScreenSharing ? <MonitorOff size={20} /> : <MonitorUp size={20} />}
            </button>
            <button
              type="button"
              className="call-control decline"
              onClick={endCall}
              title="End call"
              aria-label="End call"
            >
              <PhoneOff size={20} />
            </button>
          </div>
        </>
      ) : (
        <>
          {!isVideo && <audio ref={remoteAudioRef} autoPlay />}
          <div className="call-overlay-content">
            <div className="call-avatar-mark">
              {call.isGroup ? <UsersRound size={26} /> : call.displayName.slice(0, 1).toUpperCase()}
            </div>
            <h2>{call.displayName}</h2>
            <div className="call-status-wrapper">
              {isIncoming ? (
                <p className="call-status-text">
                  Incoming {call.isGroup ? 'group ' : ''}{call.callType} call
                </p>
              ) : isConnected ? (
                <div className="call-timer-badge">
                  <span className="call-live-dot" />
                  <span>{call.isGroup ? 'Group Call • ' : ''}{formatDuration(callDuration)}</span>
                </div>
              ) : (
                <p className="call-status-text">
                  {call.status === 'calling'
                    ? 'Calling…'
                    : call.status === 'ringing'
                      ? 'Ringing…'
                      : 'Connecting…'}
                </p>
              )}
            </div>
            <span className="call-security-label"><LockKeyhole size={13} /> End-to-end encrypted</span>
            {isIncoming ? (
              <div className="call-controls">
                <button type="button" className="call-control decline" onClick={declineCall} title="Decline call" aria-label="Decline call"><PhoneOff size={20} /></button>
                <button type="button" className="call-control accept" onClick={acceptCall} title="Answer call" aria-label="Answer call"><Phone size={20} /></button>
              </div>
            ) : (
              <div className="call-controls">
                <button type="button" className={`call-control ${isMuted ? 'is-off' : ''}`} onClick={toggleMute} title={isMuted ? 'Unmute microphone' : 'Mute microphone'} aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}>{isMuted ? <MicOff size={20} /> : <Mic size={20} />}</button>
                <button type="button" className="call-control decline" onClick={endCall} title="End call" aria-label="End call"><PhoneOff size={20} /></button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
