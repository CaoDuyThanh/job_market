export type Language = 'en' | 'vi';
export type Theme = 'light' | 'dark';
export type Preferences = { language: Language; theme: Theme };

export const DEFAULT_PREFERENCES: Preferences = { language: 'en', theme: 'light' };
const LANGUAGE_KEY = 'jobMarket.language';
const THEME_KEY = 'jobMarket.theme';

function usableStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function loadPreferences(storage?: Storage): Preferences {
  try {
    const source = usableStorage(storage);
    const language = source?.getItem(LANGUAGE_KEY);
    const theme = source?.getItem(THEME_KEY);
    return {
      language: language === 'vi' || language === 'en' ? language : 'en',
      theme: theme === 'dark' || theme === 'light' ? theme : 'light',
    };
  } catch { return { ...DEFAULT_PREFERENCES }; }
}

export function savePreferences(preferences: Preferences, storage?: Storage): boolean {
  try {
    const destination = usableStorage(storage);
    if (!destination) return false;
    destination.setItem(LANGUAGE_KEY, preferences.language);
    destination.setItem(THEME_KEY, preferences.theme);
    return true;
  } catch { return false; }
}

export function applyPreferences(preferences: Preferences, target: Pick<Document, 'documentElement'> = document): void {
  target.documentElement.lang = preferences.language;
  target.documentElement.dataset.theme = preferences.theme;
}

export function setLanguage(language: Language, storage?: Storage, target?: Pick<Document, 'documentElement'>): Preferences {
  const next = { ...loadPreferences(storage), language };
  savePreferences(next, storage);
  if (target ?? (typeof document === 'undefined' ? undefined : document)) applyPreferences(next, target ?? document);
  return next;
}

export function setTheme(theme: Theme, storage?: Storage, target?: Pick<Document, 'documentElement'>): Preferences {
  const next = { ...loadPreferences(storage), theme };
  savePreferences(next, storage);
  if (target ?? (typeof document === 'undefined' ? undefined : document)) applyPreferences(next, target ?? document);
  return next;
}
