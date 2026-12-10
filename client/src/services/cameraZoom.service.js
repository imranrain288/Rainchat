/**
 * Camera fit-zoom helpers for Android & desktop browsers.
 * Prevents WebRTC/Android WebView from aggressively center-cropping 4:3 sensors
 * into narrow 16:9 or 9:16 streams and resets hardware zoom to 1x fit zoom.
 */

export const isPortraitViewport = () => {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
};

export const computeFitZoomLevel = (zoomCapability) => {
  if (!zoomCapability || typeof zoomCapability !== 'object') return null;
  const min = Number(zoomCapability.min);
  const max = Number(zoomCapability.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return null;
  // Standard Android camera 1.0x fit zoom (clamped within hardware [min, max])
  if (min <= 1 && max >= 1) return 1;
  return min;
};

export const buildCameraVideoConstraints = ({ facingMode = 'user', portrait = isPortraitViewport() } = {}) => {
  // Natural 4:3 sensor ratio avoids heavy digital zoom/crop on Android phones
  const idealWidth = portrait ? 720 : 960;
  const idealHeight = portrait ? 960 : 720;
  const idealAspect = portrait ? 3 / 4 : 4 / 3;

  return {
    facingMode: { ideal: facingMode },
    width: { ideal: idealWidth },
    height: { ideal: idealHeight },
    aspectRatio: { ideal: idealAspect },
    resizeMode: 'none',
  };
};

export const applyFitCameraZoom = async (stream) => {
  if (!stream || typeof stream.getVideoTracks !== 'function') return stream;
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack || typeof videoTrack.getCapabilities !== 'function') return stream;

  try {
    const capabilities = videoTrack.getCapabilities();
    const targetZoom = computeFitZoomLevel(capabilities?.zoom);
    if (targetZoom !== null && typeof videoTrack.applyConstraints === 'function') {
      await videoTrack.applyConstraints({
        advanced: [{ zoom: targetZoom }],
      });
    }
  } catch {
    // Hardware zoom constraint is optional on devices that don't expose it
  }
  return stream;
};

export const acquireCameraStream = async ({ facingMode = 'user', audio = false } = {}) => {
  if (!navigator?.mediaDevices?.getUserMedia) {
    throw new Error('Camera is not supported on this browser/device.');
  }

  const primaryVideo = buildCameraVideoConstraints({ facingMode });
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: primaryVideo,
      audio,
    });
  } catch (err) {
    if (
      err?.name === 'OverconstrainedError' ||
      err?.name === 'ConstraintNotSatisfiedError' ||
      err?.name === 'TypeError' ||
      err?.name === 'NotReadableError'
    ) {
      // Retry without resizeMode/aspectRatio while keeping facingMode
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio,
        });
      }
    } else {
      throw err;
    }
  }

  await applyFitCameraZoom(stream);
  return stream;
};
