import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import { getMeta, setMeta } from './db';
import { applyChanges, applySnapshot, resetLocalCatalog } from './apply';
import {
  pullCatalogSnapshot,
  pullSyncChanges,
  pushSalesBatch,
  type PushSaleInput,
} from '@/services/syncService';
import { countPending, listPending, markFailed, markPushed } from './queue';
import { ensureCloudPosStations, usePosStationsStore } from '@/stores/posStationsStore';

interface SyncState {
  isDesktop: boolean;
  online: boolean;
  syncing: boolean;
  lastSyncAt: string | null;
  pending: number;
  error: string | null;
  started: boolean;
  setOnline: (v: boolean) => void;
  setSyncing: (v: boolean) => void;
  setPending: (n: number) => void;
  setLastSyncAt: (v: string | null) => void;
  setError: (v: string | null) => void;
  setStarted: () => void;
}

export const useSyncStore = create<SyncState>((set) => ({
  isDesktop: false,
  // غير معروف حتى يُنجز أول فحص حقيقي (لا نثق بنوافذ navigator.onLine في Tauri)
  online: false,
  syncing: false,
  lastSyncAt: null,
  pending: 0,
  error: null,
  started: false,
  setOnline: (v) => set({ online: v }),
  setSyncing: (v) => set({ syncing: v }),
  setPending: (n) => set({ pending: n }),
  setLastSyncAt: (v) => set({ lastSyncAt: v }),
  setError: (v) => set({ error: v }),
  setStarted: () => set({ started: true }),
}));

let syncingNow = false;

const META_DEVICE_ID = 'device_id';
const META_CURSOR = 'last_pull_id';
const META_BUSINESS = 'business_id';

async function registerDeviceOnce(): Promise<void> {
  const deviceId = await getMeta(META_DEVICE_ID);
  if (deviceId) return;
  const { data, error } = await supabase.rpc('register_device', {
    p_name: 'Ramitta Desktop',
    p_platform: 'tauri',
  });
  if (error) throw new Error(error.message);
  const dev = (data ?? {}) as Record<string, unknown>;
  if (dev['id']) await setMeta(META_DEVICE_ID, String(dev['id']));
}

async function pullOnce(): Promise<void> {
  let business = '';
  try {
    business = requireBusinessId();
  } catch {
    return;
  }

  const storedBusiness = await getMeta(META_BUSINESS);
  let cursor = Number(await getMeta(META_CURSOR)) || 0;

  if (storedBusiness !== business) {
    await resetLocalCatalog();
    await setMeta(META_BUSINESS, business);
    cursor = 0;
  }

  if (cursor <= 0) {
    const snap = await pullCatalogSnapshot();
    await applySnapshot(snap);
    await setMeta(META_CURSOR, String(Number(snap.cursor) || 0));
    return;
  }

  let maxId = cursor;
  for (;;) {
    const rows = await pullSyncChanges(maxId, 500);
    if (rows.length === 0) break;
    await applyChanges(rows);
    const last = rows[rows.length - 1];
    maxId = Math.max(maxId, Number(last.changelog_id));
    await setMeta(META_CURSOR, String(maxId));
    if (rows.length < 500) break;
  }
}

async function pushOnce(): Promise<number> {
  const pendings = await listPending();
  if (pendings.length === 0) return 0;

  const sales = pendings.map((p): PushSaleInput => JSON.parse(p.payload) as PushSaleInput);
  const results = await pushSalesBatch(sales);

  const pushed: string[] = [];
  const failed: { key: string; message?: string }[] = [];
  for (const r of results) {
    if (r.status === 'ok' && r.local_key) pushed.push(r.local_key);
    else if (r.local_key) failed.push({ key: r.local_key, message: r.message ?? undefined });
  }
  await markPushed(pushed);
  for (const f of failed) await markFailed(f.key, f.message ?? 'فشل الرفع');

  return pushed.length;
}

