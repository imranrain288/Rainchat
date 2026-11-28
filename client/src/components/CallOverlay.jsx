import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, LockKeyhole, UsersRound } from 'lucide-react';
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
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
  } = useCall();
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);
  const [callDuration, setCallDuration] = useState(0);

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

  // Remote video stream binding & auto-play
  useEffect(() => {
    const remoteVideo = remoteVideoRef.current;
    if (remoteVideo && remoteStream) {
      if (remoteVideo.srcObject !== remoteStream) {
        remoteVideo.srcObject = remoteStream;
      }
      const playPromise = remoteVideo.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {});
      }
    }
  }, [remoteStream, call?.callType]);

  // Listen for track addition or unmute events to ensure video stream renders
  useEffect(() => {
    if (!remoteStream) return undefined;
    const handleTrackEvent = () => {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
        remoteVideoRef.current.play().catch(() => {});
      }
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
  }, [remoteStream]);

  // Local video stream binding
  useEffect(() => {
    const localVideo = localVideoRef.current;
    if (localVideo && localStream) {
      if (localVideo.srcObject !== localStream) {
        localVideo.srcObject = localStream;
      }
      const playPromise = localVideo.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {});
      }
    }
  }, [localStream, call?.callType]);

  // Remote audio binding for audio-only calls
  useEffect(() => {
    const remoteAudio = remoteAudioRef.current;
    if (remoteAudio && remoteStream) {
      if (remoteAudio.srcObject !== remoteStream) {
        remoteAudio.srcObject = remoteStream;
      }
      remoteAudio.play().catch(() => {});
    }
  }, [remoteStream]);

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

  return (
    <section
      className={`call-overlay ${isVideo && !isIncoming ? 'video-call' : ''} ${isConnected ? 'call-connected' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${isIncoming ? 'Incoming' : 'Active'} ${call.callType} call`}
    >
      {isVideo && !isIncoming && (
        <>
          <video
            ref={remoteVideoRef}
            className="call-remote-video"
            autoPlay
            playsInline
          />
          <video
            ref={localVideoRef}
            className="call-local-video"
            autoPlay
            muted
            playsInline
          />
        </>
      )}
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
              {call.status === 'ringing'
                ? (call.isGroup ? 'Calling group members…' : 'Ringing…')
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
            <button type="button" className="call-control" onClick={toggleMute} title={isMuted ? 'Unmute microphone' : 'Mute microphone'} aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}>{isMuted ? <MicOff size={20} /> : <Mic size={20} />}</button>
            {isVideo && <button type="button" className="call-control" onClick={toggleCamera} title={cameraEnabled ? 'Turn camera off' : 'Turn camera on'} aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}>{cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}</button>}
            <button type="button" className="call-control decline" onClick={endCall} title="End call" aria-label="End call"><PhoneOff size={20} /></button>
          </div>
        )}
      </div>
    </section>
  );
};