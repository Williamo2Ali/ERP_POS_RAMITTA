import { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw, Upload, Wifi, WifiOff } from 'lucide-react';
import { useSyncStore, checkConnectivity, syncNow, refreshPendingCount, pullFromCloud, pushToCloud } from '@/local/syncEngine';
import { useToast } from '@/components/ui/Toasts';
import { formatNumber } from '@/lib/formatters';

export function ConnectivityBadge() {
  const { isDesktop, online, syncing, pending, lastSyncAt, error } = useSyncStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [pushing, setPushing] = useState(false);

  useEffect(() => {
    // فحص فوري عند ظهور المؤشر (بعد تسجيل الدخول مثلاً) — لا انتظار دورة 30 ثانية
    if (!isDesktop) return;
    void checkConnectivity().then((connected) => {
      if (connected) void syncNow();
    });
    void refreshPendingCount();
  }, [isDesktop]);

  if (!isDesktop) return null;

  const lastSyncText = lastSyncAt
    ? new Intl.DateTimeFormat('ar', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(lastSyncAt))
    : 'لم تتم المزامنة بعد';

  async function handlePull() {
    setPulling(true);
    const res = await pullFromCloud();
    setPulling(false);
    if (res.ok) toast.success(res.message);
    else toast.error(res.message);
  }

  async function handlePush() {
    setPushing(true);
    const res = await pushToCloud();
    setPushing(false);
    if (res.ok) toast.success(res.message);
    else toast.error(res.message);
  }

  return (
    <div className="relative" dir="rtl">
      <button
        type="button"
        aria-label="حالة الاتصال"
        title={lastSyncText}
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
      >
        {syncing ? (
          <RefreshCw className="h-5 w-5 animate-spin" />
        ) : online ? (
          <Wifi className="h-5 w-5" />
        ) : (
          <WifiOff className="h-5 w-5" />
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-80 rounded-lg border border-border bg-card p-4 shadow-lg">
          {(error || pending > 0) && (
            <div className="mb-3 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs">
              <p className="font-medium text-warning">
                {syncing
                  ? 'جارِ المحاولة...'
                  : error
                    ? 'فشل آخر محاولة للمزامنة'
                    : 'مزامنة معلقة'}
              </p>
              {error && <p className="mt-1 break-words text-muted-foreground">{error}</p>}
            </div>
          )}

          <div className="flex items-center justify-between pb-2 text-sm">
            <span className="text-muted-foreground">الحالة</span>
            <span className={`flex items-center gap-1.5 ${online ? 'text-success' : 'text-destructive'}`}>
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : online ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {online ? 'متصل بالسحابة' : 'وضع محلي — البيع فقط'}
            </span>
          </div>

          <div className="space-y-1 border-t border-border pt-2">
            <button
              type="button"
              disabled={!online || pulling || syncing}
              onClick={() => void handlePull()}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pulling ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              ) : (
                <Download className="h-4 w-4 text-muted-foreground" />
              )}
              <span className="flex-1 text-start">
                {pulling ? 'جارِ السحب من السحاب...' : 'سحب البيانات من السحاب (Pull)'}
              </span>
            </button>
            <button
              type="button"
              disabled={!online || pushing || syncing || pending === 0}
              onClick={() => void handlePush()}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pushing ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              ) : (
                <Upload className="h-4 w-4 text-muted-foreground" />
              )}
              <span className="flex-1 text-start">
                {pushing ? 'جارِ رفع الحركات...' : 'رفع الحركات المعلقة إلى السحاب (Push)'}
              </span>
            </button>
          </div>

          <div className="space-y-2 border-t border-border pt-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">آخر مزامنة</span>
              <span>{lastSyncText}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">فواتير محلية معلقة</span>
              <span>{formatNumber(pending)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}