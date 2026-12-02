import { useEffect, useMemo, useState, useRef } from "react";
import { ArrowDown, ArrowUp, Calendar, Eye, File, HardDriveDownload, Minus, Plus, Printer, ReceiptText, Save, Search, Trash2, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorBox, Input, Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";
import { useToast } from "@/components/ui/Toasts";
import { searchSaleProducts, type ProductWithRelations } from "@/services/productsService";
import TransferOptions, {
  emptyTransportExpense,
  type TransportExpense,
} from "./TransferOptions";
import ModalProductsSelect from "@/pages/products/ModalProductsSelect";
import ModalWarehousesSelect from "@/pages/warehouses/ModalWarehousesSelect";
import ModalTextEditor from "@/components/modals/ModalTextEditor";
import ModalDateOptions from "@/components/modals/ModalDateOptions";
import { useSettingsStore } from "@/stores/settingsStore";
import DateSelect from "@/components/Calendar/DateSelect";
import type { Database } from "@/types/database.types";
import {
  canDeleteTransfer,
  createDraftTransfer,
  deleteDraftTransfer,
  getTransfer,
  listWarehouseStock,
  postTransfer,
  updateDraftTransfer,
} from "@/services/warehousesService";
import { formatDate, formatNumber } from "@/lib/formatters";
import { getMaxDrafts } from "@/services/subscriptionsService";
import {
  deleteDraftEntry,
  DraftsError,
  getDraftEntry,
  upsertDraftEntry,
  type TransferDraftSnapshot,
} from "./transferDrafts";

type WarehouseRow = Database["public"]["Tables"]["warehouses"]["Row"];

type TLine = {
  id: number;
  item: string;
  productId?: string;
  available: number;
  quantity: string;
  note: string;
};

const NEW_ROWS = 7;
const emptyLine = (id: number): TLine => ({ id, item: "", quantity: "", available: 0, note: "" });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid min-w-0 grid-cols-[6.5rem_1fr] items-center gap-2 text-sm font-semibold text-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}

interface Props {
  transferId: string | null;
  /** معرف المسودة المحلية (null = جديدة لم تُحفظ بعد) — يُستخدم عند غياب transferId */
  draftId?: string | null;
  warehouses: WarehouseRow[];
  onClose: () => void;
  /** فتح فاتورة جديدة فارغة (يستخدمه زر «جديد») */
  onNew?: () => void;
}

const PRINT_RULES = `
@media print {
  body * { visibility: hidden; }
  #print-doc, #print-doc * { visibility: visible; }
  #print-doc { position: absolute !important; top: 0; left: 0; width: 100%; margin: 0; padding: 12px; background: #fff; }
  #print-doc .no-print { display: none !important; }
}
`;

