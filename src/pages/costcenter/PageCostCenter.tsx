import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  FolderTree,
  LayoutGrid,
  List,
  ListTree,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Modal,
  Spinner,
} from "@/components/ui/ui";
import { PageFooterBar } from "@/components/ui/PageFooterBar";
import {
  StatusFilterMenu,
  type StatusFilterValue,
} from "@/components/ui/StatusFilterMenu";
import { RowActions } from "@/components/ui/RowActions";
import { StatusToggleButton } from "@/components/ui/StatusToggleButton";
import TextSearch from "@/components/Custom/TextSearch";
import TextSelect from "@/components/Custom/TextSelect";
import TreeView, {
  type TreeNode,
} from "@/components/Custom/TreeView";
import { useAuthStore } from "@/stores/authStore";
import {
  deleteCostCenter,
  listCostCenters,
  setCostCenterActive,
  type CostCenterRow,
} from "@/services/costCenterService";
import CostCenterCard from "./CostCenterCard";
import { localScopeKey } from "@/lib/localScope";

const PAGE_SIZE = 30;
type CostCenterView = "tree" | "table" | "cards";
type CostCenterSearchField = keyof Pick<
  CostCenterRow,
  "name" | "code" | "description"
>;
type CostCenterTypeFilter = "all" | "root" | "sub";

const SEARCH_FIELDS: Array<{ id: CostCenterSearchField; label: string }> = [
  { id: "name", label: "الاسم" },
  { id: "code", label: "الرمز" },
  { id: "description", label: "البيان" },
];

const VIEW_STORAGE_KEY = "cc-view";
function loadView(): CostCenterView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === "table" || v === "cards") return v;
  } catch {
    /* تجاهل */
  }
  return "tree";
}

