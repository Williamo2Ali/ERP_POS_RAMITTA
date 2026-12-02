import { useCallback, useMemo, useState, type ReactNode } from "react";

/** عقدة الشجرة */
export type TreeNode = {
  id: string | number;
  label: string;
  icon?: React.ReactNode;
  /** إجبار أيقونة المجلد (حتى بلا أبناء) للحسابات التجميعية/الأب */
  folder?: boolean;
  /** مستوى الهرمية: 0 للجذر، 1 للمستوى الأول ... */
  level: number;
  isRoot?: boolean;
  children?: TreeNode[];
  expanded?: boolean;
  disabled?: boolean;
};

export type TreeActionVariant = "secondary" | "outline" | "ghost" | "destructive" | "primary" | "danger";

/** زر إجراء يظهر في اللوحة الجانبية للعقدة المحددة */
export type TreeNodeAction = {
  id: string;
  label: string;
  icon?: ReactNode;
  content?: ReactNode;
  variant?: TreeActionVariant;
  hidden?: boolean | ((node: TreeNode) => boolean);
  disabled?: boolean | ((node: TreeNode) => boolean);
  onClick?: (node: TreeNode, action: TreeNodeAction) => void;
  className?: string;
};

export type TreeViewProps = {
  data: TreeNode[];
  /** عرض خطوط الربط المنقّطة بأسلوب Windows Forms */
  showLines?: boolean;
  /** مقدار الإزاحة لكل مستوى بالبكسل */
  indent?: number;
  defaultSelectedId?: string | number;
  onClick?: (node: TreeNode) => void;
  onDoubleClick?: (node: TreeNode) => void;
  onHover?: (node: TreeNode, type: "enter" | "leave") => void;
  onToggle?: (node: TreeNode, expanded: boolean) => void;
  /** قائمة ثابتة أو دالة تعيد أزراراً مختلفة لكل عقدة */
  actions?: TreeNodeAction[] | ((node: TreeNode) => TreeNodeAction[]);
  /** إظهار أو إخفاء جميع الأزرار */
  showActions?: boolean | ((node: TreeNode) => boolean);
  onActionClick?: (node: TreeNode, action: TreeNodeAction) => void;
  className?: string;
};

/** يجمع المعرّفات المفتوحة ابتداءً من الحقل expanded */
function collectExpanded(nodes: TreeNode[], acc: Set<string | number>) {
  for (const n of nodes) {
    if (n.expanded) acc.add(n.id);
    if (n.children?.length) collectExpanded(n.children, acc);
  }
  return acc;
}

function collectAllIds(nodes: TreeNode[], acc: Set<string | number>) {
  for (const n of nodes) {
    if (n.children?.length) {
      acc.add(n.id);
      collectAllIds(n.children, acc);
    }
  }
  return acc;
}

const FolderIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 20 20" className="size-4 shrink-0" fill="currentColor" aria-hidden>
    {open ? (
      <path d="M2 5.5A1.5 1.5 0 0 1 3.5 4h3.4l1.5 1.6h6.1A1.5 1.5 0 0 1 16 7.1v.4H6.6a1.5 1.5 0 0 0-1.44 1.08L3.6 14H3.5A1.5 1.5 0 0 1 2 12.5v-7Zm3.1 4.6a.9.9 0 0 1 .86-.6H17a.7.7 0 0 1 .67.9l-1.2 4.1a1.2 1.2 0 0 1-1.15.86H4.4l1.7-5.26Z" />
    ) : (
      <path d="M2 5.5A1.5 1.5 0 0 1 3.5 4h3.4l1.5 1.6h6.1A1.5 1.5 0 0 1 16 7.1v5.4a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 2 12.5v-7Z" />
    )}
  </svg>
);

