import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  PanelRightClose,
  PanelRightOpen,
  ChevronDown,
  X,
  Package,
  CircleDollarSign,
  Boxes,
  SlidersHorizontal,
  Warehouse,
  Activity,
  Landmark,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, ErrorBox, Input, Select } from '@/components/ui/ui';
import { useResizableModal } from '@/hooks/useResizableModal';
import { useSettingsStore } from '@/stores/settingsStore';
import { stockLevelHint, listWarehouseStock } from '@/services/stockService';
import { listPostingAccounts } from '@/services/accountingService';
import {
  listSerials,
  registerSerials,
} from '@/services/serialNumbersService';
import { formatNumber, formatCurrency, formatDate } from '@/lib/formatters';
import {
  createProduct,
  updateProduct,
  saveSalePrices,
  deleteProductUnits,
  nextProductCode,
  productCodeExists,
  getProductMovement,
  type ProductInput,
  type ProductWithRelations,
  type SalePriceRow,
} from '@/services/productsService';
import { localScopeKey } from '@/lib/localScope';

type ProductCardTab = 'general' | 'storage' | 'pricing' | 'options' | 'warehouses' | 'movement' | 'accounts';

const PRODUCT_CODE_MAX = 20;
const PRODUCT_NAME_MAX = 50;

const TABS: { id: ProductCardTab; label: string; title: string; subtitle: string; icon: LucideIcon }[] = [
  {
    id: 'general',
    label: 'عام',
    title: 'بيانات عامة',
    subtitle: 'البيانات الأساسية للتعريف بالمادة',
    icon: Package,
  },
    {
    id: 'storage',
    label: 'وحدات وتخزين',
    title: 'وحدات وتخزين',
    subtitle: 'وحدة القياس والأساس وحدود التخزين والهدايا',
    icon: Boxes,
  },
  {
    id: 'pricing',
    label: 'الأسعار',
    title: 'أسعار وسياسات',
    subtitle: 'سياسة التسعير والتكلفة والعملة والضريبة',
    icon: CircleDollarSign,
  },
  {
    id: 'options',
    label: 'خيارات',
    title: 'الخيارات',
    subtitle: 'نوع المادة والعوامل الأساسية',
    icon: SlidersHorizontal,
  },
  {
    id: 'warehouses',
    label: 'كميات المستودعات',
    title: 'توزيع المخزون',
    subtitle: 'رصيد المادة في كل مستودع',
    icon: Warehouse,
  },
  {
    id: 'movement',
    label: 'ملخص الحركة',
    title: 'ملخص حركة المادة',
    subtitle: 'بيع/شراء/إدخال/إخراج وإحصاء التكلفة',
    icon: Activity,
  },
  {
    id: 'accounts',
    label: 'الحسابات',
    title: 'حسابات المادة',
    subtitle: 'عرض سريع للحسابات المرتبطة بالمادة',
    icon: Landmark,
  },
];

const POS_STORAGE_KEY = 'product-card-pos';
const PANEL_MARGIN = 4;

interface UnitRowDraft {
  rowKey: number;
  unit_id: string;
  contains_prev: number;
  factor: number;
  barcode: string;
  active: boolean;
  flexible: boolean;
}

const ROUND2 = (n: number) => Math.round(n * 100) / 100;
const ROUND6 = (n: number) => Math.round(n * 1e6) / 1e6;

function recomputeFactors(rows: UnitRowDraft[]): UnitRowDraft[] {
  let acc = 1;
  return rows.map((r) => {
    const contains = Number(r.contains_prev);
    acc = acc * (Number.isFinite(contains) && contains > 0 ? contains : 1);
    return { ...r, factor: ROUND6(acc) };
  });
}

function unitDraftFrom(product: ProductWithRelations | null): UnitRowDraft[] {
  if (!product) return [];
  const rows: UnitRowDraft[] = [];
  const list = (product.product_units ?? [])
    .filter((pu) => !pu.is_base && !!pu.unit_id)
    .sort((a, b) => Number(a.factor ?? 1) - Number(b.factor ?? 1));
  let prev = 1;
  for (const pu of list) {
    const cum = Number(pu.factor ?? 1) || 1;
    rows.push({
      rowKey: rows.length,
      unit_id: pu.unit_id,
      contains_prev: prev > 0 ? ROUND6(cum / prev) : cum,
      factor: ROUND6(cum),
      barcode: pu.barcode ?? '',
      active: pu.is_active,
      flexible: !!pu.is_flexible,
    });
    prev = cum;
  }
  return rows;
}

function initialDefaultUnitId(product: ProductWithRelations | null): string {
  return (
    product?.product_units?.find((pu) => pu.is_default)?.unit_id ??
    product?.unit_id ??
    ''
  );
}

function initUnitPricing(
  product: ProductWithRelations | null,
  priceLevels: { id: string; name: string; factor?: number | null }[]
) {
  const defaults: Record<string, number> = {};
  const levels: Record<string, Record<string, number>> = {};
  const manual: Record<string, Set<string>> = {};
  if (!product) return { defaults, levels, manual };
  const unitIds = new Set<string>();
  if (product.unit_id) unitIds.add(product.unit_id);
  for (const pu of product.product_units ?? []) {
    if (pu.unit_id) unitIds.add(pu.unit_id);
  }
  for (const uid of unitIds) {
    const d = product.product_prices?.find((pp) => pp.unit_id === uid && pp.price_level_id === null);
    const dPrice = d ? Number(d.price) : uid === product.unit_id ? baseSalePrice(product) : 0;
    if (uid !== product.unit_id) defaults[uid] = dPrice;
    levels[uid] = {};
    for (const pl of priceLevels ?? []) {
      const ex = product.product_prices?.find((pp) => pp.unit_id === uid && pp.price_level_id === pl.id);
      levels[uid][pl.id] = ex ? Number(ex.price) : ROUND2(dPrice * Number(pl.factor ?? 1));
    }
    manual[uid] = new Set();
  }
  return { defaults, levels, manual };
}

function draftToInput(rows: UnitRowDraft[], defaultUnitId: string) {
  return rows
    .filter((r) => r.unit_id.trim())
    .map((r) => ({
      unit_id: r.unit_id,
      factor: r.factor || 1,
      barcode: r.barcode,
      price: 0,
      is_base: false,
      is_active: r.active,
      is_flexible: r.flexible,
      is_default: r.unit_id === defaultUnitId,
    }));
}

function baseSalePrice(p: ProductWithRelations): number {
  const price =
    p.product_prices?.find((pr) => pr.price_level_id === null && pr.is_active) ??
    p.product_prices?.find((pr) => pr.is_active);
  return Number(price?.price ?? 0);
}

