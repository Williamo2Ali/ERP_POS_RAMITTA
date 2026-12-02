import { Fragment, useMemo, useState } from "react";
import { ChevronDown, Eye, FileText } from "lucide-react";

import ModalTextEditor from "@/components/modals/ModalTextEditor";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatEntryNumber } from "@/lib/formatters";
import {
  JOURNAL_SOURCE_LABELS,
  type JournalEntryPage,
} from "@/services/accountingService";
import { resolveVoucherKind } from "@/pages/vouchers/components/voucherKinds";

// أصناف الجدول الأساسية — مستنسخة من المكوّن السابق `ui/table.tsx` لضمان نفس
// الشكل تماماً مع إزالة الاعتماد عليه (نفس مبدأ جعل ColorPicker مكتفياً بذاته).
const TABLE_BASE = "w-full caption-bottom text-sm";
const THEAD_BASE = "[&_tr]:border-b";
const TBODY_BASE = "[&_tr:last-child]:border-0";
const TR_BASE =
  "border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted";
const TH_BASE =
  "h-10 px-2 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]";
const TD_BASE =
  "p-2 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]";

export type RowContent = {
  id: string;
  type: "rowcontent";
  groupId: string;
  voucherNumber: string;
  date: string;
  description: string;
  account: string;
  debit?: number;
  credit?: number;
};

export type RowFinal = {
  id: string;
  type: "rowfinal";
  groupId: string;
  voucherNumber: string;
  label: string;
  debit: number;
  credit: number;
};

export type RowSeparator = {
  id: string;
  type: "rowseparator";
  groupId: string;
  voucherNumber: string;
  label: string;
  /** البيان العام للسند (نص كامل — يُقصّ عند العرض على 50 محرف مع زر معاينة) */
  description?: string;
  meta?: string;
};

export type LedgerRow = RowContent | RowFinal | RowSeparator;

type GroupedLedgerTableProps = {
  rows: LedgerRow[];
  currency?: string;
  onVoucherClick?: (voucherNumber: string, row: LedgerRow) => void;
  initiallyCollapsed?: string[];
};

const formatAmount = (value: number | undefined, currency: string) =>
  value == null
    ? "—"
    : formatCurrency(Math.abs(value), currency);

/** حدّ عرض البيان في صف الفاصل قبل القصّ */
const DESCRIPTION_PREVIEW_LIMIT = 50;

/** يقصّ البيان الطويل إلى 50 محرف متبوعة بـ "..."، ويُبلّغ إن جرى القصّ (لإظهار زر المعاينة) */
function truncateDescription(text: string): { text: string; truncated: boolean } {
  if (text.length <= DESCRIPTION_PREVIEW_LIMIT) return { text, truncated: false };
  return { text: `${text.slice(0, DESCRIPTION_PREVIEW_LIMIT)}...`, truncated: true };
}

