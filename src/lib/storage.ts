import {
  DEFAULT_PANTRY_BASICS,
  DinnerPreferences,
  SavedPersonalMenu,
  UserProfile,
} from '../types';

const PROFILE_KEY = 'commute_cook_profile_v1';
const MENUS_KEY = 'commute_cook_saved_menus_v1';
const PREFS_KEY = 'commute_cook_preferences_v1';

export const DEFAULT_PROFILE: UserProfile = {
  nickname: '',
  skillLevel: 'experienced',
  pantryBasics: [...DEFAULT_PANTRY_BASICS],
  onboarded: false,
  savedOrigin: '',
  savedDestination: '',
  savedTravelMode: 'TWO_WHEELER',
};

export const DEFAULT_PREFERENCES: DinnerPreferences = {
  shoppingMode: 'buy_1_2',
  pace: 'quick_20',
  servings: '1_2',
  mood: 'anything',
  cookware: [],
  requirements: [],
};

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      pantryBasics:
        Array.isArray(parsed.pantryBasics) && parsed.pantryBasics.length > 0
          ? parsed.pantryBasics
          : [...DEFAULT_PANTRY_BASICS],
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadPreferences(): DinnerPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<DinnerPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      cookware: Array.isArray(parsed.cookware) ? parsed.cookware : [],
      requirements: Array.isArray(parsed.requirements) ? parsed.requirements : [],
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: DinnerPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedMenus(): SavedPersonalMenu[] {
  try {
    const raw = localStorage.getItem(MENUS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedPersonalMenu[];
  } catch {
    return [];
  }
}

export function saveSavedMenus(menus: SavedPersonalMenu[]): void {
  try {
    localStorage.setItem(MENUS_KEY, JSON.stringify(menus));
  } catch {
    // Ignore storage errors
  }
}

export function getDisplayName(profile: UserProfile): string {
  const trimmed = profile.nickname.trim();
  return trimmed.length > 0 ? trimmed : '你';
}

export function formatTodayDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

export interface BackupPayload {
  app: '半勺人間';
  version: 1;
  exportedAt: string;
  profile: UserProfile;
  savedMenus: SavedPersonalMenu[];
}

export function exportBackupJson(
  profile: UserProfile,
  savedMenus: SavedPersonalMenu[]
): string {
  const payload: BackupPayload = {
    app: '半勺人間',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    savedMenus,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(rawText: string): {
  profile?: Partial<UserProfile>;
  savedMenus: SavedPersonalMenu[];
} {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('備份檔案格式不正確');
  }
  const menus = Array.isArray(parsed.savedMenus)
    ? parsed.savedMenus
    : Array.isArray(parsed)
      ? parsed
      : null;
  if (!menus) {
    throw new Error('找不到有效的個人菜單資料');
  }
  const validMenus: SavedPersonalMenu[] = menus.filter(
    (item: unknown): item is SavedPersonalMenu =>
      Boolean(
        item &&
          typeof item === 'object' &&
          'id' in item &&
          'original_recipe' in item &&
          'user_custom' in item
      )
  );
  return {
    profile: parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : undefined,
    savedMenus: validMenus,
  };
}
