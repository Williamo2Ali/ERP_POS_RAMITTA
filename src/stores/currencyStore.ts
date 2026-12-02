import { create } from 'zustand';
import { setBaseCurrencySymbol } from '@/lib/formatters';
import { listCurrencies, updateRatesFromInternet } from '@/services/currenciesService';
import { useAuthStore } from '@/stores/authStore';
import { businessScopeKey } from '@/lib/localScope';

const AUTO_UPDATE_KEY = () => businessScopeKey('currencies-auto-update');
const LAST_UPDATE_KEY = () => businessScopeKey('currencies-last-auto-update');

export interface BaseCurrencyInfo {
  code: string;
  symbol: string | null;
  name: string;
}

interface CurrencyState {
  base: BaseCurrencyInfo | null;
  autoUpdate: boolean;
  lastAutoUpdate: string | null;
  updateBusy: boolean;
  setAutoUpdate: (enabled: boolean) => void;
  loadBaseCurrency: () => Promise<void>;
  runAutoUpdate: () => Promise<boolean>;
}

function readAutoUpdate(): boolean {
  try {
    return localStorage.getItem(AUTO_UPDATE_KEY()) === '1';
  } catch {
    return false;
  }
}

function readLastAutoUpdate(): string | null {
  try {
    return localStorage.getItem(LAST_UPDATE_KEY());
  } catch {
    return null;
  }
}

export const useCurrencyStore = create<CurrencyState>((set, get) => ({
  base: null,
  autoUpdate: readAutoUpdate(),
  lastAutoUpdate: readLastAutoUpdate(),
  updateBusy: false,

  setAutoUpdate: (enabled) => {
    try {
      localStorage.setItem(AUTO_UPDATE_KEY(), enabled ? '1' : '0');
    } catch {
      // تجاهل
    }
    set({ autoUpdate: enabled });
  },

  loadBaseCurrency: async () => {
    try {
      const list = await listCurrencies();
      const base = list.find((c) => c.is_base) ?? list[0] ?? null;
      if (base) {
        const info: BaseCurrencyInfo = { code: base.code, symbol: base.symbol, name: base.name };
        set({ base: info });
        setBaseCurrencySymbol(base.symbol);
      }
    } catch {
      // تجاهل — العرض يبقى على الوضع الافتراضي
    }
  },

  runAutoUpdate: async () => {
    const { autoUpdate, updateBusy } = get();
    if (!autoUpdate) return false;
    if (updateBusy) return false;

    // التحديث التلقائي للأسعار مسموح للمدير والمشرف فقط (الوصول الكامل)
    const role = useAuthStore.getState().profile?.role;
    if (role !== 'owner' && role !== 'admin' && role !== 'manager') return false;

    set({ updateBusy: true });
    try {
      await updateRatesFromInternet();
      const now = new Date().toISOString();
      try {
        localStorage.setItem(LAST_UPDATE_KEY(), now);
      } catch {
        // تجاهل
      }
      set({ lastAutoUpdate: now });
      return true;
    } catch {
      return false;
    } finally {
      set({ updateBusy: false });
    }
  },
}));