export function TransferEditor({ transferId, draftId: propDraftId, warehouses, onClose, onNew }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const isNew = transferId === null;

  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<TLine[]>(() =>
    Array.from({ length: NEW_ROWS }, (_, i) => emptyLine(i + 1)),
  );
  const [activeLine, setActiveLine] = useState(1);
  const [hydrated, setHydrated] = useState(isNew);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [modalQuery, setModalQuery] = useState("");
  const [pendingLine, setPendingLine] = useState<number | null>(null);
  const [warehousePicker, setWarehousePicker] = useState<"from" | "to" | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [transport, setTransport] = useState<TransportExpense>(() => emptyTransportExpense());
  const [confirmClose, setConfirmClose] = useState(false);
  const [notesEditorOpen, setNotesEditorOpen] = useState(false);
  const [dateOptionsOpen, setDateOptionsOpen] = useState(false);
  const dateFormatConfig = useSettingsStore((s) => s.dateFormat);
  const setDateFormat = useSettingsStore((s) => s.setDateFormat);
  /** الإجراء المعلق بعد مودال التأكيد: إغلاق أم فتح جديدة */
  const [confirmAction, setConfirmAction] = useState<"close" | "new">("close");
  const [deleteReport, setDeleteReport] = useState<{
    voucher_number: string | null;
    status: string;
    lines: number;
    is_manager: boolean;
    reversal_voucher: string | null;
    can_delete: boolean;
  } | null>(null);
  const [deleteReportLoading, setDeleteReportLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(propDraftId ?? null);
  /** عنوان المسودة المحلية (مسودة 01...) — يُعرض في الهيدر بدل معاينة TRF المضللة */
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [maxDrafts, setMaxDrafts] = useState<number | null>(null);
  // النموذج الصريح: لا حفظ تلقائي — أي تعديل يرفع العلم فقط
  const [isSaved, setIsSaved] = useState(!isNew);
  const [isEdited, setIsEdited] = useState(false);

  function markEdited() {
    setIsEdited(true);
  }

  const { data: existing } = useQuery({
    queryKey: ["stock-transfer", transferId],
    queryFn: () => getTransfer(transferId as string),
    enabled: !isNew && !!transferId,
  });
  const { data: sourceStock = [] } = useQuery({
    queryKey: ["transfer-source-stock", fromId],
    queryFn: () => listWarehouseStock(fromId),
    enabled: !!fromId,
  });
  const availableMap = useMemo(
    () => new Map(sourceStock.map((r) => [r.product_id, r.quantity_on_hand] as const)),
    [sourceStock],
  );
  const warehouseName = useMemo(() => {
    const map = new Map(warehouses.map((w) => [w.id, w.name] as const));
    return (id: string) => (id ? (map.get(id) ?? "—") : "");
  }, [warehouses]);

  useEffect(() => {
    getMaxDrafts()
      .then(setMaxDrafts)
      .catch(() => setMaxDrafts(3));
  }, []);

  // استعادة مسودة محلية موجودة (فُتحت من مودال المسودات)
  useEffect(() => {
    if (!isNew || !propDraftId) return;
    try {
      const entry = getDraftEntry(propDraftId);
      if (!entry) {
        setError('هذه المسودة لم تعد موجودة — ربما حُذفت من مودال المسودات');
        return;
      }
      const s = entry.snapshot;
      setDraftTitle(entry.title);
      setFromId(s.fromId);      setToId(s.toId);
      setDate(s.date);
      setNotes(s.notes);
      const rows = s.lines.map((l) => ({ ...l }));
      setLines(rows);
      setActiveLine(s.activeLine ?? 1);
      setIsSaved(true);
      setIsEdited(false);
      if (s.transport) {
        setTransport({
          amount: s.transport.amount ?? '',
          expenseAccount: s.transport.expenseAccount ?? null,
          creditAccount: s.transport.creditAccount ?? null,
          costCenterId: s.transport.costCenterId ?? '',
          costCenterName: s.transport.costCenterName ?? '',
        });
      }
      setIsSaved(true);
      setIsEdited(false);
    } catch (e) {
      setError(e instanceof DraftsError ? e.message : 'تعذّر فتح المسودة المحلية');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);



  function buildSnapshot(): TransferDraftSnapshot {
    const names = new Map(warehouses.map((w) => [w.id, w.name] as const));
    return {
      fromId,
      toId,
      fromName: names.get(fromId) ?? '',
      toName: names.get(toId) ?? '',
      date,
      notes,
      lines: lines.map((l) => ({ ...l })),
      activeLine,
      transport: {
        amount: transport.amount,
        expenseAccount: transport.expenseAccount,
        creditAccount: transport.creditAccount,
        costCenterId: transport.costCenterId,
        costCenterName: transport.costCenterName,
      },
    };
  }

  /** أجور النقل تُرسل للخادم ليُنشئ القيد داخل معاملة الترحيل (ذرّي + قابل للعكس) */
  const transportPayload = () => ({
    amount: transport.amount.trim() === "" ? null : Number.parseFloat(transport.amount),
    expense_account_id: transport.expenseAccount?.id ?? null,
    credit_account_id: transport.creditAccount?.id ?? null,
    cost_center_id: transport.costCenterId || null,
  });

  const linesPayload = (snapshot: ReturnType<typeof buildSnapshot>) =>
    snapshot.lines
      .filter((l) => l.productId)
      .map((l) => ({
        product_id: l.productId as string,
        quantity: Number.parseFloat(l.quantity) || 0,
        notes: l.note.trim() || undefined,
      }));

  /** حفظ صريح (الزر فقط) — يستهلك الحصة ويصفّر علم التعديل */
  async function saveDraft(): Promise<void> {
    if (filledLines.length === 0) {
      throw new Error('أضف صنفاً واحداً على الأقل قبل الحفظ');
    }
    const snapshot = buildSnapshot();
    if (isNew) {
      const id = upsertDraftEntry(snapshot, {
        id: draftId ?? undefined,
        maxDrafts: maxDrafts ?? undefined,
      });
      setDraftId(id);
    } else {
      await updateDraftTransfer(transferId as string, {
        fromWarehouseId: snapshot.fromId,
        toWarehouseId: snapshot.toId,
        lines: linesPayload(snapshot),
        notes: snapshot.notes.trim() || undefined,
        date: new Date(snapshot.date).toISOString(),
        transport: transportPayload(),
      });
    }
    setIsSaved(true);
    setIsEdited(false);
  }

  const saveMutation = useMutation({
    mutationFn: async (after: "close" | "none" | "new") => {
      await saveDraft();
      return after;
    },
    onSuccess: (after) => {
      toast.success('تم حفظ المسودة');
      setError(null);
      if (after === "close") onClose();
      else if (after === "new") doNew();
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'تعذّر حفظ المسودة';
      setError(msg);
      toast.error(msg);
    },
  });

  /** تصفير النموذج لفاتورة جديدة فارغة (احتياطي عند غياب onNew من الأب) */
  function resetBlank() {
    setFromId("");
    setToId("");
    setDate(new Date().toISOString().slice(0, 10));
    setNotes("");
    setLines(Array.from({ length: NEW_ROWS }, (_, i) => emptyLine(i + 1)));
    setActiveLine(1);
    setTransport(emptyTransportExpense());
    setDraftId(null);
    setDraftTitle(null);
    setIsSaved(false);
    setIsEdited(false);
    setError(null);
  }

  function doNew() {
    setConfirmClose(false);
    if (onNew) onNew();
    else resetBlank();
  }

  function handleNewClick() {
    if (isDirty()) {
      setConfirmAction("new");
      setConfirmClose(true);
    } else {
      doNew();
    }
  }

  function handleCloseClick() {
    if (isDirty()) {
      setConfirmAction("close");
      setConfirmClose(true);
    } else {
      onClose();
    }
  }

  function handlePrint() {
    setPreviewOpen(true);
    window.setTimeout(() => window.print(), 150);
  }

  useEffect(() => {
    if (existing && !hydrated) {
      setFromId(existing.from_warehouse_id);
      setToId(existing.to_warehouse_id);
      setDate(existing.date.slice(0, 10));
      setNotes(existing.notes ?? "");
      const rows: TLine[] = existing.lines.map((l, i) => ({
        id: i + 1,
        item: l.product_name,
        productId: l.product_id,
        available: 0,
        quantity: String(l.quantity),
        note: l.notes ?? "",
      }));
      while (rows.length < NEW_ROWS) rows.push(emptyLine(rows.length + 1));
      setLines(rows);
      setHydrated(true);
      setIsSaved(true);
      setIsEdited(false);
    }
  }, [existing, hydrated]);

  useEffect(() => {
    if (!fromId) return;
    setLines((cur) =>
      cur.map((l) =>
        l.productId ? { ...l, available: availableMap.get(l.productId) ?? 0 } : l,
      ),
    );
  }, [fromId, availableMap]);

  const updateLine = (id: number, key: "item" | "quantity" | "note", value: string) => {
    markEdited();
    setLines((cur) => cur.map((l) => (l.id === id ? { ...l, [key]: value } : l)));
  };
  const bumpQuantity = (id: number, delta: number) => {
    const line = lines.find((l) => l.id === id);
    if (!line || !line.productId) return;
    const q = Number.parseFloat(line.quantity);
    updateLine(id, "quantity", String(Math.max(1, (Number.isFinite(q) ? q : 0) + delta)));
  };
  const addLine = () => {
    markEdited();
    const id = Math.max(0, ...lines.map((l) => l.id)) + 1;
    setLines((cur) => [...cur, emptyLine(id)]);
    setActiveLine(id);
  };
  const removeLine = () => {
    if (lines.length <= 1) return;
    markEdited();
    setLines((cur) => cur.filter((l) => l.id !== activeLine));
    setActiveLine(lines.find((l) => l.id !== activeLine)?.id ?? 1);
  };
  const activeIndex = lines.findIndex((l) => l.id === activeLine);
  const moveLine = (delta: -1 | 1) => {
    markEdited();
    setLines((cur) => {
      const idx = cur.findIndex((l) => l.id === activeLine);
      const swap = idx + delta;
      if (idx < 0 || swap < 0 || swap >= cur.length) return cur;
      const next = [...cur];
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });
  };
  // التعبئة دائماً للأمام من موضع السطر: كتلة متجاورة بلا قفز للخلف وبلا فجوات جديدة
  const attachProduct = (lineId: number, p: ProductWithRelations) => {
    markEdited();
    setLines((cur) => {
      const next = cur.map((l) => ({ ...l }));
      const bump = (id: number) => {
        const t = next.find((l) => l.id === id);
        if (!t) return;
        const q = Number.parseFloat(t.quantity);
        t.quantity = String((Number.isFinite(q) ? q : 0) + 1);
      };
      const dup = next.find((l) => l.id !== lineId && l.productId === p.id);
      if (dup) {
        bump(dup.id);
        const typed = next.find((l) => l.id === lineId);
        if (typed && !typed.productId) next[next.indexOf(typed)] = emptyLine(lineId);
        setActiveLine(dup.id);
        return next;
      }
      const idx = next.findIndex((l) => l.id === lineId);
      if (idx >= 0 && !next[idx].productId) {
        next[idx] = {
          ...next[idx],
          item: p.name,
          productId: p.id,
          available: availableMap.get(p.id) ?? 0,
          quantity: next[idx].quantity.trim() === "" ? "1" : next[idx].quantity,
        };
        setActiveLine(lineId);
        return next;
      }
      // السطر مشغول: صف جديد بعده مباشرة
      const id = Math.max(0, ...next.map((l) => l.id)) + 1;
      const at = idx >= 0 ? idx + 1 : next.length;
      next.splice(at, 0, {
        ...emptyLine(id),
        item: p.name,
        productId: p.id,
        available: availableMap.get(p.id) ?? 0,
        quantity: "1",
      });
      setActiveLine(id);
      return next;
    });
  };
  const handleItemKeyEnter = async (e: React.KeyboardEvent<HTMLInputElement>, lineId: number) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const line = lines.find((l) => l.id === lineId);
    if (!line || !line.item.trim()) return;
    try {
      const rows = await searchSaleProducts(line.item.trim());
      if (rows.length === 1) attachProduct(lineId, rows[0]);
      else if (rows.length > 1) {
        setPendingLine(lineId);
        setModalQuery(line.item.trim());
        setProductModalOpen(true);
      }
    } catch { /* يبقى النص كما أدخله المستخدم */ }
  };
  const openProductModal = (lineId: number, q?: string) => {
    const line = lines.find((l) => l.id === lineId);
    setPendingLine(lineId);
    setModalQuery(q ?? line?.item.trim() ?? "");
    setProductModalOpen(true);
  };
  const handleProductsConfirm = (products: ProductWithRelations[]) => {
    if (products.length > 0) {
      markEdited();
      setLines((cur) => {
        const next = cur.map((l) => ({ ...l }));
        const bump = (id: number) => {
          const t = next.find((l) => l.id === id);
          if (!t) return;
          const q = Number.parseFloat(t.quantity);
          t.quantity = String((Number.isFinite(q) ? q : 0) + 1);
        };
        const makeRow = (p: ProductWithRelations): TLine => ({
          ...emptyLine(Math.max(0, ...next.map((l) => l.id)) + 1),
          item: p.name,
          productId: p.id,
          available: availableMap.get(p.id) ?? 0,
          quantity: "1",
        });
        let cursor =
          pendingLine != null
            ? next.findIndex((l) => l.id === pendingLine)
            : next.length - 1;
        if (cursor < 0) cursor = next.length - 1;
        let focusId: number | null = null;
        for (const p of products) {
          // موجود مسبقاً: تُرفع كميته بدل التكرار
          const dup = next.find((l) => l.productId === p.id);
          if (dup) {
            bump(dup.id);
            focusId = dup.id;
            continue;
          }
          const target = next[cursor];
          if (target && !target.productId) {
            // الصف الحالي فارغ: يُملأ وتتقدم الكتلة للأمام
            next[cursor] = {
              ...target,
              item: p.name,
              productId: p.id,
              available: availableMap.get(p.id) ?? 0,
              quantity: target.quantity.trim() === "" ? "1" : target.quantity,
            };
            focusId = target.id;
            cursor += 1;
          } else {
            // الصف مشغول أو نهاية الجدول: صف جديد بعده مباشرة
            const row = makeRow(p);
            next.splice(cursor + 1, 0, row);
            focusId = row.id;
            cursor += 1;
          }
        }
        if (focusId != null) setActiveLine(focusId);
        return next;
      });
    }
    setProductModalOpen(false);
    setPendingLine(null);
  };

  /** هل توجد تغييرات غير محفوظة؟ — العلم الصريح فقط، بلا بصمات ولا مؤقتات */
  function isDirty(): boolean {
    return isEdited;
  }

  const filledLines = useMemo(
    () => lines.filter((l) => l.productId),
    [lines],
  );
  const qtyTotal = useMemo(
    () =>
      filledLines.reduce((s, l) => {
        const q = Number.parseFloat(l.quantity);
        return s + (Number.isFinite(q) ? q : 0);
      }, 0),
    [filledLines],
  );

  function validate(): string | null {
    if (!fromId || !toId) return "اختر المستودع المصدر والمستقبل";
    if (fromId === toId) return "يجب أن يختلف المستودعان";
    if (!notes.trim()) return "أدخل سبب المناقلة (البيان) — إجباري قبل الحفظ والترحيل";
    if (filledLines.length === 0) return "أضف صنفاً واحداً على الأقل";
    for (const l of filledLines) {
      const q = Number.parseFloat(l.quantity);
      if (!Number.isFinite(q) || q <= 0) return `كمية غير صالحة للصنف ${l.item}`;
      if (q > l.available)
        return `الكمية تتجاوز المتاح (${formatNumber(l.available)}) للصنف ${l.item}`;
    }
    // سلامة السند المرفق محاسبياً قبل أي ترحيل
    const amount = Number.parseFloat(transport.amount);
    if (transport.amount.trim() !== "" && (!Number.isFinite(amount) || amount <= 0))
      return "مبلغ أجور النقل يجب أن يكون رقماً أكبر من صفر — أو اتركه فارغاً";
    if (Number.isFinite(amount) && amount > 0) {
      if (!transport.expenseAccount || !transport.creditAccount)
        return "أجور النقل: اختر حساب المصروف والحساب الدائن من خيارات أجور النقل — أو امسح المبلغ";
      if (transport.expenseAccount.id === transport.creditAccount.id)
        return "أجور النقل: حساب المصروف والحساب الدائن لا يجوز أن يكونا نفس الحساب";
    }
    return null;
  }
  const payload = () => {
    const parsedDate = new Date(date);
    return {
      fromWarehouseId: fromId,
      toWarehouseId: toId,
      lines: filledLines.map((l) => ({
        product_id: l.productId as string,
        quantity: Number.parseFloat(l.quantity),
        notes: l.note.trim() || undefined,
      })),
      notes: notes.trim() || undefined,
      // تاريخ فارغ أو غير صالح = null على الخادم (لا نرمي RangeError)
      date: Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate.toISOString(),
      transport: transportPayload(),
    };
  };

  /** معرف المسودة المنشأة أثناء الترحيل — لإعادة المحاولة على نفس السند لا تكراره */
  const createdRef = useRef<string | null>(null);

  const postMutation = useMutation({
    mutationFn: async () => {
      // 1) تحقق شامل قبل أي كتابة (مستودعات + سبب + أصناف + كميات + سلامة أجور النقل)
      const problem = validate();
      if (problem) throw new Error(problem);
      // 2) مسودة قاعدة البيانات (تُعاد نفسها عند إعادة المحاولة — لا سند مكرر)
      let id: string;
      if (isNew) {
        if (!createdRef.current) {
          createdRef.current = await createDraftTransfer(payload());
          setDraftId(createdRef.current);
        }
        id = createdRef.current;
      } else {
        id = transferId as string;
      }
      // 3) الترحيل المخزني + قيد أجور النقل — ذرّي على الخادم في معاملة واحدة
      const status = (await getTransfer(id)).status;
      if (status === "draft") {
        await updateDraftTransfer(id, payload());
        await postTransfer(id);
      } else if (status !== "posted") {
        throw new Error("حالة الفاتورة لا تسمح بالترحيل");
      }
    },
    onSuccess: () => {
      createdRef.current = null;
      if (draftId) {
        try {
          deleteDraftEntry(draftId);
        } catch (e) {
          toast.error(
            e instanceof DraftsError
              ? `تم الترحيل لكن: ${e.message} — احذفها من مسوداتي`
              : 'تم الترحيل لكن تعذّر حذف المسودة المحلية — احذفها من مسوداتي'
          );
        }
      }
      qc.invalidateQueries({ queryKey: ["stock-transfers"] });
      qc.invalidateQueries({ queryKey: ["stock"] });
      qc.invalidateQueries({ queryKey: ["warehouse-stock"] });
      // النجاح: توست أولاً ثم إغلاق بعده لضمان ظهور النتيجة قبل تفكيك النافذة
      toast.success("تم ترحيل فاتورة المناقلة");
      window.setTimeout(() => onClose(), 250);
    },
    // الفشل: توست بالسبب + صندوق الخطأ — والنافذة تبقى مفتوحة دائماً (لا إغلاق)
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "تعذّر الترحيل";
      setError(msg);
      toast.error(msg);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!isNew) {
        await deleteDraftTransfer(transferId as string);
        return;
      }
      if (!draftId) return;
      try {
        deleteDraftEntry(draftId);
      } catch (e) {
        throw new Error(e instanceof DraftsError ? e.message : 'تعذّر حذف المسودة المحلية');
      }
    },
    onSuccess: () => {
      setDeleteReport(null);
      qc.invalidateQueries({ queryKey: ["stock-transfers"] });
      toast.success("تم حذف المسودة");
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "تعذّر الحذف"),
  });

  /**
   * الحذف محمي على الخادم — نستشيره أولاً ونعرض تقريره:
   * يمنع أي لبس بين «حذف مسودة» و«تراجع عن فاتورة مرحّلة».
   */
  async function askDeleteDraft() {
    if (isNew) {
      deleteMutation.mutate();
      return;
    }
    setDeleteReportLoading(true);
    setError(null);
    try {
      setDeleteReport(await canDeleteTransfer(transferId as string));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "تعذّر التحقق من الحذف";
      setError(msg);
      toast.error(msg);
    } finally {
      setDeleteReportLoading(false);
    }
  }

  if (!isNew && !hydrated) {
    return (
      <div className="p-6 text-sm text-muted-foreground">جارِ تحميل المسودة...</div>
    );
  }
  const busy = postMutation.isPending || deleteMutation.isPending || saveMutation.isPending;

  return (
    <section dir="rtl" aria-label="فاتورة مناقلة" className="flex h-full flex-col overflow-hidden bg-surface">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-primary-300 bg-primary-100 px-4">
        <div>
          <h1 className="text-base font-bold text-primary-900">فاتورة مناقلة</h1>
          <p className="text-2xs text-primary-700">
            {isNew ? (draftTitle ?? "مناقلة جديدة") : (existing?.voucher_number ?? "—")}
            {" · "}
            {!isSaved ? "جديدة لم تُحفظ" : isEdited ? "معدّلة غير محفوظة" : "مسودة محفوظة"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ButtonGray
            size="icon"
            onClick={() => saveMutation.mutate("none")}
            disabled={busy || saveMutation.isPending}
            aria-label={isNew ? "حفظ مسودة" : "حفظ التغييرات"}
            title={saveMutation.isPending ? "جارِ الحفظ..." : isNew ? "حفظ مسودة" : "حفظ التغييرات"}
          >
            <HardDriveDownload />
          </ButtonGray>
          {(!isNew || draftId) && (
            <ButtonGray
              size="icon"
              onClick={askDeleteDraft}
              disabled={busy || deleteReportLoading}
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
          <ButtonGray onClick={() => setOptionsOpen(true)} aria-label="أجور النقل">
            <ReceiptText className="size-4" />
            أجور النقل
          </ButtonGray>
        </div>
      </header>
      {!isNew && existing?.reversal_of_id && (
        <div className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          فاتورة عكسية للفاتورة{' '}
          <span dir="ltr" className="font-semibold">
            {existing.reversal_of_voucher ?? '—'}
          </span>
          {' — '}راجع الأصناف وأجور العودة ثم رحّل صراحة. قيد أجور الأصل يبقى ولن يُعكس.
        </div>
      )}

      <div className="shrink-0 px-3 pt-3 pb-4 sm:px-5 sm:pt-5 sm:pb-5">
        <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
          <div className="space-y-3">
            <Field label="من المستودع">
              <div className="flex gap-2">
                <Input value={warehouseName(fromId)} readOnly className="bg-field" placeholder="اختر المصدر..." />
                <ButtonGray size="icon" onClick={() => setWarehousePicker("from")} aria-label="البحث عن مستودع">
                  <Search />
                </ButtonGray>
              </div>
            </Field>
            <Field label="إلى المستودع">
              <div className="flex gap-2">
                <Input value={warehouseName(toId)} readOnly className="bg-field" placeholder="اختر الوجهة..." />
                <ButtonGray size="icon" onClick={() => setWarehousePicker("to")} aria-label="البحث عن مستودع">
                  <Search />
                </ButtonGray>
              </div>
            </Field>
          </div>
          <div className="space-y-3">
            <Field label="التاريخ">
              <div className="flex gap-2">
                <DateSelect value={date} onChange={(v) => { markEdited(); setDate(v); }} showClear={false} />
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
            <Field label="البيان">
              <div className="flex gap-2">
                <Input value={notes} onChange={(e) => { markEdited(); setNotes(e.target.value); }} className="bg-field" placeholder="سبب المناقلة..." />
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
          </div>
        </div>
        {fromId && toId && fromId === toId && (
          <p className="mt-2 text-sm text-destructive">اختر مستودعين مختلفين</p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
        <div className="h-full overflow-x-auto">
          <div className="min-w-[860px]">
            <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-10 bg-primary-50 text-primary-800">
                <tr>
                  <th className="w-12 border border-border bg-primary-50 p-2">#</th>
                  <th className="w-64 border border-border bg-primary-50 p-2">المادة</th>
                  <th className="w-24 border border-border bg-primary-50 p-2">المتاح</th>
                  <th className="w-32 border border-border bg-primary-50 p-2">الكمية</th>
                  <th className="border border-border bg-primary-50 p-2">ملاحظة السطر</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const hasItem = !!line.productId;
                  const q = Number.parseFloat(line.quantity);
                  const over = hasItem && Number.isFinite(q) && q > line.available;
                  return (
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
                      <td className="w-12 border border-border p-2 text-center font-bold text-primary-700">
                        {index + 1}
                      </td>
                      <td className="w-64 border border-border p-0">
                        <input
                          value={line.item}
                          onChange={(e) => updateLine(line.id, "item", e.target.value)}
                          onKeyDown={(e) => void handleItemKeyEnter(e, line.id).catch(() => undefined)}
                          onDoubleClick={() => openProductModal(line.id, line.item.trim())}
                          aria-label={`المادة للسطر ${index + 1}`}
                          placeholder="اكتب و اضغط Enter أو نقرة مزدوجة للبحث"
                          className="h-10 w-full bg-transparent px-2 text-foreground outline-none focus:bg-accent-soft"
                        />
                      </td>
                      <td className="w-24 border border-border p-2 text-center tabular-nums text-muted-foreground">
                        {hasItem ? formatNumber(line.available) : "—"}
                      </td>
                      <td className="w-32 border border-border p-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => bumpQuantity(line.id, -1)}
                            disabled={!hasItem}
                            aria-label={`إنقاص كمية السطر ${index + 1}`}
                            className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-primary-50 text-primary-800 hover:bg-primary-100 disabled:opacity-40"
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <input
                            value={line.quantity}
                            onChange={(e) => updateLine(line.id, "quantity", e.target.value)}
                            readOnly={!hasItem}
                            aria-label={`الكمية للسطر ${index + 1}`}
                            className={`h-8 min-w-0 flex-1 bg-transparent text-center tabular-nums text-foreground outline-none focus:bg-accent-soft ${!hasItem ? "opacity-50" : ""} ${over ? "text-destructive" : ""}`}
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
                      </td>
                      <td className="border border-border p-0">
                        <input
                          value={line.note}
                          onChange={(e) => updateLine(line.id, "note", e.target.value)}
                          aria-label={`ملاحظة السطر ${index + 1}`}
                          className="h-10 w-full bg-transparent px-2 text-foreground outline-none focus:bg-accent-soft"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-b border-x border-border bg-primary-50 text-primary-800">
                <tr>
                  <td colSpan={3} className="border-t border-r border-border p-2" />
                  <td className="border-t border-border p-2 text-center text-xs font-semibold">
                    <b className="tabular-nums" dir="ltr">{qtyTotal.toFixed(0)}</b>
                  </td>
                  <td className="border-t border-l border-border p-2 text-xs">
                    <span className="font-medium text-primary-700">إجمالي الكمية المنقولة</span>
                  </td>
                </tr>
              </tfoot>
            </table>
            <div className="sticky bottom-0 -mt-px h-px bg-border z-10" />
          </div>
        </div>
      </div>

      {error && (
        <div className="shrink-0 px-3 sm:px-5">
          <ErrorBox message={error} />
        </div>
      )}

      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-3 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <ButtonGray variant="normal" onClick={handleNewClick}>
            <File />
            جديد
          </ButtonGray>
          <ButtonGray onClick={addLine}>
            <Plus />
            إضافة
          </ButtonGray>
          <ButtonGray variant="normal" onClick={removeLine} disabled={lines.length <= 1}>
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
          <ButtonGray variant="save" onClick={() => postMutation.mutate()} disabled={busy || saveMutation.isPending || filledLines.length === 0}>
            <Save />
            {postMutation.isPending ? "جارِ الترحيل..." : "حفظ و ترحيل"}
          </ButtonGray>
          <ButtonGray
            variant="close"
            onClick={handleCloseClick}
          >
            <X />
            إغلاق
          </ButtonGray>
        </div>
      </footer>

      <ModalProductsSelect
        open={productModalOpen}
        query={modalQuery}
        onClose={() => {
          setProductModalOpen(false);
          setPendingLine(null);
        }}
        onConfirm={handleProductsConfirm}
      />
      <TransferOptions
        open={optionsOpen}
        value={transport}
        onChange={(v) => { markEdited(); setTransport(v); }}
        onClose={() => setOptionsOpen(false)}
      />
      {deleteReport && (
        <Modal
          open
          onClose={() => setDeleteReport(null)}
          title={`حذف المسودة ${deleteReport.voucher_number ?? ""}`}
        >
          <div className="space-y-4 text-sm">
            {deleteReport.can_delete ? (
              <p className="text-muted-foreground">
                ستُحذف الفاتورة <span dir="ltr">{deleteReport.voucher_number}</span> مع
                سطورها ({deleteReport.lines} صنف) نهائياً. لا يمكن التراجع عن هذا الإجراء.
              </p>
            ) : (
              <div className="space-y-2">
                <ErrorBox
                  message={
                    deleteReport.reversal_voucher
                      ? `هذه الفاتورة معكوسة بالفاتورة ${deleteReport.reversal_voucher} — لا يجوز حذف أي منهما حفاظاً على تسلسل السجل`
                      : `لا يمكن الحذف: الحالة «${deleteReport.status}» — الحذف متاح للمسودات فقط. التراجع عن فاتورة مرحّلة يتم بفاتورة مناقلة عكسية`
                  }
                />
                {!deleteReport.is_manager && (
                  <p className="text-muted-foreground">صلاحيتك الحالية لا تسمح بالحذف.</p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <ButtonGray variant="normal" onClick={() => setDeleteReport(null)}>
                الغاء
              </ButtonGray>
              <ButtonGray
                variant="close"
                disabled={!deleteReport.can_delete || deleteMutation.isPending}
                onClick={() => deleteMutation.mutate()}
              >
                {deleteMutation.isPending ? "جارِ الحذف..." : "تأكيد الحذف"}
              </ButtonGray>
            </div>
          </div>
        </Modal>
      )}
      {confirmClose && (
        <Modal open onClose={() => setConfirmClose(false)} title="إغلاق فاتورة المناقلة">
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              {isNew
                ? "يوجد تغييرات غير محفوظة — احفظها كمسودة، أو تجاهلها، أو ألغِ الإغلاق."
                : "يوجد تغييرات غير محفوظة على المسودة — احفظها، أو تجاهلها، أو ألغِ الإغلاق."}
            </p>
            <div className="flex justify-end gap-2">
              <ButtonGray variant="normal" onClick={() => setConfirmClose(false)}>
                الغاء
              </ButtonGray>
              <ButtonGray
                variant="close"
                onClick={() => {
                  setConfirmClose(false);
                  if (confirmAction === "new") doNew();
                  else onClose();
                }}
              >
                تجاهل
              </ButtonGray>
              <ButtonGray
                variant="save"
                disabled={saveMutation.isPending}
                onClick={() => {
                  setConfirmClose(false);
                  saveMutation.mutate(confirmAction);
                }}
              >
                {isNew ? "حفظ مسودة" : "حفظ التغييرات"}
              </ButtonGray>
            </div>
          </div>
        </Modal>
      )}
      {previewOpen && (
        <Modal open onClose={() => setPreviewOpen(false)} title="معاينة فاتورة مناقلة" wide>
          <style>{PRINT_RULES}</style>
          <div id="print-doc" className="space-y-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">فاتورة مناقلة مخزنية</h2>
                <p className="text-muted-foreground" dir="ltr">
                  {isNew ? (draftTitle ?? "مسودة جديدة") : (existing?.voucher_number ?? "—")}
                </p>
              </div>
              <div className="text-left text-muted-foreground">
                <div>التاريخ: {formatDate(date)}</div>
                <div>الحالة: {isNew ? "مسودة" : "مُرحّل"}</div>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <p><span className="text-muted-foreground">من المستودع: </span>{warehouseName(fromId) || "—"}</p>
              <p><span className="text-muted-foreground">إلى المستودع: </span>{warehouseName(toId) || "—"}</p>
            </div>
            {notes.trim() && <p><span className="text-muted-foreground">البيان: </span>{notes}</p>}
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="p-2">#</th>
                  <th className="p-2">المادة</th>
                  <th className="p-2 text-center">الكمية</th>
                  <th className="p-2">ملاحظة</th>
                </tr>
              </thead>
              <tbody>
                {filledLines.map((l, i) => (
                  <tr key={l.id} className="border-b border-border/60 last:border-0">
                    <td className="p-2">{i + 1}</td>
                    <td className="p-2 font-medium">{l.item}</td>
                    <td className="p-2 text-center tabular-nums">{formatNumber(Number(l.quantity) || 0)}</td>
                    <td className="p-2 text-muted-foreground">{l.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="p-2" colSpan={2}>الإجمالي</td>
                  <td className="p-2 text-center tabular-nums" dir="ltr">{qtyTotal.toFixed(0)}</td>
                  <td className="p-2" />
                </tr>
              </tfoot>
            </table>
            {Number(transport.amount) > 0 && (
              <p><span className="text-muted-foreground">أجور النقل: </span>{formatNumber(Number(transport.amount))}</p>
            )}
            <div className="no-print flex justify-end gap-2 border-t border-border pt-4">
              <ButtonGray variant="normal" onClick={() => setPreviewOpen(false)}>
                إغلاق
              </ButtonGray>
              <ButtonGray variant="confirm" onClick={handlePrint}>
                <Printer />
                طباعة
              </ButtonGray>
            </div>
          </div>
        </Modal>
      )}
      <ModalTextEditor
        open={notesEditorOpen}
        title="تحرير البيان"
        initialValue={notes}
        onClose={() => setNotesEditorOpen(false)}
        onSave={(text) => { markEdited(); setNotes(text); }}
      />
      <ModalDateOptions
        open={dateOptionsOpen}
        onClose={() => setDateOptionsOpen(false)}
        initial={dateFormatConfig}
        onSave={setDateFormat}
      />
      <ModalWarehousesSelect
        open={warehousePicker !== null}
        onClose={() => setWarehousePicker(null)}
        onConfirm={(w) => {
          markEdited();
          if (warehousePicker === "from") setFromId(w.id);
          else setToId(w.id);
          setWarehousePicker(null);
        }}
      />
    </section>
  );
}
