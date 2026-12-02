import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  RefreshCw,
  Table as TableIcon,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Spinner,
} from "@/components/ui/ui";
import { PageFooterBar } from "@/components/ui/PageFooterBar";
import { RowActions } from "@/components/ui/RowActions";
import { StatusToggleButton } from "@/components/ui/StatusToggleButton";
import {
  StatusFilterMenu,
  type StatusFilterValue,
} from "@/components/ui/StatusFilterMenu";
import TextSearch from "@/components/Custom/TextSearch";
import TextSelect from "@/components/Custom/TextSelect";
import TextSearchCategories from "@/components/Custom/TextSearchCategories";
import ModalCategoriesSelect from "./ModalCategoriesSelect";
import {
  deleteCategory,
  listCategories,
  updateCategory,
} from "@/services/categoriesService";
import type { Database } from "@/types/database.types";
import CategoryCard from "./CategoryCard";
import { localScopeKey } from "@/lib/localScope";

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type CategoriesView = "table" | "cards";
type CategorySearchField = keyof Pick<CategoryRow, "name" | "code">;

const SEARCH_FIELDS: Array<{ id: CategorySearchField; label: string }> = [
  { id: "name", label: "الاسم" },
  { id: "code", label: "الرمز" },
];

const VIEW_STORAGE_KEY = "categories-view";
const PAGE_SIZE = 20;

function loadView(): CategoriesView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === "cards" || v === "table") return v;
  } catch {
    // تجاهل
  }
  return "table";
}

