import { create } from 'zustand';
import { pushPosStations, type PushPosStationInput } from '@/services/syncService';
import { businessScopeKey, localScopeKey, subscribeBusinessScope, subscribeLocalScope } from '@/lib/localScope';

const STORAGE_KEY = 'pos-stations';
const LEGACY_POS_SETTINGS_KEY = 'pos-settings';

export interface PaymentMethodOption {
  id: string;
  label: string;
}

export interface PosStation {
  id: string;
  branch_id: string | null;
  name: string;
  allowOversell: boolean;
  paymentMethods: PaymentMethodOption[];
}

export const DEFAULT_PAYMENT_METHODS: PaymentMethodOption[] = [
  { id: 'cash', label: 'نقدي' },
  { id: 'card', label: 'بطاقة بنك' },
  { id: 'bank_transfer', label: 'تحويل بنكي' },
  { id: 'credit', label: 'آجل' },
  { id: 'qr', label: 'QR' },
];

let seq = 0;
function makeId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    seq += 1;
    return `station-${Date.now()}-${seq}`;
  }
}

function sanitizeMethods(value: unknown): PaymentMethodOption[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (m): m is PaymentMethodOption => !!m && typeof m.id === 'string' && typeof m.label === 'string' && m.label.trim() !== ''
  );
}

function loadLegacySeed(): Pick<PosStation, 'allowOversell' | 'paymentMethods'> {
  try {
    const raw = localStorage.getItem(localScopeKey(LEGACY_POS_SETTINGS_KEY));
    if (!raw) return { allowOversell: false, paymentMethods: DEFAULT_PAYMENT_METHODS };
    const parsed = JSON.parse(raw) as { allowOversell?: boolean; paymentMethods?: PaymentMethodOption[] };
    const methods = sanitizeMethods(parsed.paymentMethods);
    return {
      allowOversell: parsed.allowOversell === true,
      paymentMethods: methods.length > 0 ? methods : DEFAULT_PAYMENT_METHODS,
    };
  } catch {
    return { allowOversell: false, paymentMethods: DEFAULT_PAYMENT_METHODS };
  }
}

export interface StoredPosStation {
  id: string;
  branch_id?: string | null;
  name: string;
  allow_oversell?: boolean;
  payment_methods?: PaymentMethodOption[];
  is_active?: boolean;
}

function loadStations(): { stations: PosStation[]; activeStationId: string | null } {
  try {
    const raw = localStorage.getItem(businessScopeKey(STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as { stations?: StoredPosStation[]; activeStationId?: string | null };
      const stations = Array.isArray(parsed.stations)
        ? parsed.stations
            .filter((s) => !!s && typeof s.id === 'string' && typeof s.name === 'string')
            .map((s) => ({
              id: s.id,
              branch_id: s.branch_id ?? null,
              name: s.name,
              allowOversell: s.allow_oversell === true,
              paymentMethods:
                sanitizeMethods(s.payment_methods).length > 0
                  ? sanitizeMethods(s.payment_methods)
                  : DEFAULT_PAYMENT_METHODS,
            }))
        : [];
      const active =
        typeof parsed.activeStationId === 'string' && stations.some((s) => s.id === parsed.activeStationId)
          ? parsed.activeStationId
          : null;
      return { stations, activeStationId: active ?? stations[0]?.id ?? null };
    }
  } catch {
    // متابعة إلى البذر الافتراضي
  }

  const legacy = loadLegacySeed();
  const first: PosStation = {
    id: makeId(),
    branch_id: null,
    name: 'نقطة البيع 1',
    allowOversell: legacy.allowOversell,
    paymentMethods: legacy.paymentMethods,
  };
  return { stations: [first], activeStationId: first.id };
}

function serialize(state: { stations: PosStation[]; activeStationId: string | null }): {
  stations: StoredPosStation[];
  activeStationId: string | null;
} {
  return {
    stations: state.stations.map((s) => ({
      id: s.id,
      branch_id: s.branch_id,
      name: s.name,
      allow_oversell: s.allowOversell,
      payment_methods: s.paymentMethods,
    })),
    activeStationId: state.activeStationId,
  };
}

function persistStations(state: { stations: PosStation[]; activeStationId: string | null }) {
  try {
    localStorage.setItem(businessScopeKey(STORAGE_KEY), JSON.stringify(serialize(state)));
  } catch {
    // تجاهل أخطاء التخزين (وضع التصفح الخاص / امتلاء التخزين)
  }
}

function parseMethodsJson(raw: string | null): PaymentMethodOption[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    return sanitizeMethods(arr);
  } catch {
    return [];
  }
}

