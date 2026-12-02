import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, ErrorBox, Input, Modal, Select, Spinner } from '@/components/ui/ui';
import { useToast } from '@/components/ui/Toasts';
import { ProductSearchPicker } from './ProductSearchPicker';
import { ContactsSelector } from '@/components/selectors/ContactsSelector';
import { createSalesReturn, getInvoiceReturnLines, type InvoiceReturnLine } from '@/services/returnsService';
import { getSaleInvoice } from '@/services/salesService';
import { listAllWarehouses } from '@/services/warehousesService';
import { getBaseSalePrice, type ProductWithRelations } from '@/services/productsService';
import { formatNumber } from '@/lib/formatters';

interface LineRow {
  localKey: string;
  product_id: string;
  product_name: string | null;
  unit_id: string | null;
  unit_price: string;
  quantity: string;
  available: number;
  unit_id_editable: boolean;
}

export function ReturnForm({
  open,
  onClose,
  invoiceId = null,
  invoiceNumber = null,
  contactId = null,
}: {
  open: boolean;
  onClose: () => void;
  invoiceId?: string | null;
  invoiceNumber?: string | null;
  contactId?: string | null;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const isLinked = !!invoiceId;

  const [selectedContact, setSelectedContact] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'store_credit'>('cash');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: warehouses = [] } = useQuery({ queryKey: ['warehouses'], queryFn: listAllWarehouses });

  const { data: returnLines, isLoading: linesLoading } = useQuery({
    queryKey: ['invoice-return-lines', invoiceId],
    queryFn: () => getInvoiceReturnLines(invoiceId as string),
    enabled: isLinked && open,
  });

  const { data: invoiceInfo } = useQuery({
    queryKey: ['sale-invoice', invoiceId],
    queryFn: () => getSaleInvoice(invoiceId as string),
    enabled: isLinked && open,
  });

  useEffect(() => {
    if (open) {
      setSelectedContact(contactId ?? '');
      setWarehouseId('');
      setRefundMethod('cash');
      setNotes('');
      setFormError(null);
      if (!isLinked) {
        setLines([]);
      }
    }
  }, [open, isLinked, contactId]);

  useEffect(() => {
    if (isLinked && returnLines) {
      setLines(
        returnLines.map((rl) => ({
          localKey: crypto.randomUUID(),
          product_id: rl.product_id,
          product_name: rl.product_name,
          unit_id: rl.unit_id,
          unit_price: String(rl.unit_price),
          quantity: String(rl.available_quantity > 0 ? rl.available_quantity : 0),
          available: rl.available_quantity,
          unit_id_editable: false,
        }))
      );
    }
  }, [isLinked, returnLines]);

  const totals = useMemo(() => {
    let subtotal = 0;
    for (const l of lines) {
      subtotal += Number(l.quantity || 0) * Number(l.unit_price || 0);
    }
    return { subtotal, total: subtotal };
  }, [lines]);

  function addStandaloneLine(p: ProductWithRelations) {
    setLines((prev) => {
      if (prev.some((l) => l.product_id === p.id)) return prev;
      return [
        ...prev,
        {
          localKey: crypto.randomUUID(),
          product_id: p.id,
          product_name: p.name,
          unit_id: p.unit_id ?? null,
          unit_price: String(getBaseSalePrice(p)),
          quantity: '1',
          available: Number.MAX_SAFE_INTEGER,
          unit_id_editable: !isLinked,
        },
      ];
    });
  }

  function updateLine(key: string, patch: Partial<LineRow>) {
    setLines((prev) => prev.map((l) => (l.localKey === key ? { ...l, ...patch } : l)));
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.localKey !== key));
  }

  const mutation = useMutation({
    mutationFn: async () => {
      await createSalesReturn({
        original_sale_invoice_id: isLinked ? invoiceId : null,
        lines: lines.map((l) => ({
          product_id: l.product_id,
          unit_id: l.unit_id,
          quantity: Number(l.quantity) || 0,
          unit_price: isLinked ? undefined : Number(l.unit_price) || 0,
        })),
        contact_id: selectedContact || null,
        warehouse_id: isLinked ? undefined : warehouseId || null,
        refund_method: refundMethod,
        notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales-returns'] });
      qc.invalidateQueries({ queryKey: ['sales-invoices'] });
      qc.invalidateQueries({ queryKey: ['invoice-return-lines', invoiceId] });
      toast.success('تم تسجيل سند المرتجع وترحيل القيد');
      onClose();
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'خطأ في تسجيل المرتجع'),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!isLinked && !warehouseId) {
      setFormError('يجب اختيار المستودع للمرتجع المستقل');
      return;
    }
    if (lines.length === 0) {
      setFormError('أضف سطراً واحداً على الأقل');
      return;
    }
    if (lines.some((l) => Number(l.quantity) <= 0)) {
      setFormError('الكمية يجب أن تكون أكبر من صفر');
      return;
    }
    if (!isLinked && lines.some((l) => Number(l.quantity) > l.available)) {
      setFormError('الكمية تتجاوز المتاح للإرجاع');
      return;
    }
    if (refundMethod === 'store_credit' && !selectedContact) {
      setFormError('الرد كرصيد عميل يتطلب اختيار الزبون');
      return;
    }
    mutation.mutate();
  }

  return (
    <Modal open={open} onClose={onClose} title={isLinked ? `سند مرتجع من الفاتورة ${invoiceNumber ?? ''}` : 'سند مرتجع مستقل'} wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && <ErrorBox message={formError} />}

        {isLinked && invoiceInfo?.invoice.notes && (
          <p className="text-sm text-muted-foreground">بيان الفاتورة: {invoiceInfo.invoice.notes}</p>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">الزبون</span>
            <ContactsSelector mode="customer" value={selectedContact} onChange={setSelectedContact} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">طريقة الرد</span>
            <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as 'cash' | 'store_credit')}>
              <option value="cash">رد نقدي</option>
              <option value="store_credit">رصيد عميل (ذمم)</option>
            </Select>
          </label>
          {!isLinked && (
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">المستودع</span>
              <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                <option value="">اختر المستودع</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">ملاحظات</span>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" />
          </label>
        </div>

        {isLinked ? (
          linesLoading ? (
            <Spinner label="جارِ تحميل الأسطر..." />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="outline" onClick={() => setLines(returnLines?.map(prefillLine) ?? [])}>
                تحديد الكميات المتبقية
              </Button>
            </div>
          )
        ) : (
          <ProductSearchPicker onPick={addStandaloneLine} />
        )}

        {isLinked && (
          <p className="text-xs text-muted-foreground">
            المرتجع المرتبط يُرجع لنفس مستودع الفاتورة الأصلية، ويستعيد الهدايا بالتناسب مع الكمية المُرجعة.
          </p>
        )}

        {lines.length > 0 && (
          <Card className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="p-2">المنتج</th>
                  <th className="p-2">الكمية</th>
                  <th className="p-2">السعر/الوحدة</th>
                  <th className="p-2 text-center">قيمة الرد</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.localKey} className="border-b border-border/60 align-top last:border-0">
                    <td className="p-2">
                      <div className="font-medium text-foreground">{l.product_name ?? l.product_id}</div>
                      {l.available < Number.MAX_SAFE_INTEGER && (
                        <div className="text-xs text-muted-foreground">
                          متاح للإرجاع: <span className="font-medium">{formatNumber(l.available)}</span>
                        </div>
                      )}
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={l.quantity}
                        onChange={(e) => updateLine(l.localKey, { quantity: e.target.value })}
                        className="w-20"
                      />
                    </td>
                    <td className="p-2">
                      {l.unit_id_editable ? (
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          value={l.unit_price}
                          onChange={(e) => updateLine(l.localKey, { unit_price: e.target.value })}
                          className="w-24"
                        />
                      ) : (
                        <span className="text-muted-foreground">{formatNumber(Number(l.unit_price))}</span>
                      )}
                    </td>
                    <td className="p-2 text-center font-medium text-foreground">
                      {formatNumber(Number(l.quantity || 0) * Number(l.unit_price || 0))}
                    </td>
                    <td className="p-2 text-center">
                      <button type="button" onClick={() => removeLine(l.localKey)} className="text-destructive hover:underline">
                        إزالة
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            قيمة الرد: <span className="text-lg font-bold text-foreground">{formatNumber(totals.total)}</span>
            {refundMethod === 'store_credit' && ' (تُضاف كرصيد للزبون)'}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner label="جارِ الحفظ..." /> : 'حفظ سند المرتجع'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function prefillLine(rl: InvoiceReturnLine): LineRow {
  return {
    localKey: crypto.randomUUID(),
    product_id: rl.product_id,
    product_name: rl.product_name,
    unit_id: rl.unit_id,
    unit_price: String(rl.unit_price),
    quantity: String(rl.available_quantity > 0 ? rl.available_quantity : 0),
    available: rl.available_quantity,
    unit_id_editable: false,
  };
}