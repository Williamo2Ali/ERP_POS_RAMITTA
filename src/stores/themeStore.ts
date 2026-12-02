import { create } from 'zustand';
import { localScopeKey } from '@/lib/localScope';

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'erp-pos-theme';

function getInitialTheme(): Theme {
  const stored = localStorage.getItem(localScopeKey(STORAGE_KEY));
  if (stored === 'light' || stored === 'dark') return stored;
  return 'light';
}

function applyThemeClass(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
}

const initial = getInitialTheme();
applyThemeClass(initial);

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initial,
  toggleTheme: () => {
    const next: Theme = get().theme === 'light' ? 'dark' : 'light';
    localStorage.setItem(localScopeKey(STORAGE_KEY), next);
    applyThemeClass(next);
    set({ theme: next });
  },
}));