import { create } from "zustand";
import type { MonthNameStyle } from "@/lib/dates";
import { DEFAULT_DATE_FORMAT, type DateFormatConfig } from "@/lib/dateFormat";
import { localScopeKey } from "@/lib/localScope";

const STORAGE_KEY = "erp-pos-settings";

export const INVOICE_SECTIONS = [
  { id: "sales", label: "فاتورة مبيعات" },
  { id: "purchase", label: "فاتورة مشتريات" },
  { id: "return", label: "مرتجع" },
  { id: "transfer", label: "فاتورة مناقلة" },
] as const;

export type InvoiceSectionId = (typeof INVOICE_SECTIONS)[number]["id"];

export const DEFAULT_INVOICE_PAYMENT_METHODS = [
  "نقدي",
  "آجل",
  "جزئي",
  "تحويل بنكي",
  "QR",
];

export type CostMethod = "fifo" | "average";

export interface DefaultAccountIds {
  revenue_account_id: string | null;
  cogs_account_id: string | null;
  inventory_account_id: string | null;
  purchase_account_id: string | null;
}

export const EMPTY_DEFAULT_ACCOUNT_IDS: DefaultAccountIds = {
  revenue_account_id: null,
  cogs_account_id: null,
  inventory_account_id: null,
  purchase_account_id: null,
};

export interface SettingsState {
  /** صيغة أسماء الشهور المعروضة في منتقيات وتقاويم التواريخ. */
  monthNamesStyle: MonthNameStyle;
  /** كيفية عرض التاريخ في الحقول والمودالات. */
  dateFormat: DateFormatConfig;
  /** طريقة التكلفة الافتراضية عند إضافة مادة جديدة (يبقى قابلاً للتعديل لكل مادة). */
  defaultCostMethod: CostMethod;
  /** نسبة الضريبة الافتراضية عند إضافة مادة جديدة (تحتسب لكل مادة عند إنشائها). */
  defaultVatRate: number;
  /** الحسابات الافتراضية التي تُملىء بها المواد الجديدة (إيراد المبيعات، COGS، المخزون، المشتريات). */
  defaultAccountIds: DefaultAccountIds;
  /** الفواتير التي يُسمح فيها بالبيع أكثر من الكمية المستودعية. فارغة = لا يُسمح في أي قسم. */
  oversellSections: InvoiceSectionId[];
  /** الفواتير التي يُسمح فيها بإدخال مادة غير موجودة في المستودع. فارغة = لا يُسمح في أي قسم. */
  nonStockItemSections: InvoiceSectionId[];
  /** طرائق الدفع المتاحة في الفاتورة (نقدي، آجل، تحويل بنكي، QR...). */
  paymentMethods: string[];
  /** السماح بحذف المستودع حتى لو يحتوي على منتجات أو مخزون. */
  allowDeleteWarehouseWithStock: boolean;
  setMonthNamesStyle: (style: MonthNameStyle) => void;
  setDateFormat: (format: DateFormatConfig) => void;
  setDefaultCostMethod: (method: CostMethod) => void;
  setDefaultVatRate: (rate: number) => void;
  setDefaultAccountIds: (accounts: DefaultAccountIds) => void;
  setOversellSections: (sections: InvoiceSectionId[]) => void;
  setNonStockItemSections: (sections: InvoiceSectionId[]) => void;
  setPaymentMethods: (methods: string[]) => void;
  setAllowDeleteWarehouseWithStock: (allow: boolean) => void;
}

