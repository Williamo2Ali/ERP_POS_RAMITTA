import { useEffect, useMemo, useRef, useState } from "react";
// TODO: Later used to move between and view all sale bills
// import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Calendar,
  Eye,
  FilePlus2,
  HardDriveDownload,
  Minus,
  Package,
  PackagePlus,
  Plus,
  Printer,
  Save,
  Search,
  SlidersHorizontal,
  NotebookPen,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { Button, Input, Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";
import {
  searchSaleProducts,
  getBaseSalePrice,
  listProductsByIds,
  type ProductWithRelations,
} from "@/services/productsService";
import {
  getNextSaleInvoiceNumber,
  listPriceLevels,
} from "@/services/salesService";
import { listCurrencies } from "@/services/currenciesService";
import { listUsers } from "@/services/usersService";
import ModalProductsSelect from "@/pages/products/ModalProductsSelect";
import ModalContactsSelect from "@/pages/contacts/ModalContactsSelect";
import ModalCurrenciesSelect from "@/pages/currencies/ModalCurrenciesSelect";
import ModalUnitsSelect from "@/pages/units/ModalUnitsSelect";
import ModalPricesList, { type PriceOption } from "@/components/modals/ModalPricesList";
import ModalNumpad from "@/components/modals/ModalNumpad";
import ModalWarehousesSelect from "@/pages/warehouses/ModalWarehousesSelect";
import ModalCostCenterSelect from "@/pages/costcenter/ModalCostCenterSelect";
import PageSalesOptions from "@/pages/sales/PageSalesOptions";
import PageSalsesQed from "@/pages/sales/PageSalsesQed";
import NumberToTextModal from "@/components/modals/NumberToTextModal";
import ModalTextEditor from "@/components/modals/ModalTextEditor";
import ModalDateOptions from "@/components/modals/ModalDateOptions";
import DateSelect from "@/components/Calendar/DateSelect";
import { useSettingsStore } from "@/stores/settingsStore";
import { useToast } from "@/components/ui/Toasts";
import { getMaxDrafts } from "@/services/subscriptionsService";
import {
  deleteSalesDraftEntry,
  getSalesDraftEntry,
  SalesDraftsError,
  upsertSalesDraftEntry,
} from "./salesDrafts";

type InvoiceKey = keyof InvoiceLine;
type InvoiceColumn = Exclude<InvoiceKey, "id" | "discountPercent" | "productId">;

const columnLabels: Record<InvoiceColumn, string> = {
  item: "المادة",
  quantity: "الكمية",
  gift: "هدايا",
  unit: "الوحدة",
  unitPrice: "الإفرادي",
  total: "الإجمالي",
  discount: "حسم",
};

const colWidths: Record<"hash" | InvoiceColumn, string> = {
  hash: "w-12",
  item: "w-64",
  quantity: "w-24",
  gift: "w-20",
  unit: "w-24",
  unitPrice: "w-28",
  total: "w-28",
  discount: "w-24",
};

type InvoiceLine = {
  id: number;
  item: string;
  quantity: string;
  gift: string;
  unit: string;
  unitPrice: string;
  total: string;
  discount: string;
  discountPercent: string;
  /** هوية المادة للدمج ومنع التكرار (لا تُعرض كعمود) */
  productId?: string;
};

const NEW_INVOICE_ROWS = 7;

const emptyLine = (id: number): InvoiceLine => ({
  id,
  item: "",
  quantity: "",
  gift: "",
  unit: "",
  unitPrice: "",
  total: "",
  discountPercent: "",
  discount: "",
});

type SaleDraft = {
  invoiceNumber: string;
  customer: string;
  customerAccount: string;
  currency: string;
  date: string;
  notes: string;
  warehouse: string;
  costCenter: string;
  priceLevelId: string;
  reference: string;
  salespersonId: string;
  salespersonName: string;
  paymentTerms: "cash" | "credit" | "partial";
  paidAmount: string;
  taxRate: string;
  lines: InvoiceLine[];
  activeLine: number;
};

type PaymentTerms = "cash" | "credit" | "partial";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid min-w-0 grid-cols-[6.5rem_1fr] items-center gap-2 text-sm font-semibold text-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function PageSales({ onClose, draftId: propDraftId }: { onClose: () => void; draftId?: string | null }) {
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [customer, setCustomer] = useState("");
  const [currency, setCurrency] = useState("syp");
  const [currencyMeta, setCurrencyMeta] = useState<
    Record<string, { name: string; symbol: string | null }>
  >({});
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [notesEditorOpen, setNotesEditorOpen] = useState(false);
  const [dateOptionsOpen, setDateOptionsOpen] = useState(false);
  const dateFormatConfig = useSettingsStore((s) => s.dateFormat);
  const setDateFormat = useSettingsStore((s) => s.setDateFormat);
  const [warehouse, setWarehouse] = useState("");
  const [costCenter, setCostCenter] = useState("");
  const [costCenterModalOpen, setCostCenterModalOpen] = useState(false);
  const [priceLevelId, setPriceLevelId] = useState("");
  const [priceLevels, setPriceLevels] = useState<
    Awaited<ReturnType<typeof listPriceLevels>>
  >([]);
  const [reference, setReference] = useState("");
  const [salespersonId, setSalespersonId] = useState("");
  const [salespersonName, setSalespersonName] = useState("");
  const [salespeople, setSalespeople] = useState<
    Awaited<ReturnType<typeof listUsers>>
  >([]);
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>("cash");
  const [paidAmount, setPaidAmount] = useState("");
  const [taxRate, setTaxRate] = useState("0");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [lines, setLines] = useState<InvoiceLine[]>(() =>
    Array.from({ length: NEW_INVOICE_ROWS }, (_, index) => emptyLine(index + 1)),
  );
  const [activeLine, setActiveLine] = useState(1);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [modalQuery, setModalQuery] = useState("");
  const [pendingLine, setPendingLine] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState<"close" | "new" | null>(null);
  const [cellEditor, setCellEditor] = useState<{
    lineId: number;
    key: InvoiceColumn;
  } | null>(null);
  const [cellEditorValue, setCellEditorValue] = useState("");
  const [discountEditor, setDiscountEditor] = useState<{
    lineId: number;
    mode: "amount" | "percent";
    value: string;
  } | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerAccount, setCustomerAccount] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [qedOpen, setQedOpen] = useState(false);
  const [textAmount, setTextAmount] = useState<number | null>(null);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [warehouseModalOpen, setWarehouseModalOpen] = useState(false);
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [unitLineId, setUnitLineId] = useState<number | null>(null);
  const [priceModal, setPriceModal] = useState<{
    lineId: number;
    product: ProductWithRelations | null;
    loaded: boolean;
  } | null>(null);
  const [giftNumpadLineId, setGiftNumpadLineId] = useState<number | null>(null);
  const [discountNumpadLineId, setDiscountNumpadLineId] = useState<number | null>(null);
  // تخزين مؤقت لمواد السطور (لهوية التسعير) لتفادي إعادة الجلب
  const productCache = useRef(new Map<string, ProductWithRelations>());
  const [savedFlash, setSavedFlash] = useState(false);
  // النموذج الصريح: مسودة محلية متعددة بلا حفظ تلقائي — بصمة آخر حفظ صريح
  const [draftId, setDraftId] = useState<string | null>(propDraftId ?? null);
  const [maxDrafts, setMaxDrafts] = useState<number | null>(null);
  const savedRef = useRef<string>("");
  const toast = useToast();

  const total = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const value = Number.parseFloat(line.total);
        return sum + (Number.isFinite(value) ? value : 0);
      }, 0),
    [lines],
  );

  const piecesTotal = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const value = Number.parseFloat(line.quantity);
        return sum + (Number.isFinite(value) ? value : 0);
      }, 0),
    [lines],
  );

  const giftsTotal = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const value = Number.parseFloat(line.gift);
        return sum + (Number.isFinite(value) ? value : 0);
      }, 0),
    [lines],
  );

  const taxRateNum = useMemo(() => {
    const value = Number.parseFloat(taxRate);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }, [taxRate]);

  const taxTotal = useMemo(
    () => (total * taxRateNum) / 100,
    [total, taxRateNum],
  );

  const grandTotal = useMemo(() => total + taxTotal, [total, taxTotal]);

  const paidAmountNum = useMemo(() => {
    if (paymentTerms === "credit") return 0;
    const value = Number.parseFloat(paidAmount);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }, [paymentTerms, paidAmount]);

  const remaining = useMemo(
    () => grandTotal - paidAmountNum,
    [grandTotal, paidAmountNum],
  );

  // إعادة حساب الحسم والإجمالي لسطر بعد تغير الكمية أو السعر (نفس منطق updateLine)
  const recalcLine = (line: InvoiceLine): InvoiceLine => {
    const qty = Number.parseFloat(line.quantity);
    const price = Number.parseFloat(line.unitPrice);
    if (!Number.isFinite(qty) || !Number.isFinite(price)) return line;
    const gross = qty * price;
    const pct = Number.parseFloat(line.discountPercent);
    let discount: number;
    if (Number.isFinite(pct) && pct > 0) {
      discount = (gross * pct) / 100;
    } else {
      const fixed = Number.parseFloat(line.discount);
      discount = Number.isFinite(fixed) ? fixed : 0;
    }
    return {
      ...line,
      discount: discount > 0 ? discount.toFixed(2) : "",
      total: Math.max(0, gross - discount).toFixed(2),
    };
  };

  const unitTextOf = (product: ProductWithRelations): string => product.unit?.name ?? "";

  // هل يمثل هذا السطر المادة نفسها؟ (بالهوية أولاً، ثم بالاسم+الوحدة للمسودات القديمة)
  const isSameProductLine = (line: InvoiceLine, product: ProductWithRelations): boolean => {
    if (line.productId) return line.productId === product.id;
    if (!line.item.trim()) return false;
    return line.item.trim() === product.name && line.unit === unitTextOf(product);
  };

  const updateLine = (id: number, key: keyof InvoiceLine, value: string) => {
    setLines((current) =>
      current.map((line) => {
        if (line.id !== id) return line;
        const next = { ...line, [key]: value };
        if (key === "quantity" || key === "unitPrice") return recalcLine(next);
        return next;
      }),
    );
  };

  const bumpQuantity = (id: number, delta: number) => {
    const line = lines.find((l) => l.id === id);
    if (!line || !line.item.trim()) return;
    const currentQty = Number.parseFloat(line.quantity);
    const nextQty = Number.isFinite(currentQty)
      ? currentQty + delta
      : delta > 0
        ? 1
        : 1;
    updateLine(id, "quantity", String(Math.max(1, nextQty)));
  };

  const openCellEditor = (lineId: number, key: InvoiceColumn) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    if (key === "quantity" && !line.item.trim()) return;
    setCellEditor({ lineId, key });
    setCellEditorValue(line[key]);
  };

  const saveCellEditor = () => {
    if (!cellEditor) return;
    let value = cellEditorValue;
    if (cellEditor.key === "quantity") {
      const qty = Number.parseFloat(value);
      value = String(Number.isFinite(qty) ? Math.max(1, qty) : "");
    }
    updateLine(cellEditor.lineId, cellEditor.key, value);
    setCellEditor(null);
  };

  const openDiscountEditor = (lineId: number) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    const pct = Number.parseFloat(line.discountPercent);
    if (Number.isFinite(pct) && pct > 0) {
      setDiscountEditor({ lineId, mode: "percent", value: line.discountPercent });
    } else {
      setDiscountEditor({ lineId, mode: "amount", value: line.discount });
    }
  };

  const applyDiscountEditor = () => {
    if (!discountEditor) return;
    const { lineId, mode, value } = discountEditor;
    applyDiscountAmount(lineId, mode, value);
    setDiscountEditor(null);
  };

  // منطق الحسم المشترك: محرر الحسم (مبلغ/نسبة) ولوحة الأرقام (مبلغ)
  const applyDiscountAmount = (lineId: number, mode: "amount" | "percent", rawValue: string) => {
    const input = String(rawValue ?? "").replace(",", ".");
    setLines((current) =>
      current.map((line) => {
        if (line.id !== lineId) return line;
        const next = { ...line };
        const qty = Number.parseFloat(next.quantity);
        const price = Number.parseFloat(next.unitPrice);
        const gross =
          Number.isFinite(qty) && Number.isFinite(price)
            ? Math.max(0, qty * price)
            : 0;
        const entered = Number.parseFloat(input);
        let discountAmount = 0;
        if (mode === "percent") {
          next.discountPercent = Number.isFinite(entered) && entered > 0 ? input : "";
          if (Number.isFinite(entered) && entered > 0) {
            discountAmount = (gross * entered) / 100;
          }
        } else {
          next.discountPercent = "";
          discountAmount = Number.isFinite(entered) && entered > 0 ? entered : 0;
        }
        next.discount = discountAmount > 0 ? discountAmount.toFixed(2) : "";
        next.total = Math.max(0, gross - discountAmount).toFixed(2);
        return next;
      }),
    );
  };

  const businessPrice = (
    product: ProductWithRelations,
    unitId: string,
  ): number => {
    const prices = product.product_prices ?? [];
    if (priceLevelId) {
      const lvl = prices.find(
        (pp) => pp.price_level_id === priceLevelId && pp.unit_id === unitId,
      );
      if (lvl) return Number(lvl.price);
      const baseUnit =
        product.product_units?.find((u) => u.is_base)?.unit_id ??
        product.unit_id;
      const lvlBase = prices.find(
        (pp) => pp.price_level_id === priceLevelId && pp.unit_id === baseUnit,
      );
      if (lvlBase) return Number(lvlBase.price);
    }
    return getBaseSalePrice(product);
  };

  const productFields = (product: ProductWithRelations) => {
    const price = businessPrice(product, product.unit?.id ?? "");
    return {
      productId: product.id,
      item: product.name,
      quantity: "1",
      unit: product.unit?.name ?? "",
      unitPrice: price.toFixed(2),
      total: price.toFixed(2),
    };
  };

  // جلب المادة الكاملة لسطر (لهوية التسعير) مع تخزين مؤقت
  const resolveLineProduct = async (line: InvoiceLine): Promise<ProductWithRelations | null> => {
    if (!line.productId) return null;
    const cached = productCache.current.get(line.productId);
    if (cached) return cached;
    try {
      const rows = await listProductsByIds([line.productId]);
      const product = rows[0] ?? null;
      if (product) productCache.current.set(line.productId, product);
      return product;
    } catch {
      return null;
    }
  };

  // مطابقة نص وحدة السطر مع وحدات المادة → unit_id ('' عند التعذر)
  const unitIdForLine = (line: InvoiceLine, product: ProductWithRelations): string => {
    const text = line.unit.trim();
    if (product.unit && (product.unit.abbreviation === text || product.unit.name === text)) {
      return product.unit.id;
    }
    const found = (product.product_units ?? []).find(
      (u) => u.unit && (u.unit.abbreviation === text || u.unit.name === text),
    );
    return found?.unit_id ?? "";
  };

  // سعر مستوى معين لوحدة معينة — يسقط دائماً على قيمة (مسجل → أساس → سعر المبيع)
  // حتى تُعرض كافة التسعيرات في النافذة ولو تكررت القيم
  const levelPriceFor = (
    product: ProductWithRelations,
    unitId: string,
    levelId: string | null,
  ): number => {
    const prices = product.product_prices ?? [];
    if (unitId) {
      const exact = prices.find((pp) => pp.price_level_id === levelId && pp.unit_id === unitId);
      if (exact) return Number(exact.price);
    }
    const baseUnit = product.product_units?.find((u) => u.is_base)?.unit_id ?? product.unit_id;
    if (unitId && baseUnit && unitId !== baseUnit) {
      const fallback = prices.find((pp) => pp.price_level_id === levelId && pp.unit_id === baseUnit);
      if (fallback) return Number(fallback.price);
    }
    return getBaseSalePrice(product);
  };

  // خيارات نافذة التسعيرات: سعر المبيع + كل المستويات دائماً (ولو تكررت الأسعار)
  const priceOptionsFor = (product: ProductWithRelations, unitId: string): PriceOption[] => {
    const options: PriceOption[] = [
      { id: "default", label: "سعر المبيع", price: levelPriceFor(product, unitId, null) },
    ];
    for (const level of priceLevels) {
      options.push({ id: level.id, label: level.name, price: levelPriceFor(product, unitId, level.id) });
    }
    return options;
  };

  // فتح نافذة التسعيرات لسطر (تُجلب المادة عند الحاجة)
  const openPriceOptions = async (lineId: number) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    const cached = line.productId ? (productCache.current.get(line.productId) ?? null) : null;
    setPriceModal({ lineId, product: cached, loaded: !!cached || !line.productId });
    if (!cached && line.productId) {
      const product = await resolveLineProduct(line);
      setPriceModal((current) =>
        current && current.lineId === lineId ? { lineId, product, loaded: true } : current,
      );
    }
  };

  const addLine = () => {
    const id = Math.max(0, ...lines.map((line) => line.id)) + 1;
    setLines((current) => [...current, emptyLine(id)]);
    setActiveLine(id);
  };

  const removeLine = () => {
    if (lines.length <= 1) return;
    setLines((current) => current.filter((line) => line.id !== activeLine));
    setActiveLine(lines.find((line) => line.id !== activeLine)?.id ?? 1);
  };
  const activeIndex = lines.findIndex((l) => l.id === activeLine);
  const moveLine = (delta: -1 | 1) => {
    setLines((current) => {
      const idx = current.findIndex((l) => l.id === activeLine);
      const swap = idx + delta;
      if (idx < 0 || swap < 0 || swap >= current.length) return current;
      const next = [...current];
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });
  };

  const resetFields = () => {
    const today = new Date().toISOString().slice(0, 10);
    setInvoiceNumber("");
    setCustomer("");
    setCustomerAccount("");
    setCurrency("syp");
    setDate(today);
    setNotes("");
    setWarehouse("");
    setCostCenter("");
    setPriceLevelId("");
    setReference("");
    setSalespersonId("");
    setSalespersonName("");
    setPaymentTerms("cash");
    setPaidAmount("");
    setTaxRate("0");
    const blankLines = Array.from({ length: NEW_INVOICE_ROWS }, (_, index) => emptyLine(index + 1));
    setLines(blankLines);
    setActiveLine(1);
    // بصمة الفارغ الجديد — وإلا اعتُبرت الفاتورة الفارغة معدّلة
    savedRef.current = JSON.stringify({
      invoiceNumber: "",
      customer: "",
      customerAccount: "",
      currency: "syp",
      date: today,
      notes: "",
      warehouse: "",
      costCenter: "",
      priceLevelId: "",
      reference: "",
      salespersonId: "",
      salespersonName: "",
      paymentTerms: "cash",
      paidAmount: "",
      taxRate: "0",
      lines: blankLines,
      activeLine: 1,
    });
  };

  const handlePrint = () => {
    setPreviewOpen(true);
    window.setTimeout(() => window.print(), 150);
  };

  const handleItemKeyEnter = async (
    event: React.KeyboardEvent<HTMLInputElement>,
    lineId: number,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const line = lines.find((l) => l.id === lineId);
    if (!line || !line.item.trim()) return;
    try {
      const rows = await searchSaleProducts(line.item.trim());
      if (rows.length === 1) {
        const product = rows[0];
        // المادة موجودة في سطر آخر: تُضاف الكمية إليه بدل التكرار
        const dup = lines.find((l) => l.id !== lineId && isSameProductLine(l, product));
        if (dup) {
          const q = Number.parseFloat(dup.quantity);
          const bumped = recalcLine({ ...dup, quantity: String((Number.isFinite(q) ? q : 0) + 1) });
          setLines((current) =>
            current.map((l) => (l.id === dup.id ? bumped : l.id === lineId ? emptyLine(lineId) : l)),
          );
          setActiveLine(dup.id);
        } else {
          setLines((current) =>
            current.map((l) =>
              l.id === lineId ? { ...l, ...productFields(product) } : l,
            ),
          );
          setActiveLine(lineId);
        }
      } else if (rows.length > 1) {
        openProductModal(lineId);
      }
    } catch {
      // يبقى النص كما أدخله المستخدم عند فشل البحث
    }
  };

  const openProductModal = (lineId: number, queryText?: string) => {
    const line = lines.find((l) => l.id === lineId);
    setPendingLine(lineId);
    setModalQuery(queryText ?? line?.item.trim() ?? "");
    setProductModalOpen(true);
  };

  const handleProductsConfirm = (products: ProductWithRelations[]) => {
    addProductsToInvoice(products);
    setProductModalOpen(false);
    setPendingLine(null);
  };

  const closeProductModal = () => {
    setProductModalOpen(false);
    setPendingLine(null);
  };

  const addProductsToInvoice = (products: ProductWithRelations[]) => {
    if (products.length === 0) return;
    const baseMax = Math.max(0, ...lines.map((l) => l.id));
    const usesPending =
      pendingLine != null && lines.some((l) => l.id === pendingLine);
    let focusId: number | null = null;
    setLines((current) => {
      const next = [...current];
      const pendingIdx =
        pendingLine != null ? next.findIndex((l) => l.id === pendingLine) : -1;
      let insertAt = pendingIdx >= 0 ? pendingIdx + 1 : next.length;
      products.forEach((p, index) => {
        // المادة موجودة مسبقاً: تُضاف الكمية إليها بدل سطر مكرر
        const dupIdx = next.findIndex((l) => isSameProductLine(l, p));
        if (dupIdx >= 0) {
          const target = next[dupIdx];
          const q = Number.parseFloat(target.quantity);
          next[dupIdx] = recalcLine({ ...target, quantity: String((Number.isFinite(q) ? q : 0) + 1) });
          focusId = target.id;
          return;
        }
        if (index === 0 && pendingIdx >= 0) {
          next[pendingIdx] = { ...next[pendingIdx], ...productFields(p) };
          insertAt = pendingIdx + 1;
        } else {
          const id = Math.max(0, ...next.map((l) => l.id)) + 1;
          next.splice(insertAt, 0, { ...emptyLine(id), ...productFields(p) });
          insertAt += 1;
        }
      });
      return next;
    });
    let activeId: number;
    if (focusId != null) {
      activeId = focusId;
    } else if (usesPending) {
      activeId =
        products.length > 1
          ? baseMax + (products.length - 1)
          : (pendingLine as number);
    } else {
      activeId = baseMax + products.length;
    }
    setActiveLine(activeId);
  };

  const buildDraft = (): SaleDraft => ({
    invoiceNumber,
    customer,
    customerAccount,
    currency,
    date,
    notes,
    warehouse,
    costCenter,
    priceLevelId,
    reference,
    salespersonId,
    salespersonName,
    paymentTerms,
    paidAmount,
    taxRate,
    lines,
    activeLine,
  });

  const hasItems = lines.some((l) => l.item.trim() !== "");

  // بصمة الحالة للمقارنة (لا حفظ تلقائي — الإغلاق يسأل فقط عند اختلافها)
  const fingerprint = () => JSON.stringify(buildDraft());

  useEffect(() => {
    getMaxDrafts()
      .then(setMaxDrafts)
      .catch(() => setMaxDrafts(3));
    if (!propDraftId) {
      savedRef.current = fingerprint();
      getNextSaleInvoiceNumber()
        .then((num) =>
          // الرقم التلقائي ليس تعديلاً من المستخدم — يُحقن في البصمة أيضاً
          setInvoiceNumber((current) => {
            if (current) return current;
            try {
              const prev = JSON.parse(savedRef.current) as { invoiceNumber?: string };
              prev.invoiceNumber = num;
              savedRef.current = JSON.stringify(prev);
            } catch {
              // تُبقي البصمة القديمة — أسوأ الحالات مودال إضافي لا فقدان
            }
            return num;
          })
        )
        .catch(() => {});
      return;
    }
    try {
      const entry = getSalesDraftEntry(propDraftId);
      if (!entry) return;
      const draft = entry.snapshot;
      const restoredDate = draft.date ?? new Date().toISOString().slice(0, 10);
      const restoredLines =
        Array.isArray(draft.lines) && draft.lines.length > 0 ? draft.lines : lines;
      setInvoiceNumber(draft.invoiceNumber ?? "");
      setCustomer(draft.customer ?? "");
      setCustomerAccount(draft.customerAccount ?? "");
      setCurrency(draft.currency ?? "syp");
      setDate(restoredDate);
      setNotes(draft.notes ?? "");
      setWarehouse(draft.warehouse ?? "");
      setCostCenter(draft.costCenter ?? "");
      setPriceLevelId(draft.priceLevelId ?? "");
      setReference(draft.reference ?? "");
      setSalespersonId(draft.salespersonId ?? "");
      setSalespersonName(draft.salespersonName ?? "");
      setPaymentTerms(draft.paymentTerms ?? "cash");
      setPaidAmount(draft.paidAmount ?? "");
      setTaxRate(draft.taxRate ?? "0");
      setLines(restoredLines);
      setActiveLine(draft.activeLine ?? 1);
      // نفس ترتيب مفاتيح buildDraft — وإلا اعتُبرت المسودة معدّلة فور فتحها
      savedRef.current = JSON.stringify({
        invoiceNumber: draft.invoiceNumber ?? "",
        customer: draft.customer ?? "",
        customerAccount: draft.customerAccount ?? "",
        currency: draft.currency ?? "syp",
        date: restoredDate,
        notes: draft.notes ?? "",
        warehouse: draft.warehouse ?? "",
        costCenter: draft.costCenter ?? "",
        priceLevelId: draft.priceLevelId ?? "",
        reference: draft.reference ?? "",
        salespersonId: draft.salespersonId ?? "",
        salespersonName: draft.salespersonName ?? "",
        paymentTerms: draft.paymentTerms ?? "cash",
        paidAmount: draft.paidAmount ?? "",
        taxRate: draft.taxRate ?? "0",
        lines: restoredLines,
        activeLine: draft.activeLine ?? 1,
      });
    } catch {
      // تُعرض أخطاء الفتح عند الحفظ — البدء فارغاً أسلم من الكتابة فوق التالف
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    listCurrencies()
      .then((rows) =>
        setCurrencyMeta(
          Object.fromEntries(
            rows.map((c) => [
              c.code.toUpperCase(),
              { name: c.name, symbol: c.symbol },
            ]),
          ),
        ),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    listPriceLevels()
      .then(setPriceLevels)
      .catch(() => {});
    listUsers()
      .then((users) =>
        setSalespeople(users.filter((u) => u.is_active && u.role !== "viewer")),
      )
      .catch(() => {});
  }, []);

  const isDirty = () => fingerprint() !== savedRef.current;

  const handleNewClick = () => {
    if (isDirty()) {
      setConfirmOpen("new");
      return;
    }
    setDraftId(null);
    resetFields();
  };

  const handleCloseClick = () => {
    if (isDirty()) {
      setConfirmOpen("close");
      return;
    }
    onClose();
  };

  /** حفظ صريح في مسودات المبيعات المحلية (يستهلك الحصة) — لا حفظ تلقائي */
  const saveDraft = async (): Promise<void> => {
    if (!hasItems) throw new Error("أضف صنفاً واحداً على الأقل قبل الحفظ");
    const id = upsertSalesDraftEntry(buildDraft(), {
      id: draftId ?? undefined,
      maxDrafts: maxDrafts ?? undefined,
    });
    setDraftId(id);
    savedRef.current = fingerprint();
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1500);
    toast.success("تم حفظ المسودة");
  };

  const persistDraft = () => {
    saveDraft().catch((err) => {
      toast.error(err instanceof Error ? err.message : "تعذّر حفظ المسودة");
    });
  };

  const confirmSave = () => {
    const action = confirmOpen;
    setConfirmOpen(null);
    saveDraft()
      .then(() => {
        if (action === "close") onClose();
        else {
          setDraftId(null);
          resetFields();
        }
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "تعذّر حفظ المسودة");
      });
  };

  const confirmDiscard = () => {
    // تجاهل = رمي التعديلات غير المحفوظة فقط — النسخة المحفوظة (إن وجدت) تبقى
    const action = confirmOpen;
    setConfirmOpen(null);
    if (action === "close") onClose();
    else {
      setDraftId(null);
      resetFields();
    }
  };

  const handleDeleteDraft = () => {
    if (!draftId) return;
    try {
      deleteSalesDraftEntry(draftId);
      toast.success("تم حذف المسودة");
      onClose();
    } catch (err) {
      toast.error(
        err instanceof SalesDraftsError ? err.message : "تعذّر حذف المسودة"
      );
    }
  };

  return (
    <section
      dir="rtl"
      aria-labelledby="invoice-title"
      className="flex h-full flex-col overflow-hidden bg-surface"
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-primary-300 bg-primary-100 px-4">
        <div>
          <h1
            id="invoice-title"
            className="text-base font-bold text-primary-900"
          >
            فاتورة مبيعات
          </h1>
          <p className="text-2xs text-primary-700">{invoiceNumber || "—"}</p>
        </div>
        <div className="flex items-center gap-2">
          <ButtonGray
            size="icon"
            onClick={persistDraft}
            aria-label="حفظ مسودة"
            title="حفظ مسودة"
          >
            <HardDriveDownload />
          </ButtonGray>
          {draftId && (
            <ButtonGray
              size="icon"
              onClick={handleDeleteDraft}
              aria-label="حذف المسودة"
              title="حذف المسودة"
            >
              <Trash2 />
            </ButtonGray>
          )}
          <ButtonGray
            size="icon"
            onClick={() => moveLine(-1)}
            disabled={activeIndex <= 0}
            aria-label="تحريك السطر الحالي للأعلى"
            title="تحريك السطر الحالي للأعلى"
          >
            <ArrowUp />
          </ButtonGray>
          <ButtonGray
            size="icon"
            onClick={() => moveLine(1)}
            disabled={activeIndex < 0 || activeIndex >= lines.length - 1}
            aria-label="تحريك السطر الحالي للأسفل"
            title="تحريك السطر الحالي للأسفل"
          >
            <ArrowDown />
          </ButtonGray>
          <ButtonGray
            onClick={() => setQedOpen(true)}
            aria-label="معاينة القيد المحاسبي"
          >
            <NotebookPen className="size-4" />
            القيد
          </ButtonGray>
          <ButtonGray
            onClick={() => setOptionsOpen(true)}
            aria-label="خيارات المبيعات"
          >
            <SlidersHorizontal className="size-4" />
            خيارات
          </ButtonGray>
        </div>
      </header>

      <div className="shrink-0 px-3 pt-3 pb-4 sm:px-5 sm:pt-5 sm:pb-5">
        <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
          <div className="space-y-3">
            <Field label="العميل">
              <div className="flex gap-2">
                <Input
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  className="bg-field text-left"
                  dir="ltr"
                />
                <ButtonGray
                  size="icon"
                  onClick={() => setCustomerModalOpen(true)}
                  aria-label="البحث عن عميل"
                >
                  <Search />
                </ButtonGray>
              </div>
            </Field>
            <Field label="العملة">
              <div className="flex gap-2">
                <Input
                  value={currencyDisplay(currency, currencyMeta)}
                  readOnly
                  className="bg-field"
                  aria-label="العملة"
                />
                <ButtonGray
                  size="icon"
                  onClick={() => setCurrencyModalOpen(true)}
                  aria-label="البحث عن عملة"
                >
                  <Search />
                </ButtonGray>
              </div>
            </Field>
            <Field label="التاريخ">
              <div className="flex gap-2">
                <DateSelect value={date} onChange={setDate} showClear={false} />
                <ButtonGray
                  size="icon"
                  onClick={() => setDateOptionsOpen(true)}
                  aria-label="خيارات عرض التاريخ"
                  title="خيارات عرض التاريخ"
                >
                  <Calendar />
                </ButtonGray>
              </div>
            </Field>
          </div>

          <div className="space-y-3">
            <Field label="البيان">
              <div className="flex gap-2">
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="bg-field"
                />
                <ButtonGray
                  size="icon"
                  onClick={() => setNotesEditorOpen(true)}
                  aria-label="تحرير البيان"
                  title="تحرير البيان"
                >
                  <Search />
                </ButtonGray>
              </div>
            </Field>
            <Field label="المستودع">
              <div className="flex gap-2">
                <Input
                  value={warehouse}
                  onChange={(e) => setWarehouse(e.target.value)}
                  className="bg-field"
                />
                <ButtonGray
                  size="icon"
                  onClick={() => setWarehouseModalOpen(true)}
                  aria-label="البحث عن مستودع"
                >
                  <Search />
                </ButtonGray>
              </div>
            </Field>
            <Field label="مركز الكلفة">
              <div className="flex gap-2">
                <Input
                  value={costCenter}
                  readOnly
                  onClick={() => setCostCenterModalOpen(true)}
                  className="bg-field"
                  placeholder="بدون مركز كلفة"
                />
                <ButtonGray
                  size="icon"
                  onClick={() => setCostCenterModalOpen(true)}
                  aria-label="البحث عن مركز الكلفة"
                >
                  <Search />
                </ButtonGray>
                {costCenter && (
                  <ButtonGray
                    size="icon"
                    onClick={() => setCostCenter("")}
                    aria-label="مسح مركز الكلفة"
                  >
                    <X />
                  </ButtonGray>
                )}
              </div>
            </Field>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
        <div className="h-full overflow-x-auto">
          <div className="min-w-[940px]">
            <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
            <thead className="sticky top-0 z-10 bg-primary-50 text-primary-800">
              <tr>
                <th
                  className={`${colWidths.hash} border border-border bg-primary-50 p-2`}
                >
                  #
                </th>
                <th
                  className={`${colWidths.item} border border-border bg-primary-50 p-2`}
                >
                  المادة
                </th>
                <th
                  className={`${colWidths.quantity} border border-border bg-primary-50 p-2`}
                >
                  الكمية
                </th>
                <th
                  className={`${colWidths.gift} border border-border bg-primary-50 p-2`}
                >
                  هدايا
                </th>
                <th
                  className={`${colWidths.unit} border border-border bg-primary-50 p-2`}
                >
                  الوحدة
                </th>
                <th
                  className={`${colWidths.unitPrice} border border-border bg-primary-50 p-2`}
                >
                  الإفرادي
                </th>
                <th
                  className={`${colWidths.total} border border-border bg-primary-50 p-2`}
                >
                  الإجمالي
                </th>
                <th
                  className={`${colWidths.discount} border border-border bg-primary-50 p-2`}
                >
                  حسم
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr
                  key={line.id}
                  onClick={() => setActiveLine(line.id)}
                  className={
                    activeLine === line.id
                      ? "bg-primary-100"
                      : index % 2
                        ? "bg-muted/70"
                        : "bg-surface"
                  }
                >
                  <td
                    className={`${colWidths.hash} border border-border p-2 text-center font-bold text-primary-700`}
                  >
                    {index + 1}
                  </td>
                  {(
                    [
                      "item",
                      "quantity",
                      "gift",
                      "unit",
                      "unitPrice",
                      "total",
                      "discount",
                    ] as const
                  ).map((key) => {
                    const hasItem = line.item.trim() !== "";
                    return (
                      <td
                        key={key}
                        className={
                          key === "quantity"
                            ? `${colWidths[key]} border border-border p-1`
                            : `${colWidths[key]} border border-border p-0`
                        }
                      >
                        {key === "quantity" ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => bumpQuantity(line.id, -1)}
                              disabled={
                                !hasItem ||
                                Number.parseFloat(line.quantity) <= 1
                              }
                              aria-label={`إنقاص كمية السطر ${index + 1}`}
                              className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-primary-50 text-primary-800 hover:bg-primary-100 disabled:opacity-40"
                            >
                              <Minus className="size-3.5" />
                            </button>
                            <input
                              value={line.quantity}
                              onChange={(event) =>
                                updateLine(
                                  line.id,
                                  "quantity",
                                  event.target.value,
                                )
                              }
                              onDoubleClick={
                                hasItem
                                  ? () => openCellEditor(line.id, "quantity")
                                  : undefined
                              }
                              readOnly={!hasItem}
                              aria-label={`quantity للسطر ${index + 1}`}
                              className={`h-8 min-w-0 flex-1 bg-transparent text-center text-foreground outline-none focus:bg-accent-soft ${!hasItem ? "opacity-50" : ""}`}
                            />
                            <button
                              type="button"
                              onClick={() => bumpQuantity(line.id, 1)}
                              disabled={!hasItem}
                              aria-label={`زيادة كمية السطر ${index + 1}`}
                              className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-primary-50 text-primary-800 hover:bg-primary-100 disabled:opacity-40"
                            >
                              <Plus className="size-3.5" />
                            </button>
                          </div>
                        ) : key === "discount" ? (
                          <div
                            onDoubleClick={
                              hasItem
                                ? () => openDiscountEditor(line.id)
                                : undefined
                            }
                            title="انقر نقرة مزدوجة لتحرير الحسم"
                            className="flex h-10 w-full cursor-pointer items-center gap-1 px-1 text-foreground hover:bg-accent-soft"
                          >
                            <span className="flex-1 text-center tabular-nums" dir="ltr">
                              {line.discount || "—"}
                            </span>
                            {hasItem && (
                              <button
                                type="button"
                                onClick={() => setDiscountNumpadLineId(line.id)}
                                aria-label="إدخال الحسم باللوحة"
                                title="إدخال الحسم باللوحة"
                                className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-primary-50 text-primary-800 hover:bg-primary-100"
                              >
                                <Calculator className="size-3.5" />
                              </button>
                            )}
                          </div>
                        ) : key === "unit" || key === "unitPrice" ? (
                          <div className="flex h-10 w-full items-center gap-1 px-1">
                            <input
                              value={line[key]}
                              onChange={(event) =>
                                updateLine(line.id, key, event.target.value)
                              }
                              onDoubleClick={
                                hasItem
                                  ? key === "unit"
                                    ? () => {
                                        setUnitLineId(line.id);
                                        setUnitModalOpen(true);
                                      }
                                    : () => openCellEditor(line.id, key)
                                  : undefined
                              }
                              aria-label={`${key} للسطر ${index + 1}`}
                              className="h-10 min-w-0 flex-1 bg-transparent px-2 text-foreground outline-none focus:bg-accent-soft"
                            />
                            {hasItem && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (key === "unit") {
                                    setUnitLineId(line.id);
                                    setUnitModalOpen(true);
                                  } else {
                                    openPriceOptions(line.id);
                                  }
                                }}
                                aria-label={key === "unit" ? "تغيير الوحدة" : "اختيار التسعيرة"}
                                title={key === "unit" ? "تغيير الوحدة" : "اختيار التسعيرة"}
                                className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-primary-50 text-primary-800 hover:bg-primary-100"
                              >
                                {key === "unit" ? <Package className="size-3.5" /> : <Tag className="size-3.5" />}
                              </button>
                            )}
                          </div>
                        ) : key === "gift" ? (
                          <div className="flex h-10 w-full items-center gap-1 px-1">
                            <input
                              value={line[key]}
                              onChange={(event) =>
                                updateLine(line.id, key, event.target.value)
                              }
                              onDoubleClick={
                                hasItem ? () => openCellEditor(line.id, key) : undefined
                              }
                              aria-label={`${key} للسطر ${index + 1}`}
                              className="h-10 min-w-0 flex-1 bg-transparent px-2 text-foreground outline-none focus:bg-accent-soft"
                            />
                            {hasItem && (
                              <button
                                type="button"
                                onClick={() => setGiftNumpadLineId(line.id)}
                                aria-label="إدخال الهدايا باللوحة"
                                title="إدخال الهدايا باللوحة"
                                className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-primary-50 text-primary-800 hover:bg-primary-100"
                              >
                                <Calculator className="size-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <input
                            value={line[key]}
                            onChange={(event) =>
                              updateLine(line.id, key, event.target.value)
                            }
                            onKeyDown={
                              key === "item"
                                ? (event) => handleItemKeyEnter(event, line.id)
                                : undefined
                            }
                            onDoubleClick={
                              key === "item"
                                ? () =>
                                    openProductModal(line.id, line.item.trim())
                                : hasItem
                                  ? () => openCellEditor(line.id, key)
                                  : undefined
                            }
                            aria-label={`${key} للسطر ${index + 1}`}
                            className="h-10 w-full bg-transparent px-2 text-foreground outline-none focus:bg-accent-soft"
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-primary-50 text-primary-800 border-b border-x border-border">
              <tr>
                {/* حدود جانبية متسقة مع باقي الجدول */}
                <td
                  colSpan={2}
                  className="border-t border-r border-border p-2"
                />

                <td className="border-t border-border p-2 text-center text-xs font-semibold">
                  <b className="tabular-nums" dir="ltr">
                    {piecesTotal.toFixed(0)}
                  </b>
                </td>

                <td className="border-t border-border p-2 text-center text-xs font-semibold">
                  <b className="tabular-nums" dir="ltr">
                    {giftsTotal.toFixed(0)}
                  </b>
                </td>

                <td className="border-t border-border p-2" />

                {/* خلية الإجمالي الأساسي مع زر العين */}
                <td className="border-t border-border p-2 text-xs">
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-primary-700 font-medium">
                      الإجمالي
                    </span>
                    <b className="tabular-nums font-semibold" dir="ltr">
                      {total.toFixed(2)}
                    </b>
                    <button
                      type="button"
                      onClick={() => setTextAmount(total)}
                      className="inline-flex items-center text-primary-700 hover:text-primary-900"
                      title="تحويل الإجمالي إلى نص"
                    >
                      <Eye className="size-4" />
                    </button>
                  </div>
                </td>

                {/* خلية الإجمالي بعد الضريبة مع مسافة وزر العين الثاني والحد الأيسر للجدول */}
                <td
                  colSpan={2}
                  className="border-t border-l border-border p-2 text-xs"
                >
                  <div className="flex items-center justify-end gap-3">
                    <span className="text-primary-700 font-medium">
                      الإجمالي بعد الضريبة
                    </span>
                    <span className="tabular-nums font-semibold" dir="ltr">
                      {grandTotal.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTextAmount(grandTotal)}
                      className="inline-flex items-center text-primary-700 hover:text-primary-900"
                      title="تحويل الإجمالي بعد الضريبة إلى نص"
                    >
                      <Eye className="size-4" />
                    </button>
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
          <div className="sticky bottom-0 h-px bg-border -mt-px z-10" />
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-3 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <ButtonGray variant="normal" onClick={handleNewClick}>
            <FilePlus2 />
            جديد
          </ButtonGray>
          <ButtonGray onClick={addLine}>
            <PackagePlus />
            إضافة
          </ButtonGray>
          <ButtonGray
            variant="normal"
            onClick={removeLine}
            disabled={lines.length <= 1}
          >
            <Trash2 />
            حذف
          </ButtonGray>
          <ButtonGray variant="normal" onClick={() => setPreviewOpen(true)}>
            <Eye />
            معاينة
          </ButtonGray>
          <ButtonGray variant="normal" onClick={handlePrint}>
            <Printer />
            طباعة
          </ButtonGray>
          <ButtonGray variant="save" title="قريباً — سيُفعّل لاحقاً" onClick={() => {}}>
            <Save />
            حفظ و ترحيل
          </ButtonGray>
          <ButtonGray variant="close" onClick={handleCloseClick}>
            <X />
            إغلاق
          </ButtonGray>
          {savedFlash && (
            <span className="text-xs text-success">تم حفظ المسودة</span>
          )}
        </div>
      </footer>

      {confirmOpen && (
        <Modal open onClose={() => setConfirmOpen(null)} title="حفظ الفاتورة">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              يوجد تغييرات غير محفوظة — احفظها كمسودة، أو تجاهلها، أو ألغِ الإغلاق.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <ButtonGray variant="normal" onClick={() => setConfirmOpen(null)}>
                الغاء
              </ButtonGray>
              <ButtonGray variant="close" onClick={confirmDiscard}>
                تجاهل
              </ButtonGray>
              <ButtonGray variant="save" onClick={confirmSave}>
                حفظ مسودة
              </ButtonGray>
            </div>
          </div>
        </Modal>
      )}

      {productModalOpen && (
        <ModalProductsSelect
          open={productModalOpen}
          query={modalQuery}
          onClose={closeProductModal}
          onConfirm={handleProductsConfirm}
        />
      )}

      {customerModalOpen && (
        <ModalContactsSelect
          open={customerModalOpen}
          type="customer"
          initialQuery={customer}
          onConfirm={(contact) => {
            setCustomer(contact.name);
            setCustomerAccount(contact.name);
            if (contact.price_level_id) setPriceLevelId(contact.price_level_id);
            setCustomerModalOpen(false);
          }}
          onClose={() => setCustomerModalOpen(false)}
        />
      )}

      {warehouseModalOpen && (
        <ModalWarehousesSelect
          open={warehouseModalOpen}
          initialQuery={warehouse}
          onConfirm={(wh) => {
            setWarehouse(wh.name);
            setWarehouseModalOpen(false);
          }}
          onClose={() => setWarehouseModalOpen(false)}
        />
      )}

      {costCenterModalOpen && (
        <ModalCostCenterSelect
          open={costCenterModalOpen}
          initialQuery={costCenter}
          onConfirm={(center) => {
            setCostCenter(`${center.code} — ${center.name}`);
            setCostCenterModalOpen(false);
          }}
          onClose={() => setCostCenterModalOpen(false)}
        />
      )}

      {currencyModalOpen && (
        <ModalCurrenciesSelect
          open={currencyModalOpen}
          initialQuery={currency}
          onConfirm={(cur) => {
            setCurrency(cur.code);
            setCurrencyModalOpen(false);
          }}
          onClose={() => setCurrencyModalOpen(false)}
        />
      )}

      {unitModalOpen && unitLineId != null && (
        <ModalUnitsSelect
          open={unitModalOpen}
          onConfirm={async (unit) => {
            const lineId = unitLineId;
            setUnitModalOpen(false);
            setUnitLineId(null);
            if (lineId == null) return;
            const line = lines.find((l) => l.id === lineId);
            if (!line) return;
            const unitText = unit.name;
            const product = await resolveLineProduct(line);
            if (!product) {
              updateLine(lineId, "unit", unitText);
              return;
            }
            // تغيير الوحدة يغيّر السعر تبعاً لتسعيرة الوحدة الجديدة
            const belongs =
              product.unit?.id === unit.id ||
              (product.product_units ?? []).some((u) => u.unit_id === unit.id);
            const unitId = belongs ? unit.id : unitIdForLine({ ...line, unit: unitText }, product);
            const price = businessPrice(product, unitId);
            setLines((current) =>
              current.map((l) =>
                l.id === lineId ? recalcLine({ ...l, unit: unitText, unitPrice: price.toFixed(2) }) : l,
              ),
            );
          }}
          onClose={() => {
            setUnitModalOpen(false);
            setUnitLineId(null);
          }}
        />
      )}

      {priceModal &&
        (() => {
          const line = lines.find((l) => l.id === priceModal.lineId);
          const product = priceModal.product;
          const unitText = line?.unit ?? "";
          const unitId = line && product ? unitIdForLine(line, product) : "";
          const options = product ? priceOptionsFor(product, unitId) : [];
          const current = line ? Number.parseFloat(line.unitPrice) : NaN;
          return (
            <ModalPricesList
              open
              productName={product?.name ?? line?.item ?? "المادة"}
              unitLabel={unitText}
              options={options}
              loading={!priceModal.loaded}
              currentPrice={Number.isFinite(current) ? current : null}
              onPick={(price) => {
                setLines((currentLines) =>
                  currentLines.map((l) =>
                    l.id === priceModal.lineId ? recalcLine({ ...l, unitPrice: price.toFixed(2) }) : l,
                  ),
                );
                setPriceModal(null);
              }}
              onClose={() => setPriceModal(null)}
            />
          );
        })()}

      {giftNumpadLineId != null &&
        (() => {
          const line = lines.find((l) => l.id === giftNumpadLineId);
          if (!line) return null;
          return (
            <ModalNumpad
              open
              title={`الهدايا — ${line.item || `سطر ${line.id}`}`}
              initialValue={line.gift}
              onConfirm={(v) => {
                updateLine(line.id, "gift", v);
                setGiftNumpadLineId(null);
              }}
              onClose={() => setGiftNumpadLineId(null)}
            />
          );
        })()}

      {discountNumpadLineId != null &&
        (() => {
          const line = lines.find((l) => l.id === discountNumpadLineId);
          if (!line) return null;
          const storedPct = Number.parseFloat(line.discountPercent);
          const isPct = Number.isFinite(storedPct) && storedPct > 0;
          return (
            <ModalNumpad
              open
              title={`الحسم — ${line.item || `سطر ${line.id}`}`}
              initialValue={isPct ? line.discountPercent : line.discount}
              initialMode={isPct ? "percent" : "money"}
              onConfirm={(v, m) => {
                applyDiscountAmount(line.id, m === "percent" ? "percent" : "amount", v);
                setDiscountNumpadLineId(null);
              }}
              onClose={() => setDiscountNumpadLineId(null)}
            />
          );
        })()}

      {cellEditor && (
        <Modal
          open
          onClose={() => setCellEditor(null)}
          title={`تحرير: ${columnLabels[cellEditor.key]}`}
        >
          <div className="space-y-4">
            <Input
              autoFocus
              value={cellEditorValue}
              onChange={(event) => setCellEditorValue(event.target.value)}
              className="bg-field"
              dir="ltr"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCellEditor(null)}>
                إلغاء
              </Button>
              <Button onClick={saveCellEditor}>موافق</Button>
            </div>
          </div>
        </Modal>
      )}

      {discountEditor && (
        <Modal
          open
          onClose={() => setDiscountEditor(null)}
          title={`تحرير الحسم — سطر ${discountEditor.lineId
            ? lines.findIndex((l) => l.id === discountEditor.lineId) + 1
            : ""}`}
        >
          <div className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setDiscountEditor((current) =>
                    current ? { ...current, mode: "amount", value: current.value } : null,
                  )
                }
                className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  discountEditor.mode === "amount"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-accent-soft"
                }`}
              >
                مبلغ
              </button>
              <button
                type="button"
                onClick={() =>
                  setDiscountEditor((current) =>
                    current ? { ...current, mode: "percent", value: current.value } : null,
                  )
                }
                className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  discountEditor.mode === "percent"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-accent-soft"
                }`}
              >
                نسبة مئوية ٪
              </button>
            </div>
            <div>
              <Input
                autoFocus
                inputMode="decimal"
                value={discountEditor.value}
                onChange={(event) =>
                  setDiscountEditor((current) =>
                    current ? { ...current, value: event.target.value } : null,
                  )
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyDiscountEditor();
                  }
                }}
                className="bg-field text-center text-lg font-semibold"
                dir="ltr"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                {discountEditor.mode === "percent"
                  ? "يُحسب كخصم نسبة مئوية من الإجمالي (تُتيح الكسور مثل 1.2)"
                  : "يُخصم كمبلغ ثابت من إجمالي السطر (تُتيح الكسور مثل 1.2)"}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDiscountEditor(null)}>
                إلغاء
              </Button>
              <Button onClick={applyDiscountEditor}>موافق</Button>
            </div>
          </div>
        </Modal>
      )}

      {previewOpen && (
        <InvoicePreview
          invoiceNumber={invoiceNumber}
          customer={customer}
          date={date}
          warehouse={warehouse}
          costCenter={costCenter}
          reference={reference}
          salesperson={salespersonName}
          priceLevelName={
            priceLevels.find((level) => level.id === priceLevelId)?.name ?? ""
          }
          paymentTermsLabel={
            paymentTerms === "cash"
              ? "نقدي"
              : paymentTerms === "credit"
                ? "آجل"
                : "جزئي"
          }
          notes={notes}
          currencyDisplay={currencyDisplay(currency, currencyMeta)}
          lines={lines}
          total={total.toFixed(2)}
          taxTotal={taxTotal.toFixed(2)}
          grandTotal={grandTotal.toFixed(2)}
          piecesTotal={piecesTotal.toFixed(0)}
          giftsTotal={giftsTotal.toFixed(0)}
          paid={paidAmountNum.toFixed(2)}
          remaining={remaining.toFixed(2)}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      <PageSalesOptions
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        customer={customer}
        reference={reference}
        setReference={setReference}
        salespersonId={salespersonId}
        setSalesperson={(id, name) => {
          setSalespersonId(id);
          setSalespersonName(name);
        }}
        salespeople={salespeople}
        customerAccount={customerAccount}
        setCustomerAccount={setCustomerAccount}
        taxRate={taxRate}
        setTaxRate={setTaxRate}
        priceLevelId={priceLevelId}
        setPriceLevelId={setPriceLevelId}
        priceLevels={priceLevels}
        paymentTerms={paymentTerms}
        setPaymentTerms={setPaymentTerms}
        paidAmount={paidAmount}
        setPaidAmount={setPaidAmount}
        remaining={remaining}
      />

      <PageSalsesQed
        open={qedOpen}
        onClose={() => setQedOpen(false)}
        invoiceNumber={invoiceNumber}
        customer={customer}
        paymentTerms={paymentTerms}
        paidAmount={paidAmountNum}
        remaining={remaining}
        total={total}
        taxTotal={taxTotal}
        grandTotal={grandTotal}
        hasItems={hasItems}
        currency={currencyDisplay(currency, currencyMeta)}
      />

      {textAmount !== null && (
        <NumberToTextModal
          open
          onClose={() => setTextAmount(null)}
          amount={textAmount}
          currency={currencyDisplay(currency, currencyMeta)}
        />
      )}

      <ModalTextEditor
        open={notesEditorOpen}
        title="تحرير البيان"
        initialValue={notes}
        onClose={() => setNotesEditorOpen(false)}
        onSave={(text) => setNotes(text)}
      />

      <ModalDateOptions
        open={dateOptionsOpen}
        onClose={() => setDateOptionsOpen(false)}
        initial={dateFormatConfig}
        onSave={setDateFormat}
      />
    </section>
  );
}

