import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useUiStore } from '@/stores/useUiStore';

// شريط سفلي ثابت لترقيم الصفحات — النمط المعتمد (انظر plans/FooterBarMethod.md).
// مثبّت عند bottom=0 للشاشة مع إزاحة بعرض الشريط الجانبي.
// جذر الصفحة يجب أن يحمل حشوة سفلية (pb-16) حتى لا يغطي الشريط آخر المحتوى.
export function PageFooterBar({
  page,
  pageCount,
  total,
  totalNoun,
  onPrev,
  onNext,
}: {
  page: number;
  pageCount: number;
  total: number;
  totalNoun: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  const sidebarMode = useUiStore((s) => s.sidebarMode);
  return (
    <div
      className="fixed bottom-0 left-0 z-30 flex flex-wrap items-center justify-between gap-3 bg-background px-3 py-2 sm:px-6"
      style={{ right: sidebarMode === 'rail' ? '4rem' : '16rem' }}
    >
      <div className="text-sm text-muted-foreground">
        صفحة {page} من {pageCount} • {total} {totalNoun}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={onPrev}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronRight className="size-4" />
          السابق
        </button>
        <button
          type="button"
          disabled={page >= pageCount}
          onClick={onNext}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          التالي
          <ChevronLeft className="size-4" />
        </button>
      </div>
    </div>
  );
}
