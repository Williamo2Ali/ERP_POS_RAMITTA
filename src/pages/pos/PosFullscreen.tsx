import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Modal } from '@/components/ui/ui';
import { useToast } from '@/components/ui/Toasts';
import { useCartStore } from '@/stores/cartStore';
import { usePosSettingsStore } from '@/stores/posSettingsStore';
import { usePosStationsStore } from '@/stores/posStationsStore';
import {
  processSale,
  getActivePosSession,
  getStockForWarehouse,
  type PosSession,
} from '@/services/salesService';
import { listProducts, listProductsByIds, type ProductWithRelations } from '@/services/productsService';
import { listWarehouses } from '@/services/businessService';
import { listCategories } from '@/services/categoriesService';
import { useSyncStore, refreshPendingCount } from '@/local/syncEngine';
import { localSearchProducts, localProductsByIds, localGetStock, localListWarehouses, localListCategories } from '@/local/query';
import { enqueueSale, decrementLocalStock } from '@/local/queue';
import { PosTopBar } from './PosTopBar';
import { PosCategoryDock } from './PosCategoryDock';
import { PosQuickGrid } from './PosQuickGrid';
import { PosInvoiceTable } from './PosInvoiceTable';
import { PosNumpad } from './PosNumpad';
import { PosPayModal } from './PosPayModal';
import { PosSerialModal } from './PosSerialModal';
import { salePrice, unitPrice, playBeep, isCreditMethod, toStoredPaymentMethod } from './posUtils';
import { formatNumber } from '@/lib/formatters';
import { businessScopeKey, subscribeBusinessScope } from '@/lib/localScope';

type ProductsResult = { rows: ProductWithRelations[] };

interface BarcodeHit {
  product: ProductWithRelations;
  unitId?: string;
}

const FAVORITES_KEY = () => businessScopeKey('pos-favorites');

