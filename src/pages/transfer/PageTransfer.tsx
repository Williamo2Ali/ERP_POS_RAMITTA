import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Eye, FolderOpen, Pencil, Plus, SendHorizonal, Trash2, Undo2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Input,
  Modal,
  Spinner,
} from '@/components/ui/ui';
import TextSearch from '@/components/Custom/TextSearch';
import TextSelect from '@/components/Custom/TextSelect';
import { useToast } from '@/components/ui/Toasts';
import { useAuthStore } from '@/stores/authStore';
import {
  canDeleteTransfer,
  deleteDraftTransfer,
  getTransfer,
  listAllWarehouses,
  listTransfers,
  postTransfer,
  reverseTransfer,
  type TransferStatus,
} from '@/services/warehousesService';
import { formatDate, formatNumber } from '@/lib/formatters';
import { TransferEditor } from './TransferEditor';
import ModalTransferDrafts from './ModalTransferDrafts';
import TransferOptions, {
  emptyTransportExpense,
  type TransportExpense,
} from './TransferOptions';
import { getMaxDrafts } from '@/services/subscriptionsService';
import { countDraftEntries } from './transferDrafts';

type EditorTarget =
  | { kind: 'db'; id: string }
  | { kind: 'local'; draftId: string | null };

const statusTone: Record<TransferStatus, 'default' | 'success' | 'danger'> = {
  draft: 'default',
  posted: 'success',
  void: 'danger',
};

const statusLabel: Record<TransferStatus, string> = {
  draft: 'مسودة',
  posted: 'مُرحّل',
  void: 'ملغي',
};

type StatusFilter = 'all' | TransferStatus;

