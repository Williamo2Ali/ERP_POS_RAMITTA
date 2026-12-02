import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, EmptyState, ErrorBox, Input, Spinner } from '@/components/ui/ui';
import { listSalesReturns } from '@/services/returnsService';
import { formatNumber, formatDate } from '@/lib/formatters';
import { ReturnForm } from './ReturnForm';

export function Returns() {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const { data: returns = [], isLoading, isError, error } = useQuery({
    queryKey: ['sales-returns'],
    queryFn: () => listSalesReturns(200),
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return returns;
    return returns.filter(
      (r) =>
        r.invoice_number.toLowerCase().includes(term) ||
        (r.contact_name ?? '').toLowerCase().includes(term) ||
        (r.original_invoice_number ?? '').toLowerCase().includes(term)
    );
  }, [returns, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">سندات المرتجعات</h1>
          <p className="text-sm text-muted-foreground">مرتجعات البيع — مرتبطة بفواتير أو مستقلة</p>
        </div>
        <button
          className="text-primary hover:underline"
          onClick={() => setFormOpen(true)}
        >
          + سند مرتجع مستقل
        </button>
      </div>

      <div className="min-w-52 max-w-md">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث برقم السند أو الفاتورة الأصلية أو الزبون..."
        />
      </div>

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب البيانات'} />}
      {isLoading ? (
        <Spinner label="جارِ التحميل..." />
      ) : filtered.length === 0 ? (
        <EmptyState>{returns.length === 0 ? 'لا توجد سندات مرتجعات بعد.' : 'لا توجد نتائج مطابقة'}</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="p-3">رقم السند</th>
                <th className="p-3">التاريخ</th>
                <th className="p-3">الزبن</th>
                <th className="p-3 text-center">قيمة الرد</th>
                <th className="p-3 text-center">الطريقة</th>
                <th className="p-3 text-center">المرجع</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b border-border/60 last:border-0">
                  <td className="p-3 font-medium" dir="ltr">{r.invoice_number}</td>
                  <td className="p-3 text-muted-foreground">{formatDate(r.return_date)}</td>
                  <td className="p-3">{r.contact_name ?? '—'}</td>
                  <td className="p-3 text-center">{formatNumber(r.total)}</td>
                  <td className="p-3 text-center">
                    <Badge tone={r.refund_method === 'store_credit' ? 'warning' : 'default'}>
                      {r.refund_method === 'store_credit' ? 'رصيد عميل' : 'رد نقدي'}
                    </Badge>
                  </td>
                  <td className="p-3 text-center">
                    {r.original_invoice_number ? (
                      <span className="text-muted-foreground" dir="ltr">{r.original_invoice_number}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">مستقل</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {formOpen && (
        <ReturnForm
          open={formOpen}
          onClose={() => setFormOpen(false)}
          invoiceId={null}
          invoiceNumber={null}
          contactId={null}
        />
      )}
    </div>
  );
}