export async function refreshPendingCount(): Promise<void> {
  const n = await countPending();
  useSyncStore.getState().setPending(n);
}

// هل هذا الخطأ شبكي فعلاً (تعذّر الوصول للخادم) أم منطقي (RPC/RLS/SQL/جلسة)؟
function isNetworkError(e: unknown): boolean {
  if (e instanceof DOMException && e.name === 'AbortError') return true;
  if (e instanceof TypeError) return true; // fetch فشل شبكياً
  const msg = e instanceof Error ? e.message : String(e);
  return /fetch|network|failed to fetch|err_|timeout|timed out/i.test(msg);
}

// كشف حقيقي للاتصال: مرجع وحيد مستقل تماماً عن navigator.onLine.
// أي استجابة HTTP (حتى 4xx/5xx/204) تعني وجود إنترنت = متصل.
// نستخدم mode:'no-cors' لنتجاهل رؤوس CORS نهائياً (نفس طبقة الشبكة التي
// يعمل من خلالها تسجيل الدخول الناجح عبر supabase-js)، فلا يفشل الفحص
// إلا مع انقطاع فعلي (TypeError) أو مهلة/أبورت.
export async function checkConnectivity(): Promise<boolean> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  // المرشح الأول بمفتاح anon عبر CORS ليرد 200 نظيفة — بدون apikey يرد Supabase بـ
  // 401 وتطبعه المتصفحات في الكونسول مع كل فحص (كل 30 ثانية). البقية no-cors
  // كاحتياط (استجابة معتمة تكفي لإثبات الاتصال).
  const candidates: Array<{ url: string; cors: boolean }> = [
    ...(supabaseUrl && supabaseAnon ? [{ url: `${supabaseUrl}/auth/v1/health`, cors: true }] : []),
    { url: 'https://www.google.com/generate_204', cors: false },
    { url: 'https://www.example.com', cors: false },
  ];

  for (const c of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch(c.url, {
        method: 'GET',
        mode: c.cors ? 'cors' : 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
        ...(c.cors && supabaseAnon ? { headers: { apikey: supabaseAnon } } : {}),
      });
      clearTimeout(timer);
      useSyncStore.getState().setOnline(true);
      return true;
    } catch {
      // جرّب المرشح التالي قبل الحكم بعدم الاتصال
      clearTimeout(timer);
    }
  }

  useSyncStore.getState().setOnline(false);
  return false;
}

// مزامنة كاملة: تسجيل الجهاز + سحب الكتالوج/التغييرات + رفع المبيعات
export async function syncNow(): Promise<{ pulled: boolean; pushed: number } | null> {
  const { isDesktop } = useSyncStore.getState();
  if (!isDesktop || syncingNow) return null;
  syncingNow = true;
  useSyncStore.getState().setSyncing(true);
  useSyncStore.getState().setError(null);
  try {
    await registerDeviceOnce();
    await ensureCloudPosStations();
    await pullOnce();
    const pushed = await pushOnce();
    await usePosStationsStore.getState().bootstrapPosStations();
    await refreshPendingCount();
    useSyncStore.getState().setOnline(true);
    useSyncStore.getState().setLastSyncAt(new Date().toISOString());
    return { pulled: true, pushed };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // فقط انقطاع الشبكة الفعلي يُقلب أيقونة الاتصال؛ ما عدا ذلك يبقى أخضر
    // ويعرض تفاصيل الخطأ داخل القائمة المنسدلة (وصول سليم، مزامنة تحتاج معالجة).
    if (isNetworkError(e)) useSyncStore.getState().setOnline(false);
    useSyncStore.getState().setError(message);
    return null;
  } finally {
    syncingNow = false;
    useSyncStore.getState().setSyncing(false);
  }
}

export interface ManualSyncResult {
  ok: boolean;
  message: string;
}