export function GroupedLedgerTable({
  rows,
  currency = "SAR",
  onVoucherClick,
  initiallyCollapsed = [],
}: GroupedLedgerTableProps) {
  const [collapsedGroups, setCollapsedGroups] = useState(
    () => new Set(initiallyCollapsed),
  );
  // نص البيان المعروض في مودال المعاينة (null = المودال مغلق)
  const [previewText, setPreviewText] = useState<string | null>(null);

  const rowCounts = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((row) => {
      if (row.type === "rowcontent") {
        counts.set(row.groupId, (counts.get(row.groupId) ?? 0) + 1);
      }
    });
    return counts;
  }, [rows]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="relative w-full overflow-auto">
        <table className={cn(TABLE_BASE, "min-w-[900px] text-right")}>
          <thead className={cn(THEAD_BASE, "bg-secondary [&_tr]:border-b [&_tr]:border-border")}>
            <tr className={cn(TR_BASE, "hover:bg-secondary")}>
              <th className={cn(TH_BASE, "h-12 w-[11%] border-l border-border px-4 text-center font-bold text-muted-foreground")}>التاريخ</th>
              <th className={cn(TH_BASE, "w-[34%] border-l border-border text-center font-bold text-muted-foreground")}>البيان</th>
              <th className={cn(TH_BASE, "w-[28%] border-l border-border text-center font-bold text-muted-foreground")}>الحساب</th>
              <th className={cn(TH_BASE, "w-[14%] border-l border-border text-center font-bold text-muted-foreground")}>مدين</th>
              <th className={cn(TH_BASE, "w-[14%] pl-4 text-center font-bold text-muted-foreground")}>دائن</th>
            </tr>
          </thead>
          <tbody className={cn(TBODY_BASE)}>
          {rows.map((row) => {
            const collapsed = collapsedGroups.has(row.groupId);

            if (row.type === "rowseparator") {
              const count = rowCounts.get(row.groupId) ?? 0;
              const countLabel =
                count === 0
                  ? "لا أسطر"
                  : count === 1
                    ? "سطر واحد"
                    : count === 2
                      ? "سطران"
                      : count <= 10
                        ? `${count} أسطر`
                        : `${count} سطر`;
              const description = row.description ?? "";
              const { text: descriptionText, truncated } = truncateDescription(description);
              return (
                <tr key={row.id} className={cn(TR_BASE, "border-y border-border/50 bg-secondary/70 hover:bg-slate-300/50")}>
                  <td colSpan={5} className={cn(TD_BASE, "p-0")}>
                    <div className="flex items-stretch">
                      <div
                        role="button"
                        tabIndex={0}
                        className="flex h-11 flex-1 cursor-pointer items-center justify-start gap-2 rounded-none bg-transparent px-4 text-sm font-medium text-foreground transition-colors hover:bg-transparent"
                        onClick={() => toggleGroup(row.groupId)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            toggleGroup(row.groupId);
                          }
                        }}
                        aria-expanded={!collapsed}
                        aria-controls={`ledger-group-${row.groupId}`}
                      >
                        <ChevronDown
                          aria-hidden="true"
                          className={cn("shrink-0 transition-transform duration-200", !collapsed && "rotate-180")}
                        />
                        <span className="shrink-0 font-bold">{row.label}</span>
                        {description && (
                          <span className="min-w-0 truncate font-bold">{` — ${descriptionText}`}</span>
                        )}
                        {truncated && (
                          <button
                            type="button"
                            className="inline-flex shrink-0 items-center justify-center rounded-md p-1 text-muted-foreground transition-colors hover:bg-transparent hover:text-primary"
                            onClick={(event) => {
                              event.stopPropagation();
                              setPreviewText(description);
                            }}
                            aria-label="معاينة البيان الكامل"
                            title="معاينة البيان"
                          >
                            <Eye className="size-4" aria-hidden="true" />
                          </button>
                        )}
                        {row.meta && <span className="shrink-0 text-xs text-muted-foreground">{row.meta}</span>}
                        <span className="mr-auto rounded-md border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">
                          {countLabel}
                        </span>
                      </div>
                      {/* زر رقم السند: عنصر مباشر بلا variants المشتركة — بنفس شكل variant="link" السابق */}
                      {onVoucherClick && (
                        <button
                          id="ButtonQed"
                          type="button"
                          className="inline-flex h-11 items-center justify-center gap-2 rounded-none bg-transparent px-4 py-2 text-sm font-medium tabular-nums text-primary underline-offset-4 transition-colors hover:bg-transparent hover:underline"
                          onClick={() => onVoucherClick(row.voucherNumber, row)}
                          aria-label={`فتح السند رقم ${row.voucherNumber}`}
                        >
                          <FileText aria-hidden="true" />
                          <span dir="ltr">{row.voucherNumber}</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            }

            if (row.type === "rowcontent") {
              if (collapsed) return null;
              return (
                <tr key={row.id} id={`ledger-group-${row.groupId}`} className={cn(TR_BASE, "border-b border-border/80 bg-card hover:bg-card")}>
                  <td className={cn(TD_BASE, "whitespace-nowrap border-l border-border px-4 text-center tabular-nums text-muted-foreground")}>{row.date}</td>
                  <td className={cn(TD_BASE, "border-l border-border text-center font-medium text-foreground")}>{row.description}</td>
                  <td className={cn(TD_BASE, "border-l border-border text-center text-muted-foreground")}>{row.account}</td>
                  <td className={cn(TD_BASE, "border-l border-border text-center font-medium tabular-nums")}>{formatAmount(row.debit, currency)}</td>
                  <td className={cn(TD_BASE, "pl-4 text-center font-medium tabular-nums")}>{formatAmount(row.credit, currency)}</td>
                </tr>
              );
            }

            if (collapsed) return null;

            return (
              <Fragment key={row.id}>
                <tr className={cn(TR_BASE, "border-y border-border/50 bg-secondary hover:bg-secondary")}>
                  <td className={cn(TD_BASE, "px-4")} />
                  <td colSpan={2} className={cn(TD_BASE, "font-extrabold text-foreground")}>
                    {row.label}
                  </td>
                  <td className={cn(TD_BASE, "text-left font-extrabold tabular-nums text-foreground")}>
                    {formatAmount(row.debit, currency)}
                  </td>
                  <td className={cn(TD_BASE, "pl-4 text-left font-extrabold tabular-nums text-foreground")}>
                    {formatAmount(row.credit, currency)}
                  </td>
                </tr>
              </Fragment>
            );
          })}
          </tbody>
        </table>
      </div>

      {/* معاينة البيان الكامل — للقراءة فقط، تُفتح من أيقونة العين في صف الفاصل */}
      <ModalTextEditor
        open={previewText !== null}
        title="معاينة البيان"
        initialValue={previewText ?? ""}
        readOnly
        onClose={() => setPreviewText(null)}
        onSave={() => setPreviewText(null)}
      />
    </div>
  );
}

