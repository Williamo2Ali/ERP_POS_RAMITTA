import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  RefreshCw,
  Table as TableIcon,
} from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Spinner,
} from "@/components/ui/ui";
import { PageFooterBar } from "@/components/ui/PageFooterBar";
import { ProductStatus } from "@/components/ui/ProductStatus";
import { RowActions } from "@/components/ui/RowActions";
import { StatusToggleButton } from "@/components/ui/StatusToggleButton";
import { StatusFilterMenu } from "@/components/ui/StatusFilterMenu";
import TextSearch from "@/components/Custom/TextSearch";
import TextSelect from "@/components/Custom/TextSelect";
import TextSearchCategories from "@/components/Custom/TextSearchCategories";
import ModalCategoriesSelect from "@/pages/categories/ModalCategoriesSelect";
import {
  deleteProduct,
  listProducts,
  toggleProductActive,
  type ProductSearchField,
  type ProductWithRelations,
} from "@/services/productsService";
import { listCategories } from "@/services/categoriesService";
import { listUnits } from "@/services/unitsService";
import { listPriceLevels } from "@/services/businessService";
import { checkItemLimit } from "@/services/subscriptionsService";
import { formatCurrency, formatNumber } from "@/lib/formatters";
import ProductCard from "@/pages/products/ProductCard";
import { localScopeKey } from "@/lib/localScope";

const PAGE_SIZE = 20;
type ProductsView = "table" | "cards";

const SEARCH_FIELDS: Array<{ id: ProductSearchField; label: string }> = [
  { id: "name", label: "الاسم" },
  { id: "barcode", label: "الباركود" },
  { id: "code", label: "الرمز" },
  { id: "sku", label: "SKU" },
];

const VIEW_STORAGE_KEY = "products-view";

function loadView(): ProductsView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === "cards" || v === "table") return v;
  } catch {
    // تجاهل
  }
  return "cards";
}

