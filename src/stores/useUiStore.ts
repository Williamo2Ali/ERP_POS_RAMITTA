import { create } from 'zustand';
import { localScopeKey, subscribeLocalScope } from '@/lib/localScope';

export type SidebarMode = 'full' | 'rail';

const STORAGE_KEY = 'erp-pos-ui';

/**
 * حالة الواجهة (الشريط الجانبي) — مُعزَّلة لكل مستخدم.
 */
type UiState = {
  sidebarMode: SidebarMode;
  setSidebarMode: (mode: SidebarMode) => void;
  /** إعادة تحميل حالة هذا المستخدم (عند تبديل الحساب). */
  reload: () => void;
};

interface PersistedUi {
  sidebarMode: SidebarMode;
}

function defaultPersisted(): PersistedUi {
  return { sidebarMode: 'full' };
}

function loadPersisted(): PersistedUi {
  try {
    const raw = localStorage.getItem(localScopeKey(STORAGE_KEY));
    if (!raw) return defaultPersisted();
    const parsed = JSON.parse(raw) as Partial<PersistedUi>;
    const mode = parsed.sidebarMode;
    return {
      sidebarMode: mode === 'full' || mode === 'rail' ? mode : 'full',
    };
  } catch {
    return defaultPersisted();
  }
}

function save(p: PersistedUi) {
  try {
    localStorage.setItem(localScopeKey(STORAGE_KEY), JSON.stringify(p));
  } catch {
    /* تجاهل أخطاء localStorage */
  }
}

const initial = loadPersisted();

export const useUiStore = create<UiState>((set) => ({
  sidebarMode: initial.sidebarMode,

  reload: () => {
    const p = loadPersisted();
    set({ sidebarMode: p.sidebarMode });
  },

  setSidebarMode: (mode) => {
    save({ sidebarMode: mode });
    set({ sidebarMode: mode });
  },
}));

subscribeLocalScope(() => useUiStore.getState().reload());
