const URL_PATTERN = /(https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+\.[^\s<>"'`]+)/gi;
const TRAILING_PUNCTUATION = /[.,!?;:'"`]+$/;

function trimTrailingUnmatchedClosers(rawUrl) {
  let url = rawUrl.replace(TRAILING_PUNCTUATION, '');
  let trailing = rawUrl.slice(url.length);

  const pairs = [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
  ];

  let changed = true;
  while (changed && url.length > 0) {
    changed = false;
    const lastChar = url[url.length - 1];
    for (const [open, close] of pairs) {
      if (lastChar === close) {
        const openCount = (url.match(new RegExp(`\\${open}`, 'g')) || []).length;
        const closeCount = (url.match(new RegExp(`\\${close}`, 'g')) || []).length;
        if (closeCount > openCount) {
          trailing = lastChar + trailing;
          url = url.slice(0, -1);
          changed = true;
        }
      }
    }
    const punctMatch = url.match(TRAILING_PUNCTUATION);
    if (punctMatch) {
      trailing = punctMatch[0] + trailing;
      url = url.slice(0, -punctMatch[0].length);
      changed = true;
    }
  }

  return { url, trailing };
}

export function normalizeSafeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  const candidate = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      // Allow localhost for local dev links
      if (parsed.hostname !== 'localhost') return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function parseMessageSegments(text) {
  if (typeof text !== 'string' || !text) {
    return [{ type: 'text', value: text || '' }];
  }

  const segments = [];
  let lastIndex = 0;
  URL_PATTERN.lastIndex = 0;

  let match;
  while ((match = URL_PATTERN.exec(text)) !== null) {
    const rawMatch = match[0];
    const startIndex = match.index;

    if (startIndex > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, startIndex) });
    }

    const { url, trailing } = trimTrailingUnmatchedClosers(rawMatch);
    const safeHref = normalizeSafeUrl(url);

    if (safeHref) {
      segments.push({ type: 'link', text: url, href: safeHref });
      if (trailing) {
        segments.push({ type: 'text', value: trailing });
      }
    } else {
      segments.push({ type: 'text', value: rawMatch });
    }

    lastIndex = startIndex + rawMatch.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', value: text }];
}

export function openExternalUrl(href) {
  const safeHref = normalizeSafeUrl(href);
  if (!safeHref) return false;

  if (typeof window !== 'undefined' && window.ConversaNative?.openExternalUrl) {
    try {
      window.ConversaNative.openExternalUrl(safeHref);
      return true;
    } catch {
      // Fall back to standard browser open
    }
  }

  if (typeof window !== 'undefined') {
    window.open(safeHref, '_blank', 'noopener,noreferrer');
    return true;
  }

  return false;
}
