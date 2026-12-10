import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useChat } from './ChatContext';
import { useSocket } from './SocketContext';
import { useEncryption } from './EncryptionContext';
import { api } from '../services/api';
import {
  unlockCallAudio,
  requestCallNotificationPermission,
  startIncomingCallAlert,
  startOutgoingRingback,
  stopCallAlerts,
} from '../services/callAudio.service';
import {
  supportsAndroidNativeScreenShare,
  startAndroidNativeScreenShare,
  stopAndroidNativeScreenShare,
} from '../services/androidScreenShare.service';
import { acquireCameraStream } from '../services/cameraZoom.service';

const CallContext = createContext(null);

const createCallId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const getCallMediaStream = async (callType) => {
  if (callType !== 'video') {
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }
  return acquireCameraStream({ facingMode: 'user', audio: true });
};

const supportsCallEncryption = () => (
  typeof TransformStream === 'function' &&
  Boolean(globalThis.crypto?.subtle) &&
  typeof RTCRtpSender !== 'undefined' &&
  typeof RTCRtpReceiver !== 'undefined' &&
  typeof RTCRtpSender.prototype.createEncodedStreams === 'function' &&
  typeof RTCRtpReceiver.prototype.createEncodedStreams === 'function'
);

const attachFrameEncryption = (endpoint, mediaKey, direction) => {
  if (!supportsCallEncryption() || !mediaKey) return;
  try {
    const { readable, writable } = endpoint.createEncodedStreams();
    const transform = new TransformStream({
      async transform(frame, controller) {
        try {
          const frameData = new Uint8Array(frame.data);
          if (direction === 'encrypt') {
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, mediaKey, frameData);
            const encryptedFrame = new Uint8Array(iv.length + ciphertext.byteLength);
            encryptedFrame.set(iv, 0);
            encryptedFrame.set(new Uint8Array(ciphertext), iv.length);
            frame.data = encryptedFrame.buffer;
          } else {
            if (frameData.length >= 28) {
              const iv = frameData.subarray(0, 12);
              const ciphertext = frameData.subarray(12);
              frame.data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, mediaKey, ciphertext);
            }
          }
          controller.enqueue(frame);
        } catch {
          // If frame decryption failed, pass original frame rather than dropping it
          controller.enqueue(frame);
        }
      },
    });
    readable.pipeThrough(transform).pipeTo(writable).catch(() => {});
  } catch (err) {
    console.warn('Could not attach frame transform:', err);
  }
};

