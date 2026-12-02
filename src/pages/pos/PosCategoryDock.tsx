import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/ui';
import { PosSmallSidePanel, type PosSideButton } from './posSmallSidePanel';

interface PosCategoryDockProps {
  categoryId: string;
  onCategoryChange: (id: string) => void;
  categories: Array<{ id: string; name: string }>;
  favoriteCount: number;
  onExitRequest: () => void;
  listOpen: boolean;
  onListOpenChange: (open: boolean) => void;
  numpadVisible: boolean;
  onToggleNumpad: () => void;
  onPayRequest: () => void;
  onCancelOrderRequest: () => void;
}

export function PosCategoryDock({
  categoryId,
  onCategoryChange,
  categories,
  favoriteCount,
  onExitRequest,
  listOpen,
  onListOpenChange,
  numpadVisible,
  onToggleNumpad,
  onPayRequest,
  onCancelOrderRequest,
}: PosCategoryDockProps) {
  const [filter, setFilter] = useState('');

  const cats = categories ?? [];
  const q = filter.trim().toLowerCase();
  const filteredCategories = q ? cats.filter((c) => c.name.toLowerCase().includes(q)) : cats;

  const activeBtn: PosSideButton = listOpen || categoryId !== '' ? 'cats' : 'fav';

  const handleButton = (b: PosSideButton) => {
    if (b === 'fav') {
      onListOpenChange(false);
      onCategoryChange('');
    } else {
      onListOpenChange(!listOpen);
    }
  };

  return (
    <aside dir="rtl" className="flex min-h-0 shrink-0 border-l border-border bg-card">
      <PosSmallSidePanel
        active={activeBtn}
        onButtonClick={handleButton}
        favoriteCount={favoriteCount}
        numpadVisible={numpadVisible}
        onToggleNumpad={onToggleNumpad}
        onPayRequest={onPayRequest}
        onCancelOrderRequest={onCancelOrderRequest}
        onExitRequest={onExitRequest}
      />

      {listOpen && (
        <div className="flex min-h-0 w-[233px] shrink-0 flex-col">
          <div className="shrink-0 px-3 py-3 text-xs font-bold text-muted-foreground">
            كافة التصنيفات ({filteredCategories.length})
          </div>

          <div className="relative mx-2 mb-1 shrink-0">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="ابحث عن تصنيف..."
              className="h-9 pr-9 pl-8 text-sm"
            />
            {filter && (
              <button
                type="button"
                aria-label="مسح فرز التصنيفات"
                onClick={() => setFilter('')}
                className="absolute left-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
            {filteredCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onCategoryChange(c.id)}
                className={`flex w-full items-center rounded-lg px-3 py-2 text-sm transition-colors ${
                  categoryId === c.id
                    ? 'bg-primary font-medium text-primary-foreground'
                    : 'text-foreground hover:bg-primary hover:text-primary-foreground'
                }`}
              >
                <span className="truncate">{c.name}</span>
              </button>
            ))}
            {filteredCategories.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">لا توجد تصنيفات مطابقة.</p>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}