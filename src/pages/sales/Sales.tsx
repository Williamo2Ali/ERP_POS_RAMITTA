import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Modal, Spinner } from '@/components/ui/ui';
import TextSearch from '@/components/Custom/TextSearch';
import TextSelect from '@/components/Custom/TextSelect';
import { useToast } from '@/components/ui/Toasts';
import { getSaleInvoice, listSalesInvoices, voidSaleInvoice, type SaleInvoiceWithLines, type SaleInvoiceListItem } from '@/services/salesService';
import { formatNumber, formatDate } from '@/lib/formatters';
import type { Database } from '@/types/database.types';
import PageSales from './PageSales';
import ModalSalesDrafts from './ModalSalesDrafts';
import { getMaxDrafts } from '@/services/subscriptionsService';
import { countSalesDraftEntries } from './salesDrafts';
import { ReturnForm } from './ReturnForm';

const statusTone: Record<SaleInvoiceListItem['status'], 'default' | 'success' | 'danger' | 'warning'> = {
  draft: 'default',
  posted: 'success',
  void: 'danger',
  refunded: 'warning',
};

const statusLabel: Record<SaleInvoiceListItem['status'], string> = {
  draft: 'مسودة',
  posted: 'مُرحّلة',
  void: 'ملغاة',
  refunded: 'مُرجع جزئياً',
};

type StatusFilter = 'all' | SaleInvoiceListItem['status'];

