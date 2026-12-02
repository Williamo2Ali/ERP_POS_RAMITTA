import { useEffect, useState } from 'react';
import { Copy, Minus, MonitorSmartphone, Search, Square, User, Warehouse, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from '@/local/tauri';
import { Input } from '@/components/ui/ui';
import { ConnectivityBadge } from '@/components/layout/ConnectivityBadge';
import { PosWarehouseModal } from './PosWarehouseModal';
import { PosStationModal } from './PosStationModal';
import { formatCurrency } from '@/lib/formatters';

interface PosTopBarProps {
  warehouses: Array<{ id: string; name: string }>;
  warehouseId: string;
  onWarehouseChange: (id: string) => void;
  offlineMode: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  total: number;
  onPayRequest: () => void;
  stations: Array<{ id: string; name: string }>;
  activeStationId: string | null;
  onSelectStation: (id: string) => void;
}

export function PosTopBar({
  warehouses,
  warehouseId,
  onWarehouseChange,
  offlineMode,
  search,
  onSearchChange,
  total,
  onPayRequest,
  stations,
  activeStationId,
  onSelectStation,
}: PosTopBarProps) {
  const desktop = isTauri();
  const navigate = useNavigate();
  const [isMaximized, setIsMaximized] = useState(false);
  const [whOpen, setWhOpen] = useState(false);
  const [stationOpen, setStationOpen] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    const win = getCurrentWindow();
    void win.isMaximized().then(setIsMaximized);
    const unlisten = win.onResized(async () => setIsMaximized(await win.isMaximized()));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [desktop]);

  const selectedWarehouse = (warehouses ?? []).find((w) => w.id === warehouseId);
  const activeStationName =
    (stations ?? []).find((s) => s.id === activeStationId)?.name ?? (stations?.[0]?.name ?? 'نقطة البيع');

  const windowControls = desktop ? (
    <div className="flex h-full items-stretch gap-px py-[8px] px-[2px]">
      <button
        type="button"
        aria-label="تصغير النافذة"
        title="تصغير"
        onClick={() => void getCurrentWindow().minimize()}
        className="flex h-full w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/10 hover:text-foreground dark:hover:bg-white/10"
      >
        <Minus className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={isMaximized ? 'استعادة الحجم الأصلي' : 'تكبير النافذة'}
        title={isMaximized ? 'استعادة الحجم الأصلي' : 'تكبير'}
        onClick={() => void getCurrentWindow().toggleMaximize()}
        className="flex h-full w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/10 hover:text-foreground dark:hover:bg-white/10"
      >
        {isMaximized ? <Copy className="h-4 w-4" /> : <Square className="h-4 w-4" />}
      </button>
      <button
        type="button"
        aria-label="إغلاق النافذة"
        title="إغلاق"
        onClick={() => void getCurrentWindow().close()}
        className="flex h-full w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-red-500 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  return (
    <header dir="rtl" className="relative flex h-14 shrink-0 select-none items-stretch border-b border-border bg-card">
      <button
        type="button"
        title="تسديد الفاتورة"
        aria-label="تسديد الفاتورة"
        onClick={onPayRequest}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-8 cursor-pointer items-center rounded-md border border-border px-3 text-lg font-bold tabular-nums leading-none text-primary"
      >
        {formatCurrency(total)}
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-3 px-2">
        <div
          {...(desktop ? { 'data-tauri-drag-region': 'true' } : {})}
          className="flex shrink-0 items-center"
        >
          <span className="whitespace-nowrap text-sm font-semibold text-foreground">{activeStationName}</span>
        </div>

        <div className="relative w-72 shrink-0">
          <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="بحث بالاسم أو الكود..."
            className="h-8 pr-9 pl-8 text-sm"
          />
          {search && (
            <button
              type="button"
              aria-label="مسح البحث"
              onClick={() => onSearchChange('')}
              className="absolute left-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          {...(desktop ? { 'data-tauri-drag-region': 'true' } : {})}
          className="h-full min-w-0 flex-1"
        />
      </div>

      <div className="flex shrink-0 items-center gap-2 px-2">
        {offlineMode && (
          <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 text-[11px] font-medium text-warning">
            وضع محلي
          </span>
        )}

        <button
          type="button"
          title={`نقطة الدفع: ${activeStationName}`}
          aria-label="اختيار نقطة الدفع"
          onClick={() => setStationOpen(true)}
          className="flex items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <MonitorSmartphone className="h-5 w-5 shrink-0" />
        </button>

        <button
          type="button"
          title={selectedWarehouse?.name ?? 'اختيار مستودع'}
          aria-label="اختيار المستودع"
          onClick={() => setWhOpen(true)}
          className="flex cursor-pointer items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <Warehouse className="h-5 w-5" />
        </button>

        <ConnectivityBadge />

        <button
          type="button"
          title="الحساب وتغيير كلمة المرور"
          aria-label="الحساب"
          onClick={() => navigate('/account')}
          className="flex items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <User className="h-5 w-5 shrink-0" />
        </button>
      </div>

      {windowControls}

      <PosWarehouseModal
        open={whOpen}
        warehouses={warehouses ?? []}
        selectedId={warehouseId}
        onClose={() => setWhOpen(false)}
        onSelect={onWarehouseChange}
      />

      <PosStationModal
        open={stationOpen}
        stations={stations ?? []}
        selectedId={activeStationId}
        onClose={() => setStationOpen(false)}
        onSelect={(id) => {
          onSelectStation(id);
          setStationOpen(false);
        }}
      />
    </header>
  );
}