export default function ProductCard({
  product,
  categories,
  units,
  priceLevels,
  onClose,
}: {
  product: ProductWithRelations | null;
  categories: { id: string; name: string; code?: string | null }[];
  units: { id: string; name: string; abbreviation: string }[];
  priceLevels: { id: string; name: string; factor?: number | null }[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const defaultCostMethod = useSettingsStore((s) => s.defaultCostMethod);
  const defaultAccountIds = useSettingsStore((s) => s.defaultAccountIds);

  const [tab, setTab] = useState<ProductCardTab>('general');
  const [form, setForm] = useState<ProductInput>(() =>
    product
      ? {
          code: product.code ?? '',
          name: product.name,
          name_latin: product.name_latin ?? '',
          sku: product.sku ?? '',
          barcode: product.barcode ?? '',
          description: product.description ?? '',
          image_url: product.image_url ?? '',
          category_id: product.category_id,
          unit_id: product.unit_id,
          cost_method: product.cost_method,
          cost_price: Number(product.cost_price),
          sale_price: baseSalePrice(product),
          pricing_policy: product.pricing_policy,
          currency: product.currency ?? '',
          exchange_rate: Number(product.exchange_rate ?? 1),
          vat_rate: Number(product.vat_rate ?? 0),
          track_inventory: product.track_inventory,
          reorder_level: Number(product.reorder_level),
          min_stock: Number(product.min_stock),
          max_stock: Number(product.max_stock),
          reorder_quantity: Number(product.reorder_quantity),
          gift_quantity: Number(product.gift_quantity),
          gift_per_quantity: Number(product.gift_per_quantity),
          item_type: product.item_type,
          has_production_date: product.has_production_date,
          has_expiry_date: product.has_expiry_date,
          is_hidden_in_search: product.is_hidden_in_search,
          has_serial_number: product.has_serial_number,
          require_serial_in: product.require_serial_in,
          require_serial_out: product.require_serial_out,
          revenue_account_id: product.revenue_account_id,
          cogs_account_id: product.cogs_account_id,
          inventory_account_id: product.inventory_account_id,
          purchase_account_id: product.purchase_account_id,
          asset_account_id: product.asset_account_id,
          depreciation_account_id: product.depreciation_account_id,
          accumulated_depreciation_account_id: product.accumulated_depreciation_account_id,
          depreciation_method: product.depreciation_method ?? 'straight_line',
          useful_life: product.useful_life === null || product.useful_life === undefined ? null : Number(product.useful_life),
          is_active: product.is_active,
          unitRows: [],
        }
      : {
          code: '',
          name: '',
          name_latin: '',
          sku: '',
          barcode: '',
          description: '',
          image_url: '',
          category_id: null,
          unit_id: null,
          cost_method: defaultCostMethod,
          cost_price: 0,
          sale_price: 0,
          pricing_policy: 'real',
          currency: '',
          exchange_rate: 1,
          vat_rate: 0,
          track_inventory: true,
          reorder_level: 0,
          min_stock: 0,
          max_stock: 0,
          reorder_quantity: 0,
          gift_quantity: 0,
          gift_per_quantity: 0,
          item_type: 'inventory',
          has_production_date: false,
          has_expiry_date: false,
          is_hidden_in_search: false,
          has_serial_number: false,
          require_serial_in: false,
          require_serial_out: false,
          revenue_account_id: defaultAccountIds.revenue_account_id,
          cogs_account_id: defaultAccountIds.cogs_account_id,
          inventory_account_id: defaultAccountIds.inventory_account_id,
          purchase_account_id: defaultAccountIds.purchase_account_id,
          asset_account_id: null,
          depreciation_account_id: null,
          accumulated_depreciation_account_id: null,
          depreciation_method: 'straight_line',
          useful_life: null,
          is_active: true,
          unitRows: [],
        }
  );
  const [unitRows, setUnitRows] = useState<UnitRowDraft[]>(() => unitDraftFrom(product));
  const [defaultUnitId, setDefaultUnitId] = useState<string>(() => initialDefaultUnitId(product));
  const [removedUnitIds, setRemovedUnitIds] = useState<string[]>([]);
  const [initPricing] = useState(() => initUnitPricing(product, priceLevels));
  const [defaultPriceDraft, setDefaultPriceDraft] = useState<Record<string, number>>(initPricing.defaults);
  const [priceDraft, setPriceDraft] = useState<Record<string, Record<string, number>>>(initPricing.levels);
  const [manualLevels, setManualLevels] = useState<Record<string, Set<string>>>(initPricing.manual);
  const [pricingUnitId, setPricingUnitId] = useState<string>(() => product?.unit_id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [codeStatus, setCodeStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');

  const pricingUnits = useMemo(() => {
    const list: { unit_id: string; name: string; factor: number }[] = [];
    if (form.unit_id) {
      const bu = units.find((u) => u.id === form.unit_id);
      list.push({
        unit_id: form.unit_id,
        name: bu ? `${bu.name} (${bu.abbreviation})` : form.unit_id,
        factor: 1,
      });
    }
    for (const r of unitRows) {
      if (!r.unit_id || !r.active) continue;
      const u = units.find((x) => x.id === r.unit_id);
      list.push({ unit_id: r.unit_id, name: u ? `${u.name} (${u.abbreviation})` : r.unit_id, factor: r.factor || 1 });
    }
    return list;
  }, [form.unit_id, unitRows, units]);

  useEffect(() => {
    const ids = new Set<string>();
    if (form.unit_id) ids.add(form.unit_id);
    for (const r of unitRows) if (r.unit_id && r.active) ids.add(r.unit_id);
    if (!ids.has(defaultUnitId)) setDefaultUnitId(form.unit_id ?? '');
    if (pricingUnitId && !ids.has(pricingUnitId)) setPricingUnitId(form.unit_id ?? '');
  }, [form.unit_id, unitRows, defaultUnitId, pricingUnitId]);

  useEffect(() => {
    for (const u of pricingUnits) ensureUnitPricing(u.unit_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricingUnits]);

  function ensureUnitPricing(unitId: string) {
    if (!unitId) return;
    if (unitId !== form.unit_id) {
      setDefaultPriceDraft((prev) => (prev[unitId] !== undefined ? prev : { ...prev, [unitId]: 0 }));
    }
    setPriceDraft((prev) => {
      if (prev[unitId]) return prev;
      const base = unitId === form.unit_id ? form.sale_price : defaultPriceDraft[unitId] ?? 0;
      const lv: Record<string, number> = {};
      for (const pl of priceLevels ?? []) lv[pl.id] = ROUND2(base * Number(pl.factor ?? 1));
      return { ...prev, [unitId]: lv };
    });
    setManualLevels((prev) => (prev[unitId] ? prev : { ...prev, [unitId]: new Set() }));
  }

  function defaultPriceOf(unitId: string): number {
    if (unitId === form.unit_id) return form.sale_price;
    return defaultPriceDraft[unitId] ?? 0;
  }

  useEffect(() => {
    const raw = (form.code ?? '').trim();
    const unchanged = !!product && raw === (product.code ?? '').trim();
    if (!raw) {
      setCodeStatus('invalid');
      return;
    }
    if (raw.length > PRODUCT_CODE_MAX) {
      setCodeStatus('invalid');
      return;
    }
    if (unchanged) {
      setCodeStatus('available');
      return;
    }
    let active = true;
    const t = setTimeout(async () => {
      setCodeStatus('checking');
      try {
        const taken = await productCodeExists(raw, product?.id);
        if (active) setCodeStatus(taken ? 'taken' : 'available');
      } catch {
        if (active) setCodeStatus('idle');
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [form.code, product]);

  // رمز المادة يتبع المجموعة دائماً: عند تغيير المجموعة يُعاد توليد الرمز
  // تبعاً للجديدة (رمز المجموعة + التسلسل التالي، مثل شجرة الحسابات) بلا استثناء.
  // يُستثنى فقط فتح البطاقة (أول تشغيل) كي لا يُمسّ الرمز المحفوظ بمجرد الفتح.
  const prevCategoryId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const catId = form.category_id;
    if (prevCategoryId.current === undefined) {
      prevCategoryId.current = catId;
      return;
    }
    if (prevCategoryId.current === catId) return;
    prevCategoryId.current = catId;
    if (!catId) return;
    let active = true;
    (async () => {
      try {
        const next = await nextProductCode(catId);
        if (!active) return;
        setForm((f) => ({ ...f, code: next }));
      } catch {
        // عند تعذر التوليد (مثلاً دون اتصال) يبقى الإدخال اليدوي متاحاً
      }
    })();
    return () => {
      active = false;
    };
  }, [form.category_id]);
  const { size, handleProps } = useResizableModal(
    'product-card-size',
    { width: 940, height: 620 },
    { width: 640, height: 480 }
  );

  const mutation = useMutation({
    mutationFn: async () => {
      let productId = product?.id;
      const input = {
        ...form,
        default_unit_id: defaultUnitId,
        unitRows: draftToInput(unitRows, defaultUnitId),
      };
      if (product) {
        await updateProduct(product.id, input);
      } else {
        productId = await createProduct(input);
      }

      if (productId) {
        const staleUnitIds = removedUnitIds.filter((id) => !unitRows.some((r) => r.unit_id === id));
        if (staleUnitIds.length) await deleteProductUnits(productId, staleUnitIds);

        for (const u of pricingUnits) {
          const rows: SalePriceRow[] = [
            { price_level_id: null, price: defaultPriceOf(u.unit_id) },
            ...(priceLevels ?? []).map((pl) => ({
              price_level_id: pl.id,
              price: priceDraft[u.unit_id]?.[pl.id] ?? 0,
            })),
          ];
          await saveSalePrices(productId, u.unit_id, rows);
        }
      }
    },
    onSuccess: () => {
      const total = product?.total_stock ?? 0;
      const hint = stockLevelHint(total, form.reorder_level ?? 0, form.max_stock ?? 0);
      if (hint.aboveMax) {
        toast.warning(`الكمية الحالية (${formatNumber(total)}) تتجاوز الحد الأعلى للمخزون (${formatNumber(form.max_stock ?? 0)}).`);
      }
      if (hint.belowReorder) {
        toast.warning(`الكمية الحالية (${formatNumber(total)}) عند أو أدنى من حد إعادة الطلب (${formatNumber(form.reorder_level ?? 0)}).`);
      }
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['item-limit'] });
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في الحفظ'),
  });

  function set<K extends keyof ProductInput>(key: K, value: ProductInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function updateUnitRow(idx: number, patch: Partial<UnitRowDraft>) {
    const current = unitRows[idx];
    if (patch.unit_id && current && current.unit_id && current.unit_id !== patch.unit_id) {
      const oldId = current.unit_id;
      setRemovedUnitIds((ids) => (ids.includes(oldId) ? ids : [...ids, oldId]));
    }
    setUnitRows((rows) => recomputeFactors(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r))));
    if (patch.unit_id) ensureUnitPricing(patch.unit_id);
  }

  function removeUnitRow(idx: number) {
    const target = unitRows[idx];
    if (target?.unit_id) {
      const id = target.unit_id;
      setRemovedUnitIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    }
    setUnitRows((rows) => recomputeFactors(rows.filter((_, i) => i !== idx)));
  }

  function addUnitRow() {
    setUnitRows((rows) => [
      ...rows,
      {
        rowKey: Date.now() + rows.length,
        unit_id: '',
        contains_prev: 1,
        factor: 1,
        barcode: '',
        active: true,
        flexible: false,
      },
    ]);
  }

  function setDefaultUnit(unitId: string) {
    if (unitId) setDefaultUnitId(unitId);
  }

  function handleDefaultPriceChange(unitId: string, value: number) {
    const v = Math.max(0, value);
    if (unitId === form.unit_id) {
      set('sale_price', v);
    } else {
      setDefaultPriceDraft((d) => ({ ...d, [unitId]: v }));
    }
    setPriceDraft((draft) => {
      const unitDraft = { ...(draft[unitId] ?? {}) };
      for (const pl of priceLevels ?? []) {
        if (!manualLevels[unitId]?.has(pl.id)) {
          unitDraft[pl.id] = ROUND2(v * Number(pl.factor ?? 1));
        }
      }
      return { ...draft, [unitId]: unitDraft };
    });
  }

  function handleLevelPriceChange(unitId: string, levelId: string, value: number) {
    setPriceDraft((draft) => ({
      ...draft,
      [unitId]: { ...(draft[unitId] ?? {}), [levelId]: Math.max(0, value) },
    }));
    setManualLevels((s) => {
      const next = { ...s, [unitId]: new Set(s[unitId] ?? []) };
      next[unitId].add(levelId);
      return next;
    });
  }

  function suggestAllLevels(unitId: string) {
    const base = defaultPriceOf(unitId);
    const unitDraft: Record<string, number> = {};
    for (const pl of priceLevels ?? []) {
      unitDraft[pl.id] = ROUND2(base * Number(pl.factor ?? 1));
    }
    setPriceDraft((draft) => ({ ...draft, [unitId]: unitDraft }));
    setManualLevels((s) => ({ ...s, [unitId]: new Set() }));
  }

  function clearLevels(unitId: string) {
    const unitDraft: Record<string, number> = {};
    for (const pl of priceLevels ?? []) unitDraft[pl.id] = 0;
    setPriceDraft((draft) => ({ ...draft, [unitId]: unitDraft }));
    setManualLevels((s) => ({ ...s, [unitId]: new Set() }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const max = form.max_stock ?? 0;
    const reorder = form.reorder_level ?? 0;
    if (max > 0 && reorder > 0 && max < reorder) {
      setError('الحد الأعلى للمخزون يجب أن يكون ≥ حد إعادة الطلب.');
      return;
    }
    const giftQty = form.gift_quantity ?? 0;
    const giftPer = form.gift_per_quantity ?? 0;
    if (giftQty > 0 && giftPer <= 0) {
      setError('عدد الكمية المؤهلة للهدية (لكل) يجب أن يكون أكبر من صفر.');
      return;
    }
    mutation.mutate();
  }

  const [pos, setPos] = useState(() => {
    try {
      const raw = localStorage.getItem(localScopeKey(POS_STORAGE_KEY));
      if (raw) {
        const p = JSON.parse(raw) as { left: number; top: number };
        if (typeof p.left === 'number' && typeof p.top === 'number') return p;
      }
    } catch {
      // تجاهل قيمة محفوظة تالفة
    }
    return {
      left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
      top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
    };
  });
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

  useEffect(() => {
    setPos((p) => {
      const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
      const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
      const left = Math.min(p.left, maxLeft);
      const top = Math.min(p.top, maxTop);
      if (left === p.left && top === p.top) return p;
      return { left, top };
    });
  }, [size.width, size.height]);

  function onHeaderPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    headerDragRef.current = { sx: e.clientX, sy: e.clientY, ol: posRef.current.left, ot: posRef.current.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const drag = headerDragRef.current;
    if (!drag) return;
    const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    const left = Math.min(Math.max(drag.ol + (e.clientX - drag.sx), PANEL_MARGIN), maxLeft);
    const top = Math.min(Math.max(drag.ot + (e.clientY - drag.sy), PANEL_MARGIN), maxTop);
    setPos({ left, top });
  }

  function onHeaderPointerUp() {
    if (!headerDragRef.current) return;
    headerDragRef.current = null;
    try {
      localStorage.setItem(localScopeKey(POS_STORAGE_KEY), JSON.stringify(posRef.current));
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  const [railOpen, setRailOpen] = useState(true);

  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <div
        dir="rtl"
        className="absolute flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl"
        style={{
          left: pos.left,
          top: pos.top,
          width: size.width,
          height: size.height,
          maxWidth: `calc(100vw - ${PANEL_MARGIN * 2}px)`,
          maxHeight: `calc(100vh - ${PANEL_MARGIN * 2}px)`,
        }}
      >
        <div {...handleProps} />

        {/* هيدر النافذة — قابل للسحب من أي مكان فيه ما عدا الأزرار */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-14 shrink-0 cursor-move touch-none select-none items-center justify-between gap-3 border-b border-border bg-card px-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setRailOpen((v) => !v)}
              className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label={railOpen ? 'طي قائمة التبويبات' : 'إظهار قائمة التبويبات'}
              title={railOpen ? 'طي قائمة التبويبات' : 'إظهار قائمة التبويبات'}
            >
              {railOpen ? <PanelRightClose className="size-5" /> : <PanelRightOpen className="size-5" />}
            </button>
            <h2 className="truncate text-base font-bold text-foreground">بطاقة مادة</h2>
            {product && product.is_active && <Badge tone="success">نشطة</Badge>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={onClose}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="إغلاق"
              title="إغلاق"
            >
              <X className="size-5" />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* اللائحة اليمنى للتبويبات — ثابتة العرض وليست قابلة للتحجيم */}
          {railOpen ? (
            <aside className="flex w-48 shrink-0 flex-col overflow-hidden border-l border-border bg-secondary">
              <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3" aria-label="تبويبات المادة">
                <ul className="space-y-1.5">
                  {TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setTab(t.id)}
                          aria-current={tab === t.id}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-right text-sm font-semibold transition-colors ${
                            tab === t.id
                              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                              : 'text-muted-foreground hover:bg-card hover:text-foreground'
                          }`}
                        >
                          <Icon className="size-4 shrink-0" />
                          <span className="truncate">{t.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </aside>
          ) : (
            <aside className="flex w-14 shrink-0 flex-col overflow-hidden border-l border-border bg-secondary">
              <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-3" aria-label="تبويبات المادة">
                <ul className="flex flex-col items-center gap-1.5">
                  {TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setTab(t.id)}
                          aria-current={tab === t.id}
                          aria-label={t.label}
                          title={t.label}
                          className={`flex size-10 items-center justify-center rounded-lg transition-colors ${
                            tab === t.id
                              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                              : 'text-muted-foreground hover:bg-card hover:text-foreground'
                          }`}
                        >
                          <Icon className="size-5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </aside>
          )}

          {/* المحتوى */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-background p-5">
            <form id="product-card-form" onSubmit={handleSubmit} className="space-y-5">
              <Card className="p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {TABS.find((t) => t.id === tab)?.title}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {TABS.find((t) => t.id === tab)?.subtitle}
                    </p>
                  </div>
                  <Badge tone="default">{TABS.find((t) => t.id === tab)?.label}</Badge>
                </div>

                {tab === 'general' && (
                  <GeneralTab
                    form={form}
                    set={set}
                    categories={categories}
                    codeStatus={codeStatus}
                  />
                )}
                                {tab === 'storage' && (
                  <StorageTab
                    form={form}
                    set={set}
                    units={units}
                    unitRows={unitRows}
                    totalStock={product?.total_stock ?? 0}
                    defaultUnitId={defaultUnitId}
                    defaultPriceOf={defaultPriceOf}
                    onSetDefault={setDefaultUnit}
                    onUpdate={updateUnitRow}
                    onRemove={removeUnitRow}
                    onAdd={addUnitRow}
                  />
                )}
                {tab === 'pricing' && (
                  <PricingTab
                    form={form}
                    set={set}
                    priceLevels={priceLevels}
                    units={pricingUnits}
                    unitId={pricingUnitId}
                    onSelectUnit={setPricingUnitId}
                    defaultPrice={defaultPriceOf(pricingUnitId)}
                    levelDraft={priceDraft[pricingUnitId] ?? {}}
                    onDefaultPriceChange={(v) => handleDefaultPriceChange(pricingUnitId, v)}
                    onLevelPriceChange={(lid, v) => handleLevelPriceChange(pricingUnitId, lid, v)}
                    onSuggestAll={() => suggestAllLevels(pricingUnitId)}
                    onClearAll={() => clearLevels(pricingUnitId)}
                  />
                )}

                {tab === 'options' && <OptionsTab form={form} set={set} />}
                {tab === 'options' && product && form.has_serial_number && (
                  <SerialNumbersPanel productId={product.id} />
                )}
                {tab === 'warehouses' &&
                  (product ? <WarehouseStockPanel productId={product.id} /> : <NeedSaveHint />)}
                {tab === 'movement' &&
                  (product ? <MovementPanel productId={product.id} /> : <NeedSaveHint />)}
                {tab === 'accounts' && <AccountsPanel form={form} />}
              </Card>
            </form>
          </div>
        </div>

        {error && (
          <div className="shrink-0 border-t border-border px-4 py-2">
            <ErrorBox message={error} />
          </div>
        )}

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-card px-4 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" form="product-card-form" disabled={mutation.isPending || !form.name.trim() || !(form.code ?? '').trim() || (form.code ?? '').trim().length > PRODUCT_CODE_MAX || codeStatus === 'taken' || codeStatus === 'checking' || !form.category_id}>
            {mutation.isPending ? 'جارِ الحفظ...' : product ? 'حفظ التعديلات' : 'حفظ البيانات'}
          </Button>
        </footer>
      </div>
    </div>
  );
}

function GeneralTab({
  form,
  set,
  categories,
  codeStatus,
}: {
  form: ProductInput;
  set: <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => void;
  categories: { id: string; name: string; code?: string | null }[];
  codeStatus: 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
}) {
  const codeHint =
    codeStatus === 'taken'
      ? { text: 'الرمز مستخدم بالفعل لمادة أخرى', tone: 'text-destructive' }
      : codeStatus === 'checking'
        ? { text: 'جارِ التحقق من توفر الرمز...', tone: 'text-muted-foreground' }
        : codeStatus === 'available'
          ? { text: 'الرمز متاح', tone: 'text-success' }
          : codeStatus === 'invalid'
            ? (form.code ?? '').trim()
              ? { text: 'الرمز يجب ألا يتجاوز 20 حرفاً', tone: 'text-destructive' }
              : { text: 'رمز المادة مطلوب', tone: 'text-destructive' }
            : null;
  const [specOpen, setSpecOpen] = useState(false);

  return (
    <div className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label>رمز المادة *</Label>
        <Input
          required
          value={form.code}
          maxLength={PRODUCT_CODE_MAX}
          onChange={(e) => set('code', e.target.value)}
          dir="ltr"
        />
        <div className="mt-1 flex items-center justify-between text-xs">
          {codeHint && <span className={codeHint.tone}>{codeHint.text}</span>}
          <span className="text-muted-foreground">{(form.code ?? '').length}/{PRODUCT_CODE_MAX}</span>
        </div>
      </div>
      <div>
        <Label>اسم المادة *</Label>
        <Input
          required
          value={form.name}
          maxLength={PRODUCT_NAME_MAX}
          onChange={(e) => set('name', e.target.value)}
        />
        <p className="mt-1 text-xs text-muted-foreground">الحد الأقصى {PRODUCT_NAME_MAX} حرفاً</p>
      </div>
      <div>
        <Label>الاسم اللاتيني (اختياري)</Label>
        <Input value={form.name_latin ?? ''} onChange={(e) => set('name_latin', e.target.value)} dir="ltr" />
      </div>
      <div>
        <Label>رمز SKU</Label>
        <Input value={form.sku} onChange={(e) => set('sku', e.target.value)} dir="ltr" />
      </div>
      <div>
        <Label>الباركود</Label>
        <Input value={form.barcode} onChange={(e) => set('barcode', e.target.value)} dir="ltr" />
      </div>
      <div>
        <Label>المجموعة *</Label>
        <Select value={form.category_id ?? ''} onChange={(e) => set('category_id', e.target.value || null)}>
          <option value="">— اختر المجموعة —</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code ? `${c.code} — ${c.name}` : c.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Label>رابط صورة المادة (اختياري)</Label>
        <Input value={form.image_url} onChange={(e) => set('image_url', e.target.value)} dir="ltr" />
      </div>
      <div className="sm:col-span-2">
        <Label>الوصف</Label>
        <Input value={form.description} onChange={(e) => set('description', e.target.value)} />
      </div>
      <div className="flex items-end gap-6 pb-1">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={form.track_inventory}
            onChange={(e) => set('track_inventory', e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          تتبع المخزون
        </label>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => set('is_active', e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          نشط
        </label>
      </div>
    </div>

    <div className="overflow-hidden rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setSpecOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <span>المواصفات الإضافية</span>
        <ChevronDown className={`size-4 text-muted-foreground transition-transform ${specOpen ? 'rotate-180' : ''}`} />
      </button>
      {specOpen && (
        <div className="grid gap-4 border-t border-border p-4 sm:grid-cols-2">
          <div>
            <Label>المقاس</Label>
            <Input value={form.spec_size ?? ''} onChange={(e) => set('spec_size', e.target.value)} />
          </div>
          <div>
            <Label>المصدر</Label>
            <Input value={form.spec_source ?? ''} onChange={(e) => set('spec_source', e.target.value)} />
          </div>
          <div>
            <Label>الموقع / الخانة</Label>
            <Input value={form.spec_location ?? ''} onChange={(e) => set('spec_location', e.target.value)} />
          </div>
          <div>
            <Label>الشركة المصنعة</Label>
            <Input value={form.spec_manufacturer ?? ''} onChange={(e) => set('spec_manufacturer', e.target.value)} />
          </div>
          <div>
            <Label>اللون</Label>
            <Input value={form.spec_color ?? ''} onChange={(e) => set('spec_color', e.target.value)} />
          </div>
          <div>
            <Label>المنشأ</Label>
            <Input value={form.spec_origin ?? ''} onChange={(e) => set('spec_origin', e.target.value)} />
          </div>
          <div>
            <Label>الجودة</Label>
            <Input value={form.spec_quality ?? ''} onChange={(e) => set('spec_quality', e.target.value)} />
          </div>
          <div>
            <Label>الموديل</Label>
            <Input value={form.spec_model ?? ''} onChange={(e) => set('spec_model', e.target.value)} />
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

function PricingTab({
  form,
  set,
  priceLevels,
  units,
  unitId,
  onSelectUnit,
  defaultPrice,
  levelDraft,
  onDefaultPriceChange,
  onLevelPriceChange,
  onSuggestAll,
  onClearAll,
}: {
  form: ProductInput;
  set: <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => void;
  priceLevels: { id: string; name: string; factor?: number | null }[];
  units: { unit_id: string; name: string; factor: number }[];
  unitId: string;
  onSelectUnit: (unitId: string) => void;
  defaultPrice: number;
  levelDraft: Record<string, number>;
  onDefaultPriceChange: (value: number) => void;
  onLevelPriceChange: (levelId: string, value: number) => void;
  onSuggestAll: () => void;
  onClearAll: () => void;
}) {
  const vat = form.vat_rate ?? 0;
  const taxAmount = (defaultPrice * vat) / 100;

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-3 text-sm font-semibold text-foreground">سياسة التسعير والتكلفة</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>سياسة التسعير</Label>
            <Select
              value={form.pricing_policy ?? 'real'}
              onChange={(e) => set('pricing_policy', e.target.value as ProductInput['pricing_policy'])}
            >
              <option value="real">السعر الحقيقي لنقطة البيع</option>
              <option value="max">أعلى سعر</option>
              <option value="average">متوسط السعر</option>
              <option value="last_purchase">آخر سعر مشتراة</option>
              <option value="default">سعر افتراضي</option>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              قاعدة احتساب السعر المعروض في الفاتورة (تٌحفظ حالياً فقط، والمحرك مؤجل).
            </p>
          </div>
          <div>
            <Label>طريقة التكلفة</Label>
            <Select value={form.cost_method} onChange={(e) => set('cost_method', e.target.value as 'fifo' | 'average')}>
              <option value="fifo">FIFO — الوارد أولاً يُصرف أولاً</option>
              <option value="average">المتوسط المرجح (WAC)</option>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              القيمة الافتراضية تأتي من الإعدادات، ويمكن تعديلها هنا لهذه المادة وحدها.
            </p>
          </div>
          <div>
            <Label>سعر التكلفة</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.cost_price}
              onChange={(e) => set('cost_price', Number(e.target.value))}
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border p-4">
        <div className="mb-3">
          <Label>الوحدة</Label>
          <Select value={unitId} onChange={(e) => onSelectUnit(e.target.value)} className="w-64">
            {units.map((u) => (
              <option key={u.unit_id} value={u.unit_id}>
                {u.name} — العامل ×{formatNumber(u.factor)}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            تُحفظ الأسعار أدناه لكل وحدة على حدة، وتظهر في الفاتورة حسب الوحدة المختارة.
          </p>
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">أسعار المادة حسب مستوى السعر</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              «سعر المبيع الافتراضي» هو المعتمد في الفواتير لهذه الوحدة. باقي المستويات اقتراح يُحتسب بـ«المعامل» ويمكن تعديله يدوياً.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onSuggestAll}>
              تعبئة باقي المستويات من الافتراضي
            </Button>
            <Button type="button" variant="ghost" onClick={onClearAll}>
              مسح
            </Button>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-secondary text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-right font-semibold">مستوى السعر</th>
                <th className="px-3 py-2 text-right font-semibold">المعامل</th>
                <th className="px-3 py-2 text-right font-semibold">السعر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr className="bg-primary/5">
                <td className="px-3 py-2 font-medium text-foreground">
                  سعر المبيع الافتراضي
                  <span className="mr-2 text-xs font-semibold text-primary">(المعتمد)</span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">1</td>
                <td className="px-3 py-2">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={defaultPrice}
                    onChange={(e) => onDefaultPriceChange(Number(e.target.value))}
                    className="w-32"
                    dir="ltr"
                  />
                </td>
              </tr>
              {(priceLevels ?? []).map((pl) => (
                <tr key={pl.id}>
                  <td className="px-3 py-2 font-medium text-foreground">{pl.name}</td>
                  <td className="px-3 py-2 text-muted-foreground" dir="ltr">
                    {Number(pl.factor ?? 1)}
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={levelDraft[pl.id] ?? 0}
                      onChange={(e) => onLevelPriceChange(pl.id, Number(e.target.value))}
                      className="w-32"
                      dir="ltr"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-3 text-sm font-semibold text-foreground">العملة والضريبة</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label>العملة</Label>
            <Input
              value={form.currency ?? ''}
              onChange={(e) => set('currency', e.target.value)}
              dir="ltr"
              maxLength={8}
              placeholder="مثال: SAR"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              تُترك فارغة لاستخدام عملة النشاط الافتراضية تلقائياً.
            </p>
          </div>
          <div>
            <Label>سعر التعادل (مقابل عملة النشاط)</Label>
            <Input
              type="number"
              min={0}
              step="0.000001"
              value={form.exchange_rate ?? 1}
              onChange={(e) => set('exchange_rate', Number(e.target.value))}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              1 وحدة من عملة المادة = هذا المقدار من عملة النشاط.
            </p>
          </div>
          <div>
            <Label>نسبة الضريبة (VAT %)</Label>
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.vat_rate ?? 0}
              onChange={(e) => set('vat_rate', Number(e.target.value))}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              مجموع الضريبة على سعر البيع: {formatNumber(taxAmount)} (تلميح فقط).
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function StorageTab({
  form,
  set,
  units,
  unitRows,
  totalStock,
  defaultUnitId,
  defaultPriceOf,
  onSetDefault,
  onUpdate,
  onRemove,
  onAdd,
}: {
  form: ProductInput;
  set: <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => void;
  units: { id: string; name: string; abbreviation: string }[];
  unitRows: UnitRowDraft[];
  totalStock: number;
  defaultUnitId: string;
  defaultPriceOf: (unitId: string) => number;
  onSetDefault: (unitId: string) => void;
  onUpdate: (idx: number, patch: Partial<UnitRowDraft>) => void;
  onRemove: (idx: number) => void;
  onAdd: () => void;
}) {
  const baseUnit = units.find((u) => u.id === form.unit_id);
  const maxHint = (form.max_stock ?? 0) > 0 && (form.max_stock ?? 0) < (form.reorder_level ?? 0);
  const giftHint = (form.gift_quantity ?? 0) > 0 && (form.gift_per_quantity ?? 0) <= 0;

  return (
    <div className="space-y-5">
      <section className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>وحدة القياس (الأساس)</Label>
          <Select value={form.unit_id ?? ''} onChange={(e) => set('unit_id', e.target.value || null)}>
            <option value="">بدون وحدة</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.abbreviation})
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>الكمية الحالية</Label>
          <div className="rounded-md bg-secondary px-3 py-2 font-semibold text-foreground">
            {formatNumber(totalStock)} {baseUnit?.abbreviation ?? ''}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">عرض فقط — تُحدَّث من حركة المخزون.</p>
        </div>
      </section>

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-2 text-sm font-semibold text-foreground">وحدات البيع</h3>
        {form.unit_id ? (
          <>
            <p className="mb-3 text-xs text-muted-foreground">
              «يحتوي على السابقة» = عدد الوحدات من الصف الذي قبله (مثال: الكرتونة تحتوي 12 علبة). «العامل مقابل الأساس» يُحسب تلقائياً. الأسعار تُدار من تبويب «الأسعار» لكل وحدة.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-right font-semibold">الوحدة</th>
                    <th className="px-3 py-2 text-right font-semibold">يحتوي على السابقة</th>
                    <th className="px-3 py-2 text-right font-semibold">العامل مقابل الأساس</th>
                    <th className="px-3 py-2 text-right font-semibold">الباركود</th>
                    <th className="px-3 py-2 text-right font-semibold">سعر المبيع</th>
                    <th className="px-3 py-2 text-center font-semibold">افتراضية</th>
                    <th className="px-3 py-2 text-right font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr className="bg-primary/5">
                    <td className="px-3 py-2 font-medium text-foreground">
                      {baseUnit ? `${baseUnit.name} (${baseUnit.abbreviation})` : '—'}
                      <span className="mr-2 text-xs text-muted-foreground">(الأساس)</span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">—</td>
                    <td className="px-3 py-2 text-muted-foreground" dir="ltr">
                      1
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        value={form.barcode}
                        onChange={(e) => set('barcode', e.target.value)}
                        className="w-32"
                        dir="ltr"
                        placeholder="باركود"
                      />
                    </td>
                    <td className="px-3 py-2 text-muted-foreground" dir="ltr">
                      {formatNumber(form.sale_price)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="radio"
                        name="default-unit"
                        checked={!!form.unit_id && defaultUnitId === form.unit_id}
                        onChange={() => onSetDefault(form.unit_id ?? '')}
                        className="h-4 w-4 accent-primary"
                      />
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">—</td>
                  </tr>
                  {unitRows.map((r, idx) => (
                    <tr key={r.rowKey}>
                      <td className="px-3 py-2">
                        <Select
                          className="w-32"
                          value={r.unit_id}
                          onChange={(e) => onUpdate(idx, { unit_id: e.target.value, active: true })}
                        >
                          <option value="">— اختر —</option>
                          {units.map((u) => (
                            <option
                              key={u.id}
                              value={u.id}
                              disabled={
                                u.id === form.unit_id ||
                                unitRows.some((x) => x.unit_id === u.id && x.rowKey !== r.rowKey)
                              }
                            >
                              {u.name} ({u.abbreviation})
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="0.001"
                          value={r.contains_prev}
                          onChange={(e) => onUpdate(idx, { contains_prev: Number(e.target.value) })}
                          className="w-20"
                          dir="ltr"
                        />
                      </td>
                      <td className="px-3 py-2 text-muted-foreground" dir="ltr">
                        {formatNumber(r.factor)}
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          value={r.barcode}
                          onChange={(e) => onUpdate(idx, { barcode: e.target.value })}
                          className="w-32"
                          placeholder="باركود"
                          dir="ltr"
                        />
                      </td>
                      <td className="px-3 py-2 text-muted-foreground" dir="ltr">
                        {r.unit_id ? formatNumber(defaultPriceOf(r.unit_id)) : '—'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="radio"
                          name="default-unit"
                          checked={!!r.unit_id && defaultUnitId === r.unit_id}
                          onChange={() => onSetDefault(r.unit_id)}
                          className="h-4 w-4 accent-primary"
                          disabled={!r.unit_id}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-3">
                          <label
                            className="flex items-center gap-1 text-xs text-foreground"
                            title="وحدة مرنة: الكمية فيها غير ثابتة الأبعاد/القياس"
                          >
                            <input
                              type="checkbox"
                              checked={r.flexible}
                              onChange={(e) => onUpdate(idx, { flexible: e.target.checked })}
                              className="h-4 w-4 accent-primary"
                            />
                            غير ثابتة
                          </label>
                          <button
                            type="button"
                            onClick={() => onRemove(idx)}
                            className="text-xs font-medium text-destructive hover:underline"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button type="button" variant="outline" className="mt-2" onClick={onAdd}>
              + إضافة وحدة بيعية
            </Button>
          </>
        ) : (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            حدد «وحدة القياس» بالأساس أعلاه لإضافة وحدات بيع إضافية.
          </div>
        )}
      </section>

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-2 text-sm font-semibold text-foreground">حدود التخزين</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label>حد إعادة الطلب (الأدنى)</Label>
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.reorder_level}
              onChange={(e) => set('reorder_level', Number(e.target.value))}
            />
          </div>
          <div>
            <Label>الحد الأعلى</Label>
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.max_stock}
              onChange={(e) => set('max_stock', Number(e.target.value))}
            />
          </div>
          <div>
            <Label>كمية إعادة الطلب</Label>
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.reorder_quantity}
              onChange={(e) => set('reorder_quantity', Number(e.target.value))}
            />
          </div>
        </div>
        {maxHint && (
          <p className="mt-2 text-xs font-medium text-warning">
            الحد الأعلى يجب أن يكون ≥ حد إعادة الطلب.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-2 text-sm font-semibold text-foreground">الهدايا</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          تُمنح هدية عند بيع كمية معينة من هذه المادة.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>كمية الهدية</Label>
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.gift_quantity}
              onChange={(e) => set('gift_quantity', Number(e.target.value))}
            />
          </div>
          <div>
            <Label>لكل كمية</Label>
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.gift_per_quantity}
              onChange={(e) => set('gift_per_quantity', Number(e.target.value))}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          هدية {formatNumber(form.gift_quantity ?? 0)} لكل {formatNumber(form.gift_per_quantity ?? 0)} مباعة.
        </p>
        {giftHint && (
          <p className="mt-2 text-xs font-medium text-warning">
            كمية المؤهلة للهدية (لكل) يجب أن تكون أكبر من صفر عند تفعيل الهدايا.
          </p>
        )}
      </section>
    </div>
  );
}

function SerialNumbersPanel({ productId }: { productId: string }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');

  const { data: serials = [], isLoading } = useQuery({
    queryKey: ['serials', productId],
    queryFn: () => listSerials(productId),
  });

  const registerMut = useMutation({
    mutationFn: async () => {
      const numbers = draft
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (numbers.length === 0) return;
      return registerSerials(productId, numbers);
    },
    onSuccess: (result) => {
      if (!result) return;
      setDraft('');
      qc.invalidateQueries({ queryKey: ['serials', productId] });
      if (result.inserted > 0) {
        toast.success(`تم تسجيل ${result.inserted} رقم تسلسلي`);
      }
      if (result.duplicates.length > 0) {
        toast.warning(
          `الأرقام التالية مكررة ولم تُسجل: ${result.duplicates.slice(0, 5).join('، ')}` +
            (result.duplicates.length > 5 ? '...' : '')
        );
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذر تسجيل الأرقام التسلسلية'),
  });

  const available = serials.filter((s) => s.status === 'in_stock').length;

  return (
    <section className="rounded-lg border border-border p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">الأرقام التسلسلية</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            متوفر {available} من {serials.length} — تُسجل الأرقام يدوياً هنا، وتُستهلك عند البيع لاحقاً.
          </p>
        </div>
        <Badge tone={available > 0 ? 'success' : 'default'}>
          {available}/{serials.length}
        </Badge>
      </div>

      <div className="mb-3 flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="رقم تسلسلي — أو ألصق عدة أرقام أسطراً أو مفصولة بفواصل"
          dir="ltr"
          className="flex-1"
        />
        <Button
          type="button"
          onClick={() => registerMut.mutate()}
          disabled={!draft.trim() || registerMut.isPending}
        >
          تسجيل
        </Button>
      </div>

      <div className="max-h-64 overflow-auto rounded-lg border border-border">
        {isLoading ? (
          <p className="p-3 text-sm text-muted-foreground">جارِ التحميل...</p>
        ) : serials.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">لا توجد أرقام مسجلة بعد.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-secondary text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-right font-semibold">الرقم التسلسلي</th>
                <th className="px-3 py-2 text-right font-semibold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {serials.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2 font-mono text-foreground" dir="ltr">
                    {s.serial_no}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={s.status === 'in_stock' ? 'success' : 'default'}>
                      {s.status === 'in_stock' ? 'متوفر' : 'مباع'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function NeedSaveHint() {
  return (
    <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      احفظ المادة أولاً لعرض بياناتها.
    </p>
  );
}

const MOVEMENT_LABELS: Record<string, string> = {
  purchase: 'مشتريات',
  sale: 'مبيعات',
  transfer_in: 'تحويل وارد',
  transfer_out: 'تحويل صادر',
  adjustment: 'تسوية',
  stocktake: 'جرد',
  opening: 'رصيد افتتاحي',
};

function WarehouseStockPanel({ productId }: { productId: string }) {
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['product-warehouse-stock', productId],
    queryFn: () => listWarehouseStock(productId),
  });

  const total = rows.reduce((s, r) => s + r.quantity_on_hand, 0);

  return (
    <section className="rounded-lg border border-border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">كميات المستودعات</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">الرصيد الفعلي للوحدة الأساسية في كل مستودع.</p>
        </div>
        <Badge tone="default">الإجمالي {formatNumber(total)}</Badge>
      </div>
      <div className="overflow-auto rounded-lg border border-border">
        {isLoading ? (
          <p className="p-3 text-sm text-muted-foreground">جارِ التحميل...</p>
        ) : rows.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">لا توجد أرصدة مسجلة لهذه المادة.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-secondary text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-right font-semibold">المستودع</th>
                <th className="px-3 py-2 text-right font-semibold">الرصيد</th>
                <th className="px-3 py-2 text-right font-semibold">المحجوز</th>
                <th className="px-3 py-2 text-right font-semibold">المتاح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.warehouse_id}>
                  <td className="px-3 py-2 text-foreground">{r.warehouse_name}</td>
                  <td className="px-3 py-2 tabular-nums">{formatNumber(r.quantity_on_hand)}</td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{formatNumber(r.reserved_quantity)}</td>
                  <td className="px-3 py-2 tabular-nums font-medium">
                    {formatNumber(r.quantity_on_hand - r.reserved_quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function MovementPanel({ productId }: { productId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['product-movement', productId],
    queryFn: () => getProductMovement(productId),
  });

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-3 text-sm font-semibold text-foreground">ملخص الحركة</h3>
        {isLoading || !data ? (
          <p className="p-3 text-sm text-muted-foreground">جارِ التحميل...</p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {Object.entries(data.totals).map(([key, value]) => (
                <div key={key} className="rounded-lg border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">{MOVEMENT_LABELS[key] ?? key}</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">{formatNumber(value)}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">آخر تكلفة</p>
                <p className="mt-1 text-sm tabular-nums">{data.lastCost == null ? '—' : formatCurrency(data.lastCost)}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">أعلى تكلفة</p>
                <p className="mt-1 text-sm tabular-nums">{data.maxCost == null ? '—' : formatCurrency(data.maxCost)}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">أدنى تكلفة</p>
                <p className="mt-1 text-sm tabular-nums">{data.minCost == null ? '—' : formatCurrency(data.minCost)}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">متوسط التكلفة</p>
                <p className="mt-1 text-sm tabular-nums">{data.avgCost == null ? '—' : formatCurrency(data.avgCost)}</p>
              </div>
            </div>
          </>
        )}
      </section>

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-3 text-sm font-semibold text-foreground">آخر الحركات</h3>
        <div className="max-h-72 overflow-auto rounded-lg border border-border">
          {isLoading || !data ? (
            <p className="p-3 text-sm text-muted-foreground">جارِ التحميل...</p>
          ) : data.rows.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">لا توجد حركات مسجلة.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-secondary text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-right font-semibold">النوع</th>
                  <th className="px-3 py-2 text-right font-semibold">الكمية</th>
                  <th className="px-3 py-2 text-right font-semibold">التكلفة</th>
                  <th className="px-3 py-2 text-right font-semibold">المستودع</th>
                  <th className="px-3 py-2 text-right font-semibold">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2">{MOVEMENT_LABELS[r.type] ?? r.type}</td>
                    <td className="px-3 py-2 tabular-nums">{formatNumber(r.quantity)}</td>
                    <td className="px-3 py-2 tabular-nums">{formatCurrency(r.unit_cost)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.warehouse_name}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{formatDate(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

function AccountsPanel({ form }: { form: ProductInput }) {
  const { data: accounts = [] } = useQuery({
    queryKey: ['posting-accounts'],
    queryFn: () => listPostingAccounts(),
  });

  const name = (id?: string | null) => {
    const a = accounts.find((x) => x.id === id);
    return a ? `${a.code} — ${a.name}` : '—';
  };

  const rows: { label: string; value: string | null | undefined }[] = [
    { label: 'حساب إيراد المبيعات', value: form.revenue_account_id },
    { label: 'حساب تكلفة البضاعة (COGS)', value: form.cogs_account_id },
    { label: 'حساب المخزون', value: form.inventory_account_id },
    { label: 'حساب المشتريات', value: form.purchase_account_id },
  ];

  if (form.item_type === 'fixed_asset') {
    rows.push(
      { label: 'حساب الأصل', value: form.asset_account_id },
      { label: 'حساب مصروف الاهتلاك', value: form.depreciation_account_id },
      { label: 'حساب مجمع الاهتلاك', value: form.accumulated_depreciation_account_id }
    );
  }

  return (
    <section className="rounded-lg border border-border p-4">
      <h3 className="mb-3 text-sm font-semibold text-foreground">حسابات المادة</h3>
      <dl className="divide-y divide-border">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 py-2">
            <dt className="text-sm text-muted-foreground">{r.label}</dt>
            <dd className="text-sm font-medium text-foreground">{name(r.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function OptionsTab({
  form,
  set,
}: {
  form: ProductInput;
  set: <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => void;
}) {
  const { data: accounts = [] } = useQuery({
    queryKey: ['posting-accounts'],
    queryFn: () => listPostingAccounts(),
  });

  return (
    <div className="space-y-5">
      <section>
        <Label>نوع المادة</Label>
        <Select
          value={form.item_type ?? 'inventory'}
          onChange={(e) => set('item_type', e.target.value as ProductInput['item_type'])}
        >
          <option value="inventory">مستودعية (تُدار بالمخزون)</option>
          <option value="service">خدمية (بدون مخزون)</option>
          <option value="fixed_asset">أصل ثابت (أصول لا تُباع عادياً)</option>
        </Select>
        <p className="mt-1 text-xs text-muted-foreground">
          عند اختيار «أصل ثابت» تظهر معه حقول الأصول الثابتة في هذا التبويب.
        </p>
      </section>

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-3 text-sm font-semibold text-foreground">الحسابات الافتراضية للمادة</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>حساب إيراد المبيعات</Label>
            <AccountSelect
              value={form.revenue_account_id ?? null}
              accounts={accounts}
              onChange={(v) => set('revenue_account_id', v)}
            />
          </div>
          <div>
            <Label>حساب تكلفة البضاعة (COGS)</Label>
            <AccountSelect
              value={form.cogs_account_id ?? null}
              accounts={accounts}
              onChange={(v) => set('cogs_account_id', v)}
            />
          </div>
          <div>
            <Label>حساب المخزون</Label>
            <AccountSelect
              value={form.inventory_account_id ?? null}
              accounts={accounts}
              onChange={(v) => set('inventory_account_id', v)}
            />
          </div>
          <div>
            <Label>حساب المشتريات</Label>
            <AccountSelect
              value={form.purchase_account_id ?? null}
              accounts={accounts}
              onChange={(v) => set('purchase_account_id', v)}
            />
          </div>
        </div>
      </section>

      {form.item_type === 'fixed_asset' && (
        <section className="rounded-lg border border-border p-4">
          <h3 className="mb-3 text-sm font-semibold text-foreground">الأصول الثابتة</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>حساب الأصل</Label>
              <AccountSelect
                value={form.asset_account_id ?? null}
                accounts={accounts}
                onChange={(v) => set('asset_account_id', v)}
              />
            </div>
            <div>
              <Label>حساب مصروف الاهتلاك</Label>
              <AccountSelect
                value={form.depreciation_account_id ?? null}
                accounts={accounts}
                onChange={(v) => set('depreciation_account_id', v)}
              />
            </div>
            <div>
              <Label>حساب مجمع الاهتلاك</Label>
              <AccountSelect
                value={form.accumulated_depreciation_account_id ?? null}
                accounts={accounts}
                onChange={(v) => set('accumulated_depreciation_account_id', v)}
              />
            </div>
            <div>
              <Label>طريقة الاهتلاك</Label>
              <Select
                value={form.depreciation_method ?? 'straight_line'}
                onChange={(e) => set('depreciation_method', e.target.value)}
              >
                <option value="straight_line">القسط الثابت</option>
                <option value="declining">متناقص</option>
                <option value="sum_of_years">مجموع أرقام السنوات</option>
              </Select>
            </div>
            <div>
              <Label>العمر الإنتاجي (بالسنوات)</Label>
              <Input
                type="number"
                min={0}
                step="0.5"
                value={form.useful_life ?? ''}
                onChange={(e) => set('useful_life', e.target.value === '' ? null : Number(e.target.value))}
                placeholder="—"
              />
            </div>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-border p-4">
        <h3 className="mb-3 text-sm font-semibold text-foreground">العوامل الأساسية</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleRow
            label="تاريخ إنتاج"
            description="يُطلب تاريخ إنتاج عند استلام هذه المادة"
            checked={form.has_production_date ?? false}
            onChange={(v) => set('has_production_date', v)}
          />
          <ToggleRow
            label="تاريخ صلاحية"
            description="يُطلب تاريخ انتهاء الصلاحية عند الاستلام"
            checked={form.has_expiry_date ?? false}
            onChange={(v) => set('has_expiry_date', v)}
          />
          <ToggleRow
            label="إخفاء من البحث"
            description="لا تظهر في بحث المنتجات ونقطة البيع"
            checked={form.is_hidden_in_search ?? false}
            onChange={(v) => set('is_hidden_in_search', v)}
          />
          <ToggleRow
            label="أرقام تسلسلية"
            description="مادة تُعقَّب برقم تسلسلي لكل قطعة (تُحفظ وتُدار من هذا التبويب)"
            checked={form.has_serial_number ?? false}
            onChange={(v) => set('has_serial_number', v)}
          />
          {form.has_serial_number && (
            <>
              <ToggleRow
                label="إلزام الرقم للوارد"
                description="يُطلب الرقم التسلسلي عند استلام هذه المادة"
                checked={form.require_serial_in ?? false}
                onChange={(v) => set('require_serial_in', v)}
              />
              <ToggleRow
                label="إلزام الرقم للصادر"
                description="يُطلب الرقم التسلسلي عند بيع هذه المادة"
                checked={form.require_serial_out ?? false}
                onChange={(v) => set('require_serial_out', v)}
              />
            </>
          )}
          <ToggleRow
            label="نشط"
            description="مادة مفعلة أو موقوفة"
            checked={form.is_active}
            onChange={(v) => set('is_active', v)}
          />
        </div>
      </section>
    </div>
  );
}

function AccountSelect({
  value,
  accounts,
  onChange,
}: {
  value: string | null;
  accounts: { id: string; code: string; name: string }[];
  onChange: (value: string | null) => void;
}) {
  return (
    <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">— بدون حساب —</option>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.code} — {a.name}
        </option>
      ))}
    </Select>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-background p-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-primary"
      />
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="mb-1 block text-sm font-medium text-foreground">{children}</label>;
}