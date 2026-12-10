export const APP_PACKAGE_EXTENSIONS = [
  'apk',
  'xapk',
  'apks',
  'aab',
  'ipa',
  'exe',
  'msi',
  'dmg',
  'appimage',
  'deb',
  'rpm',
  'zip',
];

export const APP_PACKAGE_MIME_TYPES = [
  'application/vnd.android.package-archive',
  'application/x-msdownload',
  'application/x-msi',
  'application/x-apple-diskimage',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
];

export const MAX_APP_PACKAGE_BYTES = 100 * 1024 * 1024; // 100 MB
export const APP_ATTACHMENT_PREFIX = '__CONVERSA_APP_PKG__:';

export const getFileExtension = (fileName = '') => {
  const clean = String(fileName || '').trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1).toLowerCase();
};

export const isAppPackageFile = (fileOrName, mimeType = '') => {
  const name = typeof fileOrName === 'string' ? fileOrName : fileOrName?.name || '';
  const type = String(mimeType || (typeof fileOrName === 'object' ? fileOrName?.type : '') || '').toLowerCase();
  const ext = getFileExtension(name);
  if (ext && APP_PACKAGE_EXTENSIONS.includes(ext)) return true;
  if (type === 'application/vnd.android.package-archive') return true;
  return false;
};

export const formatFileSize = (bytes) => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export const encodeAppAttachmentContent = ({ url, fileName, fileSize = 0, ext = '' }) => {
  const payload = {
    url: String(url || ''),
    name: String(fileName || 'App.apk'),
    size: Number(fileSize) || 0,
    ext: (ext || getFileExtension(fileName) || 'apk').toLowerCase(),
  };
  return `${APP_ATTACHMENT_PREFIX}${JSON.stringify(payload)}`;
};

export const parseAppAttachmentContent = (content, attachmentName = '') => {
  if (typeof content === 'string' && content.startsWith(APP_ATTACHMENT_PREFIX)) {
    try {
      const parsed = JSON.parse(content.slice(APP_ATTACHMENT_PREFIX.length));
      if (parsed && typeof parsed.url === 'string' && parsed.url) {
        return {
          isAppPackage: true,
          url: parsed.url,
          name: parsed.name || attachmentName || 'App.apk',
          size: Number(parsed.size) || 0,
          ext: String(parsed.ext || getFileExtension(parsed.name || attachmentName) || 'apk').toLowerCase(),
        };
      }
    } catch {
      // Fallback below
    }
  }
  if (attachmentName && isAppPackageFile(attachmentName)) {
    return {
      isAppPackage: true,
      url: typeof content === 'string' ? content : '',
      name: attachmentName,
      size: 0,
      ext: getFileExtension(attachmentName) || 'apk',
    };
  }
  return null;
};

export const resolveAttachmentUrl = (url, apiOrigin = '') => {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const origin = String(apiOrigin || '').replace(/\/+$/, '');
  return origin ? `${origin}${url.startsWith('/') ? url : `/${url}`}` : url;
};

export const shareAppAttachment = async ({ file = null, url = '', fileName = 'App.apk', fileSize = 0 } = {}) => {
  const sizeLabel = formatFileSize(fileSize);
  const title = fileName || 'App Package';
  const text = sizeLabel ? `${title} (${sizeLabel}) shared via Conversa` : `${title} shared via Conversa`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    // Prefer native file sharing when the raw File is available (e.g. during upload preview)
    if (file && typeof navigator.canShare === 'function') {
      try {
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ title, text, files: [file] });
          return { shared: true, method: 'native-file' };
        }
      } catch (err) {
        if (err?.name === 'AbortError') return { shared: false, cancelled: true };
      }
    }

    if (url && /^https?:/i.test(url)) {
      try {
        await navigator.share({ title, text, url });
        return { shared: true, method: 'native-url' };
      } catch (err) {
        if (err?.name === 'AbortError') return { shared: false, cancelled: true };
      }
    }
  }

  if (url && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return { shared: true, method: 'clipboard' };
    } catch {
      // Fallback below
    }
  }

  return { shared: false, method: 'none' };
};