// ------------------------------------------------------------
// محول: صفحات دفتر اليومية (JournalEntryPage[]) ← صفوف الجدول المجمّع
// كل قيد = مجموعة واحدة (فاصل + سطر لكل سطر قيد + صف مجاميع).
// ------------------------------------------------------------
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** تاريخ بصيغة YYYY-M-D بلا أصفار بادئة (مثال: 2026-9-21) — لعمود التاريخ في صفوف المحتوى فقط */
const formatDateOnly = (value: string): string => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export function buildGroupedLedgerRows(pages: JournalEntryPage[]): LedgerRow[] {
  const rows: LedgerRow[] = [];

  for (const page of pages) {
    const { entry, lines, source_ref } = page;
    const kind = resolveVoucherKind(entry.voucher_type);
    const number = formatEntryNumber(entry.entry_number);
    const date = formatDate(entry.date);
    const dateOnly = formatDateOnly(entry.date);
    const source =
      source_ref ??
      (entry.source_type === "manual"
        ? "قيد يدوي"
        : (JOURNAL_SOURCE_LABELS[entry.source_type] ?? ""));

    rows.push({
      id: `sep-${entry.id}`,
      type: "rowseparator",
      groupId: entry.id,
      voucherNumber: number,
      label: kind.title,
      description: entry.description ?? "",
      meta: `${date} • ${source}`,
    });

    for (const line of lines) {
      rows.push({
        id: line.id,
        type: "rowcontent",
        groupId: entry.id,
        voucherNumber: number,
        date: dateOnly,
        description: line.description ?? "",
        account: line.account ? `${line.account.code} — ${line.account.name}` : "",
        debit: Math.abs(Number(line.debit) || 0),
        credit: Math.abs(Number(line.credit) || 0),
      });
    }

    const totals = lines.reduce(
      (acc, l) => ({
        debit: acc.debit + Math.abs(Number(l.debit) || 0),
        credit: acc.credit + Math.abs(Number(l.credit) || 0),
      }),
      { debit: 0, credit: 0 },
    );

    rows.push({
      id: `fin-${entry.id}`,
      type: "rowfinal",
      groupId: entry.id,
      voucherNumber: number,
      label: "المجاميع",
      debit: round2(totals.debit),
      credit: round2(totals.credit),
    });
  }

  return rows;
}