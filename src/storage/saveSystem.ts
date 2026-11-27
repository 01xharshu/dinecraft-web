import { DEFAULT_SETTINGS, GameSettings, SaveGameData } from '../types';

const LS_SAVE_KEY = 'dinecraft_world_save_v1';
const LS_SETTINGS_KEY = 'dinecraft_settings_v1';
const COOKIE_META_KEY = 'dinecraft_save_meta';
const COOKIE_PREFS_KEY = 'dinecraft_prefs';

function setCookie(name: string, value: string, days = 365): void {
  try {
    const expires = new Date(Date.now() + days * 86400 * 1000).toUTCString();
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors in restricted contexts
  }
}

function getCookie(name: string): string | null {
  try {
    const prefix = `${encodeURIComponent(name)}=`;
    const parts = document.cookie.split(';');
    for (const raw of parts) {
      const s = raw.trim();
      if (s.startsWith(prefix)) {
        return decodeURIComponent(s.slice(prefix.length));
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

function deleteCookie(name: string): void {
  try {
    document.cookie = `${encodeURIComponent(name)}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
  } catch {
    // Ignore
  }
}

export interface CookieSaveSummary {
  worldName: string;
  seed: number;
  gold: number;
  diamonds: number;
  savedAt: string;
  cars: number;
  drones: number;
  miners: number;
}

export class SaveSystem {
  saveSettings(settings: GameSettings): void {
    const json = JSON.stringify(settings);
    try {
      localStorage.setItem(LS_SETTINGS_KEY, json);
    } catch {
      // ignore quota
    }
    setCookie(COOKIE_PREFS_KEY, json);
  }

  loadSettings(): GameSettings {
    try {
      const fromLs = localStorage.getItem(LS_SETTINGS_KEY);
      if (fromLs) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(fromLs) };
      }
      const fromCookie = getCookie(COOKIE_PREFS_KEY);
      if (fromCookie) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(fromCookie) };
      }
    } catch {
      // Fallback to default
    }
    return { ...DEFAULT_SETTINGS };
  }

  saveGameLocal(data: SaveGameData): void {
    const json = JSON.stringify(data);
    localStorage.setItem(LS_SAVE_KEY, json);

    // Mirror compact save state & economy summary in browser cookies as well
    const summary: CookieSaveSummary = {
      worldName: data.worldName,
      seed: data.seed,
      gold: data.player.gold,
      diamonds: data.player.diamonds,
      savedAt: data.savedAt,
      cars: data.cars.length,
      drones: data.drones.length,
      miners: data.miners.length,
    };
    setCookie(COOKIE_META_KEY, JSON.stringify(summary));
  }

  loadGameLocal(): SaveGameData | null {
    try {
      const raw = localStorage.getItem(LS_SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveGameData;
      if (!parsed || typeof parsed.seed !== 'number' || !parsed.player) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  getCookieSummary(): CookieSaveSummary | null {
    try {
      const raw = getCookie(COOKIE_META_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as CookieSaveSummary;
    } catch {
      return null;
    }
  }

  hasLocalSave(): boolean {
    return this.loadGameLocal() !== null;
  }

  clearLocalSave(): void {
    localStorage.removeItem(LS_SAVE_KEY);
    deleteCookie(COOKIE_META_KEY);
  }

  exportSaveFile(data: SaveGameData): void {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = data.worldName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    a.href = url;
    a.download = `${safeName || 'dinecraft'}-save.dinecraft.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async importSaveFile(file: File): Promise<SaveGameData> {
    const text = await file.text();
    const parsed = JSON.parse(text) as SaveGameData;
    if (
      !parsed ||
      typeof parsed.seed !== 'number' ||
      !parsed.player ||
      !Array.isArray(parsed.player.hotbar)
    ) {
      throw new Error('Invalid .dinecraft save file format.');
    }
    return parsed;
  }
}
