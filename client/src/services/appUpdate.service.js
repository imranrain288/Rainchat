import { showBrowserMessageNotification } from './messageNotification.service.js';

const getApiOrigin = () => (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

const SEEN_WEB_VERSION_KEY = 'conversa_seen_web_version';
const SEEN_SERVER_VERSION_KEY = 'conversa_seen_server_version';

export const getCurrentBuildVersion = () => {
  try {
    // Injected at build time via vite.config.js define
    // eslint-disable-next-line no-undef
    return typeof __CONVERSA_APP_VERSION__ === 'string' ? __CONVERSA_APP_VERSION__ : 'dev';
  } catch {
    return 'dev';
  }
};

export const shouldNotifyForVersion = (incomingVersion, lastSeenVersion, currentRunningVersion = null) => {
  const cleanIncoming = String(incomingVersion || '').trim();
  if (!cleanIncoming) return false;
  if (currentRunningVersion && cleanIncoming === String(currentRunningVersion).trim()) {
    return false;
  }
  if (!lastSeenVersion) return false;
  return cleanIncoming !== String(lastSeenVersion).trim();
};

export const checkForAppUpdate = async () => {
  if (typeof window === 'undefined' || navigator.onLine === false) return null;

  const runningVersion = getCurrentBuildVersion();

  // 1. Check live web build manifest (/version.json) on HTTP/HTTPS web deployments
  if (/^https?:$/i.test(window.location.protocol) && window.location.hostname !== 'localhost') {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const remoteVersion = String(data?.version || '').trim();
        if (remoteVersion && runningVersion !== 'dev' && remoteVersion !== runningVersion) {
          return {
            version: remoteVersion,
            message: data?.message || 'Conversa has been updated! Tap Refresh to get the latest version.',
            source: 'web',
          };
        }
        if (remoteVersion) {
          localStorage.setItem(SEEN_WEB_VERSION_KEY, remoteVersion);
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }

  // 2. Check backend release version (/api/app-version) for cross-platform & Android updates
  try {
    const endpoint = `${getApiOrigin()}/api/app-version?t=${Date.now()}`;
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      const remoteVersion = String(data?.version || '').trim();
      if (remoteVersion) {
        const lastSeen = localStorage.getItem(SEEN_SERVER_VERSION_KEY) || '';
        if (!lastSeen) {
          localStorage.setItem(SEEN_SERVER_VERSION_KEY, remoteVersion);
        } else if (shouldNotifyForVersion(remoteVersion, lastSeen)) {
          return {
            version: remoteVersion,
            message: data?.message || 'Conversa has been updated with new features and improvements.',
            source: 'server',
          };
        }
      }
    }
  } catch {
    // Ignore when offline
  }

  return null;
};

export const acknowledgeAppUpdate = (updateInfo) => {
  if (!updateInfo?.version) return;
  try {
    if (updateInfo.source === 'server') {
      localStorage.setItem(SEEN_SERVER_VERSION_KEY, String(updateInfo.version));
    } else {
      localStorage.setItem(SEEN_WEB_VERSION_KEY, String(updateInfo.version));
    }
  } catch {
    // Ignore storage errors
  }
};

export const applyAppUpdate = async (updateInfo) => {
  acknowledgeAppUpdate(updateInfo);
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        await reg.update().catch(() => {});
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Fallback to clean reload
  }
  window.location.reload();
};

export const notifyBrowserOfAppUpdate = (updateInfo, onApply) => {
  showBrowserMessageNotification({
    title: 'Conversa Updated',
    body: updateInfo?.message || 'A new version of Conversa is ready. Tap to refresh.',
    tag: `conversa-app-update-${updateInfo?.version || 'latest'}`,
    onClick: onApply,
  });
};