function currencyLabel(code: string): string {
  switch (code) {
    case "syp":
      return "ليرة سورية";
    case "usd":
      return "دولار أمريكي";
    case "eur":
      return "يورو";
    default:
      return code;
  }
}

function currencyDisplay(
  code: string,
  meta: Record<string, { name: string; symbol: string | null }>,
): string {
  const upper = code.toUpperCase();
  const row = meta[upper];
  if (row) {
    return `${row.name} (${upper})${row.symbol ? ` ${row.symbol}` : ""}`;
  }
  return currencyLabel(code);
}

function InvoicePreview({
  invoiceNumber,
  customer,
  date,
  warehouse,
  costCenter,
  reference,
  salesperson,
  priceLevelName,
  paymentTermsLabel,
  notes,
  currencyDisplay,
  lines,
  total,
  taxTotal,
  grandTotal,
  piecesTotal,
  giftsTotal,
  paid,
  remaining,
  onClose,
}: {
  invoiceNumber: string;
  customer: string;
  date: string;
  warehouse: string;
  costCenter: string;
  reference: string;
  salesperson: string;
  priceLevelName: string;
  paymentTermsLabel: string;
  notes: string;
  currencyDisplay: string;
  lines: InvoiceLine[];
  total: string;
  taxTotal: string;
  grandTotal: string;
  piecesTotal: string;
  giftsTotal: string;
  paid: string;
  remaining: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex bg-black/40 p-4">
      <div
        dir="rtl"
        className="m-auto flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-surface"
      >
        <div className="flex items-center justify-between border-b border-border bg-primary-100 px-4 py-2">
          <h2 className="text-sm font-bold text-primary-900">
            معاينة الفاتورة
          </h2>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => window.print()}
              aria-label="طباعة"
            >
              <Printer />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={onClose}
              aria-label="إغلاق المعاينة"
            >
              <X />
            </Button>
          </div>
        </div>

        <div
          id="printable-area"
          className="flex-1 overflow-y-auto p-6 text-black"
        >
          <div className="mb-6 border-b-2 border-gray-800 pb-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold">فاتورة مبيعات</h1>
                <p>رقم الفاتورة: {invoiceNumber || "—"}</p>
                <p>التاريخ: {date || "—"}</p>
              </div>
              <div>
                <p>العميل: {customer || "—"}</p>
                <p>المستودع: {warehouse || "—"}</p>
                <p>مركز الكلفة: {costCenter || "—"}</p>
                {reference && <p>رقم الطلبية: {reference}</p>}
                {salesperson && <p>مندوب المبيعات: {salesperson}</p>}
                {priceLevelName && <p>قائمة الأسعار: {priceLevelName}</p>}
                <p>شروط الدفع: {paymentTermsLabel}</p>
                <p>العملة: {currencyDisplay}</p>
              </div>
            </div>
            {notes && <p className="mt-2">البيان: {notes}</p>}
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-200">
                <th className="border border-gray-800 p-2">#</th>
                <th className="border border-gray-800 p-2">المادة</th>
                <th className="border border-gray-800 p-2">الكمية</th>
                <th className="border border-gray-800 p-2">هدايا</th>
                <th className="border border-gray-800 p-2">الوحدة</th>
                <th className="border border-gray-800 p-2">الإفرادي</th>
                <th className="border border-gray-800 p-2">الإجمالي</th>
                <th className="border border-gray-800 p-2">حسم</th>
              </tr>
            </thead>
            <tbody>
              {lines
                .filter((line) => line.item.trim() !== "")
                .map((line, index) => (
                <tr key={line.id}>
                  <td className="border border-gray-800 p-2 text-center">
                    {index + 1}
                  </td>
                  <td className="border border-gray-800 p-2">
                    {line.item || " "}
                  </td>
                  <td className="border border-gray-800 p-2 text-center">
                    {line.quantity || " "}
                  </td>
                  <td className="border border-gray-800 p-2 text-center">
                    {line.gift || " "}
                  </td>
                  <td className="border border-gray-800 p-2 text-center">
                    {line.unit || " "}
                  </td>
                  <td className="border border-gray-800 p-2 text-center">
                    {line.unitPrice || " "}
                  </td>
                  <td className="border border-gray-800 p-2 text-center">
                    {line.total || " "}
                  </td>
                  <td className="border border-gray-800 p-2 text-center">
                    {line.discount || " "}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex items-start justify-between gap-4">
            <div className="space-y-1 text-xs">
              <p>
                قطع: <span dir="ltr">{piecesTotal}</span> — هدايا:{" "}
                <span dir="ltr">{giftsTotal}</span>
              </p>
              {reference && <p>رقم الطلبية: {reference}</p>}
              {salesperson && <p>مندوب المبيعات: {salesperson}</p>}
            </div>
            <div className="text-left">
              <div className="rounded border border-gray-800 bg-gray-200 p-3 text-lg font-bold">
                الإجمالي: <span dir="ltr">{total}</span>
              </div>
              {Number(taxTotal) > 0 && (
                <p className="mt-1 text-xs">
                  الضريبة: <span dir="ltr">{taxTotal}</span>
                </p>
              )}
              <div className="mt-1 rounded border border-gray-800 bg-gray-200 p-2 text-base font-bold">
                الإجمالي بعد الضريبة: <span dir="ltr">{grandTotal}</span>
              </div>
              <p className="mt-1 text-xs">
                المدفوع: <span dir="ltr">{paid}</span>
              </p>
              <p className="mt-1 text-xs">
                المتبقي: <span dir="ltr">{remaining}</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
