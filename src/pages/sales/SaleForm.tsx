import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ErrorBox, Input, Modal, Select, Spinner } from '@/components/ui/ui';
import { useToast } from '@/components/ui/Toasts';
import { ProductSearchPicker } from './ProductSearchPicker';
import { listCurrencies } from '@/services/currenciesService';
import { listAllWarehouses } from '@/services/warehousesService';
import { listUnits } from '@/services/unitsService';
import {
  getSaleInvoice,
  getStockForWarehouse,
  listPriceLevels,
  listSalesInvoices,
  processSale,
  voidSaleInvoice,
} from '@/services/salesService';
import { getBaseSalePrice, listProductsByIds, type ProductWithRelations } from '@/services/productsService';
import { listContacts } from '@/services/contactsService';
import { formatNumber } from '@/lib/formatters';
import type { Database } from '@/types/database.types';

type PaymentMode = 'credit' | 'cash' | 'partial';

interface EditableLine {
  localKey: string;
  product: ProductWithRelations;
  unit_id: string;
  quantity: string;
  gift_qty: string;
  unit_price: string;
  discountAmount: string;
  discountPercent: string;
}

interface ViewLine {
  id: string;
  product_id: string;
  product_name: string | null;
  unit_id: string | null;
  quantity: number;
  gift_qty: number;
  unit_price: number;
  discount_amount: number;
  total_price: number;
}

interface DocLine {
  name: string;
  qty: number;
  gift: number;
  price: number;
  discount: number;
  total: number;
}

const PRINT_RULES = `
@media print {
  body * { visibility: hidden; }
  #print-doc, #print-doc * { visibility: visible; }
  #print-doc { position: absolute !important; top: 0; left: 0; width: 100%; margin: 0; padding: 12px; background: #fff; }
  #print-doc .no-print { display: none !important; }
}
`;

function money(v: string | number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fmt(n: number): string {
  return formatNumber(n);
}

function computeLineDiscount(l: EditableLine): number {
  const amt = money(l.discountAmount);
  if (amt > 0) return amt;
  const pct = money(l.discountPercent);
  if (pct > 0) return money(l.quantity) * money(l.unit_price) * (pct / 100);
  return 0;
}

function toDateInput(iso?: string | null): string {
  return iso ? iso.slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function unitFactor(p: ProductWithRelations, unitId: string): number {
  const row = p.product_units?.find((u) => u.unit_id === unitId);
  return row && money(row.factor) > 0 ? money(row.factor) : 1;
}

function defaultUnitIdOf(p: ProductWithRelations): string {
  return p.product_units?.find((u) => u.is_default)?.unit_id ?? p.unit_id ?? '';
}

function productUnitOptions(p: ProductWithRelations): { unit_id: string; name: string }[] {
  const opts: { unit_id: string; name: string }[] = [];
  const ordered = [...(p.product_units ?? [])].sort(
    (a, b) => Number(!!b.is_default) - Number(!!a.is_default) || Number(!!b.is_base) - Number(!!a.is_base)
  );
  if (ordered.length) {
    for (const pu of ordered) {
      opts.push({ unit_id: pu.unit_id, name: pu.unit?.name ?? pu.unit?.abbreviation ?? pu.unit_id });
    }
  } else if (p.unit_id) {
    opts.push({ unit_id: p.unit_id, name: p.unit?.name ?? p.unit?.abbreviation ?? p.unit_id });
  }
  if (opts.length === 0) opts.push({ unit_id: '', name: 'بدون وحدة' });
  return opts;
}

function paymentMethodLabel(m: Database['public']['Enums']['payment_method'] | null): string {
  switch (m) {
    case 'cash':
      return 'نقدي';
    case 'card':
      return 'كارت';
    case 'bank_transfer':
      return 'تحويل بنكي';
    case 'credit':
      return 'آجل';
    default:
      return '—';
  }
}

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="w-20 shrink-0">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </label>
  );
}

function TotalCell({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-border p-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input readOnly value={fmt(value)} className="h-9 w-full bg-secondary/30 text-center text-base font-semibold text-foreground" />
    </div>
  );
}