export function Sales() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [editor, setEditor] = useState<{ draftId: string | null } | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsTick, setDraftsTick] = useState(0);
  const draftsCount = useMemo(() => {
    try {
      return countSalesDraftEntries();
    } catch {
      return 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftsTick, editor, draftsOpen]);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [returnTarget, setReturnTarget] = useState<{ id: string; number: string; contact_id: string | null } | null>(null);
  const [voiding, setVoiding] = useState<{ id: string; number: string; reason: string } | null>(null);

  const { data: invoices = [], isLoading, isError, error } = useQuery({
    queryKey: ['sales-invoices'],
    queryFn: () => listSalesInvoices(200),
  });

  const { data: details } = useQuery({
    queryKey: ['sale-invoice', detailsId],
    queryFn: () => getSaleInvoice(detailsId as string),
    enabled: !!detailsId,
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return invoices.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (!term) return true;
      return (
        i.invoice_number.toLowerCase().includes(term) ||
        (i.contact_name ?? '').toLowerCase().includes(term)
      );
    });
  }, [invoices, search, statusFilter]);

  const voidMutation = useMutation({
    mutationFn: async () => {
      if (!voiding) return;
      await voidSaleInvoice(voiding.id, voiding.reason);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales-invoices'] });
      toast.success('تم إلغاء الفاتورة واسترداد المبلغ المدفوع');
      setVoiding(null);
      setDetailsId(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذّر إلغاء الفاتورة'),
  });

  function closeEditor() {
    setEditor(null);
    setDraftsTick((t) => t + 1);
  }

  /** زر «فاتورة جديدة»: يمنع عند بلوغ حد الخطة ويوجّه للمودال بدل الكتابة فوق القديمة */
  async function handleNewInvoice() {
    try {
      const [max, count] = [await getMaxDrafts(), countSalesDraftEntries()];
      if (count >= max) {
        toast.error(`بلغت حد خطتك (${max} مسودات) — احذف مسودة من مسوداتي، أو رقِّ خطتك`);
        setDraftsOpen(true);
        return;
      }
    } catch {
      // عند تعذّر الفحص يُفتح المحرر والحد يُطبَّق عند أول حفظ صريح
    }
    setEditor({ draftId: null });
  }

  return editor ? (
    <PageSales
      key={editor.draftId ?? 'new'}
      draftId={editor.draftId}
      onClose={closeEditor}
    />
  ) : (
    <div className="p-3 sm:p-6">
      <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">فواتير المبيعات</h1>
          <p className="text-sm text-muted-foreground">إصدار الفواتير، إرجاع البضاعة، وإلغاء الأخطاء</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setDraftsOpen(true)}>
            <FolderOpen className="size-4" />
            مسوداتي ({draftsCount})
          </Button>
          <Button onClick={() => void handleNewInvoice()}>+ فاتورة جديدة</Button>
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
            placeholder="ابحث برقم الفاتورة أو اسم الزبون..."
          />
        </div>
        <div className="w-[30%] min-w-44">
          <TextSelect
            className="w-full"
            value={statusFilter}
            items={[
              { id: 'all', content: 'كل الحالات' },
              { id: 'draft', content: 'مسودة' },
              { id: 'posted', content: 'مُرحّلة' },
              { id: 'void', content: 'ملغاة' },
              { id: 'refunded', content: 'مُرجع جزئياً' },
            ]}
            onItemChanged={(item) => setStatusFilter(item.id as StatusFilter)}
          />
        </div>
      </div>

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب البيانات'} />}
      {isLoading ? (
        <Spinner label="جارِ التحميل..." />
      ) : filtered.length === 0 ? (
        <EmptyState>{invoices.length === 0 ? 'لا توجد فواتير بعد. أنشئ أول فاتورة بيع.' : 'لا توجد نتائج مطابقة'}</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="p-3">الرقم</th>
                <th className="p-3">التاريخ</th>
                <th className="p-3">الزبون</th>
                <th className="p-3 text-center">الإجمالي</th>
                <th className="p-3 text-center">المدفوع</th>
                <th className="p-3 text-center">الحالة</th>
                <th className="p-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv) => (
                <tr key={inv.id} className="border-b border-border/60 last:border-0">
                  <td className="p-3 font-medium" dir="ltr">{inv.invoice_number}</td>
                  <td className="p-3 text-muted-foreground">{formatDate(inv.date)}</td>
                  <td className="p-3">{inv.contact_name ?? 'عميل نقدي'}</td>
                  <td className="p-3 text-center">{formatNumber(inv.total)}</td>
                  <td className="p-3 text-center">{formatNumber(inv.paid_amount)}</td>
                  <td className="p-3 text-center">
                    <Badge tone={statusTone[inv.status]}>{statusLabel[inv.status]}</Badge>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
                      <button className="text-primary hover:underline" onClick={() => setDetailsId(inv.id)}>
                        عرض
                      </button>
                      {inv.status === 'posted' && (
                        <>
                          <button
                            className="text-primary hover:underline"
                            onClick={() => setReturnTarget({ id: inv.id, number: inv.invoice_number, contact_id: inv.contact_id })}
                          >
                            مرتجع
                          </button>
                          <button
                            className="text-destructive hover:underline"
                            onClick={() => setVoiding({ id: inv.id, number: inv.invoice_number, reason: '' })}
                          >
                            إلغاء
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {returnTarget && (
        <ReturnForm
          open={!!returnTarget}
          onClose={() => setReturnTarget(null)}
          invoiceId={returnTarget.id}
          invoiceNumber={returnTarget.number}
          contactId={returnTarget.contact_id}
        />
      )}

      {details && <InvoiceDetails details={details} onClose={() => setDetailsId(null)} />}

      {voiding && (
        <Modal open onClose={() => setVoiding(null)} title={`إلغاء الفاتورة ${voiding.number}`}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              سيُعاد المبلغ المدفوع للزبون ويُعكس القيد بالكامل. اكتب سبب الإلغاء.
            </p>
            <Input
              value={voiding.reason}
              onChange={(e) => setVoiding((v) => (v ? { ...v, reason: e.target.value } : v))}
              placeholder="سبب الإلغاء..."
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setVoiding(null)}>
                تراجع
              </Button>
              <Button
                variant="danger"
                disabled={!voiding.reason.trim() || voidMutation.isPending}
                onClick={() => voidMutation.mutate()}
              >
                تأكيد الإلغاء
              </Button>
            </div>
          </div>
        </Modal>
      )}
      <ModalSalesDrafts
        open={draftsOpen}
        onClose={() => {
          setDraftsOpen(false);
          setDraftsTick((t) => t + 1);
        }}
        onOpenDraft={(id) => {
          setDraftsOpen(false);
          setEditor({ draftId: id });
        }}
        onNewDraft={() => {
          setDraftsOpen(false);
          setEditor({ draftId: null });
        }}
      />
      </div>
    </div>
  );
}

function InvoiceDetails({ details, onClose }: { details: SaleInvoiceWithLines; onClose: () => void }) {
  const inv = details.invoice;
  return (
    <Modal open onClose={onClose} title={`فاتورة ${inv.invoice_number}`} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div>
            <div className="text-xs text-muted-foreground">التاريخ</div>
            <div className="font-medium">{formatDate(inv.date)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">الزبون</div>
            <div className="font-medium">{inv.contact_name ?? 'عميل نقدي'}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">الحالة</div>
            <Badge tone={statusTone[inv.status]}>{statusLabel[inv.status]}</Badge>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">طريقة الدفع</div>
            <div className="font-medium">{inv.payment_method ? paymentLabel(inv.payment_method) : '—'}</div>
          </div>
        </div>

        {inv.notes && <p className="text-sm text-muted-foreground">{inv.notes}</p>}

        <table className="w-full text-right text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="p-2">المنتج</th>
              <th className="p-2 text-center">الكمية</th>
              <th className="p-2 text-center">هدية</th>
              <th className="p-2 text-center">السعر</th>
              <th className="p-2 text-center">خصم</th>
              <th className="p-2 text-center">الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {details.lines.map((line) => (
              <tr key={line.id} className="border-b border-border/60 last:border-0">
                <td className="p-2">{line.product_name ?? line.product_id}</td>
                <td className="p-2 text-center">{formatNumber(Number(line.quantity))}</td>
                <td className="p-2 text-center">{formatNumber(Number(line.gift_qty))}</td>
                <td className="p-2 text-center">{formatNumber(Number(line.unit_price))}</td>
                <td className="p-2 text-center">{formatNumber(Number(line.discount_amount))}</td>
                <td className="p-2 text-center">{formatNumber(Number(line.total_price))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="space-y-1 text-left text-sm">
          <div className="text-muted-foreground">
            الإجمالي قبل الخصم: <span className="font-medium text-foreground">{formatNumber(Number(inv.subtotal))}</span>
          </div>
          <div className="text-muted-foreground">
            الخصومات: <span className="font-medium text-foreground">{formatNumber(Number(inv.discount_total))}</span>
          </div>
          <div className="text-lg font-bold text-foreground">
            الصافي: {formatNumber(Number(inv.total))}
          </div>
          <div className="text-muted-foreground">
            المدفوع: {formatNumber(Number(inv.paid_amount))}
            {Number(inv.total) - Number(inv.paid_amount) > 0 && (
              <span className="text-warning"> — رصيد مستحق {formatNumber(Number(inv.total) - Number(inv.paid_amount))}</span>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function paymentLabel(m: Database['public']['Enums']['payment_method']): string {
  switch (m) {
    case 'cash':
      return 'نقدي';
    case 'card':
      return 'كارت';
    case 'bank_transfer':
      return 'تحويل بنكي';
    case 'credit':
      return 'آجل';
  }
}