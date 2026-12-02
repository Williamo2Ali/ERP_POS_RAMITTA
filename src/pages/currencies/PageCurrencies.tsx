import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Ban,
  CheckCircle,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Table as TableIcon,
  TrendingUp,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBox,
  Input,
  Modal,
  Spinner,
} from "@/components/ui/ui";
import { PageFooterBar } from "@/components/ui/PageFooterBar";
import {
  StatusFilterMenu,
  type StatusFilterValue,
} from "@/components/ui/StatusFilterMenu";
import TextSearch from "@/components/Custom/TextSearch";
import TextSelect from "@/components/Custom/TextSelect";
import { useToast } from "@/components/ui/Toasts";
import {
  CurrencyCard,
  CurrencyEditor,
  removeCurrencyFromCache,
  upsertCurrencyInCache,
} from "./CurrencyCard";
import { CurrencyConverterModal } from "./CurrencyConverterModal";
import {
  deleteCurrency,
  listCurrencies,
  setBaseCurrency,
  setCurrencyRate,
  toggleCurrencyActive,
  updateRatesFromInternet,
} from "@/services/currenciesService";
import { formatNumber } from "@/lib/formatters";
import { useAuthStore } from "@/stores/authStore";
import { isFullAccessRole } from "@/routes/roleGuard";
import type { Database } from "@/types/database.types";
import { localScopeKey } from "@/lib/localScope";

type CurrencyRow = Database["public"]["Tables"]["currencies"]["Row"];
type CurrenciesView = "table" | "cards";
type CurrencySearchField = keyof Pick<
  CurrencyRow,
  | "name"
  | "code"
  | "symbol"
  | "name_plural"
  | "subunit_name_ar"
  | "subunit_name_ar_plural"
  | "subunit_name_en"
  | "subunit_symbol"
>;

const SEARCH_FIELDS: Array<{ id: CurrencySearchField; label: string }> = [
  { id: "name", label: "الاسم" },
  { id: "code", label: "الرمز الإنكليزي" },
  { id: "symbol", label: "الرمز العربي" },
  { id: "name_plural", label: "جمع الاسم" },
  { id: "subunit_name_ar", label: "الجزء (مفرد)" },
  { id: "subunit_name_ar_plural", label: "الجزء (جمع)" },
  { id: "subunit_name_en", label: "الجزء (إنكليزي)" },
  { id: "subunit_symbol", label: "رمز الجزء" },
];

const VIEW_STORAGE_KEY = "currencies-view";
const PAGE_SIZE = 20;

function loadView(): CurrenciesView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === "cards" || v === "table") return v;
  } catch {
    /* تجاهل */
  }
  return "cards";
}

