/**
 * Bridges native Android MediaProjection screen capture (via window.ConversaNative)
 * into a standard WebRTC MediaStream using an offscreen <canvas>.captureStream().
 */

let activeCleanup = null;

export const supportsAndroidNativeScreenShare = () => {
  if (typeof window === 'undefined') return false;
  try {
    return (
      typeof window.ConversaNative?.supportsNativeScreenShare === 'function' &&
      Boolean(window.ConversaNative.supportsNativeScreenShare()) &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function'
    );
  } catch {
    return false;
  }
};

export const stopAndroidNativeScreenShare = () => {
  if (typeof activeCleanup === 'function') {
    const fn = activeCleanup;
    activeCleanup = null;
    fn();
  } else {
    try {
      window.ConversaNative?.stopNativeScreenShare?.();
    } catch {
      // Ignore bridge errors
    }
  }
};

export const startAndroidNativeScreenShare = () =>
  new Promise((resolve, reject) => {
    if (!supportsAndroidNativeScreenShare()) {
      reject(new Error('Native Android screen sharing is unavailable on this device.'));
      return;
    }

    stopAndroidNativeScreenShare();

    let settled = false;
    let cleanedUp = false;
    let canvas = null;
    let ctx = null;
    let stream = null;
    let videoTrack = null;
    let drawing = false;

    const cleanup = ({ stopNative = true, fireOnEnded = false } = {}) => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (activeCleanup === wrappedStop) activeCleanup = null;

      delete window.__conversaOnAndroidScreenStarted;
      delete window.__conversaOnAndroidScreenFrame;
      delete window.__conversaOnAndroidScreenStopped;
      delete window.__conversaOnAndroidScreenCancelled;
      delete window.__conversaOnAndroidScreenError;

      if (stopNative) {
        try {
          window.ConversaNative?.stopNativeScreenShare?.();
        } catch {
          // Ignore
        }
      }

      if (videoTrack) {
        const onEndedCallback = fireOnEnded ? videoTrack.onended : null;
        try {
          videoTrack.onended = null;
          videoTrack.__origStop?.();
        } catch {
          // Ignore
        }
        if (typeof onEndedCallback === 'function') {
          try {
            onEndedCallback();
          } catch {
            // Ignore
          }
        }
      }

      canvas = null;
      ctx = null;
      stream = null;
      videoTrack = null;
    };

    const wrappedStop = () => cleanup({ stopNative: true, fireOnEnded: false });
    activeCleanup = wrappedStop;

    window.__conversaOnAndroidScreenStarted = (width, height) => {
      if (settled) return;
      settled = true;

      canvas = document.createElement('canvas');
      canvas.width = Math.max(240, Number(width) || 360);
      canvas.height = Math.max(240, Number(height) || 640);
      ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#090d14';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      stream = canvas.captureStream(12);
      videoTrack = stream.getVideoTracks()[0] || null;
      if (!videoTrack) {
        cleanup({ stopNative: true });
        reject(new Error('Could not initialize video stream for Android screen sharing.'));
        return;
      }

      // Wrap track.stop() so CallContext stopping the track also stops Android MediaProjection
      const origStop = videoTrack.stop.bind(videoTrack);
      videoTrack.__origStop = origStop;
      videoTrack.stop = () => {
        cleanup({ stopNative: true, fireOnEnded: false });
      };

      resolve(stream);
    };

    window.__conversaOnAndroidScreenFrame = (base64Jpeg, width, height) => {
      if (cleanedUp || !canvas || !ctx || drawing || !base64Jpeg) return;
      drawing = true;

      const w = Number(width) || canvas.width;
      const h = Number(height) || canvas.height;
      if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
        canvas.width = w;
        canvas.height = h;
      }

      const img = new Image();
      img.onload = () => {
        if (!cleanedUp && ctx && canvas) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
        drawing = false;
      };
      img.onerror = () => {
        drawing = false;
      };
      img.src = `data:image/jpeg;base64,${base64Jpeg}`;
    };

    window.__conversaOnAndroidScreenStopped = () => {
      if (!settled) {
        settled = true;
        cleanup({ stopNative: false });
        const err = new Error('Screen sharing stopped.');
        err.name = 'AbortError';
        reject(err);
        return;
      }
      cleanup({ stopNative: false, fireOnEnded: true });
    };

    window.__conversaOnAndroidScreenCancelled = () => {
      if (!settled) {
        settled = true;
        cleanup({ stopNative: false });
        const err = new Error('Screen sharing permission cancelled.');
        err.name = 'NotAllowedError';
        reject(err);
      }
    };

    window.__conversaOnAndroidScreenError = (message) => {
      if (!settled) {
        settled = true;
        cleanup({ stopNative: false });
        reject(new Error(message || 'Could not start Android screen sharing.'));
      } else {
        cleanup({ stopNative: false, fireOnEnded: true });
      }
    };

    try {
      window.ConversaNative.startNativeScreenShare();
    } catch (err) {
      if (!settled) {
        settled = true;
        cleanup({ stopNative: false });
        reject(err);
      }
    }
  });
