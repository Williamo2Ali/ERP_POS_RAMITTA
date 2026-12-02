import { useEffect, useMemo, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, FilePlus2, FolderOpen, Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorBox, Modal, Spinner } from '@/components/ui/ui';
import ButtonGray from '@/components/Custom/ButtonGray';
import { useToast } from '@/components/ui/Toasts';
import { getMaxDrafts } from '@/services/subscriptionsService';
import {
  clearSalesDraftEntries,
  deleteSalesDraftEntry,
  listSalesDraftEntries,
  migrateLegacySalesDraft,
  SalesDraftsError,
  type SalesDraftEntry,
} from './salesDrafts';
import { formatDate } from '@/lib/formatters';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenDraft: (id: string) => void;
  onNewDraft: () => void;
}

const FALLBACK_MAX = 3;

export default function ModalSalesDrafts({ open, onClose, onOpenDraft, onNewDraft }: Props) {
  const toast = useToast();
  const [entries, setEntries] = useState<SalesDraftEntry[]>([]);
  const [corrupt, setCorrupt] = useState(0);
  const [maxDrafts, setMaxDrafts] = useState(FALLBACK_MAX);
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    try {
      const { entries: rows, corrupt: bad } = listSalesDraftEntries();
      setEntries(rows);
      setCorrupt(bad);
      setError(null);
    } catch (e) {
      setError(e instanceof SalesDraftsError ? e.message : 'تعذّر قراءة المسودات المحلية');
    }
  }

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      migrateLegacySalesDraft();
    } catch (e) {
      setError(e instanceof SalesDraftsError ? e.message : 'تعذّر ترحيل المسودة القديمة');
    }
    reload();
    getMaxDrafts()
      .then(setMaxDrafts)
      .catch(() => setMaxDrafts(FALLBACK_MAX))
      .finally(() => setLoading(false));
  }, [open ]);

  const atCap = entries.length >= maxDrafts;

  const visibleEntries = useMemo(() => {
    const rows = [...entries];
    rows.sort((a, b) =>
      sortDir === 'desc'
        ? a.updatedAt < b.updatedAt ? 1 : -1
        : a.updatedAt < b.updatedAt ? -1 : 1
    );
    return rows;
  }, [entries, sortDir]);

  const itemsCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      map.set(
        e.id,
        e.snapshot.lines.filter((l) => (l.item ?? '').trim() !== '').length
      );
    }
    return map;
  }, [entries]);

  function handleDelete(id: string) {
    try {
      deleteSalesDraftEntry(id);
      reload();
    } catch (e) {
      const msg = e instanceof SalesDraftsError ? e.message : 'تعذّر حذف المسودة';
      setError(msg);
      toast.error(msg);
    }
  }

  function handleClearAll() {
    try {
      clearSalesDraftEntries();
      reload();
      toast.success('تم مسح كل المسودات المحلية');
    } catch (e) {
      const msg = e instanceof SalesDraftsError ? e.message : 'تعذّر مسح المسودات';
      setError(msg);
      toast.error(msg);
    }
  }

  function handleNew() {
    if (atCap) {
      const msg = `بلغت حد خطتك (${maxDrafts} مسودات) — احذف مسودة، أو رقِّ خطتك`;
      setError(msg);
      toast.error(msg);
      return;
    }
    onNewDraft();
  }

  return (
    <Modal open={open} onClose={onClose} title="مسودات المبيعات" wide>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">
            مسودات محلية على هذا الجهاز — تُحفظ بزر الحفظ فقط ولا تُستهلك الحصة إلا به
            <span className="mx-2 font-semibold text-foreground">
              المستخدم {entries.length} من {loading ? '...' : maxDrafts}
            </span>
          </p>
          <div className="flex gap-2">
            <ButtonGray
              variant="normal"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              title={sortDir === 'desc' ? 'الترتيب: الأحدث أولاً — اضغط لعرض الأقدم أولاً' : 'الترتيب: الأقدم أولاً — اضغط لعرض الأحدث أولاً'}
            >
              {sortDir === 'desc' ? <ArrowDownWideNarrow /> : <ArrowUpNarrowWide />}
              {sortDir === 'desc' ? 'الأحدث أولاً' : 'الأقدم أولاً'}
            </ButtonGray>
            <ButtonGray variant="normal" onClick={handleNew} disabled={atCap}>
              <FilePlus2 />
              مسودة جديدة
            </ButtonGray>
          </div>
        </div>

        {error && <ErrorBox message={error} />}
        {corrupt > 0 && (
          <ErrorBox message={`تُركت ${corrupt} مسودات تالفة خارج القائمة — امسح الكل للتنظيف إن أردت`} />
        )}

        {loading ? (
          <Spinner label="جارِ التحميل..." />
        ) : entries.length === 0 ? (
          <EmptyState>لا توجد مسودات محلية — ابدأ فاتورة جديدة واحفظها بزر الحفظ لتظهر هنا</EmptyState>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary text-xs text-muted-foreground">
                  <th className="p-2">المسودة</th>
                  <th className="p-2 text-center">الأصناف</th>
                  <th className="p-2 text-center">آخر تعديل</th>
                  <th className="p-2 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {visibleEntries.map((e) => (
                  <tr key={e.id} className="border-b border-border/60 last:border-0">
                    <td className="p-2 font-medium text-foreground">{e.title}</td>
                    <td className="p-2 text-center">
                      <Badge tone="default">{itemsCount.get(e.id) ?? 0}</Badge>
                    </td>
                    <td className="p-2 text-center text-muted-foreground">{formatDate(e.updatedAt)}</td>
                    <td className="p-2">
                      <div className="flex items-center justify-center gap-3">
                        <button
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                          onClick={() => onOpenDraft(e.id)}
                        >
                          <FolderOpen className="size-4" />
                          فتح
                        </button>
                        <button
                          className="inline-flex items-center gap-1 text-destructive hover:underline"
                          onClick={() => handleDelete(e.id)}
                        >
                          <Trash2 className="size-4" />
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="rounded-lg border border-dashed border-border p-2 text-xs text-muted-foreground">
          تنبيه: هذه المسودات محلية على هذا الجهاز وقد تُفقد عند مسح بيانات التطبيق
          (الكاش) أو إعادة التثبيت — ولا تظهر على الأجهزة الأخرى.
        </p>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          {entries.length > 0 && (
            <Button variant="outline" onClick={handleClearAll}>
              مسح الكل
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            إغلاق
          </Button>
        </div>
      </div>
    </Modal>
  );
}
