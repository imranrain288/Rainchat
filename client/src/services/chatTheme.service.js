export const CHAT_THEME_STORAGE_KEY = 'conversa_chat_theme';
const CHAT_THEME_PER_CHAT_PREFIX = 'conversa_chat_theme_chat_';

export const CHAT_THEMES = [
  {
    id: 'default',
    label: 'Default',
    light: {
      bg: '#E5D3AF',
      bubbleMe: 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: 'rgba(255, 255, 255, 0.9)',
      bubbleThemText: '#0f172a',
      bubbleThemBorder: 'rgba(0, 0, 0, 0.08)',
    },
    dark: {
      bg: '#0a0d14',
      bubbleMe: 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: 'rgba(18, 24, 38, 0.85)',
      bubbleThemText: '#f8fafc',
      bubbleThemBorder: 'rgba(255, 255, 255, 0.08)',
    },
    swatchBg: '#E5D3AF',
    swatchBubble: '#6366f1',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    light: {
      bg: '#dde6ff',
      bubbleMe: 'linear-gradient(135deg, #1b42be 0%, #2563eb 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#f1f5ff',
      bubbleThemText: '#0f172a',
      bubbleThemBorder: '#c7d7fe',
    },
    dark: {
      bg: '#081326',
      bubbleMe: 'linear-gradient(135deg, #1b42be 0%, #2563eb 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#132444',
      bubbleThemText: '#e2ecff',
      bubbleThemBorder: '#1e3a6e',
    },
    swatchBg: '#dde6ff',
    swatchBubble: '#1b42be',
  },
  {
    id: 'mint',
    label: 'Mint Forest',
    light: {
      bg: '#e2f6ed',
      bubbleMe: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#f4fdf8',
      bubbleThemText: '#064e3b',
      bubbleThemBorder: '#a7f3d0',
    },
    dark: {
      bg: '#071a14',
      bubbleMe: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#0f2e24',
      bubbleThemText: '#d1fae5',
      bubbleThemBorder: '#164e3d',
    },
    swatchBg: '#e2f6ed',
    swatchBubble: '#059669',
  },
  {
    id: 'aqua',
    label: 'Aqua Breeze',
    light: {
      bg: '#c4ebea',
      bubbleMe: 'linear-gradient(135deg, #0e7490 0%, #06b6d4 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ecfeff',
      bubbleThemText: '#164e63',
      bubbleThemBorder: '#a5f3fc',
    },
    dark: {
      bg: '#071a1e',
      bubbleMe: 'linear-gradient(135deg, #0e7490 0%, #0891b2 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#102e35',
      bubbleThemText: '#cffafe',
      bubbleThemBorder: '#155e75',
    },
    swatchBg: '#c4ebea',
    swatchBubble: '#0891b2',
  },
  {
    id: 'lavender',
    label: 'Rose Berry',
    light: {
      bg: '#ffe2fe',
      bubbleMe: 'linear-gradient(135deg, #a21caf 0%, #ec4899 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#fdf4ff',
      bubbleThemText: '#4a044e',
      bubbleThemBorder: '#f5d0fe',
    },
    dark: {
      bg: '#1b0b1d',
      bubbleMe: 'linear-gradient(135deg, #a21caf 0%, #db2777 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#2f1433',
      bubbleThemText: '#fae8ff',
      bubbleThemBorder: '#701a75',
    },
    swatchBg: '#ffe2fe',
    swatchBubble: '#db2777',
  },
  {
    id: 'cream',
    label: 'Warm Amber',
    light: {
      bg: '#feffef',
      bubbleMe: 'linear-gradient(135deg, #b45309 0%, #d97706 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#fffbeb',
      bubbleThemText: '#451a03',
      bubbleThemBorder: '#fde68a',
    },
    dark: {
      bg: '#1c160a',
      bubbleMe: 'linear-gradient(135deg, #b45309 0%, #d97706 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#2e2310',
      bubbleThemText: '#fef3c7',
      bubbleThemBorder: '#78350f',
    },
    swatchBg: '#feffef',
    swatchBubble: '#d97706',
  },
  {
    id: 'sunset',
    label: 'Sunset Coral',
    light: {
      bg: '#ffe8e2',
      bubbleMe: 'linear-gradient(135deg, #dc2626 0%, #f97316 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#fff5f2',
      bubbleThemText: '#450a0a',
      bubbleThemBorder: '#fecaca',
    },
    dark: {
      bg: '#1f0e0d',
      bubbleMe: 'linear-gradient(135deg, #dc2626 0%, #ea580c 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#331715',
      bubbleThemText: '#ffedd5',
      bubbleThemBorder: '#7f1d1d',
    },
    swatchBg: '#ffe8e2',
    swatchBubble: '#ea580c',
  },
  {
    id: 'midnight',
    label: 'Midnight Slate',
    light: {
      bg: '#e2e8f0',
      bubbleMe: 'linear-gradient(135deg, #334155 0%, #475569 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#f8fafc',
      bubbleThemText: '#0f172a',
      bubbleThemBorder: '#cbd5e1',
    },
    dark: {
      bg: '#0f172a',
      bubbleMe: 'linear-gradient(135deg, #334155 0%, #475569 100%)',
      bubbleMeText: '#ffffff',
      bubbleThem: '#1e293b',
      bubbleThemText: '#f1f5f9',
      bubbleThemBorder: '#334155',
    },
    swatchBg: '#e2e8f0',
    swatchBubble: '#334155',
  },
];