export function PosFullscreen() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { lines, selectedKey, pendingQty, add, remove, setQty, setUnitPrice, setDiscount, setSerials, selectLine, setPendingQty, clear } =
    useCartStore();

  const online = useSyncStore((s) => s.online);
  const isDesktop = useSyncStore((s) => s.isDesktop);
  const offlineMode = isDesktop && !online;

  const stations = usePosStationsStore((s) => s.stations);
  const activeStationId = usePosStationsStore((s) => s.activeStationId);
  const setActiveStationId = usePosStationsStore((s) => s.setActiveStationId);
  const activeStation = stations.find((s) => s.id === activeStationId) ?? stations[0] ?? null;
  const paymentMethods = activeStation?.paymentMethods ?? [];
  const allowOversell = activeStation?.allowOversell ?? false;

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [catListOpen, setCatListOpen] = useState(false);

  const tableHeight = usePosSettingsStore((s) => s.tableHeight);
  const setTableHeight = usePosSettingsStore((s) => s.setTableHeight);
  const numpadVisible = usePosSettingsStore((s) => s.numpadVisible);
  const setNumpadVisible = usePosSettingsStore((s) => s.setNumpadVisible);

  const [payOpen, setPayOpen] = useState(false);
  const [method, setMethod] = useState('cash');
  const [amountReceived, setAmountReceived] = useState('');
  const [serialLineKey, setSerialLineKey] = useState<string | null>(null);

  const [exitOpen, setExitOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [priceInput, setPriceInput] = useState('');

  const MAX_FAVORITES = 30;
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY());
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    return subscribeBusinessScope(() => {
      const fresh: string[] = (() => {
        try {
          const raw = localStorage.getItem(FAVORITES_KEY());
          const parsed = raw ? JSON.parse(raw) : null;
          return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
        } catch {
          return [];
        }
      })();
      setFavorites(fresh);
      clear();
    });
  }, [clear]);

  const barcodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // --- تحميل البيانات (نفس منطق POS السابق مع تصنيفات) ---
  const { data: warehouses } = useQuery({
    queryKey: ['pos-wh', offlineMode],
    queryFn: async () => {
      const rows = offlineMode ? await localListWarehouses() : await listWarehouses();
      return rows.map((w) => ({ id: w.id, name: w.name }));
    },
  });

  useEffect(() => {
    if (!warehouseId && warehouses && warehouses.length > 0) {
      setWarehouseId(warehouses[0].id);
    }
  }, [warehouses, warehouseId]);

  const { data: categories } = useQuery({
    queryKey: ['pos-cat', offlineMode],
    queryFn: async () => {
      const rows = offlineMode ? await localListCategories() : await listCategories();
      return rows.map((c) => ({ id: c.id, name: c.name }));
    },
  });

  const { data: products, isLoading: productsLoading } = useQuery<ProductsResult>({
    queryKey: ['pos-prods', debouncedSearch, categoryId, offlineMode, favorites],
    queryFn: async (): Promise<ProductsResult> => {
      const hasSearch = debouncedSearch.trim().length > 0;
      const favOnly = categoryId === '' && !hasSearch;
      const catParam = categoryId === '' || categoryId === 'all' ? null : categoryId;
      if (offlineMode) {
        if (favOnly) {
          const rows = await localProductsByIds(favorites, 30);
          return { rows };
        }
        const rows = await localSearchProducts(debouncedSearch, catParam, 200);
        return { rows };
      }
      if (favOnly) {
        const rows = await listProductsByIds(favorites, 30);
        return { rows };
      }
      return listProducts({ search: debouncedSearch, categoryId: catParam, page: 1, pageSize: 200 });
    },
  });

  const { data: stockMap } = useQuery({
    queryKey: ['pos-stock', warehouseId, offlineMode],
    queryFn: () => (offlineMode ? localGetStock(warehouseId) : getStockForWarehouse(warehouseId)),
    enabled: !!warehouseId,
  });

  const { data: session } = useQuery<PosSession | null>({
    queryKey: ['pos-session'],
    queryFn: getActivePosSession,
    enabled: !offlineMode,
  });

  // --- حسابات الفاتورة ---
  const subtotal = useMemo(() => lines.reduce((s, l) => s + l.quantity * l.unit_price, 0), [lines]);
  const discountTotal = useMemo(() => lines.reduce((s, l) => s + l.discount_amount, 0), [lines]);
  const total = subtotal - discountTotal;
  const itemCount = useMemo(() => lines.reduce((s, l) => s + l.quantity, 0), [lines]);
  const selectedLine = lines.find((l) => l.key === selectedKey) ?? null;
  const serialLine = lines.find((l) => l.key === serialLineKey) ?? null;
  const received = parseFloat(amountReceived) || 0;
  const change = isCreditMethod(method) ? 0 : Math.round((received - total) * 100) / 100;

  const serialIssueLines = useMemo(
    () =>
      lines.filter(
        (l) =>
          l.has_serial_number &&
          l.require_serial_out &&
          l.serials.length !== Math.max(1, Math.round(l.quantity * (l.factor || 1)))
      ),
    [lines]
  );
  const serialBlocked = !offlineMode && serialIssueLines.length > 0;

  const sale = useMutation({
    mutationFn: async (direct?: { methodId: string; amountReceived: number }) => {
      if (!warehouseId) throw new Error('المستودع غير محدد');
      const m = direct?.methodId ?? method;
      const amt = direct?.amountReceived ?? received;
      const linesPayload = lines.map((l) => ({
        product_id: l.product_id,
        unit_id: l.unit_id,
        quantity: l.quantity,
        unit_price: l.unit_price,
        discount_amount: l.discount_amount,
      }));

      const serials: Record<string, string[]> = {};
      for (const l of lines) {
        if (l.has_serial_number && l.serials.length > 0) {
          serials[l.product_id] = [...(serials[l.product_id] ?? []), ...l.serials];
        }
      }

      if (offlineMode) {
        const localKey = crypto.randomUUID();
        await enqueueSale({
          local_key: localKey,
          warehouse_id: warehouseId,
          lines: linesPayload,
          contact_id: null,
          branch_id: null,
          pos_session_id: null,
          payment_method: toStoredPaymentMethod(m),
          amount_received: isCreditMethod(m) ? null : amt || total,
          sold_at: new Date().toISOString(),
        });
        await decrementLocalStock(linesPayload, warehouseId);
        return `local-${localKey}`;
      }

      return processSale({
        warehouse_id: warehouseId,
        lines: linesPayload,
        pos_session_id: session?.id ?? null,
        payment_method: toStoredPaymentMethod(m),
        amount_received: isCreditMethod(m) ? null : amt || total,
        branch_id: activeStation?.branch_id ?? undefined,
        serials,
      });
    },
    onSuccess: (saleId) => {
      clear();
      setPayOpen(false);
      setMethod('cash');
      setAmountReceived('');
      queryClient.invalidateQueries({ queryKey: ['pos-stock'] });
      queryClient.invalidateQueries({ queryKey: ['pos-prods'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      if (offlineMode) void refreshPendingCount();
      toast.success(saleId.startsWith('local-') ? 'حُفظ محلياً وسيُرفع عند الاتصال.' : 'تمت عملية البيع بنجاح.');
      focusBarcode();
    },
    onError: (err) => {
      console.error('فشل حفظ الفاتورة في نقطة البيع:', err);
    },
  });

  // --- إضافة مادة (وحدة اختيارية) — تستهلك الكمية المخزنة في pendingQty ---
  const handleAdd = (p: ProductWithRelations, unitRowId?: string) => {
    const unit =
      (unitRowId ? p.product_units?.find((u) => u.id === unitRowId && u.is_active) : undefined) ??
      p.product_units?.find((u) => u.is_active && u.is_default) ??
      p.product_units?.find((u) => u.is_active && u.is_base);
    const resolvedUnitId = unit?.unit_id ?? p.unit_id ?? '';
    const stock = stockMap?.[p.id];
    const buffered = parseFloat(pendingQty);
    const qty = Number.isFinite(buffered) && buffered > 0 ? buffered : 1;
    if (!allowOversell && stock != null && stock > 0) {
      const key = `${p.id}|${resolvedUnitId}`;
      const existing = useCartStore.getState().lines.find((l) => l.key === key);
      const merged = (existing?.quantity ?? 0) + qty;
      if (merged > stock) {
        playBeep('error');
        toast.error(`الكمية (${formatNumber(merged)}) أكبر من المخزون المتاح (${formatNumber(stock)}).`);
        return;
      }
    }
    add({
      product_id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: unit?.barcode ?? p.barcode,
      unit_id: unit?.unit_id ?? p.unit_id,
      unit_name: unit?.unit?.abbreviation ?? unit?.unit?.name ?? p.unit?.abbreviation ?? p.unit?.name ?? null,
      unit_price: unit ? unitPrice(p, unit.unit_id) : salePrice(p),
      stock,
      factor: unit ? Number(unit.factor ?? 1) || 1 : 1,
      has_serial_number: Boolean(p.has_serial_number),
      require_serial_out: Boolean(p.require_serial_out),
      serials: [],
    });
    setSearch('');
    setDebouncedSearch('');
    setBarcode('');
    focusBarcode();
  };

  // --- حسم الباركود إلى منتج مطابق تماماً (منتج أو وحدة أو SKU) ---
  const resolveBarcode = async (term: string): Promise<BarcodeHit | null> => {
    const t = term.trim();
    if (!t) return null;
    const rows = offlineMode
      ? await localSearchProducts(t, null, 20)
      : (await listProducts({ search: t, categoryId: null, page: 1, pageSize: 20 })).rows;
    for (const p of rows) {
      if (p.barcode && p.barcode === t) return { product: p };
      const unit = p.product_units?.find((u) => u.is_active && u.barcode === t);
      if (unit) return { product: p, unitId: unit.id };
      if (p.sku === t || p.name === t || p.name.includes(t)) return { product: p };
    }
    return null;
  };

  const handleScan = async (term: string) => {
    const t = term.trim();
    if (!t) return;
    const hit = await resolveBarcode(t);
    setBarcode('');
    if (!hit) {
      playBeep('error');
      toast.error('المادة غير مسجلة.');
      return;
    }
    const stock = stockMap?.[hit.product.id];
    if (stock !== undefined && stock <= 0 && Boolean(hit.product.track_inventory)) {
      playBeep('error');
      toast.error('الكمية نافذة لهذه المادة.');
      return;
    }
    handleAdd(hit.product, hit.unitId);
    playBeep('ok');
  };

  // --- اختصارات ومفتاح Enter عام ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (payOpen) setPayOpen(false);
        else if (priceOpen) setPriceOpen(false);
        else if (!exitOpen && !cancelOpen) setExitOpen(true);
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        focusBarcode();
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (lines.length > 0) openPay();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (lines.length > 0) setCancelOpen(true);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // --- سياسة التركيز على حقل الباركود ---
  const focusBarcode = () => barcodeRef.current?.focus();

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('input, textarea, select')) return;
      if (payOpen || exitOpen || cancelOpen || priceOpen) return;
      focusBarcode();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [payOpen, exitOpen, cancelOpen, priceOpen]);

  useEffect(() => {
    focusBarcode();
  }, [warehouseId]);

  // --- لوحة الأرقام ---
  const handleDigit = (value: string) => setPendingQty(pendingQty + value);

  const handleQtyAction = () => {
    if (!selectedLine) {
      toast.info('اختر مادة من الفاتورة أولاً لتعديل كميتها.');
      focusBarcode();
      return;
    }
    const val = parseFloat(pendingQty);
    if (Number.isFinite(val) && val > 0) {
      if (!allowOversell && selectedLine.stock != null && selectedLine.stock > 0 && val > selectedLine.stock) {
        playBeep('error');
        toast.error(`الكمية (${formatNumber(val)}) أكبر من المخزون المتاح (${formatNumber(selectedLine.stock)}).`);
        setPendingQty('');
        focusBarcode();
        return;
      }
      setQty(selectedLine.key, val);
      setPendingQty('');
      playBeep('ok');
      focusBarcode();
      return;
    }
    setPendingQty(String(selectedLine.quantity));
    toast.info(`أدخل الكمية الجديدة لـ«${selectedLine.name}» ثم اضغط «الكمية».`);
    focusBarcode();
  };

  // --- تعديل كمية من أزرار الفاتورة (+/−) — حد أدنى 1 وحد أقصى حسب المخزون والإعداد ---
  const handleSetQty = (key: string, qty: number) => {
    if (qty < 1) return;
    const line = lines.find((l) => l.key === key);
    if (!line) return;
    if (!allowOversell && line.stock != null && line.stock > 0 && qty > line.stock) {
      playBeep('error');
      toast.error(`الكمية (${formatNumber(qty)}) أكبر من المخزون المتاح (${formatNumber(line.stock)}).`);
      return;
    }
    setQty(key, qty);
  };

  const handlePriceAction = () => {
    if (!selectedLine) {
      toast.info('اختر مادة من الفاتورة أولاً.');
      focusBarcode();
      return;
    }
    setPriceInput(String(selectedLine.unit_price));
    setPriceOpen(true);
  };

  const savePrice = () => {
    if (!selectedLine) return;
    const v = parseFloat(priceInput);
    if (!Number.isFinite(v) || v < 0) return;
    setUnitPrice(selectedLine.key, v);
    setPriceOpen(false);
    focusBarcode();
  };

  const handleRemoveSelected = () => {
    if (!selectedLine) {
      toast.info('اختر مادة من الفاتورة أولاً.');
      focusBarcode();
      return;
    }
    remove(selectedLine.key);
    focusBarcode();
  };

  const handleCancelAction = () => {
    if (pendingQty !== '') {
      setPendingQty('');
      focusBarcode();
      return;
    }
    if (lines.length > 0) setCancelOpen(true);
  };

  const openSerials = (key: string) => {
    selectLine(key);
    setSerialLineKey(key);
  };

  const openPay = (cashOnly = false) => {
    if (!warehouseId) return;
    if (lines.length === 0) {
      toast.info('السلة فارغة — أضف مواد أولاً.');
      return;
    }
    if (serialBlocked) {
      playBeep('error');
      toast.error('يجب إدخال الأرقام التسلسلية للمواد المطلوبة قبل الدفع.');
      openSerials(serialIssueLines[0].key);
      return;
    }
    const single = paymentMethods.length === 1 ? paymentMethods[0].id : null;
    const m = single ?? (cashOnly ? 'cash' : method);
    const exact = Number(total.toFixed(2));
    setMethod(m);
    setAmountReceived(String(exact));
    if (single !== null) {
      void sale.mutate({ methodId: single, amountReceived: exact });
      return;
    }
    setPayOpen(true);
  };

  const toggleFavorite = (id: string) => {
    const isFav = favorites.includes(id);
    if (!isFav && favorites.length >= MAX_FAVORITES) {
      toast.info(`يمكن تخصيص ${MAX_FAVORITES} مادة كحد أقصى.`);
      return;
    }
    const next = isFav ? favorites.filter((f) => f !== id) : [...favorites, id];
    setFavorites(next);
    try {
      localStorage.setItem(FAVORITES_KEY(), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleExitConfirm = async () => {
    setExitOpen(false);
    // الوضع الحالي: التطبيق لإدارة المدير فقط — الخروج يعيد إلى لوحة التحكم
    navigate('/dashboard');
  };

  const startTableResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    const startY = e.clientY;
    const startH = tableHeight;
    const onMove = (ev: PointerEvent) => {
      const next = startH + (startY - ev.clientY);
      setTableHeight(Math.min(Math.max(150, next), window.innerHeight * 0.6));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!warehouseId && !warehouses) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <span className="text-muted-foreground">جارِ تحميل المستودعات...</span>
      </div>
    );
  }

  return (
    <div dir="rtl" className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <PosTopBar
        warehouses={(warehouses ?? []).map((w) => ({ id: w.id, name: w.name }))}
        warehouseId={warehouseId}
        onWarehouseChange={(id) => {
          setWarehouseId(id);
          selectLine(null);
        }}
        offlineMode={offlineMode}
        search={search}
        onSearchChange={setSearch}
        total={total}
        onPayRequest={() => openPay(false)}
        stations={(stations ?? []).map((s) => ({ id: s.id, name: s.name }))}
        activeStationId={activeStation?.id ?? null}
        onSelectStation={setActiveStationId}
      />

      <div className="flex min-h-0 flex-1">
        <PosCategoryDock
          categoryId={categoryId}
          onCategoryChange={setCategoryId}
          categories={(categories ?? []).map((c) => ({ id: c.id, name: c.name }))}
          favoriteCount={favorites.length}
          onExitRequest={() => setExitOpen(true)}
          listOpen={catListOpen}
          onListOpenChange={setCatListOpen}
          numpadVisible={numpadVisible}
          onToggleNumpad={() => setNumpadVisible(!numpadVisible)}
          onPayRequest={() => openPay(false)}
          onCancelOrderRequest={handleCancelAction}
        />

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 p-3">
            <PosQuickGrid
              barcodeRef={barcodeRef}
              barcode={barcode}
              onBarcodeChange={(v) => setBarcode(v.replace(/\s+/g, ''))}
              onScan={(term) => void handleScan(term)}
              categoryId={categoryId}
              compact={catListOpen}
              products={products?.rows ?? []}
              loading={productsLoading}
              stockMap={stockMap}
              favoriteIds={favorites}
              onToggleFavorite={toggleFavorite}
              onAdd={handleAdd}
              sidebar={
                numpadVisible ? (
                  <div className="flex w-[330px] shrink-0 flex-col overflow-y-auto border-l border-border p-3">
                    <PosNumpad
                      selectedLine={selectedLine}
                      pendingQty={pendingQty}
                      onDigit={handleDigit}
                      onPendingQtyChange={setPendingQty}
                      onQuantity={handleQtyAction}
                      onPrice={handlePriceAction}
                      onRemoveSelected={handleRemoveSelected}
                      onCancel={handleCancelAction}
                      onCashQuick={() => openPay(true)}
                      onPay={() => openPay(false)}
                    />
                  </div>
                ) : undefined
              }
            />
          </div>

          <div
            className="flex shrink-0 flex-col overflow-hidden px-3 pb-3 pt-0"
            style={{ height: tableHeight }}
          >
            <div
              role="separator"
              title="اسحب لتغيير ارتفاع الجدول"
              onPointerDown={startTableResize}
              className="mb-0.5 flex h-2 shrink-0 cursor-row-resize items-center justify-center rounded-full hover:bg-primary/20"
            >
              <span className="h-1 w-12 rounded-full bg-border" />
            </div>
            <PosInvoiceTable
              lines={lines}
              selectedKey={selectedKey}
              subtotal={subtotal}
              discountTotal={discountTotal}
              total={total}
              itemCount={itemCount}
              onSelect={(key) => selectLine(key)}
              onRemove={remove}
              onSetQty={handleSetQty}
              onSetDiscount={setDiscount}
              onOpenSerials={openSerials}
            />
          </div>
        </div>
      </div>

      <PosPayModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        total={total}
        methods={paymentMethods}
        method={method}
        setMethod={setMethod}
        amountReceived={amountReceived}
        setAmountReceived={setAmountReceived}
        change={change}
        isPending={sale.isPending}
        error={
          sale.error
            ? 'تعذّرت عملية الحفظ أثناء تسجيل البيع. يرجى مراجعة إدارة الشركة أو المحاولة لاحقاً.'
            : null
        }
        onConfirm={() => sale.mutate()}
      />

      <PosSerialModal
        open={serialLineKey !== null}
        onClose={() => setSerialLineKey(null)}
        line={serialLine}
        offlineMode={offlineMode}
        onSave={(serials) => {
          if (serialLineKey) setSerials(serialLineKey, serials);
        }}
      />

      <Modal open={exitOpen} onClose={() => setExitOpen(false)} title="تأكيد الخروج">
        <p className="pb-4 text-sm text-muted-foreground">
          هل تريد الخروج من نقطة البيع والعودة للنظام الرئيسي؟ ستبقى الأصناف المُضافة حتى ترحيل الفاتورة.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setExitOpen(false)}>
            متابعة البيع
          </Button>
          <Button variant="danger" className="flex-1" onClick={handleExitConfirm}>
            خروج
          </Button>
        </div>
      </Modal>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="إلغاء الطلب">
        <p className="pb-4 text-sm text-muted-foreground">سيتم مسح جميع الأصناف من الفاتورة نهائياً. هل أنت متأكد؟</p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setCancelOpen(false)}>
            تراجع
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => {
              clear();
              setCancelOpen(false);
              focusBarcode();
            }}
          >
            إلغاء الطلب
          </Button>
        </div>
      </Modal>

      <Modal open={priceOpen} onClose={() => setPriceOpen(false)} title="تعديل سعر المادة">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{selectedLine?.name}</p>
          <Input
            type="number"
            min={0}
            step={0.01}
            value={priceInput}
            autoFocus
            onChange={(e) => setPriceInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') savePrice();
            }}
          />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setPriceOpen(false)}>
              إلغاء
            </Button>
            <Button className="flex-1" onClick={savePrice}>
              حفظ
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}