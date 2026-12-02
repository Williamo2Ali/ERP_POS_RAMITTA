import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Info, Landmark, LogOut, Minus, Settings, Square, UserRound, X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from '@/local/tauri';
import { useAuthStore } from '@/stores/authStore';
import { ConnectivityBadge } from '@/components/layout/ConnectivityBadge';
import { NotificationBell } from '@/components/NotificationBell/NotificationBell';
import { useToast } from '@/components/ui/Toasts';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

const APP_NAME = 'راميتا للمحاسبة';
const APP_VERSION = '0.1.0';

export function WindowHeader() {
  const signOut = useAuthStore((s) => s.signOut);
  const navigate = useNavigate();
  const toast = useToast();

  const [isMaximized, setIsMaximized] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const desktop = isTauri();

  useEffect(() => {
    if (!desktop) return;
    const win = getCurrentWindow();
    void win.isMaximized().then(setIsMaximized);
    const unlisten = win.onResized(async () => setIsMaximized(await win.isMaximized()));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [desktop]);

  useEffect(() => {
    if (!profileOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileOpen]);

  function closeMenuAnd(navigateTo?: string) {
    setProfileOpen(false);
    if (navigateTo) navigate(navigateTo);
  }

  const windowControls = desktop ? (
    <div className="flex h-full items-stretch gap-px py-[10px] px-[2px]">
      <button
        type="button"
        aria-label="تصغير النافذة"
        title="تصغير"
        onClick={() => void getCurrentWindow().minimize()}
        className="flex h-full w-12 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/10 hover:text-foreground dark:hover:bg-white/10"
      >
        <Minus className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={isMaximized ? 'استعادة الحجم الأصلي' : 'تكبير النافذة'}
        title={isMaximized ? 'استعادة الحجم الأصلي' : 'تكبير'}
        onClick={() => void getCurrentWindow().toggleMaximize()}
        className="flex h-full w-12 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/10 hover:text-foreground dark:hover:bg-white/10"
      >
        {isMaximized ? <Copy className="h-4 w-4" /> : <Square className="h-4 w-4" />}
      </button>
      <button
        type="button"
        aria-label="إغلاق النافذة"
        title="إغلاق"
        onClick={() => void getCurrentWindow().close()}
        className="flex h-full w-12 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-red-500 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  return (
    <header
      dir="rtl"
      className="flex h-14 shrink-0 select-none items-stretch border-b border-border bg-card"
    >
      <div
        {...(desktop ? { 'data-tauri-drag-region': 'true' } : {})}
        className="flex items-center gap-2 px-3"
      >
            <Landmark className="h-5 w-5 shrink-0 text-primary" />
        <span className="truncate text-sm font-semibold text-foreground">{APP_NAME}</span>
    
      </div>

      <div
        {...(desktop ? { 'data-tauri-drag-region': 'true' } : {})}
        className="flex-1"
      />

      <div className="flex items-center gap-2 px-2">
        <ConnectivityBadge />
        <NotificationBell />
        <div ref={profileRef} className="relative">
          <button
            type="button"
            aria-label="قائمة الملف الشخصي"
            onClick={() => setProfileOpen((v) => !v)}
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
          >
            <UserRound className="h-5 w-5" />
          </button>

          {profileOpen && (
            <div className="absolute left-0 top-full z-50 mt-2 w-52 rounded-lg border border-border bg-popover p-1.5 shadow-lg">
              <button
                type="button"
                onClick={() => closeMenuAnd('/settings')}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
              >
                <Settings className="h-4 w-4 text-muted-foreground" />
                الإعدادات
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  setAboutOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
              >
                <Info className="h-4 w-4 text-muted-foreground" />
                حول التطبيق
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  toast.info('شاشة البروفايل ستتوفر قريباً');
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
              >
                <UserRound className="h-4 w-4 text-muted-foreground" />
                البروفايل
              </button>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  void signOut();
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10"
              >
                <LogOut className="h-4 w-4" />
                تسجيل خروج
              </button>
            </div>
          )}
        </div>
      </div>

      {windowControls}
      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="flex items-center gap-2">
                <Landmark className="h-5 w-5 text-primary" />
               <DialogTitle>{APP_NAME}</DialogTitle>
            
            </div>
            <DialogDescription>
              نظام إدارة موارد المؤسسة ونقاط البيع، يعمل محلياً ومتصل بالسحابة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">الإصدار</span>
              <span className="font-medium text-foreground">v{APP_VERSION}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">البيانات</span>
              <span className="font-medium text-foreground">محلية + سحابية (مزامنة)</span>
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setAboutOpen(false)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              إغلاق
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
  );
}