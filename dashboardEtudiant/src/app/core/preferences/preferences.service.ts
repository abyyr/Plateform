import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';

export type ThemeMode = 'light' | 'dark';
export type AccentColor = 'violet' | 'rose' | 'blue' | 'green';
export type Language = 'fr' | 'en';

export interface UserPreferences {
  theme: ThemeMode;
  accent: AccentColor;
  language: Language;
  notifications: { email: boolean; courseReminders: boolean; forum: boolean };
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  accent: 'violet',
  language: 'fr',
  notifications: { email: true, courseReminders: true, forum: true },
};

const ACCENTS: Record<AccentColor, { v: string; vl: string; vxl: string }> = {
  violet: { v: '#7C3AED', vl: '#A78BFA', vxl: '#EDE9FE' },
  rose: { v: '#DB2777', vl: '#F472B6', vxl: '#FCE7F3' },
  blue: { v: '#0284C7', vl: '#38BDF8', vxl: '#E0F2FE' },
  green: { v: '#059669', vl: '#34D399', vxl: '#D1FAE5' },
};

const DARK_TOKENS: Record<string, string> = {
  '--bg': '#0F0B1F',
  '--card': '#1A1533',
  '--txt': '#EDE9FE',
  '--muted': '#A09BB8',
  '--border': 'rgba(167,139,250,.18)',
};

/**
 * Préférences de l'utilisateur connecté (thème, couleur d'accent, langue, notifications).
 *
 * TODO(api) : GET/PATCH /settings/preferences/me n'existe pas dans l'API. En attendant, les préférences
 * sont conservées dans le localStorage de ce navigateur (une entrée par utilisateur, aucune donnée sensible).
 * Remplacer load()/save() par les appels API quand l'endpoint existera.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly auth = inject(AuthService);

  readonly preferences = signal<UserPreferences>(DEFAULT_PREFERENCES);

  constructor() {
    // Applique les préférences dès qu'un utilisateur est connu (connexion, restauration de session), et réinitialise à la déconnexion.
    effect(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      untracked(() => {
        this.preferences.set(userId ? this.load(userId) : DEFAULT_PREFERENCES);
        this.apply(this.preferences());
      });
    });
  }

  /** Applique immédiatement (aperçu) sans enregistrer. */
  preview(change: Partial<UserPreferences>): void {
    this.preferences.update(p => ({ ...p, ...change }));
    this.apply(this.preferences());
  }

  /** Enregistre les préférences courantes. */
  save(): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId) return;
    try {
      localStorage.setItem(this.key(userId), JSON.stringify(this.preferences()));
    } catch {
      /* stockage indisponible : les préférences ne seront pas conservées */
    }
  }

  /** Annule un aperçu non enregistré. */
  revert(): void {
    const userId = this.auth.currentUser()?.id;
    this.preferences.set(userId ? this.load(userId) : DEFAULT_PREFERENCES);
    this.apply(this.preferences());
  }

  private key(userId: string): string {
    return `dlms.prefs.${userId}`;
  }

  private load(userId: string): UserPreferences {
    try {
      const raw = localStorage.getItem(this.key(userId));
      if (!raw) return DEFAULT_PREFERENCES;
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        accent: parsed.accent && parsed.accent in ACCENTS ? parsed.accent : 'violet',
        language: parsed.language === 'en' ? 'en' : 'fr',
        notifications: { ...DEFAULT_PREFERENCES.notifications, ...parsed.notifications },
      };
    } catch {
      return DEFAULT_PREFERENCES;
    }
  }

  private apply(prefs: UserPreferences): void {
    const root = document.documentElement;
    const accent = ACCENTS[prefs.accent];
    root.style.setProperty('--v', accent.v);
    root.style.setProperty('--vl', accent.vl);
    root.style.setProperty('--vxl', accent.vxl);
    root.style.setProperty('--vgrad', `linear-gradient(135deg,${accent.v},${accent.vl})`);
    for (const [name, value] of Object.entries(DARK_TOKENS)) {
      if (prefs.theme === 'dark') root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    }
    root.dataset['theme'] = prefs.theme;
    root.style.colorScheme = prefs.theme;
    root.lang = prefs.language;
  }
}