export function PageCurrencies() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editorCurrency, setEditorCurrency] = useState<
    CurrencyRow | "new" | null
  >(null);
  const [rateModal, setRateModal] = useState<CurrencyRow | null>(null);
  const [converterOpen, setConverterOpen] = useState(false);
  const [deleting, setDeleting] = useState<CurrencyRow | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [view, setView] = useState<CurrenciesView>(loadView);
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<CurrencySearchField>("name");
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>("all");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const role = useAuthStore((s) => s.profile?.role);
  const canManage = isFullAccessRole(role);

  const {
    data: currencies = [],
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["currencies"],
    queryFn: () => listCurrencies(),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      toggleCurrencyActive(id, active),
    onSuccess: (_data, { id, active }) => {
      const cur = currencies.find((c) => c.id === id);
      if (cur) upsertCurrencyInCache(qc, { ...cur, is_active: active });
      qc.invalidateQueries({ queryKey: ["currencies"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCurrency(id),
    onSuccess: (_data, id) => {
      removeCurrencyFromCache(qc, id);
      qc.invalidateQueries({ queryKey: ["currencies"] });
      toast.success("تم حذف العملة");
      setDeleting(null);
    },
    onError: (err) => {
      const raw = err instanceof Error ? err.message : "تعذر حذف العملة";
      if (raw.includes("foreign key") || raw.includes("violates")) {
        toast.error("تعذر حذف العملة — مستخدمة في فواتير أو قيود");
      } else {
        toast.error(raw);
      }
    },
  });

  const base = currencies.find((c) => c.is_base);

  const query = search.trim().toLowerCase();
  const searched = !query
    ? currencies
    : currencies.filter((c) => {
        const v = c[searchField];
        return (v ?? "").toString().toLowerCase().includes(query);
      });
  const filtered = searched.filter(
    (c) =>
      statusFilter === "all" ||
      (statusFilter === "active" ? c.is_active && !c.is_base : !c.is_active),
  );
  const sorted = [...filtered].sort(
    (a, b) =>
      Number(b.is_base) - Number(a.is_base) || a.code.localeCompare(b.code),
  );

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = sorted.slice(start, start + PAGE_SIZE);

  function switchView(v: CurrenciesView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      /* تجاهل */
    }
  }

  function refreshAll() {
    setSearchDraft("");
    setSearch("");
    setStatusFilter("all");
    setPage(1);
    refetch();
  }

  async function onSetBase(c: CurrencyRow) {
    if (c.is_base) return;
    setSaving(c.id);
    try {
      const oldBase = base;
      await setBaseCurrency(c.id, c.code);
      let oldRate: number | null = null;
      if (oldBase && oldBase.id !== c.id) {
        const newRate = c.exchange_rate > 0 ? 1 / c.exchange_rate : 1;
        oldRate = Number(newRate.toFixed(6));
        await setCurrencyRate(oldBase.id, oldRate);
      }
      qc.setQueryData<CurrencyRow[]>(["currencies"], (old) =>
        (old ?? []).map((x) => {
          if (x.id === c.id) return { ...x, is_base: true };
          if (oldBase && x.id === oldBase.id && oldRate !== null)
            return { ...x, is_base: false, exchange_rate: oldRate };
          return { ...x, is_base: false };
        }),
      );
      toast.success(`تم اعتماد ${c.code} كعملة أساسية`);
      qc.invalidateQueries({ queryKey: ["currencies"] });
      qc.invalidateQueries({ queryKey: ["business"] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "تعذر تغيير العملة الأساسية",
      );
    } finally {
      setSaving(null);
    }
  }

  const [syncing, setSyncing] = useState(false);

  async function onUpdateRates() {
    setSyncing(true);
    try {
      const res = await updateRatesFromInternet();
      const parts = [`حُدِّث ${res.updated} من ${res.total} عملة`];
      if (res.skipped.length) parts.push(`فشل: ${res.skipped.join("، ")}`);
      toast.success(parts.join(" • "));
      qc.invalidateQueries({ queryKey: ["currencies"] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "تعذر تحديث الأسعار من الإنترنت",
      );
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">العملات</h1>
          <p className="text-sm text-muted-foreground">
            مرجعية فقط: تُستخدم أسعار الصرف للعرض والمقارنة
            {base ? ` — الأساسية: ${base.code}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusFilterMenu
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            labels={{ all: "عرض الكل", active: "نشطة", inactive: "متوقفة" }}
          />
          <button
            type="button"
            onClick={refreshAll}
            disabled={isRefetching}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            aria-label="تحديث"
            title="تحديث"
          >
            <RefreshCw
              className={`size-5 ${isRefetching ? "animate-spin" : ""}`}
            />
          </button>
          <button
            type="button"
            onClick={() => switchView(view === "table" ? "cards" : "table")}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            aria-label={view === "table" ? "عرض كبطاقات" : "عرض كجدول"}
            title={view === "table" ? "عرض كبطاقات" : "عرض كجدول"}
          >
            {view === "table" ? (
              <LayoutGrid className="size-5" />
            ) : (
              <TableIcon className="size-5" />
            )}
          </button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConverterOpen(true)}
          >
            <ArrowLeftRight className="ml-1 size-4" />
            محول العملات
          </Button>
          {canManage && (
            <Button
              type="button"
              variant="outline"
              onClick={onUpdateRates}
              disabled={syncing}
            >
              <RefreshCw
                className={`ml-1 size-4 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? "جارِ التحديث..." : "تحديث الأسعار"}
            </Button>
          )}
          {canManage && (
            <Button onClick={() => setEditorCurrency("new")}>
              <Plus className="ml-1 size-4" />
              عملة جديدة
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="w-[70%] min-w-52">
          <TextSearch
            className="w-full"
            inputRef={searchInputRef}
            value={searchDraft}
            onChange={(v) => setSearchDraft(v)}
            onSearch={() => {
              setSearch(searchDraft);
              setPage(1);
            }}
            onClear={() => {
              setSearchDraft("");
              setSearch("");
              setPage(1);
            }}
            searching={search !== ""}
            placeholder={`ابحث عن ${SEARCH_FIELDS.find((f) => f.id === searchField)?.label ?? "الاسم"}...`}
          />
        </div>
        <div className="w-[30%] min-w-40">
          <TextSelect
            className="w-full"
            objectref={searchInputRef}
            value={searchField}
            items={SEARCH_FIELDS.map((f) => ({ id: f.id, content: f.label, value: f.id }))}
            onItemChanged={(item) => {
              setSearchField(item.value as CurrencySearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
      </div>

      {isError && (
        <ErrorBox
          message={
            error instanceof Error ? error.message : "خطأ في جلب العملات"
          }
        />
      )}
      {isLoading ? (
        <Spinner label="جارِ تحميل العملات..." />
      ) : currencies.length === 0 ? (
        <EmptyState>
          لا توجد عملات مسجلة. أضف أول عملة أو استخدم «عملات افتراضية».
        </EmptyState>
      ) : sorted.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
      ) : (
        <>
          {view === "table" ? (
            <CurrenciesTable
              rows={pageRows}
              canManage={canManage}
              onSetBase={onSetBase}
              onSetRate={setRateModal}
              onEdit={setEditorCurrency}
              onToggleActive={(c) =>
                toggleActive.mutate({ id: c.id, active: !c.is_active })
              }
              onDelete={setDeleting}
              saving={saving}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pageRows.map((c) => (
                <CurrencyCard
                  key={c.id}
                  currency={c}
                  canManage={canManage}
                  onSetBase={onSetBase}
                  onSetRate={setRateModal}
                  onToggleActive={(cur) =>
                    toggleActive.mutate({ id: cur.id, active: !cur.is_active })
                  }
                  onDelete={setDeleting}
                  onEdit={setEditorCurrency}
                  saving={saving}
                />
              ))}
            </div>
          )}
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={sorted.length}
            totalNoun="عملة"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      {base && (
        <p className="text-xs text-muted-foreground">
          جميع الفواتير والقيود تُسجَّل بالعملة الأساسية ({base.code})؛ أسعار
          بقية العملات للعرض فقط.
        </p>
      )}

      {editorCurrency && (
        <CurrencyEditor
          currency={editorCurrency === "new" ? null : editorCurrency}
          onClose={() => setEditorCurrency(null)}
        />
      )}
      {rateModal && (
        <RateModal currency={rateModal} onClose={() => setRateModal(null)} />
      )}
      {converterOpen && (
        <CurrencyConverterModal
          currencies={currencies}
          onClose={() => setConverterOpen(false)}
        />
      )}

      {deleting && (
        <Modal
          open
          onClose={() => setDeleting(null)}
          title="تأكيد حذف العملة"
          narrow
        >
          <p className="text-sm text-foreground">
            سيتم حذف العملة «{deleting.name}» ({deleting.code}) نهائياً.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            لا يمكن التراجع عن هذا الإجراء.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              إلغاء
            </Button>
            <Button
              variant="danger"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(deleting.id)}
            >
              {deleteMutation.isPending ? "جارِ الحذف..." : "حذف"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// جدول العملات
// ------------------------------------------------------------
function CurrenciesTable({
  rows,
  canManage,
  onSetBase,
  onSetRate,
  onEdit,
  onToggleActive,
  onDelete,
  saving,
}: {
  rows: CurrencyRow[];
  canManage: boolean;
  onSetBase: (c: CurrencyRow) => void;
  onSetRate: (c: CurrencyRow) => void;
  onEdit: (c: CurrencyRow) => void;
  onToggleActive: (c: CurrencyRow) => void;
  onDelete: (c: CurrencyRow) => void;
  saving: string | null;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="w-[10%] px-4 py-2.5 font-semibold">رمز انكليزي</th>
            <th className="w-[22%] px-4 py-2.5 font-semibold">الاسم</th>
            <th className="w-[10%] px-4 py-2.5 font-semibold">رمز عربي</th>
            <th className="w-[15%] px-4 py-2.5 font-semibold">سعر الصرف</th>
            <th className="w-[10%] px-4 py-2.5 font-semibold">الحالة</th>
            <th className="w-[16%] px-4 py-2.5 font-semibold">أجزاء العملة</th>
            {canManage && (
              <th className="w-[17%] px-4 py-2.5 font-semibold">إجراءات</th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr
              key={c.id}
              className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40"
            >
              <td className="px-4 py-2.5">
                <span
                  dir="ltr"
                  className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-bold text-foreground"
                >
                  {c.code}
                </span>
              </td>
              <td className="px-4 py-2.5 font-semibold text-foreground">
                {c.is_base && <span className="ml-1 text-primary">★</span>}
                {c.name}
              </td>
              <td className="px-4 py-2.5 text-foreground">{c.symbol || "—"}</td>
              <td className="px-4 py-2.5 font-mono text-foreground">
                {formatNumber(Number(c.exchange_rate), 6)}
              </td>
              <td className="px-4 py-2.5">
                <Badge
                  tone={
                    c.is_base ? "success" : c.is_active ? "default" : "warning"
                  }
                >
                  {c.is_base ? "أساسية" : c.is_active ? "نشطة" : "موقوفة"}
                </Badge>
              </td>
              <td className="px-4 py-2.5 text-sm text-foreground">
                {c.subunit_name_ar ? (
                  <span className="inline-flex flex-wrap items-center gap-x-1">
                    <span>{c.subunit_name_ar}</span>
                    {c.subunit_name_ar_plural && (
                      <span className="text-muted-foreground">
                        / {c.subunit_name_ar_plural}
                      </span>
                    )}
                    {c.subunit_symbol && (
                      <span dir="ltr" className="font-mono text-muted-foreground">
                        ({c.subunit_symbol})
                      </span>
                    )}
                    {c.subunit_divisor && c.subunit_divisor !== 100 && (
                      <span className="text-muted-foreground">
                        — {c.subunit_divisor}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              {canManage && (
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    {!c.is_base && (
                      <button
                        type="button"
                        onClick={() => onSetRate(c)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                        title="سعر الصرف"
                      >
                        <TrendingUp className="size-[18px]" />
                      </button>
                    )}
                    {!c.is_base && (
                      <button
                        type="button"
                        disabled={saving === c.id}
                        onClick={() => onSetBase(c)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
                        title="اعتماد كأساسية"
                      >
                        <Star className="size-[18px]" />
                      </button>
                    )}
                    {!c.is_base && (
                      <button
                        type="button"
                        onClick={() => onToggleActive(c)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                        title={c.is_active ? "تعطيل" : "تفعيل"}
                      >
                        {c.is_active ? (
                          <Ban className="size-[18px]" />
                        ) : (
                          <CheckCircle className="size-[18px]" />
                        )}
                      </button>
                    )}
                    {!c.is_base && (
                      <button
                        type="button"
                        onClick={() => onEdit(c)}
                        className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary hover:text-white"
                        title="تعديل"
                      >
                        <Pencil className="size-[18px]" />
                      </button>
                    )}
                    {!c.is_base && (
                      <button
                        type="button"
                        onClick={() => onDelete(c)}
                        className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive hover:text-white"
                        title="حذف"
                      >
                        <Trash2 className="size-[18px]" />
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------
// تعديل سعر الصرف
// ------------------------------------------------------------
function RateModal({
  currency,
  onClose,
}: {
  currency: CurrencyRow;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [rate, setRate] = useState(Number(currency.exchange_rate));
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => setCurrencyRate(currency.id, Number(rate)),
    onSuccess: () => {
      upsertCurrencyInCache(qc, {
        ...currency,
        exchange_rate: Number(rate),
      });
      qc.invalidateQueries({ queryKey: ["currencies"] });
      toast.success("تم تحديث سعر الصرف وتسجيله تاريخياً");
      onClose();
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "تعذر تحديث السعر"),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <Modal open onClose={onClose} title={`سعر الصرف — ${currency.code}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">
            سعر الصرف مقابل العملة الأساسية
          </label>
          <Input
            type="number"
            step="any"
            min={0}
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            يُحفظ كل تغيير في سجل أسعار تاريخي للمراجعة.
          </p>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" disabled={mutation.isPending || rate <= 0}>
            {mutation.isPending ? "جارِ الحفظ..." : "حفظ"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
