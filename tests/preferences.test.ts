import { describe, expect, it } from 'vitest';
import { loadPreferences, savePreferences, type Preferences } from '../src/ui/preferences';
import { translate } from '../src/ui/i18n';

function storageMock(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  } as Storage;
}

describe('language and theme preferences', () => {
  it('loads valid preferences and falls back for invalid values', () => {
    expect(loadPreferences(storageMock({ 'jobMarket.language': 'vi', 'jobMarket.theme': 'dark' }))).toEqual({ language: 'vi', theme: 'dark' });
    expect(loadPreferences(storageMock({ 'jobMarket.language': 'fr', 'jobMarket.theme': 'solar' }))).toEqual({ language: 'en', theme: 'light' });
  });

  it('survives unavailable and throwing local storage and persists only language/theme', () => {
    const prefs: Preferences = { language: 'vi', theme: 'dark' };
    expect(loadPreferences(undefined)).toEqual({ language: 'en', theme: 'light' });
    const throwing = { getItem: () => { throw new Error('disabled'); }, setItem: () => { throw new Error('disabled'); } } as unknown as Storage;
    expect(loadPreferences(throwing)).toEqual({ language: 'en', theme: 'light' });
    expect(savePreferences(prefs, throwing)).toBe(false);
    const storage = storageMock();
    expect(savePreferences(prefs, storage)).toBe(true);
    expect(loadPreferences(storage)).toEqual(prefs);
  });

  it('translates visible dashboard labels to Vietnamese and English', () => {
    expect(translate('en', 'refresh')).toBe('Refresh data');
    expect(translate('vi', 'refresh')).toBe('Làm mới dữ liệu');
  });
});
