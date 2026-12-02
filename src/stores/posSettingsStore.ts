import { create } from 'zustand';
import { usePosStationsStore, DEFAULT_PAYMENT_METHODS } from './posStationsStore';
import { localScopeKey } from '@/lib/localScope';

const STORAGE_KEY = 'pos-settings';

export type PaymentMethodOption = import('./posStationsStore').PaymentMethodOption;

export interface PosSettings {
  numpadVisible: boolean;
  tableHeight: number;
}

const DEFAULTS: PosSettings = {
  numpadVisible: true,
  tableHeight: 270,
};

function loadSettings(): PosSettings {
  try {
    const raw = localStorage.getItem(localScopeKey(STORAGE_KEY));
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<PosSettings>;
    return {
      numpadVisible: parsed.numpadVisible !== false,
      tableHeight:
        typeof parsed.tableHeight === 'number' && Number.isFinite(parsed.tableHeight)
          ? Math.min(Math.max(150, Math.round(parsed.tableHeight)), window.innerHeight * 0.6)
          : DEFAULTS.tableHeight,
    };
  } catch {
    return DEFAULTS;
  }
}

function persist(state: PosSettings) {
  try {
    localStorage.setItem(
      localScopeKey(STORAGE_KEY),
      JSON.stringify({ numpadVisible: state.numpadVisible, tableHeight: state.tableHeight })
    );
  } catch {
    // تجاهل أخطاء التخزين
  }
}

interface PosSettingsState extends PosSettings {
  setNumpadVisible: (value: boolean) => void;
  setTableHeight: (value: number) => void;
}

export const usePosSettingsStore = create<PosSettingsState>((set, get) => ({
  ...loadSettings(),
  setNumpadVisible: (value) => {
    set({ numpadVisible: value });
    persist(get());
  },
  setTableHeight: (value) => {
    set({ tableHeight: value });
    persist(get());
  },
}));

export { DEFAULT_PAYMENT_METHODS };

// مرجع سريع للنقطة النشطة الحالية — تتغير بالاختيار في الإعدادات أو شاشة نقطة البيع
export function useActiveStation() {
  const stations = usePosStationsStore((s) => s.stations);
  const activeStationId = usePosStationsStore((s) => s.activeStationId);
  return stations.find((s) => s.id === activeStationId) ?? stations[0] ?? null;
}