export const CallProvider = ({ children }) => {
  const { socket, onlineUsers } = useSocket();
  const { user } = useAuth();
  const { users, recordMissedCall } = useChat();
  const { createCallKey, createGroupCallKeys, unwrapCallKey } = useEncryption();
  const [call, setCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [callError, setCallError] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraFacingMode, setCameraFacingMode] = useState('user');
  const [screenStream, setScreenStream] = useState(null);
  const [remoteScreenSharer, setRemoteScreenSharer] = useState(null);
  const [screenShareNotice, setScreenShareNotice] = useState('');
  const screenStreamRef = useRef(null);
  const screenNoticeTimeoutRef = useRef(null);
  const callRef = useRef(null);
  const peerRef = useRef(null);
  const peersRef = useRef(new Map());
  const localStreamRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const earlyCandidatesRef = useRef(new Map());
  const ringTimeoutRef = useRef(null);

  const clearCall = useCallback((notify = false, eventName = 'call:end') => {
    stopCallAlerts();
    const activeCall = callRef.current;
    if (notify && activeCall && socket) {
      if (activeCall.isGroup && activeCall.direction === 'outgoing') {
        const recipients = activeCall.participants || activeCall.onlineRecipients || [];
        recipients.forEach((member) => {
          socket.emit(eventName, { to: String(member._id || member), callId: activeCall.callId, isGroup: true });
        });
      } else {
        socket.emit(eventName, { to: activeCall.peerId, callId: activeCall.callId, isGroup: Boolean(activeCall.isGroup) });
      }
    }
    peersRef.current.forEach((peer) => peer.close());
    peersRef.current.clear();
    peerRef.current?.close();
    peerRef.current = null;
    if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
    ringTimeoutRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    screenStreamRef.current = null;
    stopAndroidNativeScreenShare();
    setScreenStream(null);
    setRemoteScreenSharer(null);
    pendingCandidatesRef.current = [];
    earlyCandidatesRef.current.clear();
    callRef.current = null;
    setCall(null);
    setLocalStream(null);
    setRemoteStream(null);
    setIsMuted(false);
    setCameraEnabled(true);
    setCameraFacingMode('user');
  }, [socket]);

  const makePeerConnection = useCallback((activeCall, stream, mediaKey, targetPeerId) => {
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      encodedInsertableStreams: true,
    });
    const effectivePeerId = targetPeerId || activeCall.peerId;
    peersRef.current.set(effectivePeerId, peer);
    peerRef.current = peer;

    stream.getTracks().forEach((track) => {
      const sender = peer.addTrack(track, stream);
      try {
        attachFrameEncryption(sender, mediaKey, 'encrypt');
      } catch (err) {
        console.warn('Could not attach frame encryption on sender track:', err);
      }
    });
    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket?.emit('call:ice-candidate', {
          to: effectivePeerId,
          callId: activeCall.callId,
          isGroup: Boolean(activeCall.isGroup),
          candidate: event.candidate,
        });
      }
    };
    peer.ontrack = (event) => {
      try {
        attachFrameEncryption(event.receiver, mediaKey, 'decrypt');
      } catch (err) {
        console.warn('Could not attach frame encryption on receiver track:', err);
      }
      setRemoteStream((prevStream) => {
        const tracks = [];
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((t) => {
            if (!tracks.some((existing) => existing.id === t.id)) tracks.push(t);
          });
        }
        if (event.track && !tracks.some((existing) => existing.id === event.track.id)) {
          tracks.push(event.track);
        }
        if (prevStream) {
          prevStream.getTracks().forEach((t) => {
            if (!tracks.some((existing) => existing.id === t.id)) tracks.push(t);
          });
        }
        return new MediaStream(tracks);
      });
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') {
        if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
        setCall((current) => current?.callId === activeCall.callId ? { ...current, status: 'connected' } : current);
      } else if (peer.connectionState === 'failed') {
        if (!activeCall.isGroup) {
          setCallError('The call could not connect. Check your network and try again.');
          clearCall(true);
        }
      }
    };
    return peer;
  }, [clearCall, socket]);

  const startCall = useCallback(async (target, callType = 'audio') => {
    if (!target?._id || callRef.current) return;
    setCallError('');

    // --- CASE 1: GROUP CALL ---
    if (target.isGroup) {
      const allMembers = target.participants || [];
      const otherMembers = allMembers.filter((p) => String(p._id || p) !== String(user?._id));
      if (!otherMembers.length) {
        setCallError('This group has no other members to call.');
        return;
      }

      const onlineRecipients = otherMembers.filter((p) => onlineUsers.includes(String(p._id || p)));
      const hasOnlineMember = onlineRecipients.length > 0;

      try {
        if (!supportsCallEncryption()) {
          throw new Error('This browser does not support end-to-end encrypted calls. Use a current Chrome, Edge, or Firefox release.');
        }

        const stream = await getCallMediaStream(callType);

        const nextCall = {
          callId: createCallId(),
          peerId: target._id,
          isGroup: true,
          groupId: target._id,
          displayName: target.groupName || target.fullName || 'Group Call',
          callType,
          direction: 'outgoing',
          status: hasOnlineMember ? 'ringing' : 'calling',
          participants: otherMembers,
          onlineRecipients,
        };

        callRef.current = nextCall;
        localStreamRef.current = stream;
        setLocalStream(stream);
        setCall(nextCall);

        const { mediaKey, wrappedKeysByUserId } = await createGroupCallKeys(otherMembers);

        for (const member of otherMembers) {
          const memberId = String(member._id || member);
          const wrappedKey = wrappedKeysByUserId[memberId];
          if (!wrappedKey) continue;
          const peer = makePeerConnection(nextCall, stream, mediaKey, memberId);

          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);

          socket?.emit('call:offer', {
            to: memberId,
            callId: nextCall.callId,
            callType,
            isGroup: true,
            groupId: target._id,
            displayName: target.groupName || target.fullName || 'Group Call',
            callerName: user.fullName || 'Conversa User',
            offer,
            wrappedMediaKey: wrappedKey,
          });
        }

        ringTimeoutRef.current = setTimeout(() => {
          if (callRef.current?.callId !== nextCall.callId) return;
          if (callRef.current.status !== 'connected') {
            clearCall(true);
            setCallError('No one answered the group call.');
          }
        }, 35_000);
      } catch (error) {
        clearCall(false);
        setCallError(error.name === 'NotAllowedError'
          ? 'Allow microphone and camera access to start a call.'
          : error.message || 'Could not start the group call.');
      }
      return;
    }

    // --- CASE 2: DIRECT CALL ---
    const isTargetOnline = onlineUsers.includes(String(target._id));
    try {
      if (!supportsCallEncryption()) {
        throw new Error('This browser does not support end-to-end encrypted calls. Use a current Chrome, Edge, or Firefox release.');
      }
      const { mediaKey, wrappedMediaKey } = await createCallKey(target.encryptionPublicKey);
      const stream = await getCallMediaStream(callType);
      const nextCall = {
        callId: createCallId(),
        peerId: target._id,
        isGroup: false,
        displayName: target.fullName,
        callType,
        direction: 'outgoing',
        status: isTargetOnline ? 'ringing' : 'calling',
      };
      callRef.current = nextCall;
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCall(nextCall);
      const peer = makePeerConnection(nextCall, stream, mediaKey, target._id);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      socket?.emit('call:offer', {
        to: target._id,
        callId: nextCall.callId,
        callType,
        callerName: user?.fullName || 'Conversa user',
        offer,
        wrappedMediaKey,
      });
      ringTimeoutRef.current = setTimeout(async () => {
        if (callRef.current?.callId !== nextCall.callId) return;
        clearCall(true);
        try {
          await recordMissedCall(target._id, callType);
          setCallError(`No answer from ${target.fullName}. The missed call was added to this conversation.`);
        } catch (error) {
          setCallError(error.message || 'Could not record the missed call.');
        }
      }, 30_000);
    } catch (error) {
      clearCall(false);
      setCallError(error.name === 'NotAllowedError'
        ? 'Allow microphone and camera access to start a call.'
        : error.message || 'Could not start the call.');
    }
  }, [clearCall, createCallKey, createGroupCallKeys, makePeerConnection, onlineUsers, recordMissedCall, socket, user]);

  const acceptCall = useCallback(async () => {
    const incomingCall = callRef.current;
    if (!incomingCall || incomingCall.direction !== 'incoming') return;
    stopCallAlerts();
    setCallError('');
    try {
      if (!supportsCallEncryption()) {
        throw new Error('This browser does not support end-to-end encrypted calls. Use a current Chrome, Edge, or Firefox release.');
      }
      const mediaKey = await unwrapCallKey(incomingCall.wrappedMediaKey);
      const stream = await getCallMediaStream(incomingCall.callType);
      localStreamRef.current = stream;
      setLocalStream(stream);
      const peer = makePeerConnection(incomingCall, stream, mediaKey);
      await peer.setRemoteDescription(new RTCSessionDescription(incomingCall.offer));
      for (const candidate of pendingCandidatesRef.current) await peer.addIceCandidate(candidate);
      pendingCandidatesRef.current = [];
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      const connectedCall = { ...incomingCall, direction: 'active', status: 'connecting' };
      callRef.current = connectedCall;
      setCall(connectedCall);
      socket?.emit('call:answer', { to: incomingCall.peerId, callId: incomingCall.callId, answer });
    } catch (error) {
      socket?.emit('call:decline', { to: incomingCall.peerId, callId: incomingCall.callId });
      clearCall(false);
      setCallError(error.name === 'NotAllowedError'
        ? 'Allow microphone and camera access to answer.'
        : error.message || 'Could not answer the call.');
    }
  }, [clearCall, makePeerConnection, socket, unwrapCallKey]);

  const declineCall = useCallback(() => clearCall(true, 'call:decline'), [clearCall]);
  const endCall = useCallback(() => clearCall(true), [clearCall]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !nextMuted; });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    const nextEnabled = !cameraEnabled;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = nextEnabled; });
    setCameraEnabled(nextEnabled);
  }, [cameraEnabled]);

  // Replace only the video track, keeping the call and microphone uninterrupted.
  // This works with both front/back mobile cameras and multiple desktop webcams.
  const switchCamera = useCallback(async () => {
    const activeCall = callRef.current;
    const currentStream = localStreamRef.current;
    if (!activeCall || activeCall.callType !== 'video' || !currentStream) return;

    const nextFacingMode = cameraFacingMode === 'user' ? 'environment' : 'user';
    let cameraStream;
    try {
      cameraStream = await acquireCameraStream({ facingMode: nextFacingMode, audio: false });
      const nextVideoTrack = cameraStream.getVideoTracks()[0];
      if (!nextVideoTrack) throw new Error('No camera is available.');
      nextVideoTrack.enabled = cameraEnabled;

      // Keep a screen share live; its track remains the one sent until sharing stops.
      if (!screenStreamRef.current) {
        await Promise.all([...peersRef.current.values()].map(async (peer) => {
          const sender = peer.getSenders().find((entry) => entry.track?.kind === 'video');
          if (sender) await sender.replaceTrack(nextVideoTrack);
        }));
      }

      currentStream.getVideoTracks().forEach((track) => track.stop());
      const nextLocalStream = new MediaStream([...currentStream.getAudioTracks(), nextVideoTrack]);
      localStreamRef.current = nextLocalStream;
      setLocalStream(nextLocalStream);
      setCameraFacingMode(nextFacingMode);
    } catch (error) {
      cameraStream?.getTracks().forEach((track) => track.stop());
      setCallError(error?.name === 'NotAllowedError'
        ? 'Allow camera access to switch cameras.'
        : error?.message || 'Could not switch cameras.');
    }
  }, [cameraEnabled, cameraFacingMode]);

  // ---- Screen sharing (swaps the outgoing video track on every peer; works on desktop browsers AND native Android) ----
  const hasBrowserDisplayMedia = typeof navigator !== 'undefined'
    && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const hasNativeAndroidScreenShare = supportsAndroidNativeScreenShare();
  const supportsScreenShare = hasBrowserDisplayMedia || hasNativeAndroidScreenShare;

  const showScreenShareNotice = useCallback((message) => {
    setScreenShareNotice(message);
    if (screenNoticeTimeoutRef.current) clearTimeout(screenNoticeTimeoutRef.current);
    screenNoticeTimeoutRef.current = setTimeout(() => setScreenShareNotice(''), 5000);
  }, []);

  const emitScreenShareState = useCallback((sharing) => {
    const activeCall = callRef.current;
    if (!activeCall || !socket) return;
    const targets = activeCall.isGroup && activeCall.direction === 'outgoing' && activeCall.onlineRecipients
      ? activeCall.onlineRecipients.map((member) => String(member._id || member))
      : [activeCall.peerId];
    targets.forEach((to) => {
      socket.emit('call:screen-share', {
        to,
        callId: activeCall.callId,
        isGroup: Boolean(activeCall.isGroup),
        sharing,
      });
    });
  }, [socket]);

  const stopScreenShare = useCallback((notify = true) => {
    const sharedStream = screenStreamRef.current;
    if (!sharedStream) return;
    screenStreamRef.current = null;
    sharedStream.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    stopAndroidNativeScreenShare();
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    peersRef.current.forEach((peer) => {
      const sender = peer.getSenders().find((entry) => entry.track?.kind === 'video' || (!entry.track && cameraTrack));
      if (sender && cameraTrack) {
        sender.replaceTrack(cameraTrack).catch(() => {});
      }
    });
    setScreenStream(null);
    if (notify !== false) emitScreenShareState(false);
  }, [emitScreenShareState]);

  const startScreenShare = useCallback(async () => {
    const activeCall = callRef.current;
    if (!activeCall || activeCall.callType !== 'video' || activeCall.direction === 'incoming' || screenStreamRef.current) return;
    if (!supportsScreenShare) {
      showScreenShareNotice('Screen sharing requires Chrome, Edge, or Firefox on desktop, or the Conversa Android app.');
      return;
    }
    try {
      const displayStream = hasBrowserDisplayMedia
        ? await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 15, max: 30 } },
            audio: false,
          })
        : await startAndroidNativeScreenShare();
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack || callRef.current?.callId !== activeCall.callId) {
        displayStream.getTracks().forEach((track) => track.stop());
        return;
      }
      try { screenTrack.contentHint = 'detail'; } catch { /* optional hint */ }

      let replacedCount = 0;
      for (const peer of peersRef.current.values()) {
        const sender = peer.getSenders().find((entry) => entry.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
          replacedCount += 1;
        }
      }
      if (!replacedCount) {
        displayStream.getTracks().forEach((track) => track.stop());
        showScreenShareNotice('Could not start sharing yet. Please wait until the call connects.');
        return;
      }

      screenStreamRef.current = displayStream;
      setScreenStream(displayStream);
      // Browser's built-in "Stop sharing" button
      screenTrack.onended = () => stopScreenShare(true);
      emitScreenShareState(true);
    } catch (error) {
      if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') return; // user cancelled the picker
      showScreenShareNotice(error?.message || 'Could not start screen sharing.');
    }
  }, [emitScreenShareState, hasBrowserDisplayMedia, showScreenShareNotice, stopScreenShare, supportsScreenShare]);

  useEffect(() => {
    if (!socket) return undefined;

    const handleOffer = ({ from, callId, callType, offer, wrappedMediaKey, isGroup, groupId, displayName, callerName }) => {
      if (typeof wrappedMediaKey !== 'string' || wrappedMediaKey.length > 1024) {
        socket.emit('call:decline', { to: from, callId, isGroup: Boolean(isGroup) });
        setCallError('This call is missing its end-to-end encryption key.');
        return;
      }
      if (callRef.current) {
        socket.emit('call:busy', { to: from, callId, isGroup: Boolean(isGroup) });
        return;
      }
      const earlyCandidates = earlyCandidatesRef.current.get(callId);
      const target = users.find((entry) => entry._id === from);
      const incomingCall = {
        callId,
        peerId: from,
        isGroup: Boolean(isGroup),
        groupId,
        displayName: isGroup
          ? `${displayName || 'Group'} (${callerName || target?.fullName || 'Call'})`
          : target?.fullName || 'Conversa user',
        callType,
        direction: 'incoming',
        status: 'incoming',
        offer,
        wrappedMediaKey,
      };
      pendingCandidatesRef.current = earlyCandidates?.from === from ? earlyCandidates.candidates : [];
      earlyCandidatesRef.current.delete(callId);
      callRef.current = incomingCall;
      setCall(incomingCall);
    };
    const handleAnswer = async ({ from, callId, answer }) => {
      if (callRef.current?.callId !== callId) return;
      const targetPeer = peersRef.current.get(from) || peerRef.current;
      if (!targetPeer) return;
      try {
        if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
        await targetPeer.setRemoteDescription(new RTCSessionDescription(answer));
        for (const candidate of pendingCandidatesRef.current) await targetPeer.addIceCandidate(candidate);
        pendingCandidatesRef.current = [];
        setCall((current) => current?.callId === callId ? { ...current, status: 'connected' } : current);
      } catch (error) {
        console.error('Could not establish the call:', error);
      }
    };
    const handleCandidate = async ({ from, callId, candidate }) => {
      if (!candidate) return;
      if (!callRef.current) {
        const queued = earlyCandidatesRef.current.get(callId);
        if (queued && queued.from !== from) return;
        if (!queued && earlyCandidatesRef.current.size >= 8) {
          earlyCandidatesRef.current.delete(earlyCandidatesRef.current.keys().next().value);
        }
        if (!queued || queued.candidates.length < 32) {
          earlyCandidatesRef.current.set(callId, {
            from,
            candidates: [...(queued?.candidates || []), new RTCIceCandidate(candidate)],
          });
        }
        return;
      }
      if (callRef.current.callId !== callId) return;
      const targetPeer = peersRef.current.get(from) || peerRef.current;
      if (targetPeer?.remoteDescription) {
        try {
          await targetPeer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
          console.error('Could not add call network candidate:', error);
        }
      } else {
        pendingCandidatesRef.current.push(new RTCIceCandidate(candidate));
      }
    };
    const handleDecline = ({ from, callId }) => {
      if (callRef.current?.callId !== callId) return;
      if (callRef.current.isGroup) {
        peersRef.current.get(from)?.close();
        peersRef.current.delete(from);
        return;
      }
      if (callRef.current.peerId !== from) return;
      clearCall(false);
      setCallError('The call was declined.');
    };
    const handleEnd = ({ from, callId }) => {
      if (callRef.current?.callId !== callId) return;
      if (callRef.current.isGroup && callRef.current.direction === 'outgoing') {
        peersRef.current.get(from)?.close();
        peersRef.current.delete(from);
        if (peersRef.current.size === 0 && callRef.current.status === 'connected') {
          clearCall(false);
        }
        return;
      }
      clearCall(false);
    };
    const handleCalling = ({ callId }) => {
      if (callRef.current?.callId !== callId) return;
      if (callRef.current.direction === 'outgoing' && callRef.current.status !== 'connected') {
        callRef.current = { ...callRef.current, status: 'calling' };
        setCall((current) =>
          current?.callId === callId && current.status !== 'connected'
            ? { ...current, status: 'calling' }
            : current
        );
      }
    };
    const handleRinging = ({ callId }) => {
      if (callRef.current?.callId !== callId) return;
      if (callRef.current.direction === 'outgoing' && callRef.current.status !== 'connected') {
        callRef.current = { ...callRef.current, status: 'ringing' };
        setCall((current) =>
          current?.callId === callId && current.status !== 'connected'
            ? { ...current, status: 'ringing' }
            : current
        );
      }
    };
    const handleUnavailable = ({ callId }) => {
      if (callRef.current?.callId !== callId || callRef.current?.isGroup) return;
      // Keep the caller in "Calling..." state until the callee comes online or ring timeout ends
      handleCalling({ callId });
    };
    const handleBusy = ({ from, callId }) => {
      if (callRef.current?.callId !== callId || callRef.current.peerId !== from) return;
      if (callRef.current?.isGroup) {
        peersRef.current.get(from)?.close();
        peersRef.current.delete(from);
        return;
      }
      clearCall(false);
      setCallError('That user is already on another call.');
    };

    const handleScreenShare = ({ from, callId, sharing }) => {
      if (callRef.current?.callId !== callId) return;
      if (sharing) {
        const sharer = users.find((entry) => String(entry._id) === String(from));
        setRemoteScreenSharer({
          id: String(from),
          name: sharer?.fullName || callRef.current?.displayName || 'Participant',
        });
      } else {
        setRemoteScreenSharer((prev) => (prev?.id === String(from) ? null : prev));
      }
    };

    socket.on('call:offer', handleOffer);
    socket.on('call:calling', handleCalling);
    socket.on('call:ringing', handleRinging);
    socket.on('call:screen-share', handleScreenShare);
    socket.on('call:answer', handleAnswer);
    socket.on('call:ice-candidate', handleCandidate);
    socket.on('call:decline', handleDecline);
    socket.on('call:end', handleEnd);
    socket.on('call:unavailable', handleUnavailable);
    socket.on('call:busy', handleBusy);

    // Check if an incoming call was buffered while waking up from Android background notification
    const syncPendingBackgroundCall = async () => {
      if (callRef.current) return;
      try {
        const res = await api.getPendingBackgroundCall();
        const pending = res?.pendingCall;
        if (!pending?.offerPayload || callRef.current) return;
        handleOffer(pending.offerPayload);
        (pending.candidates || []).forEach((candidate) => {
          handleCandidate({
            from: pending.offerPayload.from,
            callId: pending.offerPayload.callId,
            candidate,
          });
        });
      } catch {
        // Ignore when offline or backend endpoint not yet deployed
      }
    };
    syncPendingBackgroundCall();
    socket.on('connect', syncPendingBackgroundCall);

    return () => {
      socket.off('connect', syncPendingBackgroundCall);
      socket.off('call:offer', handleOffer);
      socket.off('call:calling', handleCalling);
      socket.off('call:ringing', handleRinging);
      socket.off('call:screen-share', handleScreenShare);
      socket.off('call:answer', handleAnswer);
      socket.off('call:ice-candidate', handleCandidate);
      socket.off('call:decline', handleDecline);
      socket.off('call:end', handleEnd);
      socket.off('call:unavailable', handleUnavailable);
      socket.off('call:busy', handleBusy);
    };
  }, [socket, users, clearCall, recordMissedCall]);

  // Unlock Web Audio and request notification permission while user is signed in & online
  useEffect(() => {
    if (!user?._id) return;
    unlockCallAudio();
    requestCallNotificationPermission();
  }, [user?._id]);

  // Drive ringtone, outgoing ringback, and incoming call pop-up from live call state
  useEffect(() => {
    if (!call) {
      stopCallAlerts();
      return undefined;
    }

    if (call.direction === 'incoming' && call.status === 'incoming') {
      // If user tapped "Answer" directly on the Android background call notification, auto-answer immediately
      try {
        const autoAnswerId = window.ConversaNative?.getPendingAutoAnswerCallId?.();
        if (autoAnswerId && autoAnswerId === call.callId) {
          acceptCall();
          return undefined;
        }
      } catch {
        // Ignore bridge errors
      }
      startIncomingCallAlert({
        callerName: call.displayName,
        callType: call.callType,
        isGroup: Boolean(call.isGroup),
      });
    } else if (call.direction === 'outgoing' && call.status === 'ringing') {
      startOutgoingRingback();
    } else {
      stopCallAlerts();
    }

    return () => {
      stopCallAlerts();
    };
  }, [call?.callId, call?.direction, call?.status, call?.displayName, call?.callType, call?.isGroup]);

  useEffect(() => () => clearCall(false), [clearCall, user?._id]);

  return (
    <CallContext.Provider value={{
      call,
      localStream,
      remoteStream,
      callError,
      clearCallError: () => setCallError(''),
      isMuted,
      cameraEnabled,
      cameraFacingMode,
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleMute,
      toggleCamera,
      switchCamera,
      screenStream,
      isScreenSharing: Boolean(screenStream),
      remoteScreenSharer,
      screenShareNotice,
      supportsScreenShare,
      startScreenShare,
      stopScreenShare,
    }}>
      {children}
    </CallContext.Provider>
  );
};

export const useCall = () => {
  const context = useContext(CallContext);
  if (!context) throw new Error('useCall must be used within a CallProvider');
  return context;
};