export function PageTransfer() {
  const qc = useQueryClient();
  const toast = useToast();
  const role = useAuthStore((s) => s.profile?.role);
  const isManager = role === 'owner' || role === 'admin' || role === 'manager';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsTick, setDraftsTick] = useState(0);
  const draftsCount = useMemo(() => {
    try {
      return countDraftEntries();
    } catch {
      return 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftsTick, editor, draftsOpen]);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  /** التراجع = مسودة فاتورة مناقلة عكسية للمراجعة (لا حذف ولا إلغاء مباشر ولا ترحيل تلقائي) */
  const [reversing, setReversing] = useState<{
    id: string;
    number: string;
    reason: string;
  } | null>(null);
  /** أجور رحلة العودة (اختيارية) — تُحفظ على مسودة العكسية وتنشئ قيدها الخاص عند ترحيلها */
  const [reverseTransport, setReverseTransport] = useState<TransportExpense>(() => emptyTransportExpense());
  const [reverseTransportOpen, setReverseTransportOpen] = useState(false);
  const reverseTransportAmount = Number.parseFloat(reverseTransport.amount);
  const reverseTransportProblem =
    reverseTransport.amount.trim() === ''
      ? null
      : !Number.isFinite(reverseTransportAmount) || reverseTransportAmount <= 0
        ? 'مبلغ أجور العودة يجب أن يكون رقماً أكبر من صفر — أو اتركه فارغاً'
        : !reverseTransport.expenseAccount || !reverseTransport.creditAccount
          ? 'أجور العودة: اختر حساب المصروف والحساب الدائن — أو امسح المبلغ'
          : reverseTransport.expenseAccount.id === reverseTransport.creditAccount.id
            ? 'أجور العودة: حساب المصروف والحساب الدائن لا يجوز أن يكونا نفس الحساب'
            : null;
  const reverseTransportSummary =
    reverseTransportProblem !== null || reverseTransport.amount.trim() === ''
      ? 'بلا أجور عودة'
      : `أجور العودة: ${formatNumber(reverseTransportAmount)} — ${reverseTransport.expenseAccount?.name ?? ''}`;
  const [deleting, setDeleting] = useState<{
    id: string;
    number: string;
    lines: number;
    canDelete: boolean;
  } | null>(null);

  const { data: transfers = [], isLoading, isError, error } = useQuery({
    queryKey: ['stock-transfers'],
    queryFn: () => listTransfers(200),
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ['warehouses-all'],
    queryFn: () => listAllWarehouses(),
  });

  const warehouseName = useMemo(() => {
    const map = new Map(warehouses.map((w) => [w.id, w.name] as const));
    return (id: string) => map.get(id) ?? '—';
  }, [warehouses]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return transfers.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!term) return true;
      return (
        (t.voucher_number ?? '').toLowerCase().includes(term) ||
        warehouseName(t.from_warehouse_id).toLowerCase().includes(term) ||
        warehouseName(t.to_warehouse_id).toLowerCase().includes(term)
      );
    });
  }, [transfers, search, statusFilter, warehouseName]);

  const { data: details } = useQuery({
    queryKey: ['stock-transfer', detailsId],
    queryFn: () => getTransfer(detailsId as string),
    enabled: !!detailsId,
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['stock-transfers'] });
    qc.invalidateQueries({ queryKey: ['stock'] });
    qc.invalidateQueries({ queryKey: ['warehouse-stock'] });
  };

  const reverseMutation = useMutation({
    mutationFn: async () => {
      if (!reversing) return null;
      return reverseTransfer(reversing.id, reversing.reason, undefined, {
        amount: reverseTransport.amount.trim() === '' ? null : Number.parseFloat(reverseTransport.amount),
        expense_account_id: reverseTransport.expenseAccount?.id ?? null,
        credit_account_id: reverseTransport.creditAccount?.id ?? null,
        cost_center_id: reverseTransport.costCenterId || null,
      });
    },
    onSuccess: (newId) => {
      invalidateAll();
      setReversing(null);
      setDetailsId(null);
      if (newId) {
        qc.invalidateQueries({ queryKey: ['stock-transfer', newId] });
        toast.success('أُنشئت مسودة الفاتورة العكسية — راجعها ثم رحّلها صراحة');
        // العكسية تُعرض على المستخدم أولاً: تُفتح في المحرر كمسودة (لا ترحيل تلقائي)
        setEditor({ kind: 'db', id: newId });
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذّر إنشاء الفاتورة العكسية'),
  });

  /** تقرير الحذف من الخادم قبل التنفيذ — لا حذف لفاتورة مرحّلة إطلاقاً */
  const deleteDraftMutation = useMutation({
    mutationFn: async (id: string) => {
      const report = await canDeleteTransfer(id);
      if (!report.can_delete) {
        throw new Error(
          report.reversal_voucher
            ? `الفاتورة معكوسة بفاتورة ${report.reversal_voucher} — لا يجوز حذفها حفاظاً على تسلسل السجل`
            : `لا يمكن حذف فاتورة بحالة «${report.status}» — الحذف متاح للمسودات فقط`
        );
      }
      await deleteDraftTransfer(id);
    },
    onSuccess: () => {
      invalidateAll();
      toast.success('تم حذف المسودة');
      setDetailsId(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذّر حذف المسودة'),
  });

  const postMutation = useMutation({
    mutationFn: (id: string) => postTransfer(id),
    onSuccess: () => {
      invalidateAll();
      toast.success('تم ترحيل فاتورة المناقلة');
      qc.invalidateQueries({ queryKey: ['stock-transfer', detailsId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذّر الترحيل'),
  });

  function closeEditor() {
    setEditor(null);
    setDraftsTick((t) => t + 1);
    invalidateAll();
  }

  /** زر «مناقلة جديدة»: يمنع عند بلوغ حد الخطة ويوجّه للمودال بدل الكتابة فوق القديمة */
  async function handleNewTransfer() {
    try {
      const [max, count] = [await getMaxDrafts(), countDraftEntries()];
      if (count >= max) {
        toast.error(`بلغت حد خطتك (${max} مسودات) — رحّل أو احذف مسودة من مسوداتي، أو رقِّ خطتك`);
        setDraftsOpen(true);
        return;
      }
    } catch {
      // عند تعذّر الفحص يُفتح المحرر والحد يُطبَّق عند أول حفظ تلقائي
    }
    setEditor({ kind: 'local', draftId: null });
  }

  if (editor) {
    return (
      <TransferEditor
        key={editor.kind === 'db' ? editor.id : (editor.draftId ?? 'new')}
        transferId={editor.kind === 'db' ? editor.id : null}
        draftId={editor.kind === 'local' ? editor.draftId : undefined}
        warehouses={warehouses}
        onClose={closeEditor}
        onNew={() => setEditor({ kind: 'local', draftId: null })}
      />
    );
  }

  return (
    <div className="p-3 sm:p-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
              <ArrowLeftRight className="size-6" />
              فواتير المناقلة
            </h1>
            <p className="text-sm text-muted-foreground">نقل البضائع بين المستودعات — مسودة ثم ترحيل</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDraftsOpen(true)}>
              <FolderOpen className="size-4" />
              مسوداتي ({draftsCount})
            </Button>
            <Button onClick={() => void handleNewTransfer()}>
              <Plus className="size-4" />
              مناقلة جديدة
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-52 flex-1">
            <TextSearch
              className="w-full"
              value={search}
              onChange={setSearch}
              onSearch={() => {}}
              onClear={() => setSearch('')}
              searching={search !== ''}
              placeholder="ابحث برقم الفاتورة أو اسم المستودع..."
            />
          </div>
          <div className="w-[30%] min-w-44">
            <TextSelect
              className="w-full"
              value={statusFilter}
              items={[
                { id: 'all', content: 'كل الحالات' },
                { id: 'draft', content: 'مسودة' },
                { id: 'posted', content: 'مُرحّل' },
                { id: 'void', content: 'ملغي' },
              ]}
              onItemChanged={(item) => setStatusFilter(item.id as StatusFilter)}
            />
          </div>
        </div>

        {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب البيانات'} />}
        {isLoading ? (
          <Spinner label="جارِ التحميل..." />
        ) : filtered.length === 0 ? (
          <EmptyState>
            {transfers.length === 0
              ? 'لا توجد مناقلات بعد — أنشئ أول فاتورة مناقلة بين المستودعات'
              : 'لا توجد نتائج مطابقة'}
          </EmptyState>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-right text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary text-xs font-semibold text-muted-foreground">
                  <th className="whitespace-nowrap p-3">الرقم</th>
                  <th className="whitespace-nowrap p-3">التاريخ</th>
                  <th className="p-3">من</th>
                  <th className="p-3">إلى</th>
                  <th className="p-3 text-center">الأصناف</th>
                  <th className="p-3 text-center">الحالة</th>
                  <th className="p-3">البيان</th>
                  {/* عمود الإجراءات يبقى دائماً آخر عمود — لا تضف أعمدة بعده */}
                  <th className="p-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => (
                  <tr key={t.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
                    <td className="whitespace-nowrap p-3 font-medium" dir="ltr">{t.voucher_number ?? '—'}</td>
                    <td className="whitespace-nowrap p-3 text-muted-foreground">{formatDate(t.date)}</td>
                    <td className="p-3">{warehouseName(t.from_warehouse_id)}</td>
                    <td className="p-3">{warehouseName(t.to_warehouse_id)}</td>
                    <td className="p-3 text-center">{formatNumber(t.lines_count)}</td>
                    <td className="p-3 text-center">
                      <Badge tone={statusTone[t.status]}>{statusLabel[t.status]}</Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex max-w-[260px] flex-col gap-1">
                        {t.reversal_of_id && (
                          <Badge tone="warning" className="w-fit">فاتورة عكسية</Badge>
                        )}
                        {t.reversed_at && (
                          <Badge tone="danger" className="w-fit">
                            فاتورة معكوسة{t.reversal_voucher ? ` بـ ${t.reversal_voucher}` : ''}
                          </Badge>
                        )}
                        {t.status === 'void' && t.void_reason && (
                          <span className="block max-w-[260px] truncate text-xs text-destructive" title={t.void_reason}>
                            {t.void_reason}
                          </span>
                        )}
                        {!t.reversal_of_id && !t.reversed_at && t.notes && (
                          <span className="block max-w-[260px] truncate text-xs text-muted-foreground" title={t.notes}>
                            {t.notes}
                          </span>
                        )}
                        {!t.reversal_of_id && !t.reversed_at && !t.notes && !(t.status === 'void' && t.void_reason) && (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </td>
                    {/* عمود الإجراءات (آخر عمود) */}
                    <td className="p-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailsId(t.id)}
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-50"
                          title="عرض"
                          aria-label="عرض"
                        >
                          <Eye className="size-[18px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditor({ kind: 'db', id: t.id })}
                          className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary hover:text-white disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-50"
                          title={t.status === 'draft' ? 'تعديل' : 'التعديل متاح للمسودات فقط'}
                          aria-label="تعديل"
                          disabled={t.status !== 'draft'}
                        >
                          <Pencil className="size-[18px]" />
                        </button>
                        <button
                          type="button"
                          className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary hover:text-white disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-50"
                          title={
                            t.status !== 'draft'
                              ? 'الترحيل متاح للمسودات فقط'
                              : t.lines_count === 0
                                ? 'الفاتورة بلا أصناف — أضف صنفاً قبل الترحيل'
                                : 'ترحيل'
                          }
                          aria-label="ترحيل"
                          disabled={t.status !== 'draft' || t.lines_count === 0 || postMutation.isPending}
                          onClick={() => postMutation.mutate(t.id)}
                        >
                          <SendHorizonal className="size-[18px]" />
                        </button>
                        <button
                          type="button"
                          className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive hover:text-white disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-50"
                          title={t.status === 'draft' ? 'حذف' : 'الحذف متاح للمسودات فقط'}
                          aria-label="حذف"
                          disabled={t.status !== 'draft'}
                          onClick={() => setDeleting({ id: t.id, number: t.voucher_number ?? '', lines: t.lines_count, canDelete: true })}
                        >
                          <Trash2 className="size-[18px]" />
                        </button>
                        <button
                          type="button"
                          className="rounded-md p-1.5 text-emerald-700 transition-colors hover:bg-emerald-700 hover:text-white disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-50"
                          title={
                            t.status !== 'posted'
                              ? 'العكس متاح للفواتير المرحّلة فقط'
                              : !isManager
                                ? 'العكس متاح للمدير فقط'
                                : t.reversed_at
                                  ? 'الفاتورة معكوسة بالفعل'
                                  : t.reversal_of_id
                                    ? 'هذه فاتورة عكسية — لا يمكن عكسها'
                                    : 'فاتورة عكسية'
                          }
                          aria-label="فاتورة عكسية"
                          disabled={t.status !== 'posted' || !isManager || !!t.reversed_at || !!t.reversal_of_id}
                          onClick={() => {
                            setReverseTransport(emptyTransportExpense());
                            setReversing({ id: t.id, number: t.voucher_number ?? '', reason: '' });
                          }}
                        >
                          <Undo2 className="size-[18px]" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {detailsId && (
        <Modal open onClose={() => setDetailsId(null)} title={`فاتورة المناقلة ${details?.voucher_number ?? ''}`} wide>
          {!details ? (
            <Spinner label="جارِ التحميل..." />
          ) : (
            <div className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <p><span className="text-muted-foreground">من: </span>{warehouseName(details.from_warehouse_id)}</p>
                <p><span className="text-muted-foreground">إلى: </span>{warehouseName(details.to_warehouse_id)}</p>
                <p><span className="text-muted-foreground">التاريخ: </span>{formatDate(details.date)}</p>
                <p>
                  <span className="text-muted-foreground">الحالة: </span>
                  <Badge tone={statusTone[details.status]}>{statusLabel[details.status]}</Badge>
                </p>
              </div>
              {details.reversed_at && (
                <p className="text-muted-foreground">
                  معكوسة بتاريخ {formatDate(details.reversed_at)} — لا يمكن تعديل هذه الفاتورة أو حذفها
                </p>
              )}
              {details.reversal_of_id && (
                <p className="text-muted-foreground">هذه فاتورة مناقلة عكسية مرتبطة بفاتورة أخرى</p>
              )}
              {details.notes && <p><span className="text-muted-foreground">ملاحظات: </span>{details.notes}</p>}
              {details.status === 'void' && details.void_reason && (
                <ErrorBox message={`سبب الإلغاء: ${details.void_reason}`} />
              )}
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-border bg-secondary text-xs text-muted-foreground">
                      <th className="p-2">الصنف</th>
                      <th className="p-2 text-center">الكمية</th>
                    </tr>
                  </thead>
                  <tbody>
                    {details.lines.map((l) => (
                      <tr key={l.id} className="border-b border-border/60 last:border-0">
                        <td className="p-2 font-medium text-foreground">{l.product_name}</td>
                        <td className="p-2 text-center">{formatNumber(l.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
                {details.status === 'draft' && (
                  <>
                    <Button variant="outline" onClick={() => { setDetailsId(null); setEditor({ kind: 'db', id: details.id }); }}>
                      تعديل المسودة
                    </Button>
                    <Button
                      onClick={() => postMutation.mutate(details.id)}
                      disabled={postMutation.isPending || details.lines.length === 0}
                      title={details.lines.length === 0 ? 'الفاتورة بلا أصناف — أضف صنفاً قبل الترحيل' : undefined}
                    >
                      {postMutation.isPending ? 'جارِ الترحيل...' : 'ترحيل الفاتورة'}
                    </Button>
                  </>
                )}
                {details.status === 'posted' && isManager && !details.reversed_at && !details.reversal_of_id && (
                  <Button
                    variant="danger"
                    onClick={() => {
                      setReverseTransport(emptyTransportExpense());
                      setReversing({ id: details.id, number: details.voucher_number ?? '', reason: '' });
                    }}
                  >
                    فاتورة عكسية
                  </Button>
                )}
                <Button variant="outline" onClick={() => setDetailsId(null)}>إغلاق</Button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {reversing && (
        <Modal open onClose={() => setReversing(null)} title={`فاتورة مناقلة عكسية — ${reversing.number}`}>
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              لا تُحذف الفاتورة ولا تُعدَّل حفاظاً على سلامة سجل التدقيق. التراجع يتم بإنشاء
              <span className="font-medium"> مسودة فاتورة مناقلة عكسية </span>
              ترجع الكميات من المستودع المستقبل إلى المصدر.
              <span className="font-medium"> ستُفتح المسودة أمامك للمراجعة أولاً — لا شيء يُرحَّل تلقائياً. </span>
              الفاتورة الأصلية تبقى مرحّلة وتُوسم «معكوسة» فقط بعد ترحيل العكسية صراحةً.
            </p>
            <ErrorBox message="تنبيه أجور النقل: قيد أجور الفاتورة الأصلية يبقى كما هو ولن يُعكس (مصروف مدفوع). إن تطلبت رحلة العودة أجوراً جديدة أدخلها أدناه لتنشئ قيدها الخاص عند الترحيل — وإلا اتركها فارغة." />
            <ErrorBox message="إن كان رصيد المستودع المستقبل غير كافٍ (البضاعة مُباعة) سيرفض النظام العكس — عالج العجز بفاتورة مبيعات أو قيد جري أولاً." />
            <Input
              value={reversing.reason}
              onChange={(e) => setReversing((v) => (v ? { ...v, reason: e.target.value } : v))}
              placeholder="سبب العكس... (إجباري، مثال: نقل إلى مستودع خطأ)"
            />
            <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
              <span className="text-muted-foreground">{reverseTransportSummary}</span>
              <Button variant="outline" onClick={() => setReverseTransportOpen(true)}>
                أجور رحلة العودة (اختياري)
              </Button>
            </div>
            {reverseTransportProblem && <ErrorBox message={reverseTransportProblem} />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReversing(null)}>تراجع</Button>
              <Button
                variant="danger"
                disabled={!reversing.reason.trim() || reverseTransportProblem !== null || reverseMutation.isPending}
                onClick={() => reverseMutation.mutate()}
              >
                {reverseMutation.isPending ? 'جارِ إنشاء مسودة العكسية...' : 'إنشاء مسودة العكسية للمراجعة'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      <TransferOptions
        open={reverseTransportOpen}
        value={reverseTransport}
        onChange={setReverseTransport}
        onClose={() => setReverseTransportOpen(false)}
      />

      {deleting && (
        <Modal open onClose={() => setDeleting(null)} title={`حذف المسودة ${deleting.number}`}>
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              ستُحذف الفاتورة مع سطورها ({deleting.lines} صنف) نهائياً. لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)}>تراجع</Button>
              <Button
                variant="danger"
                disabled={deleteDraftMutation.isPending}
                onClick={() => {
                  const id = deleting.id;
                  setDeleting(null);
                  deleteDraftMutation.mutate(id);
                }}
              >
                {deleteDraftMutation.isPending ? 'جارِ الحذف...' : 'تأكيد الحذف'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      <ModalTransferDrafts
        open={draftsOpen}
        onClose={() => {
          setDraftsOpen(false);
          setDraftsTick((t) => t + 1);
        }}
        onOpenDraft={(id) => {
          setDraftsOpen(false);
          setEditor({ kind: 'local', draftId: id });
        }}
        onNewDraft={() => {
          setDraftsOpen(false);
          setEditor({ kind: 'local', draftId: null });
        }}
      />
    </div>
  );
}

export default PageTransfer;