export function Products() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  // البحث المطبّق فعلياً: لا يتنفذ إلا بضغط زر البحث
  const [appliedSearch, setAppliedSearch] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [searchField, setSearchField] = useState<ProductSearchField>("name");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductWithRelations | null>(null);
  const [view, setView] = useState<ProductsView>(loadView);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const searchPlaceholders: Record<ProductSearchField, string> = {
    name: "ابحث باسم المنتج...",
    barcode: "ابحث بالباركود...",
    code: "ابحث برمز المادة...",
    sku: "ابحث بـ SKU...",
  };

  function applySearch() {
    setAppliedSearch(search.trim());
    setPage(1);
  }

  function clearSearch() {
    setSearch("");
    setAppliedSearch("");
    setPage(1);
  }

  function refreshAll() {
    setSearch("");
    setAppliedSearch("");
    setCategoryId("");
    setStatusFilter("all");
    setSearchField("name");
    setPage(1);
    refetch();
  }

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: [
      "products",
      appliedSearch,
      searchField,
      categoryId,
      statusFilter,
      page,
    ],
    queryFn: () =>
      listProducts(
        {
          search: appliedSearch,
          searchField,
          categoryId: categoryId || null,
          status: statusFilter,
          page,
          pageSize: PAGE_SIZE,
        },
        true, // عرض النشطة والمعطلة معاً — والفرز عبر statusFilter
      ),
    placeholderData: (prev) => prev,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => listCategories(),
  });
  const { data: units = [] } = useQuery({
    queryKey: ["units"],
    queryFn: () => listUnits(),
  });
  const { data: priceLevels = [] } = useQuery({
    queryKey: ["priceLevels"],
    queryFn: () => listPriceLevels({ includeInactive: true }),
  });
  const { data: itemLimit } = useQuery({
    queryKey: ["item-limit"],
    queryFn: checkItemLimit,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      toggleProductActive(id, active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["products"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProduct(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["products"] }),
  });

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  const catDisplay = (() => {
    if (!categoryId) return "";
    const c = categories.find((x) => x.id === categoryId);
    if (!c) return "";
    return c.code ? `${c.code} — ${c.name}` : c.name;
  })();

  function switchView(v: ProductsView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  function openNew() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(p: ProductWithRelations) {
    setEditing(p);
    setModalOpen(true);
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">المنتجات</h1>
          <p className="text-sm text-muted-foreground">
            إدارة المنتجات والأسعار والمخزون للمرحلة 2
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusFilterMenu
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          />
          <button
            type="button"
            onClick={refreshAll}
            disabled={isRefetching}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            aria-label="تحديث"
            title="تحديث"
          >
            <RefreshCw className={`size-5 ${isRefetching ? "animate-spin" : ""}`} />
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
          <Button onClick={openNew}>+ منتج جديد</Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="w-[50%] min-w-52">
          <TextSearch
            className="w-full"
            inputRef={searchInputRef}
            value={search}
            onChange={setSearch}
            onSearch={applySearch}
            onClear={clearSearch}
            searching={!!appliedSearch}
            placeholder={searchPlaceholders[searchField]}
          />
        </div>
        <div className="w-[25%] min-w-36">
          <TextSelect
            className="w-full"
            objectref={searchInputRef}
            value={searchField}
            items={SEARCH_FIELDS.map((f) => ({ id: f.id, content: f.label, value: f.id }))}
            onItemChanged={(item) => {
              setSearchField(item.value as ProductSearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
        <div className="w-[25%] min-w-40">
          <TextSearchCategories
            className="w-full"
            value={catDisplay}
            hasValue={!!categoryId}
            onPick={() => setCatPickerOpen(true)}
            onClear={() => setCategoryId("")}
            placeholder="كل التصنيفات"
            typingDisabled
          />
        </div>
      </div>

      {itemLimit && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            itemLimit.allowed
              ? itemLimit.nearLimit
                ? "border-warning/40 bg-warning/10 text-warning"
                : "border-border bg-secondary text-muted-foreground"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <span>
              استخدام المواد: {formatNumber(itemLimit.current)} من{" "}
              {formatNumber(itemLimit.max)}
              {" — "}
              {itemLimit.allowed
                ? itemLimit.nearLimit
                  ? "على وشك الوصول للحد الأقصى. راجع خطتك في صفحة الفوترة."
                  : "لا تزال لديك مساحة لإضافة مواد."
                : itemLimit.message}
            </span>
            <span className="shrink-0 text-xs font-semibold">
              {formatNumber(itemLimit.usage_pct)}٪
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
            <div
              className={`h-full rounded-full ${
                itemLimit.allowed
                  ? itemLimit.nearLimit
                    ? "bg-warning"
                    : "bg-primary"
                  : "bg-destructive"
              }`}
              style={{ width: `${Math.min(100, itemLimit.usage_pct)}%` }}
            />
          </div>
        </div>
      )}

      {isError && (
        <ErrorBox
          message={
            error instanceof Error ? error.message : "خطأ في جلب المنتجات"
          }
        />
      )}

      {isLoading ? (
        <Spinner label="جارِ تحميل المنتجات..." />
      ) : !data || data.rows.length === 0 ? (
        <EmptyState>
          لا توجد منتجات بعد. أضف أول منتج من زر «+ منتج جديد».
        </EmptyState>
      ) : (
        <>
          {view === "table" ? (
            <ProductsTable
              rows={data.rows}
              onEdit={openEdit}
              onDelete={(id) => deleteMutation.mutate(id)}
              onToggle={(p) =>
                toggleMutation.mutate({ id: p.id, active: !p.is_active })
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.rows.map((p) => (
                <Card key={p.id} className="flex flex-col p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-foreground">
                        {p.name}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {p.code && <>كود: {p.code} • </>}
                        {p.sku && <>SKU: {p.sku} • </>}
                        {p.category?.name ?? "بدون تصنيف"}
                      </p>
                    </div>
                    <ProductStatus active={p.is_active} />
                  </div>

                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      className="mb-2 h-32 w-full rounded-md object-cover"
                    />
                  ) : (
                    <div className="mb-2 flex h-32 w-full items-center justify-center rounded-md bg-secondary text-sm text-muted-foreground">
                      بدون صورة
                    </div>
                  )}

                  <div className="mb-2 grid grid-cols-3 gap-2 text-center text-sm">
                    <div className="rounded-md bg-secondary p-2">
                      <div className="text-muted-foreground text-xs">السعر</div>
                      <div className="font-semibold text-foreground">
                        {formatCurrency(salePriceOf(p))}
                      </div>
                    </div>
                    <div className="rounded-md bg-secondary p-2">
                      <div className="text-muted-foreground text-xs">
                        التكلفة
                      </div>
                      <div className="font-semibold text-foreground">
                        {formatCurrency(p.cost_price)}
                      </div>
                    </div>
                    <div className="rounded-md bg-secondary p-2">
                      <div className="text-muted-foreground text-xs">
                        المخزون
                      </div>
                      <div
                        className={`font-semibold ${p.total_stock <= 0 ? "text-destructive" : "text-success"}`}
                      >
                        {formatNumber(p.total_stock)}{" "}
                        {p.unit?.abbreviation ?? ""}
                      </div>
                    </div>
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                    <span>{p.barcode ?? "— باركود —"}</span>
                    <div className="flex items-center gap-1">
                      <RowActions
                        onEdit={() => {
                          setEditing(p);
                          setModalOpen(true);
                        }}
                        onDelete={() => deleteMutation.mutate(p.id)}
                      />
                      <StatusToggleButton
                        active={p.is_active}
                        onClick={() =>
                          toggleMutation.mutate({
                            id: p.id,
                            active: !p.is_active,
                          })
                        }
                        activateLabel="تفعيل"
                        deactivateLabel="تعطيل"
                      />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
          <PageFooterBar
            page={page}
            pageCount={totalPages}
            total={data.total}
            totalNoun="منتج"
            onPrev={() => setPage((p) => p - 1)}
            onNext={() => setPage((p) => p + 1)}
          />
        </>
      )}

      {modalOpen && (
        <ProductCard
          product={editing}
          categories={categories}
          units={units}
          priceLevels={priceLevels}
          onClose={() => setModalOpen(false)}
        />
      )}

      <ModalCategoriesSelect
        open={catPickerOpen}
        initialQuery={catDisplay}
        onConfirm={(c) => {
          setCategoryId(c.id);
          setCatPickerOpen(false);
        }}
        onClose={() => setCatPickerOpen(false)}
      />
    </div>
  );
}

function salePriceOf(p: ProductWithRelations): number {
  const price = p.product_prices?.find((pr) => pr.is_active);
  return Number(price?.price ?? 0);
}

function ProductsTable({
  rows,
  onEdit,
  onDelete,
  onToggle,
}: {
  rows: ProductWithRelations[];
  onEdit: (p: ProductWithRelations) => void;
  onDelete: (id: string) => void;
  onToggle: (p: ProductWithRelations) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="w-[12%] px-4 py-2.5 font-semibold">الرمز</th>
            <th className="w-[26%] px-4 py-2.5 font-semibold">المادة</th>
            <th className="w-[18%] px-4 py-2.5 font-semibold">التصنيف</th>
            <th className="w-[10%] px-4 py-2.5 font-semibold">السعر</th>
            <th className="w-[10%] px-4 py-2.5 font-semibold">المخزون</th>
            <th className="w-[10%] px-4 py-2.5 font-semibold">الحالة</th>
            <th className="w-[14%] px-4 py-2.5 font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr
              key={p.id}
              className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40"
            >
              <td className="px-4 py-2.5">
                {p.code ? (
                  <span
                    dir="ltr"
                    className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono text-foreground"
                  >
                    {p.code}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-2.5">
                <div className="font-semibold text-foreground">{p.name}</div>
                {/* {p.sku && ( */}
                  {/* <div className="text-xs text-muted-foreground" dir="ltr"> */}
                    {/* {p.sku} */}
                  {/* </div> */}
                {/* )} */}
              </td>
              <td className="px-4 py-2.5 text-muted-foreground">
                {p.category?.name ?? "بدون تصنيف"}
              </td>
              <td className="px-4 py-2.5 font-semibold text-foreground">
                {formatCurrency(salePriceOf(p))}
              </td>
              <td className="px-4 py-2.5">
                <span
                  className={`font-semibold ${p.total_stock <= 0 ? "text-destructive" : "text-success"}`}
                >
                  {formatNumber(p.total_stock)} {p.unit?.abbreviation ?? ""}
                </span>
              </td>
              <td className="px-4 py-2.5">
                <ProductStatus active={p.is_active} />
              </td>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-1">
                  <RowActions
                    onEdit={() => onEdit(p)}
                    onDelete={() => onDelete(p.id)}
                  />
                  <StatusToggleButton
                    active={p.is_active}
                    onClick={() => onToggle(p)}
                    activateLabel="تفعيل"
                    deactivateLabel="تعطيل"
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
