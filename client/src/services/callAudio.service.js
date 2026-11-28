// Web Audio ringtone / ringback + Web Notification / Android native pop-up service for incoming calls

let sharedAudioContext = null;
let ringIntervalId = null;
let activeNodes = [];
let activeNotification = null;
let titleBlinkIntervalId = null;
let savedDocumentTitle = null;
let audioUnlockInstalled = false;

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  if (sharedAudioContext.state === 'suspended') {
    sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
};

export function unlockCallAudio() {
  if (typeof window === 'undefined' || audioUnlockInstalled) return;
  audioUnlockInstalled = true;

  const unlock = () => {
    try {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio unlock errors
    }
    if (sharedAudioContext && sharedAudioContext.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    }
  };

  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('touchstart', unlock, true);
}

export function requestCallNotificationPermission() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') {
    try {
      const result = Notification.requestPermission();
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {
      // Ignore permission request errors
    }
  }
}

const stopOscillators = () => {
  activeNodes.forEach(({ osc, gain }) => {
    try {
      if (gain && sharedAudioContext) {
        gain.gain.cancelScheduledValues(sharedAudioContext.currentTime);
        gain.gain.setTargetAtTime(0.0001, sharedAudioContext.currentTime, 0.02);
      }
      osc?.stop?.(sharedAudioContext ? sharedAudioContext.currentTime + 0.05 : 0);
      osc?.disconnect?.();
    } catch {
      // Already stopped
    }
  });
  activeNodes = [];
};

const playToneBurst = (frequencies, durationSec, volume = 0.14, delaySec = 0) => {
  const ctx = getAudioContext();
  if (!ctx) return;

  const startAt = ctx.currentTime + delaySec;
  const endAt = startAt + durationSec;

  frequencies.forEach((freq) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startAt);

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(volume / frequencies.length, startAt + 0.03);
    gain.gain.setValueAtTime(volume / frequencies.length, Math.max(startAt + 0.04, endAt - 0.05));
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startAt);
    osc.stop(endAt + 0.02);

    const entry = { osc, gain };
    activeNodes.push(entry);
    osc.onended = () => {
      activeNodes = activeNodes.filter((n) => n !== entry);
    };
  });
};

const stopTitleBlink = () => {
  if (titleBlinkIntervalId) {
    clearInterval(titleBlinkIntervalId);
    titleBlinkIntervalId = null;
  }
  if (typeof document !== 'undefined' && savedDocumentTitle !== null) {
    document.title = savedDocumentTitle;
    savedDocumentTitle = null;
  }
};

const startTitleBlink = (callerName, callType) => {
  if (typeof document === 'undefined') return;
  stopTitleBlink();
  savedDocumentTitle = document.title || 'Conversa';
  const alertTitle = `📞 Incoming ${callType} call — ${callerName}`;
  let toggle = true;
  document.title = alertTitle;
  titleBlinkIntervalId = setInterval(() => {
    toggle = !toggle;
    document.title = toggle ? alertTitle : savedDocumentTitle;
  }, 1100);
};

const closeWebNotification = () => {
  if (activeNotification) {
    try {
      activeNotification.close();
    } catch {
      // Ignore close error
    }
    activeNotification = null;
  }
};

export function stopCallAlerts() {
  if (ringIntervalId) {
    clearInterval(ringIntervalId);
    ringIntervalId = null;
  }
  stopOscillators();
  stopTitleBlink();
  closeWebNotification();

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore vibrate stop error
    }
  }

  if (typeof window !== 'undefined' && window.ConversaNative?.dismissIncomingCall) {
    try {
      window.ConversaNative.dismissIncomingCall();
    } catch {
      // Ignore native bridge error
    }
  }
}

export function startIncomingCallAlert({ callerName = 'Conversa user', callType = 'audio', isGroup = false } = {}) {
  stopCallAlerts();

  const labelType = isGroup ? `group ${callType}` : callType;
  startTitleBlink(callerName, labelType);

  // Native Android bridge: plays system default ringtone, vibrates, and shows heads-up / full-screen pop-up to open the app
  let nativeHandledSound = false;
  if (typeof window !== 'undefined' && window.ConversaNative?.notifyIncomingCall) {
    try {
      window.ConversaNative.notifyIncomingCall(String(callerName), String(labelType));
      nativeHandledSound = true;
    } catch {
      nativeHandledSound = false;
    }
  }

  // Web / Desktop browser (or Android fallback): play synthesized melodic ringtone + vibrate + browser Notification pop-up
  if (!nativeHandledSound) {
    const playIncomingRingCycle = () => {
      // Pleasant melodic double chime (C5 + E5 + G5 soft overtone)
      playToneBurst([523.25, 659.25, 783.99], 0.36, 0.22, 0);
      playToneBurst([587.33, 739.99, 880.0], 0.42, 0.22, 0.44);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([350, 140, 380]);
        } catch {
          // Ignore vibration error
        }
      }
    };

    playIncomingRingCycle();
    ringIntervalId = setInterval(playIncomingRingCycle, 2200);

    // Pop up OS/Browser Notification so the user can click to focus/open the app even if another tab or app is active
    if (typeof window !== 'undefined' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const notification = new Notification(`Incoming ${labelType} call`, {
          body: `${callerName} is calling you on Conversa. Click to open.`,
          tag: 'conversa-incoming-call',
          requireInteraction: true,
          renotify: true,
        });
        notification.onclick = () => {
          try {
            window.focus();
          } catch {
            // Ignore focus error
          }
          notification.close();
        };
        activeNotification = notification;
      } catch {
        // Ignore Notification API errors (e.g. restricted mobile webviews)
      }
    }
  }
}

export function startOutgoingRingback() {
  stopCallAlerts();

  const playRingbackCycle = () => {
    // Soft dual-tone telephone ringback (440Hz + 480Hz)
    playToneBurst([440, 480], 1.0, 0.08, 0);
  };

  playRingbackCycle();
  ringIntervalId = setInterval(playRingbackCycle, 3400);
}