const LeafIcon = () => (
  <svg viewBox="0 0 20 20" className="size-4 shrink-0" fill="currentColor" aria-hidden>
    <path d="M5 2.5h6l4 4v11a.5.5 0 0 1-.5.5h-9.5A.5.5 0 0 1 4.5 17.5V3a.5.5 0 0 1 .5-.5Zm6 1.2V6.5h2.8L11 3.7Z" />
  </svg>
);

type RowProps = {
  node: TreeNode;
  /** لكل سلف: هل لديه أشقاء لاحقون (نحتاج خطاً عمودياً مستمراً) */
  ancestors: boolean[];
  isLast: boolean;
  showLines: boolean;
  indent: number;
  expandedIds: Set<string | number>;
  selectedId: string | number | null;
  hoveredId: string | number | null;
  toggle: (node: TreeNode) => void;
  select: (node: TreeNode) => void;
  onDoubleClick?: ((node: TreeNode) => void) | undefined;
  onHover?: ((node: TreeNode, type: "enter" | "leave") => void) | undefined;
  actions?: TreeViewProps["actions"];
  showActions: NonNullable<TreeViewProps["showActions"]>;
  onActionClick?: TreeViewProps["onActionClick"];
  setHoveredId: (id: string | number | null) => void;
};

function TreeRow({
  node,
  ancestors,
  isLast,
  showLines,
  indent,
  expandedIds,
  selectedId,
  hoveredId,
  toggle,
  select,
  onDoubleClick,
  onHover,
  actions,
  showActions,
  onActionClick,
  setHoveredId,
}: RowProps) {
  const hasChildren = !!node.children?.length;
  const isOpen = hasChildren && expandedIds.has(node.id);
  const isSelected = selectedId === node.id;
  const isHovered = hoveredId === node.id;
  const disabled = !!node.disabled;
  const isFolder = hasChildren || Boolean(node.folder);

  const style = { width: indent } as const;

  return (
    <li role="none" className="relative">
      <div
        role="treeitem"
        aria-expanded={hasChildren ? isOpen : undefined}
        aria-selected={isSelected}
        aria-disabled={disabled || undefined}
        tabIndex={0}
        onClick={() => select(node)}
        onDoubleClick={() => {
          onDoubleClick?.(node);
          if (hasChildren) toggle(node);
        }}
        onMouseEnter={() => {
          setHoveredId(node.id);
          onHover?.(node, "enter");
        }}
        onMouseLeave={() => {
          setHoveredId(null);
          onHover?.(node, "leave");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            select(node);
          } else if (e.key === "ArrowLeft" && hasChildren && isOpen) toggle(node);
          else if (e.key === "ArrowRight" && hasChildren && !isOpen) toggle(node);
        }}
        className={[
          "flex select-none items-stretch outline-none",
          disabled ? "cursor-pointer opacity-50" : "cursor-pointer",
          "focus-visible:ring-2 focus-visible:ring-ring/60",
        ].join(" ")}
      >
        {/* أعمدة إرشادية للأسلاف */}
        {ancestors.map((hasMore, i) => (
          <span key={i} className="relative shrink-0" style={style}>
            {showLines && hasMore && (
              <span className="absolute inset-y-0 right-1/2 border-r border-dotted border-primary-300" />
            )}
          </span>
        ))}

        {/* عمود الوصلة + زر الطي */}
        <span className="relative shrink-0" style={style}>
          {showLines && (
            <>
              <span
                className={[
                  "absolute right-1/2 border-r border-dotted border-primary-300",
                  isLast ? "top-0 h-1/2" : "inset-y-0",
                ].join(" ")}
              />
              <span className="absolute right-1/2 top-1/2 left-0 border-t border-dotted border-primary-300" />
            </>
          )}

          {hasChildren && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={isOpen ? "طي" : "توسيع"}
              onClick={(e) => {
                e.stopPropagation();
                toggle(node);
              }}
              className="absolute right-1/2 top-1/2 grid size-[13px] -translate-y-1/2 translate-x-1/2 place-items-center rounded-xs border border-primary-400 bg-surface text-primary-700 transition-colors hover:bg-primary-100"
            >
              <span className="relative block size-[7px]">
                <span className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-current" />
                {!isOpen && (
                  <span className="absolute top-0 bottom-0 right-1/2 w-px translate-x-1/2 bg-current" />
                )}
              </span>
            </button>
          )}
        </span>

        {/* التسمية */}
        <span
          className={[
            "my-[1px] flex min-w-0 items-center gap-1.5 rounded-xs px-1.5 py-1 text-sm transition-colors",
            isSelected
              ? "bg-primary-600 text-primary-foreground"
              : isHovered
                ? "bg-primary-50 text-primary-800"
                : node.isRoot || node.level === 0
                  ? "font-semibold text-foreground"
                  : "text-neutral-700",
          ].join(" ")}
        >
          <span className={isSelected ? "text-primary-foreground" : "text-primary-600"}>
            {node.icon ?? (isFolder ? <FolderIcon open={isOpen} /> : <LeafIcon />)}
          </span>
          <span className="truncate">{node.label}</span>
        </span>
      </div>

      {hasChildren && isOpen && (
        <ul role="group" className="m-0 list-none p-0">
          {node.children!.map((child, i) => (
            <TreeRow
              key={child.id}
              node={child}
              ancestors={[...ancestors, !isLast]}
              isLast={i === node.children!.length - 1}
              showLines={showLines}
              indent={indent}
              expandedIds={expandedIds}
              selectedId={selectedId}
              hoveredId={hoveredId}
              toggle={toggle}
              select={select}
              onDoubleClick={onDoubleClick}
              onHover={onHover}
              actions={actions}
              showActions={showActions}
              onActionClick={onActionClick}
              setHoveredId={setHoveredId}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function TreeView({
  data,
  showLines = true,
  indent = 22,
  defaultSelectedId = null as unknown as string | number,
  onClick,
  onDoubleClick,
  onHover,
  onToggle,
  actions,
  showActions = false,
  onActionClick,
  className = "",
}: TreeViewProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string | number>>(() =>
    collectExpanded(data, new Set()),
  );
  const [selectedId, setSelectedId] = useState<string | number | null>(defaultSelectedId ?? null);
  const [hoveredId, setHoveredId] = useState<string | number | null>(null);

  const allParentIds = useMemo(() => collectAllIds(data, new Set()), [data]);

  const toggle = useCallback(
    (node: TreeNode) => {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        const willOpen = !next.has(node.id);
        willOpen ? next.add(node.id) : next.delete(node.id);
        onToggle?.(node, willOpen);
        return next;
      });
    },
    [onToggle],
  );

  const select = useCallback(
    (node: TreeNode) => {
      setSelectedId(node.id);
      onClick?.(node);
    },
    [onClick],
  );

  return (
    <div dir="rtl" className={["w-full text-right", className].join(" ")}>
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setExpandedIds(new Set(allParentIds))}
          className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-surface-foreground transition-colors hover:bg-accent-soft"
        >
          توسيع الكل
        </button>
        <button
          type="button"
          onClick={() => setExpandedIds(new Set())}
          className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-surface-foreground transition-colors hover:bg-accent-soft"
        >
          طي الكل
        </button>
      </div>

      <ul role="tree" className="m-0 list-none p-0">
        {data.map((node, i) => (
          <TreeRow
            key={node.id}
            node={node}
            ancestors={[]}
            isLast={i === data.length - 1}
            showLines={showLines}
            indent={indent}
            expandedIds={expandedIds}
            selectedId={selectedId}
            hoveredId={hoveredId}
            toggle={toggle}
            select={select}
            onDoubleClick={onDoubleClick}
            onHover={onHover}
            actions={actions}
            showActions={showActions}
            onActionClick={onActionClick}
            setHoveredId={setHoveredId}
          />
        ))}
      </ul>
    </div>
  );
}