export const getChatThemeById = (themeId) =>
  CHAT_THEMES.find((t) => t.id === themeId) || CHAT_THEMES[0];

export const getSavedChatThemeId = (chatId = null) => {
  try {
    if (chatId) {
      const perChat = localStorage.getItem(`${CHAT_THEME_PER_CHAT_PREFIX}${chatId}`);
      if (perChat && CHAT_THEMES.some((t) => t.id === perChat)) return perChat;
    }
    const globalSaved = localStorage.getItem(CHAT_THEME_STORAGE_KEY);
    if (globalSaved && CHAT_THEMES.some((t) => t.id === globalSaved)) return globalSaved;

    // Migrate legacy light background color if present
    const legacyBg = (localStorage.getItem('conversa_light_chat_bg') || '').toLowerCase();
    const matched = CHAT_THEMES.find((t) => t.light.bg.toLowerCase() === legacyBg);
    return matched ? matched.id : 'default';
  } catch {
    return 'default';
  }
};

export const saveChatThemeId = (themeId, chatId = null) => {
  const theme = getChatThemeById(themeId);
  try {
    if (chatId) {
      localStorage.setItem(`${CHAT_THEME_PER_CHAT_PREFIX}${chatId}`, theme.id);
    }
    localStorage.setItem(CHAT_THEME_STORAGE_KEY, theme.id);
    localStorage.setItem('conversa_light_chat_bg', theme.light.bg);
  } catch {
    // Ignore storage errors
  }
  return theme;
};

export const getChatThemeCssVars = (themeId) => {
  const theme = getChatThemeById(themeId);
  const vars = {
    '--chat-theme-light-bg': theme.light.bg,
    '--chat-theme-light-bubble-me': theme.light.bubbleMe,
    '--chat-theme-light-bubble-me-text': theme.light.bubbleMeText,
    '--chat-theme-light-bubble-them': theme.light.bubbleThem,
    '--chat-theme-light-bubble-them-text': theme.light.bubbleThemText,
    '--chat-theme-light-bubble-them-border': theme.light.bubbleThemBorder,
  };
  if (theme.id !== 'default') {
    vars['--chat-theme-dark-bg'] = theme.dark.bg;
    vars['--chat-theme-dark-bubble-me'] = theme.dark.bubbleMe;
    vars['--chat-theme-dark-bubble-me-text'] = theme.dark.bubbleMeText;
    vars['--chat-theme-dark-bubble-them'] = theme.dark.bubbleThem;
    vars['--chat-theme-dark-bubble-them-text'] = theme.dark.bubbleThemText;
    vars['--chat-theme-dark-bubble-them-border'] = theme.dark.bubbleThemBorder;
  }
  return vars;
};

export const parseLinkCodeFromQrPayload = (raw) => {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get('linkCode') || parsed.searchParams.get('code');
    if (param) return param.trim().toUpperCase();
  } catch {
    // Not a URL; check raw code pattern
  }
  const codeMatch = trimmed.toUpperCase().match(/[A-Z0-9]{4}-[A-Z0-9]{4}|[A-Z0-9]{8}/);
  return codeMatch ? codeMatch[0] : '';
};
