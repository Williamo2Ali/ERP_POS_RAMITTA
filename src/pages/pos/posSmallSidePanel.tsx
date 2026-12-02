import { Banknote, Keyboard, LayoutGrid, Power, Star, XCircle } from 'lucide-react';

export type PosSideButton = 'fav' | 'cats';

interface PosSmallSidePanelProps {
  active: PosSideButton | null;
  onButtonClick: (button: PosSideButton) => void;
  favoriteCount: number;
  numpadVisible: boolean;
  onToggleNumpad: () => void;
  onPayRequest: () => void;
  onCancelOrderRequest: () => void;
  onExitRequest: () => void;
}

export function PosSmallSidePanel({
  active,
  onButtonClick,
  favoriteCount,
  numpadVisible,
  onToggleNumpad,
  onPayRequest,
  onCancelOrderRequest,
  onExitRequest,
}: PosSmallSidePanelProps) {
  const btnClass = (selected: boolean) =>
    `flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
      selected
        ? 'bg-primary text-primary-foreground'
        : 'text-muted-foreground hover:bg-primary hover:text-primary-foreground'
    }`;

  return (
    <div className="flex w-14 shrink-0 flex-col items-center gap-1.5 border-l border-border py-3">
      <div className="relative">
        <button
          type="button"
          title="التصنيفات المخصصة"
          aria-label="التصنيفات المخصصة"
          onClick={() => onButtonClick('fav')}
          className={btnClass(active === 'fav')}
        >
          <Star className={`h-5 w-5 ${favoriteCount > 0 ? 'fill-current' : ''}`} />
        </button>
        {favoriteCount > 0 && (
          <span className="absolute -left-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {favoriteCount}
          </span>
        )}
      </div>

      <button
        type="button"
        title="كافة التصنيفات"
        aria-label="كافة التصنيفات"
        onClick={() => onButtonClick('cats')}
        className={btnClass(active === 'cats')}
      >
        <LayoutGrid className="h-5 w-5" />
      </button>

      <div className="my-1 h-px w-6 rounded-full bg-border" />

      <button
        type="button"
        title={numpadVisible ? 'إخفاء لوحة الأرقام' : 'إظهار لوحة الأرقام'}
        aria-label={numpadVisible ? 'إخفاء لوحة الأرقام' : 'إظهار لوحة الأرقام'}
        onClick={onToggleNumpad}
        className={btnClass(numpadVisible)}
      >
        <Keyboard className="h-5 w-5" />
      </button>

      <button
        type="button"
        title="تسديد الفاتورة"
        aria-label="تسديد الفاتورة"
        onClick={onPayRequest}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-success hover:text-white"
      >
        <Banknote className="h-5 w-5" />
      </button>

      <button
        type="button"
        title="إلغاء الطلب"
        aria-label="إلغاء الطلب"
        onClick={onCancelOrderRequest}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive hover:text-white"
      >
        <XCircle className="h-5 w-5" />
      </button>

      <div className="flex-1" />

      <button
        type="button"
        title="إيقاف نقطة البيع"
        aria-label="إيقاف نقطة البيع"
        onClick={onExitRequest}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive hover:text-white"
      >
        <Power className="h-5 w-5" />
      </button>
    </div>
  );
}