export function PageCategories() {
  const qc = useQueryClient();
  const [cardOpen, setCardOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [view, setView] = useState<CategoriesView>(loadView);
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<CategorySearchField>("name");
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>("all");
  const [parentFilterId, setParentFilterId] = useState<string | null>(null);
  const [parentPickerOpen, setParentPickerOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const {
    data: categories = [],
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["categories"],
    queryFn: () => listCategories(true),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });

  const toggleMutation = useMutation({
    mutationFn: (c: CategoryRow) =>
      updateCategory(c.id, c.name, c.parent_id, !c.is_active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });

  const parentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const query = search.trim().toLowerCase();
  const scoped = !query
    ? categories
    : categories.filter((c) =>
        searchField === "code"
          ? (c.code ?? "").toLowerCase().includes(query)
          : c.name.toLowerCase().includes(query),
      );
  const filtered = scoped.filter(
    (c) =>
      (!parentFilterId || c.parent_id === parentFilterId) &&
      (statusFilter === "all" ||
        (statusFilter === "active" ? c.is_active : !c.is_active)),
  );

  const parentDisplay = (() => {
    if (!parentFilterId) return "";
    const p = categories.find((x) => x.id === parentFilterId);
    if (!p) return "";
    return p.code ? `${p.code} — ${p.name}` : p.name;
  })();

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function switchView(v: CategoriesView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  function refreshAll() {
    setSearchDraft("");
    setSearch("");
    setSearchField("name");
    setStatusFilter("all");
    setParentFilterId(null);
    setPage(1);
    refetch();
  }

  function openNew() {
    setEditing(null);
    setCardOpen(true);
  }

  function openEdit(c: CategoryRow) {
    setEditing(c);
    setCardOpen(true);
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">التصنيفات</h1>
          <p className="text-sm text-muted-foreground">
            تنظيم المنتجات في تصنيفات متعددة المستويات
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusFilterMenu
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            labels={{ all: "عرض الكل", active: "نشط", inactive: "معطل" }}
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
          <Button onClick={openNew}>+ تصنيف جديد</Button>
        </div>
      </div>

      {isError && (
        <ErrorBox
          message={
            error instanceof Error ? error.message : "خطأ في جلب التصنيفات"
          }
        />
      )}

      <div className="flex items-center gap-2">
        <div className="w-[50%] min-w-52">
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
        <div className="w-[25%] min-w-36">
          <TextSelect
            className="w-full"
            objectref={searchInputRef}
            value={searchField}
            items={SEARCH_FIELDS.map((f) => ({ id: f.id, content: f.label, value: f.id }))}
            onItemChanged={(item) => {
              setSearchField(item.value as CategorySearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
        <div className="w-[25%] min-w-40">
          <TextSearchCategories
            className="w-full"
            value={parentDisplay}
            hasValue={!!parentFilterId}
            onPick={() => setParentPickerOpen(true)}
            onClear={() => {
              setParentFilterId(null);
              setPage(1);
            }}
            placeholder="التصنيف الأب — الكل"
            typingDisabled
          />
        </div>
      </div>

      {isLoading ? (
        <Spinner label="جارِ تحميل التصنيفات..." />
      ) : filtered.length === 0 ? (
        <EmptyState>
          {search || parentFilterId
            ? "لا توجد تصنيفات مطابقة."
            : "لا توجد تصنيفات. أنشئ أول تصنيف من الزر أعلاه."}
        </EmptyState>
      ) : (
        <>
          {view === "table" ? (
            <CategoriesTable
              rows={pageRows}
              parentNameById={parentNameById}
              onEdit={openEdit}
              onDelete={(id) => deleteMutation.mutate(id)}
              onToggle={(c) => toggleMutation.mutate(c)}
            />
          ) : (
            <CategoriesCards
              rows={pageRows}
              parentNameById={parentNameById}
              onEdit={openEdit}
              onDelete={(id) => deleteMutation.mutate(id)}
              onToggle={(c) => toggleMutation.mutate(c)}
            />
          )}
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={filtered.length}
            totalNoun="تصنيف"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      {cardOpen && (
        <CategoryCard
          key={editing?.id ?? "new"}
          category={editing}
          parentCategories={categories}
          onClose={() => setCardOpen(false)}
        />
      )}

      <ModalCategoriesSelect
        open={parentPickerOpen}
        initialQuery={parentDisplay}
        onConfirm={(c) => {
          setParentFilterId(c.id);
          setPage(1);
          setParentPickerOpen(false);
        }}
        onClose={() => setParentPickerOpen(false)}
      />
    </div>
  );
}

function CategoriesTable({
  rows,
  parentNameById,
  onEdit,
  onDelete,
  onToggle,
}: {
  rows: CategoryRow[];
  parentNameById: Map<string, string>;
  onEdit: (c: CategoryRow) => void;
  onDelete: (id: string) => void;
  onToggle: (c: CategoryRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="w-[14%] px-4 py-2.5 font-semibold">الرمز</th>
            <th className="w-[38%] px-4 py-2.5 font-semibold">اسم التصنيف</th>
            <th className="w-[20%] px-4 py-2.5 font-semibold">التصنيف الأب</th>
            <th className="w-[12%] px-4 py-2.5 font-semibold">الحالة</th>
            <th className="w-[16%] px-4 py-2.5 font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr
              key={c.id}
              className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40"
            >
              <td className="px-4 py-2.5">
                {c.code ? (
                  <span
                    dir="ltr"
                    className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono text-foreground"
                  >
                    {c.code}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-2.5 font-semibold text-foreground">
                {c.name}
              </td>
              <td className="px-4 py-2.5 text-foreground">
                {c.parent_id ? (
                  (parentNameById.get(c.parent_id) ?? "—")
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-2.5">
                <Badge tone={c.is_active ? "success" : "default"}>
                  {c.is_active ? "نشط" : "معطل"}
                </Badge>
              </td>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-1">
                  <RowActions
                    onEdit={() => onEdit(c)}
                    onDelete={() => onDelete(c.id)}
                  />
                  <StatusToggleButton
                    active={c.is_active}
                    onClick={() => onToggle(c)}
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

function CategoriesCards({
  rows,
  parentNameById,
  onEdit,
  onDelete,
  onToggle,
}: {
  rows: CategoryRow[];
  parentNameById: Map<string, string>;
  onEdit: (c: CategoryRow) => void;
  onDelete: (id: string) => void;
  onToggle: (c: CategoryRow) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((c) => (
        <Card
          key={c.id}
          className="flex items-center justify-between gap-3 p-4"
        >
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">
              {c.code ? (
                <span className="text-muted-foreground" dir="ltr">
                  {c.code} —{" "}
                </span>
              ) : null}
              {c.name}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {c.parent_id
                ? `فرعي من: ${parentNameById.get(c.parent_id) ?? "—"}`
                : "تصنيف رئيسي"}
            </div>
            <div className="mt-2">
              <Badge tone={c.is_active ? "success" : "default"}>
                {c.is_active ? "نشط" : "معطل"}
              </Badge>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <RowActions
              onEdit={() => onEdit(c)}
              onDelete={() => onDelete(c.id)}
            />
            <StatusToggleButton
              active={c.is_active}
              onClick={() => onToggle(c)}
              activateLabel="تفعيل"
              deactivateLabel="تعطيل"
            />
          </div>
        </Card>
      ))}
    </div>
  );
}