function sanitizeDateFormat(value: unknown): DateFormatConfig {
  if (!value || typeof value !== "object") return DEFAULT_DATE_FORMAT;
  const src = value as Partial<DateFormatConfig>;
  const mode =
    src.mode === "digits" || src.mode === "mixed" || src.mode === "words"
      ? src.mode
      : DEFAULT_DATE_FORMAT.mode;
  const order =
    src.order === "dmy" || src.order === "mdy" || src.order === "ymd"
      ? src.order
      : DEFAULT_DATE_FORMAT.order;
  const separator =
    src.separator === "-" ||
    src.separator === "/" ||
    src.separator === "." ||
    src.separator === " "
      ? src.separator
      : DEFAULT_DATE_FORMAT.separator;
  return {
    mode,
    order,
    separator,
    padDay: typeof src.padDay === "boolean" ? src.padDay : DEFAULT_DATE_FORMAT.padDay,
    padMonth:
      typeof src.padMonth === "boolean" ? src.padMonth : DEFAULT_DATE_FORMAT.padMonth,
    shortYear:
      typeof src.shortYear === "boolean"
        ? src.shortYear
        : DEFAULT_DATE_FORMAT.shortYear,
  };
}

function sanitizeSectionList(value: unknown, fallback: InvoiceSectionId[] = []): InvoiceSectionId[] {
  if (!Array.isArray(value)) return fallback;
  const valid = new Set<string>(INVOICE_SECTIONS.map((s) => s.id));
  const seen = new Set<InvoiceSectionId>();
  const list: InvoiceSectionId[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !valid.has(item)) continue;
    const id = item as InvoiceSectionId;
    if (seen.has(id)) continue;
    seen.add(id);
    list.push(id);
  }
  return list;
}

function sanitizeStringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    list.push(cleaned);
  }
  return list.length > 0 ? list : fallback;
}

function sanitizeDefaultAccountIds(value: unknown): DefaultAccountIds {
  if (!value || typeof value !== "object") return EMPTY_DEFAULT_ACCOUNT_IDS;
  const src = value as Partial<DefaultAccountIds>;
  return {
    revenue_account_id:
      typeof src.revenue_account_id === "string" ? src.revenue_account_id : null,
    cogs_account_id:
      typeof src.cogs_account_id === "string" ? src.cogs_account_id : null,
    inventory_account_id:
      typeof src.inventory_account_id === "string" ? src.inventory_account_id : null,
    purchase_account_id:
      typeof src.purchase_account_id === "string" ? src.purchase_account_id : null,
  };
}

function loadSettings(): Omit<
  SettingsState,
  | "setMonthNamesStyle"
  | "setDateFormat"
  | "setDefaultCostMethod"
  | "setDefaultVatRate"
  | "setDefaultAccountIds"
  | "setOversellSections"
  | "setNonStockItemSections"
  | "setPaymentMethods"
  | "setAllowDeleteWarehouseWithStock"
