/**
 * Client-Side Resilient Translation & Transliteration Service
 * 
 * Provides fail-safe translation for mobile (Android Studio / Capacitor) and web.
 * If backend endpoints are unreachable (e.g. Render 404, cold start, offline, local dev without proxy),
 * this service automatically falls back to the embedded rule & phrase transliteration engine
 * and neural APIs so translation NEVER fails or hangs in the mobile app.
 */

import { convert, convertAsync } from './transliteration/index.js';

let isBackendTransliterateSupported = true;
let lastBackendFailureTime = 0;
const BACKEND_RETRY_INTERVAL_MS = 120000; // retry backend after 2 minutes

/**
 * Robustly translates a single string with fast timeouts and instant fallbacks.
 * @param {string} text - The input text to translate/transliterate.
 * @param {string} targetPreference - 'english', 'nepali', 'hindi', 'devanagari', 'roman', or 'original'.
 * @param {Function} [backendCaller] - Optional backend caller function (e.g. apiRequest).
 * @returns {Promise<{
 *   success: boolean,
 *   targetPreference: string,
 *   translatedText: string,
 *   result: { originalContent: string, content: string, isTransliterated: boolean, appliedPreference: string }
 * }>}
 */
export async function translateTextResilient(text, targetPreference = 'english', backendCaller = null) {
  const cleanText = typeof text === 'string' ? text : '';
  const pref = String(targetPreference || 'english').toLowerCase();

  if (!cleanText.trim()) {
    return {
      success: true,
      targetPreference: pref,
      translatedText: cleanText,
      result: {
        originalContent: cleanText,
        content: cleanText,
        isTransliterated: false,
        appliedPreference: pref,
      },
    };
  }

  // 1. Try backend only if caller provided and backend is not known to be 404/failing
  const canAttemptBackend =
    typeof backendCaller === 'function' &&
    (isBackendTransliterateSupported || Date.now() - lastBackendFailureTime > BACKEND_RETRY_INTERVAL_MS);

  if (canAttemptBackend) {
    try {
      // Impose a strict 1500ms timeout so Render cold starts or offline network never hangs the mobile app
      const backendPromise = backendCaller('/messages/transliterate', {
        method: 'POST',
        body: JSON.stringify({ text: cleanText, targetPreference: pref }),
      });

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Backend transliteration timeout')), 1500)
      );

      const response = await Promise.race([backendPromise, timeoutPromise]);

      const translated =
        response?.result?.content ??
        response?.translatedText ??
        response?.text ??
        response?.content;

      if (typeof translated === 'string' && translated.trim()) {
        isBackendTransliterateSupported = true;
        return {
          success: true,
          targetPreference: pref,
          translatedText: translated,
          result: {
            originalContent: cleanText,
            content: translated,
            isTransliterated: translated.trim().toLowerCase() !== cleanText.trim().toLowerCase(),
            appliedPreference: pref,
          },
        };
      }
    } catch (backendError) {
      // Backend is unavailable (Render returned 404, timed out, or connection refused)
      isBackendTransliterateSupported = false;
      lastBackendFailureTime = Date.now();
      console.warn('Backend transliteration unavailable, switching to client engine:', backendError?.message);
    }
  }

  // 2. Client-side engine (neural + dictionary + rule-based)
  try {
    const converted = await convertAsync(cleanText, pref);
    const content = converted?.text ?? cleanText;
    return {
      success: true,
      targetPreference: pref,
      translatedText: content,
      result: {
        originalContent: cleanText,
        content,
        isTransliterated: converted?.isConverted ?? (content.trim().toLowerCase() !== cleanText.trim().toLowerCase()),
        appliedPreference: converted?.targetPreference ?? pref,
      },
    };
  } catch (err) {
    console.error('Client transliteration error, using sync dictionary:', err);
    const syncRes = convert(cleanText, pref);
    return {
      success: true,
      targetPreference: pref,
      translatedText: syncRes?.text ?? cleanText,
      result: {
        originalContent: cleanText,
        content: syncRes?.text ?? cleanText,
        isTransliterated: syncRes?.isConverted ?? false,
        appliedPreference: pref,
      },
    };
  }
}

/**
 * Robustly transliterates a batch of items with instant client fallback.
 */
export async function transliterateBatchResilient(items = [], targetPreference = 'original', backendCaller = null) {
  const pref = String(targetPreference || 'original').toLowerCase();
  if (!Array.isArray(items) || items.length === 0) {
    return { success: true, targetPreference: pref, results: [] };
  }

  if (pref === 'original') {
    return {
      success: true,
      targetPreference: pref,
      results: items.map((item) => ({
        id: item?.id,
        originalContent: item?.text || '',
        content: item?.text || '',
        isTransliterated: false,
        appliedPreference: 'original',
      })),
    };
  }

  const canAttemptBackend =
    typeof backendCaller === 'function' &&
    (isBackendTransliterateSupported || Date.now() - lastBackendFailureTime > BACKEND_RETRY_INTERVAL_MS);

  if (canAttemptBackend) {
    try {
      const backendPromise = backendCaller('/messages/transliterate', {
        method: 'POST',
        body: JSON.stringify({ items, targetPreference: pref }),
      });

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Backend batch timeout')), 1800)
      );

      const response = await Promise.race([backendPromise, timeoutPromise]);
      if (response?.success && Array.isArray(response?.results)) {
        isBackendTransliterateSupported = true;
        return response;
      }
    } catch {
      isBackendTransliterateSupported = false;
      lastBackendFailureTime = Date.now();
    }
  }

  const results = await Promise.all(
    items.slice(0, 100).map(async (item) => {
      const t = typeof item?.text === 'string' ? item.text : '';
      const conv = await convertAsync(t, pref);
      return {
        id: item?.id,
        originalContent: t,
        content: conv.text,
        isTransliterated: conv.isConverted,
        appliedPreference: conv.targetPreference,
      };
    })
  );

  return {
    success: true,
    targetPreference: pref,
    results,
  };
}
