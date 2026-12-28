export const READER_PREFERENCES_KEY = 'readerPreferences:v1';

export const DEFAULT_READER_PREFERENCES = Object.freeze({
  fontFamily: 'serif',
  fontSize: 20,
  lineHeight: 1.8,
  contentWidth: 900,
  background: 'cream',
});

export const READER_FONT_FAMILIES = {
  serif: '"Noto Serif", serif',
  sans: '"Noto Sans", sans-serif',
  system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const allowedBackgrounds = new Set(['cream', 'white', 'sepia', 'dark']);
const allowedFonts = new Set(Object.keys(READER_FONT_FAMILIES));
const clamp = (value, min, max, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

export function normalizeReaderPreferences(value = {}) {
  return {
    fontFamily: allowedFonts.has(value.fontFamily) ? value.fontFamily : DEFAULT_READER_PREFERENCES.fontFamily,
    fontSize: clamp(value.fontSize, 16, 30, DEFAULT_READER_PREFERENCES.fontSize),
    lineHeight: clamp(value.lineHeight, 1.4, 2.2, DEFAULT_READER_PREFERENCES.lineHeight),
    contentWidth: clamp(value.contentWidth, 680, 1100, DEFAULT_READER_PREFERENCES.contentWidth),
    background: allowedBackgrounds.has(value.background) ? value.background : DEFAULT_READER_PREFERENCES.background,
  };
}

export function loadReaderPreferences() {
  try {
    return normalizeReaderPreferences(JSON.parse(localStorage.getItem(READER_PREFERENCES_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_READER_PREFERENCES };
  }
}

export function saveReaderPreferences(value) {
  const normalized = normalizeReaderPreferences(value);
  localStorage.setItem(READER_PREFERENCES_KEY, JSON.stringify(normalized));
  return normalized;
}

export function readerPreferenceStyles(preferences) {
  const value = normalizeReaderPreferences(preferences);
  return {
    '--reader-content-width': `${value.contentWidth}px`,
    '--reader-font-family': READER_FONT_FAMILIES[value.fontFamily],
    '--reader-font-size': `${value.fontSize}px`,
    '--reader-line-height': value.lineHeight,
  };
}
