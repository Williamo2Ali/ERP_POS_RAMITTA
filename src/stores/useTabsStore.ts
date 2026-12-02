import { create } from 'zustand';
import { localScopeKey, subscribeLocalScope } from '@/lib/localScope';

export type WorkspaceTab = {
  path: string;
  label: string;
  pinned: boolean;
};

const STORAGE_KEY = 'erp-pos-tabs';

/**
 * نظام التبويبات الداخلية (Workspace Tabs) — مُعزَّل لكل مستخدم.
 * يدير قائمة الشاشات المفتوحة. كل تبويب يتطابق مع مسارٍ من قائمة التنقّل.
 * - `pinned` يمنع الإغلاق (مثل لوحة التحكم).
 * - الحالة تُحفظ محلياً بمفتاح مُخصّص لكل مستخدم حتى لا تتسرب التبويبات
 *   بين الحسابات على نفس المتصفح، وتُستعاد عند دخول المستخدم مجدداً.
 * - التبويب النشط = المسار الحالي في المتصفح (مصدر الحقيقة).
 */
interface TabsState {
  tabs: WorkspaceTab[];
  openTab: (tab: WorkspaceTab) => void;
  closeTab: (path: string) => void;
  closeAllTabs: () => void;
  togglePin: (path: string) => void;
  isOpen: (path: string) => boolean;
  /** إعادة تحميل حالة هذا المستخدم من localStorage (عند تبديل الحساب). */
  reload: () => void;
}

function loadPersisted(): WorkspaceTab[] {
  try {
    const raw = localStorage.getItem(localScopeKey(STORAGE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WorkspaceTab[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t) => typeof t?.path === 'string');
  } catch {
    return [];
  }
}

function save(tabs: WorkspaceTab[]) {
  try {
    localStorage.setItem(localScopeKey(STORAGE_KEY), JSON.stringify(tabs));
  } catch {
    /* تجاهل أخطاء localStorage */
  }
}

const initial = loadPersisted();

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: initial,

  reload: () => {
    set({ tabs: loadPersisted() });
  },

  openTab: (tab) => {
    const exists = get().tabs.some((t) => t.path === tab.path);
    if (exists) return;
    const next = [...get().tabs, { ...tab, pinned: tab.pinned ?? false }];
    save(next);
    set({ tabs: next });
  },

  closeTab: (path) => {
    const next = get().tabs.filter((t) => !(t.path === path && !t.pinned));
    save(next);
    set({ tabs: next });
  },

  closeAllTabs: () => {
    const next = get().tabs.filter((t) => t.pinned);
    save(next);
    set({ tabs: next });
  },

  togglePin: (path) => {
    const next = get().tabs.map((t) =>
      t.path === path ? { ...t, pinned: !t.pinned } : t
    );
    save(next);
    set({ tabs: next });
  },

  isOpen: (path) => get().tabs.some((t) => t.path === path),
}));

// عند تبديل الحساب: إعادة تحميل تبويبات المستخدم الجديد
subscribeLocalScope(() => useTabsStore.getState().reload());
