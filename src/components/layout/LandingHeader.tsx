import { useEffect, useState } from 'react';
import { Copy, Landmark, Minus, Square, X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from '@/local/tauri';

const APP_NAME = 'راميتا للمحاسبة';

export function LandingHeader() {
  const [isMaximized, setIsMaximized] = useState(false);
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

  const drag = desktop ? { 'data-tauri-drag-region': 'true' as const } : {};

  return (
    <header
      dir="rtl"
      className="flex h-14 shrink-0 select-none items-stretch border-b border-border bg-card"
    >
      <div {...drag} className="flex items-center gap-2 px-3">
        <Landmark className="h-5 w-5 shrink-0 text-primary" />
        <span className="truncate text-sm font-semibold text-foreground">{APP_NAME}</span>
      </div>

      <div {...drag} className="flex-1" />

      {desktop && (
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
      )}
    </header>
  );
}
