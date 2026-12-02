import { create } from 'zustand';
import { activatePosDevice } from '@/services/syncService';
import { usePosStationsStore } from '@/stores/posStationsStore';
import { localScopeKey, subscribeLocalScope } from '@/lib/localScope';

const META_STATION_ID = 'pos_station_id';
const META_BRANCH_ID = 'pos_branch_id';
const META_STATION_NAME = 'pos_station_name';

interface DeviceActivationState {
  stationId: string | null;
  branchId: string | null;
  stationName: string | null;
  initialized: boolean;
  isLoading: boolean;
  error: string | null;
  init: () => Promise<void>;
  activate: (code: string) => Promise<boolean>;
  clear: () => void;
}

function localGet(key: string): string | null {
  try {
    return localStorage.getItem(localScopeKey(key));
  } catch {
    return null;
  }
}
function localSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(localScopeKey(key));
    else localStorage.setItem(localScopeKey(key), value);
  } catch {
    // تجاهل
  }
}

export const useDeviceActivationStore = create<DeviceActivationState>((set) => ({
  stationId: null,
  branchId: null,
  stationName: null,
  initialized: false,
  isLoading: false,
  error: null,

  init: async () => {
    let stationId = localGet(META_STATION_ID);
    let branchId = localGet(META_BRANCH_ID);
    let stationName = localGet(META_STATION_NAME);

    try {
      const { getMeta } = await import('@/local/db');
      stationId = stationId ?? (await getMeta(META_STATION_ID));
      branchId = branchId ?? (await getMeta(META_BRANCH_ID));
      stationName = stationName ?? (await getMeta(META_STATION_NAME));
    } catch {
      // وضع ويب/غير متهيّأ — نكتفي بـ localStorage
    }

    set({
      stationId,
      branchId,
      stationName,
      initialized: true,
    });
  },

  activate: async (code) => {
    set({ isLoading: true, error: null });
    try {
      const info = await activatePosDevice(code.trim());
      usePosStationsStore.getState().setBranchForStation(info.id, info.branch_id);

      set({
        stationId: info.id,
        branchId: info.branch_id,
        stationName: info.name,
        isLoading: false,
        error: null,
      });

      localSet(META_STATION_ID, info.id);
      localSet(META_BRANCH_ID, info.branch_id);
      localSet(META_STATION_NAME, info.name);

      try {
        const { setMeta } = await import('@/local/db');
        await setMeta(META_STATION_ID, info.id);
        await setMeta(META_BRANCH_ID, info.branch_id ?? '');
        await setMeta(META_STATION_NAME, info.name);
      } catch {
        // تجاهل
      }
      return true;
    } catch (e) {
      set({ isLoading: false, error: e instanceof Error ? e.message : String(e) });
      return false;
    }
  },

  clear: () => {
    set({ stationId: null, branchId: null, stationName: null });
    localSet(META_STATION_ID, null);
    localSet(META_BRANCH_ID, null);
    localSet(META_STATION_NAME, null);
  },
}));

export function isDeviceActivated(): boolean {
  const s = useDeviceActivationStore.getState();
  return !!s.stationId;
}

// عند تبديل الحساب: منع تسرّب ربط الجهاز بين المستخدمين (المفاتيح مُعزَّلة فعلاً)
subscribeLocalScope(() => {
  useDeviceActivationStore.getState().clear();
});