function ActionButton({ children, onClick, disabled, danger }: { children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? 'text-destructive hover:bg-destructive/10' : 'text-foreground hover:bg-accent'
      }`}
    >
      {children}
    </button>
  );
}

export function SaleForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();

  const pickerRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<'edit' | 'view'>('edit');
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [loadedNumber, setLoadedNumber] = useState('');
  const [viewMethodLabel, setViewMethodLabel] = useState('');

  const [customerId, setCustomerId] = useState('');
  const [currencyId, setCurrencyId] = useState('');
  const [exchangeRate, setExchangeRate] = useState('1.0000');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('credit');
  const [received, setReceived] = useState('');
  const [date, setDate] = useState(toDateInput());
  const [notes, setNotes] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [priceLevelId, setPriceLevelId] = useState('');
  const [secrecy, setSecrecy] = useState(false);

  const [lines, setLines] = useState<EditableLine[]>([]);
  const [viewLines, setViewLines] = useState<ViewLine[]>([]);
  const [viewTotals, setViewTotals] = useState({ subtotal: 0, discount: 0, gifts: 0, total: 0 });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [customerSearchOpen, setCustomerSearchOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<{ id: string; number: string; reason: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: warehouses = [] } = useQuery({ queryKey: ['warehouses'], queryFn: listAllWarehouses, enabled: open });
  const { data: currencies = [] } = useQuery({ queryKey: ['currencies'], queryFn: listCurrencies, enabled: open });
  const { data: priceLevels = [] } = useQuery({ queryKey: ['price-levels'], queryFn: listPriceLevels, enabled: open });
  const { data: units = [] } = useQuery({ queryKey: ['units-all'], queryFn: () => listUnits(true), enabled: open });
  const { data: navInvoices = [] } = useQuery({ queryKey: ['sales-invoices-nav'], queryFn: () => listSalesInvoices(200), enabled: open });

  const { data: stock = {} } = useQuery({
    queryKey: ['warehouse-stock', warehouseId],
    queryFn: () => getStockForWarehouse(warehouseId),
    enabled: open && mode === 'edit' && !!warehouseId,
  });

  const { data: customerName } = useQuery({
    queryKey: ['contact-name', customerId],
    queryFn: async () => {
      const rows = await listContacts('customer');
      return rows.find((c) => c.id === customerId)?.name ?? null;
    },
    enabled: open && !!customerId,
  });

  function resetForm() {
    setMode('edit');
    setLoadedId(null);
    setLoadedNumber('');
    setViewMethodLabel('');
    setCustomerId('');
    setExchangeRate('1.0000');
    setPaymentMode('credit');
    setReceived('');
    setDate(toDateInput());
    setNotes('');
    setWarehouseId('');
    setPriceLevelId('');
    setLines([]);
    setViewLines([]);
    setViewTotals({ subtotal: 0, discount: 0, gifts: 0, total: 0 });
    setSelectedKey(null);
    setVoidTarget(null);
    setFormError(null);
  }

  useEffect(() => {
    if (open) resetForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const warehouseName = warehouses.find((w) => w.id === warehouseId)?.name ?? '';

  const editTotals = useMemo(() => {
    let subtotal = 0;
    let gifts = 0;
    let discount = 0;
    for (const l of lines) {
      const qty = money(l.quantity);
      const price = money(l.unit_price);
      subtotal += qty * price;
      gifts += money(l.gift_qty) * price;
      discount += computeLineDiscount(l);
    }
    return { subtotal, gifts, discount, total: subtotal - gifts - discount };
  }, [lines]);

  const faults = useMemo(() => {
    const bad: string[] = [];
    for (const l of lines) {
      if (!l.product.track_inventory) continue;
      const need = (money(l.quantity) + money(l.gift_qty)) * unitFactor(l.product, l.unit_id);
      const available = money(stock[l.product.id]);
      if (need > available + 0.0001) bad.push(`${l.product.name} (المتوفر ${fmt(available)})`);
    }
    return bad;
  }, [lines, stock]);

  const docLines: DocLine[] =
    mode === 'view'
      ? viewLines.map((v) => ({
          name: v.product_name ?? v.product_id,
          qty: money(v.quantity),
          gift: money(v.gift_qty),
          price: money(v.unit_price),
          discount: money(v.discount_amount),
          total: money(v.total_price),
        }))
      : lines.map((l) => {
          const q = money(l.quantity);
          const p = money(l.unit_price);
          const d = computeLineDiscount(l);
          return { name: l.product.name, qty: q, gift: money(l.gift_qty), price: p, discount: d, total: q * p - d };
        });

  const doc = {
    number: mode === 'view' ? loadedNumber : 'جديد',
    customer: customerName ?? (customerId ? 'أُنظر العميل' : 'عميل نقدي'),
    warehouse: warehouseName || '—',
    method: mode === 'view' ? viewMethodLabel : paymentMode === 'credit' ? 'آجل' : paymentMode === 'partial' ? 'دفع جزئي' : 'نقدي',
    date,
    notes,
    lines: docLines,
    subtotal: mode === 'view' ? viewTotals.subtotal : editTotals.subtotal,
    gifts: mode === 'view' ? viewTotals.gifts : editTotals.gifts,
    discount: mode === 'view' ? viewTotals.discount : editTotals.discount,
    total: mode === 'view' ? viewTotals.total : editTotals.total,
  };

  const currentIndex = loadedId ? navInvoices.findIndex((i) => i.id === loadedId) : -1;

  function onCurrencyChange(id: string) {
    setCurrencyId(id);
    const c = currencies.find((x) => x.id === id);
    if (c) setExchangeRate(Number(c.exchange_rate).toFixed(4));
  }

  function businessPrice(p: ProductWithRelations, unitId: string): number {
    const prices = p.product_prices ?? [];
    if (priceLevelId) {
      const lvl = prices.find((pp) => pp.price_level_id === priceLevelId && pp.unit_id === unitId);
      if (lvl) return money(lvl.price);
      const baseUnit = p.product_units?.find((u) => u.is_base)?.unit_id ?? p.unit_id;
      const lvlBase = prices.find((pp) => pp.price_level_id === priceLevelId && pp.unit_id === baseUnit);
      if (lvlBase) return money(lvlBase.price);
    }
    const pr = prices.find((pp) => pp.price_level_id === null && pp.unit_id === unitId);
    if (pr) return money(pr.price);
    return getBaseSalePrice(p);
  }

  function addLine(p: ProductWithRelations) {
    const unitId = defaultUnitIdOf(p);
    setLines((prev) => {
      // المادة موجودة بنفس الوحدة: تُضاف الكمية إليها بدل سطر مكرر
      const idx = prev.findIndex((l) => l.product.id === p.id && l.unit_id === unitId);
      if (idx >= 0) {
        const target = prev[idx];
        const q = Number.parseFloat(target.quantity);
        setSelectedKey(target.localKey);
        return prev.map((l, i) =>
          i === idx ? { ...l, quantity: String((Number.isFinite(q) ? q : 0) + 1) } : l
        );
      }
      const row: EditableLine = {
        localKey: crypto.randomUUID(),
        product: p,
        unit_id: unitId,
        quantity: '1',
        gift_qty: '0',
        unit_price: businessPrice(p, unitId).toFixed(2),
        discountAmount: '0',
        discountPercent: '',
      };
      setSelectedKey(row.localKey);
      return [...prev, row];
    });
  }

  function updateLine(key: string, patch: Partial<EditableLine>) {
    setLines((prev) => prev.map((l) => (l.localKey === key ? { ...l, ...patch } : l)));
  }

  function changeUnit(key: string, unitId: string) {
    setLines((prev) =>
      prev.map((l) => (l.localKey === key ? { ...l, unit_id: unitId, unit_price: businessPrice(l.product, unitId).toFixed(2) } : l))
    );
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.localKey !== key));
    if (selectedKey === key) setSelectedKey(null);
  }

  function focusPicker() {
    pickerRef.current?.querySelector('input')?.focus();
  }

  async function loadInvoice(id: string) {
    try {
      setFormError(null);
      const inv = await getSaleInvoice(id);
      setLoadedId(id);
      setLoadedNumber(inv.invoice.invoice_number);
      setViewMethodLabel(paymentMethodLabel(inv.invoice.payment_method));
      setMode('view');
      setCustomerId(inv.invoice.contact_id ?? '');
      setWarehouseId(inv.invoice.warehouse_id);
      setCurrencyId(inv.invoice.currency_id ?? '');
      setExchangeRate(inv.invoice.exchange_rate ? String(inv.invoice.exchange_rate) : '1.0000');
      setDate(toDateInput(inv.invoice.date));
      setNotes(inv.invoice.notes ?? '');
      setPriceLevelId(inv.invoice.price_level_id ?? '');
      setPaymentMode(inv.invoice.payment_method === 'credit' ? 'credit' : 'cash');
      setReceived(inv.invoice.paid_amount ? String(inv.invoice.paid_amount) : '');
      const gifts = Math.max(
        0,
        money(inv.invoice.subtotal) - money(inv.invoice.discount_total) - money(inv.invoice.total)
      );
      setViewTotals({
        subtotal: money(inv.invoice.subtotal),
        discount: money(inv.invoice.discount_total),
        gifts,
        total: money(inv.invoice.total),
      });
      setViewLines(
        inv.lines.map((l) => ({
          id: l.id,
          product_id: l.product_id,
          product_name: l.product_name,
          unit_id: l.unit_id,
          quantity: money(l.quantity),
          gift_qty: money(l.gift_qty),
          unit_price: money(l.unit_price),
          discount_amount: money(l.discount_amount),
          total_price: money(l.total_price),
        }))
      );
      setSelectedKey(null);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'تعذّر فتح السند');
    }
  }

  async function copyToDraft() {
    try {
      setFormError(null);
      const ids = [...new Set(viewLines.map((v) => v.product_id))];
      const products = await listProductsByIds(ids);
      const next = viewLines
        .map((v) => {
          const p = products.find((x) => x.id === v.product_id);
          if (!p) return null;
          const row: EditableLine = {
            localKey: crypto.randomUUID(),
            product: p,
            unit_id: v.unit_id ?? p.unit_id ?? '',
            quantity: String(v.quantity),
            gift_qty: String(v.gift_qty),
            unit_price: String(v.unit_price),
            discountAmount: String(v.discount_amount),
            discountPercent: '',
          };
          return row;
        })
        .filter((x): x is EditableLine => x !== null);
      setLines(next);
      setMode('edit');
      setLoadedId(null);
      setLoadedNumber('');
      setSelectedKey(null);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'تعذّر إعداد نسخة التعديل');
    }
  }

  const navPrev = () => {
    if (currentIndex > 0) void loadInvoice(navInvoices[currentIndex - 1].id);
  };
  const navNext = () => {
    if (currentIndex >= 0 && currentIndex < navInvoices.length - 1) void loadInvoice(navInvoices[currentIndex + 1].id);
  };
  const navFirst = () => {
    if (navInvoices.length) void loadInvoice(navInvoices[0].id);
  };
  const navLast = () => {
    if (navInvoices.length) void loadInvoice(navInvoices[navInvoices.length - 1].id);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const linesPayload = lines.map((l) => ({
        product_id: l.product.id,
        unit_id: l.unit_id || null,
        quantity: money(l.quantity),
        unit_price: money(l.unit_price),
        discount_amount: computeLineDiscount(l),
        gift_qty: money(l.gift_qty),
      }));
      await processSale({
        warehouse_id: warehouseId,
        lines: linesPayload,
        contact_id: customerId || null,
        price_level_id: priceLevelId || null,
        currency_id: currencyId || null,
        exchange_rate: money(exchangeRate) || 1,
        notes: notes.trim() || null,
        is_pos: false,
        payment_method: paymentMode === 'credit' ? 'credit' : 'cash',
        amount_received: paymentMode === 'credit' ? null : money(received),
        date: date ? new Date(`${date}T12:00:00`).toISOString() : new Date().toISOString(),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales-invoices'] });
      qc.invalidateQueries({ queryKey: ['sales-invoices-nav'] });
      toast.success('تم ترحيل فاتورة البيع');
      resetForm();
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'تعذّر ترحيل الفاتورة'),
  });

  function handleSave() {
    setFormError(null);
    if (mode !== 'edit') {
      setFormError('السند محفوظ وقيد العرض — استخدم «تعديل» لإعداد نسخة قابلة للتعديل');
      return;
    }
    if (!warehouseId) {
      setFormError('اختر المستودع قبل الحفظ');
      return;
    }
    if (lines.length === 0) {
      setFormError('أضف سطراً واحداً على الأقل');
      return;
    }
    if (customerId && paymentMode === 'credit' && !warehouseId) return;
    if (paymentMode !== 'cash' && !customerId) {
      setFormError('البيع الآجل أو الدفع الجزئي يتطلب اختيار الزبون');
      return;
    }
    if (lines.some((l) => money(l.quantity) <= 0)) {
      setFormError('الكميات يجب أن تكون أكبر من صفر');
      return;
    }
    if (faults.length) {
      setFormError(`لا توجد كميات كافية في المستودع: ${faults.join('، ')}`);
      return;
    }
    if (paymentMode === 'partial' && money(received) <= 0) {
      setFormError('أدخل مبلغ المقبوض للدفع الجزئي');
      return;
    }
    saveMutation.mutate();
  }

  const voidMutation = useMutation({
    mutationFn: async () => {
      if (!voidTarget) return;
      await voidSaleInvoice(voidTarget.id, voidTarget.reason);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales-invoices'] });
      qc.invalidateQueries({ queryKey: ['sales-invoices-nav'] });
      toast.success('تم إلغاء الفاتورة واسترداد المدفوع');
      setVoidTarget(null);
      resetForm();
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'تعذّر إلغاء الفاتورة'),
  });

  function handleDelete() {
    if (mode === 'view') {
      if (loadedId) setVoidTarget({ id: loadedId, number: loadedNumber, reason: '' });
      return;
    }
    if (selectedKey) {
      removeLine(selectedKey);
    } else {
      setFormError('حدد السطر المراد حذفه أولاً');
    }
  }

  function handlePrint() {
    setPreviewOpen(true);
    window.setTimeout(() => window.print(), 500);
  }

  function handleCommand(cmd: string) {
    switch (cmd) {
      case 'save':
        handleSave();
        break;
      case 'new':
        resetForm();
        break;
      case 'delete':
        handleDelete();
        break;
      case 'preview':
        setPreviewOpen(true);
        break;
      case 'print':
        handlePrint();
        break;
    }
  }

  if (!open) return null;

  const subDiscount = mode === 'view' ? viewTotals.discount : editTotals.discount;
  const subGifts = mode === 'view' ? viewTotals.gifts : editTotals.gifts;
  const grandTotal = mode === 'view' ? viewTotals.total : editTotals.total;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
      <div className="mx-auto max-w-6xl space-y-3 p-4">
        <style>{PRINT_RULES}</style>

        {/* شريط التنقّل بين السندات */}
        <div className="flex items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={navFirst} disabled={navInvoices.length === 0} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40">«</button>
            <button type="button" onClick={navPrev} disabled={currentIndex <= 0} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40">‹</button>
            <Input readOnly value={mode === 'edit' ? (loadedNumber || 'جديد') : loadedNumber} className="h-8 w-20 text-center font-mono text-sm" dir="ltr" />
            <button type="button" onClick={navNext} disabled={currentIndex < 0 || currentIndex >= navInvoices.length - 1} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40">›</button>
            <button type="button" onClick={navLast} disabled={navInvoices.length === 0} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40">»</button>
            <span className="ms-2 text-xs text-muted-foreground">
              {navInvoices.length ? `${currentIndex < 0 ? 0 : currentIndex + 1} / ${navInvoices.length}` : ''}
            </span>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={secrecy} onChange={(e) => setSecrecy(e.target.checked)} className="accent-primary" />
            درجة السرية
          </label>
        </div>

        {/* الترويسة العليا */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2 rounded-lg border border-border p-2">
            <FieldRow label="العميل">
              <div className="flex items-center gap-1">
                <Input readOnly value={customerName ?? (customerId ? 'أُنظر العميل' : 'عميل نقدي')} className="h-8 text-sm" placeholder="عميل نقدي" />
                <button
                  type="button"
                  onClick={() => setCustomerSearchOpen(true)}
                  className="h-8 w-8 shrink-0 rounded-md border border-border text-sm text-muted-foreground hover:bg-accent"
                  title="بحث عن عميل"
                >
                  🔍
                </button>
              </div>
            </FieldRow>
            <div className="grid grid-cols-2 gap-2">
              <FieldRow label="العملة">
                <Select value={currencyId} onChange={(e) => onCurrencyChange(e.target.value)} disabled={mode === 'view'} className="h-8 text-sm">
                  <option value="">—</option>
                  {currencies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FieldRow>
              <FieldRow label="التعادل">
                <Input value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} disabled={mode === 'view'} inputMode="decimal" className="h-8 text-sm" />
              </FieldRow>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <FieldRow label="الدفع">
                <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)} disabled={mode === 'view'} className="h-8 text-sm">
                  <option value="credit">آجل</option>
                  <option value="cash">نقدي</option>
                  <option value="partial">دفع جزئي</option>
                </Select>
              </FieldRow>
              <FieldRow label="التاريخ">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={mode === 'view'} className="h-8 text-sm" />
              </FieldRow>
            </div>
            {paymentMode !== 'credit' && (
              <FieldRow label={paymentMode === 'partial' ? 'المقبوض' : 'المقبوض'}>
                <Input value={received} onChange={(e) => setReceived(e.target.value)} disabled={mode === 'view'} inputMode="decimal" placeholder={paymentMode === 'partial' ? 'مبلغ الدفعة' : 'المبلغ النقدي'} className="h-8 text-sm" />
              </FieldRow>
            )}
            <FieldRow label="البيان">
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} disabled={mode === 'view'} placeholder="البيان..." className="h-8 text-sm" />
            </FieldRow>
          </div>

          <div className="space-y-2 rounded-lg border border-border p-2">
            <FieldRow label="المستودع">
              <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} disabled={mode === 'view'} className="h-8 text-sm">
                <option value="">— اختر المستودع —</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <FieldRow label="حساب العميل">
              <Input readOnly value={mode === 'view' ? (customerName ?? 'تفصيلية') : 'تفصيلية'} className="h-8 text-sm text-muted-foreground" />
            </FieldRow>
            <FieldRow label="قائمة الأسعار">
              <Select value={priceLevelId} onChange={(e) => setPriceLevelId(e.target.value)} disabled={mode === 'view'} className="h-8 text-sm">
                <option value="">— الأسعار الأساسية —</option>
                {priceLevels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <p className="pt-1 text-xs text-muted-foreground">
              {mode === 'view' ? `السند رقم ${loadedNumber} — للعرض فقط` : 'سند جديد — سيأخذ رقماً تسلسلياً عند الترحيل'}
            </p>
          </div>
        </div>

        {/* جدول الأصناف */}
        {mode === 'edit' ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-secondary/50 text-xs text-muted-foreground">
                  <th className="border-e border-border p-1.5">ملف</th>
                  <th className="border-e border-border p-1.5">حسم %</th>
                  <th className="border-e border-border p-1.5">حسم</th>
                  <th className="border-e border-border p-1.5">الإجمالي</th>
                  <th className="border-e border-border p-1.5">الإفرادي</th>
                  <th className="border-e border-border p-1.5">الوحدة</th>
                  <th className="border-e border-border p-1.5">هدايا</th>
                  <th className="border-e border-border p-1.5">الكمية</th>
                  <th className="p-1.5">المادة</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-6 text-center text-sm text-muted-foreground">
                      لا توجد أصناف — اكتب في خانة البحث أدناه أو اضغط «إضافة»
                    </td>
                  </tr>
                )}
                {lines.map((l, i) => {
                  const gross = money(l.quantity) * money(l.unit_price);
                  const hasIssue = l.product.track_inventory && (money(l.quantity) + money(l.gift_qty)) * unitFactor(l.product, l.unit_id) > money(stock[l.product.id]) + 0.0001;
                  return (
                    <tr
                      key={l.localKey}
                      onClick={() => setSelectedKey(l.localKey)}
                      className={`cursor-pointer ${selectedKey === l.localKey ? 'bg-primary/10' : 'hover:bg-accent/40'}`}
                    >
                      <td className="border-e border-border p-1 align-top">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            title="حذف السطر"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeLine(l.localKey);
                            }}
                            className="rounded px-1 text-xs text-destructive hover:bg-destructive/10"
                          >
                            ✕
                          </button>
                          <span className="text-xs text-muted-foreground">{i + 1}</span>
                        </div>
                      </td>
                      <td className="border-e border-border p-1 align-top">
                        <Input value={l.discountPercent} onChange={(e) => updateLine(l.localKey, { discountPercent: e.target.value })} inputMode="decimal" className="h-7 w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-right text-sm outline-none focus:border-ring" />
                      </td>
                      <td className="border-e border-border p-1 align-top">
                        <Input value={l.discountAmount} onChange={(e) => updateLine(l.localKey, { discountAmount: e.target.value })} inputMode="decimal" className="h-7 w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-right text-sm outline-none focus:border-ring" />
                      </td>
                      <td className="border-e border-border p-1 text-center align-top font-semibold">{fmt(gross)}</td>
                      <td className="border-e border-border p-1 align-top">
                        <Input value={l.unit_price} onChange={(e) => updateLine(l.localKey, { unit_price: e.target.value })} inputMode="decimal" className="h-7 w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-right text-sm outline-none focus:border-ring" />
                      </td>
                      <td className="border-e border-border p-1 align-top">
                        <Select value={l.unit_id} onChange={(e) => changeUnit(l.localKey, e.target.value)} className="h-7 min-w-24 px-1 text-xs">
                          {productUnitOptions(l.product).map((u) => (
                            <option key={u.unit_id} value={u.unit_id}>
                              {u.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="border-e border-border p-1 align-top">
                        <Input value={l.gift_qty} onChange={(e) => updateLine(l.localKey, { gift_qty: e.target.value })} inputMode="decimal" className="h-7 w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-center text-sm outline-none focus:border-ring" />
                      </td>
                      <td className="border-e border-border p-1 align-top">
                        <Input value={l.quantity} onChange={(e) => updateLine(l.localKey, { quantity: e.target.value })} inputMode="decimal" className="h-7 w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-center text-sm outline-none focus:border-ring" />
                      </td>
                      <td className="p-1 align-top">
                        <div className="text-xs font-medium">{l.product.name}</div>
                        {l.product.track_inventory && (
                          <div className={hasIssue ? 'text-[11px] text-destructive' : 'text-[11px] text-muted-foreground'}>
                            المتوفر: {fmt(money(stock[l.product.id]))}
                          </div>
                        )}
                        {(l.product.sku || l.product.barcode) && (
                          <div className="text-[11px] text-muted-foreground" dir="ltr">
                            {l.product.sku || l.product.barcode}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="border-t border-border p-2" ref={pickerRef}>
              <ProductSearchPicker onPick={addLine} />
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-secondary/50 text-xs text-muted-foreground">
                  <th className="border-e border-border p-1.5">ملف</th>
                  <th className="border-e border-border p-1.5">حسم %</th>
                  <th className="border-e border-border p-1.5">حسم</th>
                  <th className="border-e border-border p-1.5">الإجمالي</th>
                  <th className="border-e border-border p-1.5">الإفرادي</th>
                  <th className="border-e border-border p-1.5">الوحدة</th>
                  <th className="border-e border-border p-1.5">هدايا</th>
                  <th className="border-e border-border p-1.5">الكمية</th>
                  <th className="p-1.5">المادة</th>
                </tr>
              </thead>
              <tbody>
                {viewLines.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-6 text-center text-sm text-muted-foreground">
                      لا توجد أسطر في هذا السند
                    </td>
                  </tr>
                )}
                {viewLines.map((v, i) => {
                  const unitName = units.find((u) => u.id === v.unit_id);
                  return (
                    <tr key={v.id} className="hover:bg-accent/40">
                      <td className="border-e border-border p-1.5 text-center text-xs text-muted-foreground">{i + 1}</td>
                      <td className="border-e border-border p-1.5 text-center">—</td>
                      <td className="border-e border-border p-1.5 text-center">{fmt(v.discount_amount)}</td>
                      <td className="border-e border-border p-1.5 text-center font-semibold">{fmt(v.total_price)}</td>
                      <td className="border-e border-border p-1.5 text-center">{fmt(v.unit_price)}</td>
                      <td className="border-e border-border p-1.5 text-center">{unitName?.name ?? unitName?.abbreviation ?? '—'}</td>
                      <td className="border-e border-border p-1.5 text-center">{fmt(v.gift_qty)}</td>
                      <td className="border-e border-border p-1.5 text-center">{fmt(v.quantity)}</td>
                      <td className="p-1.5">{v.product_name ?? v.product_id}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* جدول الخصومات والإضافات */}
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-secondary/50 text-xs text-muted-foreground">
                <th className="border-e border-border p-1.5">حساب</th>
                <th className="border-e border-border p-1.5">الحسم</th>
                <th className="border-e border-border p-1.5">حسم %</th>
                <th className="p-1.5">▶</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border-e border-border p-1.5">43-الحسم الممنوح</td>
                <td className="border-e border-border p-1.5 font-medium">{fmt(subDiscount)}</td>
                <td className="border-e border-border p-1.5 text-center">—</td>
                <td className="p-1.5 text-center text-xs text-muted-foreground">1</td>
              </tr>
              <tr className="bg-[#e9ffe9]">
                <td className="border-e border-border p-1.5">حسم الهدايا (إضافات)</td>
                <td className="border-e border-border p-1.5 font-medium">{fmt(subGifts)}</td>
                <td className="border-e border-border p-1.5 text-center">—</td>
                <td className="p-1.5 text-center text-xs text-muted-foreground">2</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* التذييل والمجاميع */}
        <div className="flex items-stretch gap-2">
          <div className="flex w-1/4 items-center justify-center rounded-lg bg-blue-700 px-2 py-3 text-3xl font-bold text-white" dir="ltr">
            {fmt(grandTotal)}
          </div>
          <TotalCell label="مجموع جزئي" value={mode === 'view' ? viewTotals.subtotal : editTotals.subtotal} />
          <TotalCell label="حسم الهدايا" value={subGifts} />
          <TotalCell label="حسم الأقلام" value={subDiscount} />
        </div>

        {formError && <ErrorBox message={formError} />}

        {/* شريط الأوامر + أزرار العمليات */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex items-center gap-2">
            <Select defaultValue="" onChange={(e) => { if (e.target.value) { handleCommand(e.target.value); e.currentTarget.value = ''; } }} className="h-8 w-32 text-sm">
              <option value="" disabled>عرض</option>
              <option value="preview">معاينة السند</option>
            </Select>
            <Select defaultValue="" onChange={(e) => { if (e.target.value) { handleCommand(e.target.value); e.currentTarget.value = ''; } }} className="h-8 w-32 text-sm">
              <option value="" disabled>عمليات</option>
              <option value="save">حفظ وترحيل</option>
              <option value="new">سند جديد</option>
              <option value="delete">حذف / إلغاء</option>
            </Select>
            <Select defaultValue="" onChange={(e) => { if (e.target.value) { handleCommand(e.target.value); e.currentTarget.value = ''; } }} className="h-8 w-32 text-sm">
              <option value="" disabled>تقارير</option>
              <option value="print">طباعة السند</option>
            </Select>
            <Button onClick={handleSave} disabled={saveMutation.isPending || mode !== 'edit'} className="h-8 px-4">
              {saveMutation.isPending ? <Spinner label="" /> : 'حفظ السند'}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionButton onClick={focusPicker} disabled={mode !== 'edit'}>إضافة</ActionButton>
            <ActionButton onClick={resetForm}>جديد</ActionButton>
            <ActionButton onClick={() => void copyToDraft()} disabled={mode !== 'view'}>تعديل</ActionButton>
            <ActionButton onClick={handleDelete} danger={mode === 'view'}>حذف</ActionButton>
            <ActionButton onClick={() => setPreviewOpen(true)}>معاينة</ActionButton>
            <ActionButton onClick={handlePrint}>طباعة</ActionButton>
            <ActionButton onClick={onClose}>إغلاق</ActionButton>
          </div>
        </div>
      </div>

      {customerSearchOpen && (
        <CustomerPicker
          open={customerSearchOpen}
          onClose={() => setCustomerSearchOpen(false)}
          onPick={(id) => {
            setCustomerId(id);
            setCustomerSearchOpen(false);
          }}
        />
      )}

      {previewOpen && (
        <Modal open onClose={() => setPreviewOpen(false)} title="معاينة السند" wide>
          <InvoiceDoc doc={doc} />
          <div className="no-print mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              تراجع
            </Button>
            <Button onClick={handlePrint}>طباعة</Button>
          </div>
        </Modal>
      )}

      {voidTarget && (
        <Modal open onClose={() => setVoidTarget(null)} title={`إلغاء الفاتورة ${voidTarget.number}`}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">سيُعاد المبلغ المدفوع ويُعكس القيد بالكامل. اكتب سبب الإلغاء.</p>
            <Input value={voidTarget.reason} onChange={(e) => setVoidTarget((v) => (v ? { ...v, reason: e.target.value } : v))} placeholder="سبب الإلغاء..." />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setVoidTarget(null)}>
                تراجع
              </Button>
              <Button variant="danger" disabled={!voidTarget.reason.trim() || voidMutation.isPending} onClick={() => voidMutation.mutate()}>
                تأكيد الإلغاء
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CustomerPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const { data: customers = [], isLoading, isError, error } = useQuery({
    queryKey: ['customers-lookup', q],
    queryFn: () => listContacts('customer', q),
    enabled: open,
  });

  return (
    <Modal open={open} onClose={onClose} title="اختيار العميل">
      <div className="space-y-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الهاتف أو الشركة..." autoFocus />
        {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب العملاء'} />}
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {isLoading && <Spinner label="جارِ التحميل..." />}
          {!isLoading && customers.length === 0 && <p className="text-center text-sm text-muted-foreground">لا توجد نتائج</p>}
          {customers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c.id)}
              className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-right hover:bg-accent disabled:opacity-50"
              disabled={!c.is_active || c.is_blocked}
            >
              <span>
                <span className="block font-medium text-foreground">{c.name}</span>
                {c.company && <span className="block text-xs text-muted-foreground">{c.company}</span>}
              </span>
              <span className="text-xs text-muted-foreground" dir="ltr">
                {c.phone || '—'}
              </span>
            </button>
          ))}
        </div>
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => onPick('')}>
            عميل نقدي
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function InvoiceDoc({ doc }: { doc: { number: string; customer: string; warehouse: string; method: string; date: string; notes: string; lines: DocLine[]; subtotal: number; gifts: number; discount: number; total: number } }) {
  return (
    <div id="print-doc" className="space-y-4 text-sm">
      <div className="flex items-start justify-between border-b-2 border-border pb-3">
        <div>
          <h2 className="text-xl font-bold text-foreground">فاتورة بيع</h2>
          <div className="mt-1 text-muted-foreground">
            رقم السند: <span className="font-semibold text-foreground" dir="ltr">{doc.number}</span>
          </div>
        </div>
        <div className="text-left">
          <div className="text-muted-foreground">التاريخ: <span className="font-medium text-foreground">{doc.date}</span></div>
          <div className="text-muted-foreground">الدفع: <span className="font-medium text-foreground">{doc.method}</span></div>
          <div className="text-muted-foreground">المستودع: <span className="font-medium text-foreground">{doc.warehouse}</span></div>
        </div>
      </div>

      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs text-muted-foreground">العميل</div>
          <div className="font-semibold text-foreground">{doc.customer}</div>
        </div>
        <div className="flex-1" />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">البيان</div>
          <div className="text-foreground">{doc.notes || '—'}</div>
        </div>
      </div>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-secondary/40 text-xs text-muted-foreground">
            <th className="border border-border p-1.5">المادة</th>
            <th className="border border-border p-1.5">الكمية</th>
            <th className="border border-border p-1.5">هدايا</th>
            <th className="border border-border p-1.5">الإفرادي</th>
            <th className="border border-border p-1.5">حسم</th>
            <th className="border border-border p-1.5">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={i} className="border-b border-border/60">
              <td className="border border-border/50 p-1.5">{l.name}</td>
              <td className="border border-border/50 p-1.5 text-center">{fmt(l.qty)}</td>
              <td className="border border-border/50 p-1.5 text-center">{fmt(l.gift)}</td>
              <td className="border border-border/50 p-1.5 text-center">{fmt(l.price)}</td>
              <td className="border border-border/50 p-1.5 text-center">{fmt(l.discount)}</td>
              <td className="border border-border/50 p-1.5 text-center font-semibold">{fmt(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="space-y-1 text-left">
        <div className="text-muted-foreground">مجموع جزئي: <span className="font-medium text-foreground">{fmt(doc.subtotal)}</span></div>
        <div className="text-muted-foreground">حسم الهدايا: <span className="font-medium text-foreground">{fmt(doc.gifts)}</span></div>
        <div className="text-muted-foreground">حسم الأقلام: <span className="font-medium text-foreground">{fmt(doc.discount)}</span></div>
        <div className="text-2xl font-bold text-foreground">الإجمالي: {fmt(doc.total)}</div>
      </div>
    </div>
  );
}