interface PosStationsState {
  stations: PosStation[];
  activeStationId: string | null;
  cloudReady: boolean;
  setActiveStationId: (id: string) => void;
  addStation: () => string;
  updateStation: (id: string, patch: Partial<Omit<PosStation, 'id'>>) => void;
  removeStation: (id: string) => void;
  addStationPaymentMethod: (stationId: string, label: string) => void;
  removeStationPaymentMethod: (stationId: string, methodId: string) => void;
  setBranchForStation: (id: string, branchId: string | null) => void;
  bootstrapPosStations: () => Promise<void>;
  syncStationsToCloud: (branchId?: string | null) => Promise<void>;
  /** إعادة تحميل نقاط البيع الخاصة بهذا المستخدم من التخزين المحلي. */
  reload: () => void;
}

export const usePosStationsStore = create<PosStationsState>((set, get) => {
  const initial = loadStations();
  return {
    ...initial,
    cloudReady: false,

    setActiveStationId: (id) => {
      if (!get().stations.some((s) => s.id === id)) return;
      set({ activeStationId: id });
      persistStations(get());
    },

    reload: () => {
      const loaded = loadStations();
      set({
        stations: loaded.stations,
        activeStationId: loaded.activeStationId,
        cloudReady: false,
      });
    },

    addStation: () => {
      const count = get().stations.length;
      const station: PosStation = {
        id: makeId(),
        branch_id: null,
        name: `نقطة البيع ${count + 1}`,
        allowOversell: false,
        paymentMethods: DEFAULT_PAYMENT_METHODS,
      };
      set({ stations: [...get().stations, station], activeStationId: station.id });
      persistStations(get());
      void get().syncStationsToCloud();
      return station.id;
    },

    updateStation: (id, patch) => {
      set({
        stations: get().stations.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      });
      persistStations(get());
      void get().syncStationsToCloud();
    },

    removeStation: (id) => {
      const next = get().stations.filter((s) => s.id !== id);
      if (next.length === 0) return;
      let active = get().activeStationId;
      if (active === id) active = next[0].id;
      set({ stations: next, activeStationId: active });
      persistStations(get());
      void get().syncStationsToCloud();
    },

    addStationPaymentMethod: (stationId, label) => {
      const name = label.trim();
      if (!name) return;
      const station = get().stations.find((s) => s.id === stationId);
      if (!station || station.paymentMethods.some((m) => m.label === name)) return;
      get().updateStation(stationId, {
        paymentMethods: [
          ...station.paymentMethods,
          { id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, label: name },
        ],
      });
    },

    removeStationPaymentMethod: (stationId, methodId) => {
      const station = get().stations.find((s) => s.id === stationId);
      if (!station) return;
      get().updateStation(stationId, {
        paymentMethods: station.paymentMethods.filter((m) => m.id !== methodId),
      });
    },

    setBranchForStation: (id, branchId) => {
      get().updateStation(id, { branch_id: branchId });
    },

    // تحميل نقاط البيع من القاعدة المحلية المتزامنة (مصدر السحاب)
    bootstrapPosStations: async () => {
      try {
        const { localListPosStations } = await import('@/local/query');
        const rows = await localListPosStations();
        if (rows.length === 0) return;

        const stations: PosStation[] = rows.map((r) => ({
          id: r.id,
          branch_id: r.branch_id,
          name: r.name,
          allowOversell: r.allow_oversell === 1,
          paymentMethods: parseMethodsJson(r.payment_methods),
        }));

        let activeStationId = get().activeStationId;
        if (!stations.some((s) => s.id === activeStationId)) {
          activeStationId = stations[0]?.id ?? null;
        }
        set({ stations, activeStationId, cloudReady: true });
        persistStations({ stations, activeStationId });
      } catch (e) {
        console.error('فشل تحميل نقاط البيع من السحاب:', e);
      }
    },

    // رفع اللدولة الحالية للسحاب (وتعيين الفرع افتراضياً)
    syncStationsToCloud: async (branchId) => {
      const { stations } = get();
      const bId = branchId ?? usePosStationsStore.getState().stations[0]?.branch_id ?? undefined;
      const payload: PushPosStationInput[] = stations.map((s) => ({
        id: s.id,
        name: s.name,
        branch_id: s.branch_id ?? bId ?? null,
        allow_oversell: s.allowOversell,
        payment_methods: s.paymentMethods.map((m) => ({ id: m.id, label: m.label })),
      }));
      if (payload.length === 0) return;
      try {
        await pushPosStations(payload, bId ?? undefined);
      } catch (e) {
        console.error('فشل رفع نقاط البيع للسحاب:', e);
      }
    },
  };
});

// دالة رفع النقاط المخزنة محلياً إلى السحاب (تُدعى عند المزامنة وبعد كل تعديل)
export async function ensureCloudPosStations(branchId?: string | null): Promise<void> {
  const state = usePosStationsStore.getState();
  await state.syncStationsToCloud(branchId);
}

// عند تبديل الحساب: إعادة تحميل نقاط البيع الخاصة بالمستخدم الجديد من السحاب
subscribeLocalScope(() => {
  usePosStationsStore.getState().reload();
});

// عند تبديل المتجر: إعادة تحميل نقاط البيع الخاصة بالمتجر الجديد
subscribeBusinessScope(() => {
  usePosStationsStore.getState().reload();
});