> {
  const defaults: Omit<
    SettingsState,
    | "setMonthNamesStyle"
    | "setDateFormat"
    | "setDefaultCostMethod"
    | "setDefaultVatRate"
    | "setDefaultAccountIds"
    | "setOversellSections"
    | "setNonStockItemSections"
    | "setPaymentMethods"
    | "setAllowDeleteWarehouseWithStock"
  > = {
    monthNamesStyle: "levantine" as MonthNameStyle,
    dateFormat: DEFAULT_DATE_FORMAT,
    defaultCostMethod: "fifo" as CostMethod,
    defaultVatRate: 0,
    defaultAccountIds: EMPTY_DEFAULT_ACCOUNT_IDS,
    oversellSections: [] as InvoiceSectionId[],
    nonStockItemSections: [] as InvoiceSectionId[],
    paymentMethods: DEFAULT_INVOICE_PAYMENT_METHODS,
    allowDeleteWarehouseWithStock: false,
  };
  try {
    const raw = localStorage.getItem(localScopeKey(STORAGE_KEY));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as {
      monthNamesStyle?: MonthNameStyle;
      dateFormat?: unknown;
      oversellSections?: unknown;
      nonStockItemSections?: unknown;
      // حقول قديمة (boolean) من نسخة سابقة — تُحوَّل عند غياب الأقسام الجديدة
      allowOversell?: boolean;
      allowSellNonStockItem?: boolean;
      paymentMethods?: unknown;
      defaultCostMethod?: unknown;
      defaultVatRate?: unknown;
      defaultAccountIds?: unknown;
      allowDeleteWarehouseWithStock?: boolean;
    };
    const oversellSections =
      parsed.oversellSections !== undefined
        ? sanitizeSectionList(parsed.oversellSections)
        : parsed.allowOversell === true
          ? INVOICE_SECTIONS.map((s) => s.id)
          : defaults.oversellSections;
    const nonStockItemSections =
      parsed.nonStockItemSections !== undefined
        ? sanitizeSectionList(parsed.nonStockItemSections)
        : parsed.allowSellNonStockItem === true
          ? INVOICE_SECTIONS.map((s) => s.id)
          : defaults.nonStockItemSections;
    return {
      monthNamesStyle:
        parsed.monthNamesStyle === "western" ? "western" : "levantine",
      dateFormat: sanitizeDateFormat(parsed.dateFormat),
      defaultCostMethod:
        parsed.defaultCostMethod === "average" ? "average" : "fifo",
      defaultVatRate:
        typeof parsed.defaultVatRate === "number" &&
        Number.isFinite(parsed.defaultVatRate) &&
        parsed.defaultVatRate >= 0
          ? parsed.defaultVatRate
          : 0,
      defaultAccountIds: sanitizeDefaultAccountIds(parsed.defaultAccountIds),
      oversellSections,
      nonStockItemSections,
      paymentMethods: sanitizeStringList(
        parsed.paymentMethods,
        DEFAULT_INVOICE_PAYMENT_METHODS,
      ),
      allowDeleteWarehouseWithStock: parsed.allowDeleteWarehouseWithStock === true,
    };
  } catch {
    return defaults;
  }
}

function persist(state: Omit<
  SettingsState,
  | "setMonthNamesStyle"
  | "setDateFormat"
  | "setDefaultCostMethod"
  | "setDefaultVatRate"
  | "setDefaultAccountIds"
  | "setOversellSections"
  | "setNonStockItemSections"
  | "setPaymentMethods"
  | "setAllowDeleteWarehouseWithStock"
>) {
  try {
    localStorage.setItem(localScopeKey(STORAGE_KEY), JSON.stringify(state));
  } catch {
    // تجاهل أخطاء التخزين
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const snapshot = () => {
    const s = get();
    return {
      monthNamesStyle: s.monthNamesStyle,
      dateFormat: s.dateFormat,
      defaultCostMethod: s.defaultCostMethod,
      defaultVatRate: s.defaultVatRate,
      defaultAccountIds: s.defaultAccountIds,
      oversellSections: s.oversellSections,
      nonStockItemSections: s.nonStockItemSections,
      paymentMethods: s.paymentMethods,
      allowDeleteWarehouseWithStock: s.allowDeleteWarehouseWithStock,
    };
  };
  return {
    ...loadSettings(),
    setMonthNamesStyle: (style) => {
      set({ monthNamesStyle: style });
      persist(snapshot());
    },
    setDateFormat: (format) => {
      set({ dateFormat: format });
      persist(snapshot());
    },
    setDefaultCostMethod: (method) => {
      set({ defaultCostMethod: method });
      persist(snapshot());
    },
    setDefaultVatRate: (rate) => {
      set({ defaultVatRate: rate });
      persist(snapshot());
    },
    setDefaultAccountIds: (accounts) => {
      set({ defaultAccountIds: accounts });
      persist(snapshot());
    },
    setOversellSections: (sections) => {
      set({ oversellSections: sections });
      persist(snapshot());
    },
    setNonStockItemSections: (sections) => {
      set({ nonStockItemSections: sections });
      persist(snapshot());
    },
    setPaymentMethods: (methods) => {
      set({ paymentMethods: methods });
      persist(snapshot());
    },
    setAllowDeleteWarehouseWithStock: (allow) => {
      set({ allowDeleteWarehouseWithStock: allow });
      persist(snapshot());
    },
  };
});