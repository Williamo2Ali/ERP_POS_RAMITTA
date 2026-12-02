import { Badge } from "@/components/ui/ui";
import {
  formatCurrency,
  formatDate,
  formatEntryNumber,
} from "@/lib/formatters";
import {
  JOURNAL_SOURCE_LABELS,
  VOUCHER_TYPE_LABELS,
  type JournalEntryPage,
  type VoucherType,
} from "@/services/accountingService";
import { resolveVoucherKind } from "@/pages/vouchers/components/voucherKinds";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const VOUCHER_TONE: Record<
  VoucherType,
  "default" | "success" | "danger" | "warning"
> = {
  manual: "default",
  receipt: "success",
  multi_receipt: "success",
  payment: "danger",
  multi_payment: "danger",
  transfer: "warning",
  adjustment: "warning",
};

const COL_COUNT = 9;

interface JournalTableProps {
  pages: JournalEntryPage[];
  onView: (page: JournalEntryPage) => void;
}

// جدول يومية — كل قيد كتلة من ثلاثة أنواع صفوف مميزة:
// 1) صفوف المحتوى (أسطر القيد: الحساب/البيان/مركز الكلفة/مدين/دائن)
// 2) صف المعلومات («نوع/مصدر/تاريخ/مجاميع») بلون باهت في أسفل الكتلة
// 3) صف الفاصل: بعرض كامل بلا حدود أعمدة، بلون واضح وارتفاع 5px يفصل بين القيود.
// عمود «رقم القيد» خلية واحدة مستمرة (rowSpan) تمتد على صفوف المحتوى والمعلومات.
// القيم المالية تُعرض بقيمتها المطلقة فقط (لا سالب أبداً).
export function JournalTable({ pages, onView }: JournalTableProps) {
  return (
    <div className="overflow-x-auto border border-border bg-card">
      <table className="w-full min-w-[46rem] border-collapse text-sm [&_td]:border-x [&_td]:border-border/70 [&_th]:border-x [&_th]:border-border/70">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th
              className="w-8 px-0 py-2.5"
              title="رقم القيد"
              aria-label="رقم القيد"
            />
            <th className="px-2 py-2.5 text-center font-semibold">التاريخ</th>
            <th className="w-32 px-2 py-2.5 font-semibold">المصدر</th>
            <th className="w-32 px-2 py-2.5 font-semibold">النوع</th>
            <th className="px-2 py-2.5 font-semibold">الحساب</th>
            <th className="min-w-[12rem] px-2 py-2.5 font-semibold">البيان</th>
            <th className="px-2 py-2.5 font-semibold">مركز الكلفة</th>
            <th className="px-2 py-2.5 text-right font-semibold">مدين</th>
            <th className="px-2 py-2.5 text-right font-semibold">دائن</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((page) => (
            <EntryBlock key={page.entryId} page={page} onView={onView} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EntryBlock({
  page,
  onView,
}: {
  page: JournalEntryPage;
  onView: (p: JournalEntryPage) => void;
}) {
  const { entry, lines, source_ref } = page;
  const kind = resolveVoucherKind(entry.voucher_type);
  const vtype = (
    entry.voucher_type in VOUCHER_TYPE_LABELS ? entry.voucher_type : "manual"
  ) as VoucherType;
  const totals = lines.reduce(
    (acc, l) => ({
      debit: acc.debit + Math.abs(Number(l.debit) || 0),
      credit: acc.credit + Math.abs(Number(l.credit) || 0),
    }),
    { debit: 0, credit: 0 },
  );
  const entryCc = entry.cost_center;
  const rowSpan = lines.length + 1;

  return (
    <>
      {/* 1) صفوف المحتوى — العمود الأول (رقم القيد) يمتد على المحتوى+المعلومات */}
      {lines.map((line, i) => {
        const cc = line.cost_center ?? entryCc;
        const debit = Math.abs(Number(line.debit) || 0);
        const credit = Math.abs(Number(line.credit) || 0);
        return (
          <tr
            key={line.id}
            className={`transition-colors hover:bg-accent/30 ${i < lines.length - 1 ? "border-b border-border/80" : ""}`}
          >
            {i === 0 && (
              <td
                rowSpan={rowSpan}
                className="relative w-8 px-0 py-1 align-middle"
              >
                <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onView(page)}
                    title="عرض السند (قراءة فقط)"
                    dir="ltr"
                    style={{
                      writingMode: "vertical-rl",
                      transform: "rotate(180deg)",
                    }}
                    className="block whitespace-nowrap font-mono text-xs font-semibold leading-[1.05] text-primary transition-colors hover:opacity-70"
                  >
                    {formatEntryNumber(entry.entry_number)}
                  </button>
                </div>
              </td>
            )}
            <td className="px-2 py-1.5" />
            <td className="px-2 py-1.5" />
            <td className="px-2 py-1.5" />
            <td className="whitespace-nowrap px-2 py-1.5">
              <span className="font-mono text-xs text-muted-foreground">
                {line.account?.code}
              </span>{" "}
              <span className="text-foreground">{line.account?.name}</span>
            </td>
            <td className="min-w-[12rem] px-2 py-1.5 text-muted-foreground">
              {line.description ?? "\u00A0"}
            </td>
            <td className="whitespace-nowrap px-2 py-1.5 text-xs text-muted-foreground">
              {cc ? `${cc.code} — ${cc.name}` : "\u00A0"}
            </td>
            <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-foreground">
              {debit > 0 ? formatCurrency(debit) : "\u00A0"}
            </td>
            <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-foreground">
              {credit > 0 ? formatCurrency(credit) : "\u00A0"}
            </td>
          </tr>
        );
      })}

      {/* 2) صف المعلومات — باهت مع حدود أفقية واضحة من الأعلى والأسفل */}
      <tr className="border-y border-border/50 bg-secondary/70 transition-colors hover:bg-accent/30">
        <td className="whitespace-nowrap px-2 py-1.5 text-center text-xs text-foreground">
          {formatDate(entry.date)}
        </td>
        <td className="px-2 py-1.5 text-xs text-foreground">
          {source_ref ??
            (entry.source_type === "manual"
              ? "قيد يدوي"
              : (JOURNAL_SOURCE_LABELS[entry.source_type] ?? "\u00A0"))}
        </td>
        <td className="px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <Badge tone={VOUCHER_TONE[vtype]}>{kind.title}</Badge>
            {!entry.is_posted && <Badge tone="danger">غير مرحّل</Badge>}
          </div>
        </td>
        <td className="px-2 py-1.5" />
        <td className="px-2 py-1.5 font-medium text-foreground">
          {entry.description}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-xs text-muted-foreground">
          {entryCc ? `${entryCc.code} — ${entryCc.name}` : "\u00A0"}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums text-foreground">
          {formatCurrency(round2(totals.debit))}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums text-foreground">
          {formatCurrency(round2(totals.credit))}
        </td>
      </tr>

      {/* 3) صف الفاصل — ارتفاعه الكلي 10px، اللون يُرسم لـ6px فقط (متوسط) مع 2px هامش أفقي */}
      <tr>
        <td colSpan={COL_COUNT} className="p-0" style={{ height: 10, borderLeft: "none", borderRight: "none" }}>
          <div style={{ height: 6, marginTop: 2, marginLeft: 2, marginRight: 2, background: "var(--secondary)" }} />
        </td>
      </tr>
    </>
  );
}