// زر فرز نوع المركز: رئيسي (بلا أب) / فرعي / الكل — بجوار زر فرز الحالة.
function CostCenterTypeMenu({
  value,
  onChange,
}: {
  value: CostCenterTypeFilter;
  onChange: (v: CostCenterTypeFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const options: Array<[CostCenterTypeFilter, string]> = [
    ["root", "مراكز رئيسية"],
    ["sub", "مراكز فرعية"],
    ["all", "عرض الكل"],
  ];

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="فرز حسب النوع"
        title="فرز حسب النوع"
        className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <ListTree className="size-5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-40 mt-1 w-44 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-xl"
        >
          {options.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={value === v}
              onClick={() => {
                onChange(v);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-right text-sm transition-colors hover:bg-accent hover:text-accent-foreground ${
                value === v ? "font-semibold text-primary" : "text-foreground"
              }`}
            >
              <span className="w-4 shrink-0">{value === v && <Check className="size-4" />}</span>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PageCostCenter() {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.profile?.role);
  const isAdmin = role === "owner" || role === "admin" || role === "manager";

  const {
    data: centers = [],
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["cost-centers"],
    queryFn: () => listCostCenters(true),
  });

  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<CostCenterSearchField>("name");
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>("all");
  const [typeFilter, setTypeFilter] = useState<CostCenterTypeFilter>("all");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<CostCenterView>(loadView);
  const [actionError, setActionError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [addingChild, setAddingChild] = useState<CostCenterRow | null>(null);
  const [editing, setEditing] = useState<CostCenterRow | null>(null);
  const [deleting, setDeleting] = useState<CostCenterRow | null>(null);
  const [detachChildren, setDetachChildren] = useState(false);

  const firstRootId =
    centers.find((c) => !c.parent_id)?.id ?? centers[0]?.id ?? null;
  useEffect(() => {
    if (centers.length > 0 && !selectedId && firstRootId)
      setSelectedId(firstRootId);
  }, [centers, selectedId, firstRootId]);

  const selected = centers.find((c) => c.id === selectedId) ?? null;

  const childIds = useMemo(
    () =>
      new Set(centers.map((c) => c.parent_id).filter((p): p is string => !!p)),
    [centers],
  );
  const hasChildren = (id: string) => childIds.has(id);

  const toggleMutation = useMutation({
    mutationFn: (c: CostCenterRow) => setCostCenterActive(c.id, !c.is_active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cost-centers"] }),
    onError: (err) =>
      setActionError(
        err instanceof Error ? err.message : "خطأ في تغيير حالة المركز",
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, detach }: { id: string; detach: boolean }) =>
      deleteCostCenter(id, detach),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cost-centers"] });
      setDeleting(null);
      setDetachChildren(false);
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : "تعذر حذف المركز"),
  });

  function openDelete(center: CostCenterRow) {
    setDetachChildren(false);
    setDeleting(center);
  }

  const { flatList, treeNodes, counts } = useMemo(() => {
    const byParent = new Map<string | null, CostCenterRow[]>();
    for (const c of centers) {
      const key = c.parent_id;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(c);
    }
    for (const list of byParent.values())
      list.sort((x, y) => x.code.localeCompare(y.code));

    const term = search.trim().toLowerCase();
    const hasConstraints = Boolean(term) || typeFilter !== "all";
    const matchesType = (c: CostCenterRow) =>
      typeFilter === "all" ||
      (typeFilter === "root" ? c.parent_id === null : c.parent_id !== null);
    let keep = new Set<string>();
    if (hasConstraints) {
      const matched = new Set<string>();
      const ancestors = new Set<string>();
      const walk = (id: string | null): boolean => {
        let hasMatch = false;
        for (const c of byParent.get(id) ?? []) {
          const self =
            (!term || String(c[searchField] ?? "").toLowerCase().includes(term)) &&
            matchesType(c);
          const childMatch = walk(c.id);
          if (self || childMatch) {
            hasMatch = true;
            if (self) matched.add(c.id);
            if (id !== null) ancestors.add(id);
          }
        }
        return hasMatch;
      };
      walk(null);
      keep = new Set([...matched, ...ancestors]);
    }

    const statusOk = (c: CostCenterRow) =>
      statusFilter === "all" ||
      (statusFilter === "active" ? c.is_active : !c.is_active);
    const kept = (c: CostCenterRow) => !hasConstraints || keep.has(c.id);

    const build = (id: string | null, depth: number): TreeNode[] =>
      (byParent.get(id) ?? [])
        .filter((c) => statusOk(c) && kept(c))
        .map((c) => ({
          id: c.id,
          label: `${c.code} — ${c.name}`,
          level: depth,
          isRoot: id === null,
          expanded: true,
          disabled: !c.is_active,
          children: build(c.id, depth + 1),
        }));

    let groups = 0;
    let leaves = 0;
    for (const c of centers) {
      if (c.is_group) groups += 1;
      else leaves += 1;
    }

    return {
      flatList: centers
        .filter((c) => statusOk(c) && kept(c))
        .sort((a, b) => a.code.localeCompare(b.code)),
      treeNodes: [
        {
          id: "root",
          label: "مراكز الكلفة",
          level: 0,
          isRoot: true,
          expanded: true,
          children: build(null, 1),
        },
      ],
      counts: { total: centers.length, groups, leaves },
    };
  }, [centers, search, searchField, statusFilter, typeFilter]);

  const pageCount = Math.max(1, Math.ceil(flatList.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = flatList.slice(start, start + PAGE_SIZE);

  function refreshAll() {
    setSearchDraft("");
    setSearch("");
    setStatusFilter("all");
    setTypeFilter("all");
    setPage(1);
    refetch();
  }

  function switchView(v: CostCenterView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      /* تجاهل */
    }
  }

  const noResults =
    view === "tree"
      ? treeNodes[0]?.children?.length === 0
      : flatList.length === 0;

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">مراكز الكلفة</h1>
          <p className="text-sm text-muted-foreground">
            شجرة مراكز الكلفة وأربطة الفواتير والقيود
          </p>
          <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>{counts.total} مركزاً</span>
            <span className="font-semibold text-foreground">
              {counts.groups} تجميعي
            </span>
            <span className="font-semibold text-foreground">
              {counts.leaves} حركة
            </span>
          </div>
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
          <CostCenterTypeMenu
            value={typeFilter}
            onChange={(v) => {
              setTypeFilter(v);
              setPage(1);
            }}
          />
          <div className="inline-flex rounded-md border border-border">
            <button
              type="button"
              onClick={() => switchView("tree")}
              className={`p-1.5 ${view === "tree" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"}`}
              title="شجرة"
            >
              <FolderTree className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => switchView("table")}
              className={`p-1.5 ${view === "table" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"}`}
              title="جدول"
            >
              <List className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => switchView("cards")}
              className={`p-1.5 ${view === "cards" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"}`}
              title="بطاقات"
            >
              <LayoutGrid className="size-4" />
            </button>
          </div>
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
          {isAdmin && (
            <Button
              onClick={() => {
                setActionError(null);
                setEditing(null);
                setAddingChild(null);
                setCreating(true);
              }}
            >
              <Plus className="ml-1 size-4" />
              مركز جديد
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
              setSearchField(item.value as CostCenterSearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
      </div>

      {actionError && <ErrorBox message={actionError} />}
      {isError && (
        <ErrorBox
          message={
            error instanceof Error ? error.message : "خطأ في جلب مراكز الكلفة"
          }
        />
      )}
      {isLoading ? (
        <Spinner label="جارِ تحميل شجرة مراكز الكلفة..." />
      ) : centers.length === 0 ? (
        <EmptyState>لا توجد مراكز كلفة بعد. أنشئ أول مركز الآن.</EmptyState>
      ) : noResults ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
      ) : (
        <>
          {view === "tree" && (
            <Card className="overflow-hidden">
              <div className="grid gap-4 p-2 lg:grid-cols-[1fr_21rem]">
                <div className="max-h-[70vh] overflow-auto p-1">
                  <TreeView
                    data={treeNodes}
                    showLines
                    indent={22}
                    defaultSelectedId={selectedId ?? undefined}
                    onClick={(node) => setSelectedId(String(node.id))}
                  />
                </div>
                {selected && (
                  <CenterDetails
                    center={selected}
                    isAdmin={isAdmin}
                    deleteDisabled={hasChildren(selected.id)}
                    onAddChild={() => {
                      setActionError(null);
                      setEditing(null);
                      setCreating(false);
                      setAddingChild(selected);
                    }}
                    onEdit={() => {
                      setActionError(null);
                      setAddingChild(null);
                      setCreating(false);
                      setEditing(selected);
                    }}
                    onToggle={() => {
                      setActionError(null);
                      toggleMutation.mutate(selected);
                    }}
                    onDelete={() => openDelete(selected)}
                  />
                )}
              </div>
            </Card>
          )}

          {view === "table" && (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
                    <th className="w-[12%] px-4 py-2.5 font-semibold">الرمز</th>
                    <th className="w-[25%] px-4 py-2.5 font-semibold">الاسم</th>
                    <th className="w-[32%] px-4 py-2.5 font-semibold">البيان</th>
                    <th className="w-[12%] px-4 py-2.5 font-semibold">النوع</th>
                    <th className="w-[12%] px-4 py-2.5 font-semibold">
                      الحالة
                    </th>
                    {isAdmin && (
                      <th className="w-[17%] px-4 py-2.5 font-semibold">
                        إجراءات
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((c) => (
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
                        {c.name}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {c.description || "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={c.is_group ? "default" : "success"}>
                          {c.is_group ? "تجميعي" : "حركة"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={c.is_active ? "success" : "default"}>
                          {c.is_active ? "نشط" : "موقوف"}
                        </Badge>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            {c.is_group && (
                              <button
                                type="button"
                                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                                title="إضافة ابن"
                                onClick={() => {
                                  setActionError(null);
                                  setEditing(null);
                                  setCreating(false);
                                  setAddingChild(c);
                                }}
                              >
                                <Plus className="size-[18px]" />
                              </button>
                            )}
                            <RowActions
                              onEdit={() => {
                                setActionError(null);
                                setAddingChild(null);
                                setCreating(false);
                                setEditing(c);
                              }}
                              deleteDisabled={hasChildren(c.id) && c.is_group}
                              deleteDisabledLabel="احذف مراكز الأبناء أولاً"
                              onDelete={() => openDelete(c)}
                            />
                            <StatusToggleButton
                              active={c.is_active}
                              activateLabel="تفعيل"
                              deactivateLabel="إيقاف"
                              onClick={() => {
                                setActionError(null);
                                toggleMutation.mutate(c);
                              }}
                            />
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view === "cards" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pageRows.map((c) => (
                <Card key={c.id} className="flex flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        dir="ltr"
                        className="truncate font-mono text-lg font-bold text-foreground"
                      >
                        {c.code}
                      </div>
                      <div className="truncate text-sm font-semibold text-foreground">
                        {c.name}
                      </div>
                      {c.description && (
                        <div className="mt-0.5 truncate text-xs text-muted-foreground">
                          {c.description}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge tone={c.is_group ? "default" : "success"}>
                        {c.is_group ? "تجميعي" : "حركة"}
                      </Badge>
                      <Badge tone={c.is_active ? "success" : "default"}>
                        {c.is_active ? "نشط" : "موقوف"}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3" />

                  {isAdmin && (
                    <div className="mt-auto flex items-center gap-1 border-t border-border pt-3">
                      {c.is_group && (
                        <button
                          type="button"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                          title="إضافة ابن"
                          onClick={() => {
                            setActionError(null);
                            setEditing(null);
                            setCreating(false);
                            setAddingChild(c);
                          }}
                        >
                          <Plus className="size-[18px]" />
                        </button>
                      )}
                      <RowActions
                        onEdit={() => {
                          setActionError(null);
                          setAddingChild(null);
                          setCreating(false);
                          setEditing(c);
                        }}
                        deleteDisabled={hasChildren(c.id) && c.is_group}
                        deleteDisabledLabel="احذف مراكز الأبناء أولاً"
                        onDelete={() => openDelete(c)}
                      />
                      <StatusToggleButton
                        active={c.is_active}
                        activateLabel="تفعيل"
                        deactivateLabel="إيقاف"
                        onClick={() => {
                          setActionError(null);
                          toggleMutation.mutate(c);
                        }}
                      />
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}

          {view !== "tree" && (
            <PageFooterBar
              page={safePage}
              pageCount={pageCount}
              total={flatList.length}
              totalNoun="مركز"
              onPrev={() => setPage(safePage - 1)}
              onNext={() => setPage(safePage + 1)}
            />
          )}
        </>
      )}

      {creating && (
        <CostCenterCard
          open
          editing={null}
          onClose={() => setCreating(false)}
        />
      )}
      {addingChild && (
        <CostCenterCard
          open
          editing={null}
          parent={addingChild}
          onClose={() => setAddingChild(null)}
        />
      )}
      {editing && (
        <CostCenterCard
          open
          editing={editing}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <Modal
          open
          onClose={() => setDeleting(null)}
          title="تأكيد حذف المركز"
          narrow
        >
          <p className="text-sm text-foreground">
            سيتم حذف المركز «{deleting.name}» ({deleting.code}) نهائياً.
          </p>
          {deleting.is_group && hasChildren(deleting.id) && (
            <div className="mt-3 flex items-start gap-2 rounded-md bg-accent/50 px-3 py-2.5">
              <input
                id="detach-children"
                type="checkbox"
                checked={detachChildren}
                onChange={(e) => setDetachChildren(e.target.checked)}
                className="mt-0.5 size-4 accent-primary"
              />
              <label
                htmlFor="detach-children"
                className="text-xs leading-relaxed text-foreground"
              >
                فصل مراكز الأبناء إلى مستوى هذا المركز ثم الحذف
              </label>
            </div>
          )}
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
              onClick={() =>
                deleteMutation.mutate({
                  id: deleting.id,
                  detach: detachChildren,
                })
              }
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
// لوحة تفاصيل المركز المحدد في عرض الشجرة (نمط شجرة الحسابات)
// ------------------------------------------------------------
function CenterDetails({
  center,
  isAdmin,
  deleteDisabled,
  onAddChild,
  onEdit,
  onToggle,
  onDelete,
}: {
  center: CostCenterRow;
  isAdmin: boolean;
  deleteDisabled: boolean;
  onAddChild: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <aside className="flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="min-w-0">
        <p className="font-mono text-xs font-bold text-primary" dir="ltr">
          {center.code}
        </p>
        <h3 className="mt-1 text-lg font-bold leading-snug text-foreground">
          {center.name}
        </h3>
        {center.description && (
          <p className="mt-1 text-sm text-muted-foreground">
            {center.description}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Badge tone={center.is_group ? "default" : "success"}>
          {center.is_group ? "تجميعي" : "حركة"}
        </Badge>
        <Badge tone={center.is_active ? "success" : "default"}>
          {center.is_active ? "نشط" : "موقوف"}
        </Badge>
      </div>

      {center.is_group && (
        <p className="rounded-md bg-accent/50 px-3 py-2 text-xs text-muted-foreground">
          مركز تجميعي — لا تُرحَّل إليه حركات مباشرة.
        </p>
      )}

      {isAdmin && (
        <div className="mt-auto flex items-center gap-1 border-t border-border pt-3">
          {center.is_group && (
            <button
              type="button"
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              title="إضافة مركز فرعي"
              onClick={onAddChild}
            >
              <Plus className="size-[18px]" />
            </button>
          )}
          <RowActions
            onEdit={onEdit}
            deleteDisabled={center.is_group && deleteDisabled}
            deleteDisabledLabel="احذف مراكز الأبناء أولاً"
            onDelete={onDelete}
          />
          <StatusToggleButton
            active={center.is_active}
            activateLabel="تفعيل"
            deactivateLabel="إيقاف"
            onClick={onToggle}
          />
        </div>
      )}
    </aside>
  );
}