// سحب يدوي: آخر تحديثات السحاب → SQLite المحلية
export async function pullFromCloud(): Promise<ManualSyncResult> {
  if (syncingNow) return { ok: false, message: 'عملية مزامنة أخرى قيد التنفيذ' };
  if (!useSyncStore.getState().online) return { ok: false, message: 'لا يوجد اتصال بالإنترنت' };

  syncingNow = true;
  useSyncStore.getState().setSyncing(true);
  useSyncStore.getState().setError(null);
  try {
    await registerDeviceOnce();
    await pullOnce();
    await usePosStationsStore.getState().bootstrapPosStations();
    await refreshPendingCount();
    useSyncStore.getState().setOnline(true);
    useSyncStore.getState().setLastSyncAt(new Date().toISOString());
    return { ok: true, message: 'تم سحب أحدث البيانات من السحاب' };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (isNetworkError(e)) useSyncStore.getState().setOnline(false);
    useSyncStore.getState().setError(message);
    return { ok: false, message };
  } finally {
    syncingNow = false;
    useSyncStore.getState().setSyncing(false);
  }
}

// دفع يدوي: الفواتير والحركات المعلقة محلياً → السحاب
export async function pushToCloud(): Promise<ManualSyncResult> {
  if (syncingNow) return { ok: false, message: 'عملية مزامنة أخرى قيد التنفيذ' };
  if (!useSyncStore.getState().online) return { ok: false, message: 'لا يوجد اتصال بالإنترنت' };

  syncingNow = true;
  useSyncStore.getState().setSyncing(true);
  useSyncStore.getState().setError(null);
  try {
    const pendings = await listPending();
    if (pendings.length === 0) {
      useSyncStore.getState().setOnline(true);
      return { ok: true, message: 'لا توجد حركات معلقة للرفع' };
    }
    const pushed = await pushOnce();
    await refreshPendingCount();
    useSyncStore.getState().setOnline(true);
    useSyncStore.getState().setLastSyncAt(new Date().toISOString());
    return { ok: true, message: pushed > 0 ? `تم رفع ${pushed} حركة إلى السحاب` : 'لا توجد حركات معلقة للرفع' };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (isNetworkError(e)) useSyncStore.getState().setOnline(false);
    useSyncStore.getState().setError(message);
    return { ok: false, message };
  } finally {
    syncingNow = false;
    useSyncStore.getState().setSyncing(false);
  }
}

let monitorStarted = false;

export function startSyncMonitor(): void {
  if (monitorStarted) return;
  monitorStarted = true;

  // أحداث navigator مجرد محفّزات لإعادة الفحص الحقيقي، ليست مصدر الحالة أبداً
  const onNetworkEvent = () => {
    void checkConnectivity().then((connected) => {
      if (connected) void syncNow();
    });
  };

  window.addEventListener('online', onNetworkEvent);
  window.addEventListener('offline', onNetworkEvent);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void checkConnectivity().then((connected) => {
        if (connected) void syncNow();
      });
    }
  });

  window.setInterval(() => {
    void checkConnectivity().then((connected) => {
      if (connected) void syncNow();
    });
  }, 30_000);

  void refreshPendingCount().catch((e) => console.error('فشل حساب المعلقة:', e));
  void checkConnectivity().then((connected) => {
    if (connected) void syncNow();
  });
}

// تهيئة الجانب المحلي داخل التطبيق السطحي
export async function initLocalMode(): Promise<void> {
  // قم بتشغيل الكشف الفوري عن الاتصال والمراقبة قبل أي شيء آخر:
  // حتى لو فشلت تهيئة SQLite لاحقاً، لا يتجمد مؤشر الاتصال على Offline.
  useSyncStore.setState({ isDesktop: true });
  startSyncMonitor();
  void checkConnectivity();

  try {
    const { initLocalDb } = await import('./db');
    await initLocalDb();
    await usePosStationsStore.getState().bootstrapPosStations();
  } catch (e) {
    console.error('لم تنجح تهيئة قاعدة البيانات المحلية:', e);
  }
}