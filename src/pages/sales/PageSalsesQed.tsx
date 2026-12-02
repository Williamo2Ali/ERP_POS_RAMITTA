import { Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";

type QedLine = {
  id: string;
  account: string;
  debit: number;
  credit: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  invoiceNumber: string;
  customer: string;
  paymentTerms: "cash" | "credit" | "partial";
  paidAmount: number;
  remaining: number;
  total: number;
  taxTotal: number;
  grandTotal: number;
  hasItems: boolean;
  currency: string;
};

const fmt = (value: number) => value.toFixed(2);

export default function PageSalsesQed({
  open,
  onClose,
  invoiceNumber,
  customer,
  paymentTerms,
  paidAmount,
  remaining,
  total,
  taxTotal,
  grandTotal,
  hasItems,
  currency,
}: Props) {
  if (!open) return null;

  const hasCustomer = customer.trim().length > 0;
  const needsCustomer = paymentTerms !== "cash";

  const issues: string[] = [];
  if (!hasItems) issues.push("الفاتورة فارغة — لا توجد أصناف بعد.");
  if (needsCustomer && !hasCustomer) issues.push("لم يتم تحديد العميل (مطلوب لشروط الدفع غير النقدي).");
  if (!needsCustomer && !hasCustomer) issues.push("لم يتم تحديد العميل (توصية — القيد سيُقيَّد على عميل نقدي عند الترحيل).");
  if (remaining > 0.004 && !hasCustomer) issues.push("يوجد رصيد متبقٍ دون تحديد العميل.");

  const incomplete = issues.length > 0;

  const lines: QedLine[] = [];
  if (hasItems) {
    if (paidAmount > 0.004) lines.push({ id: "cash", account: "صندوق/الخزينة (122)", debit: paidAmount, credit: 0 });
    if (remaining > 0.004) lines.push({ id: "ar", account: "ذمم الزبائن (128)", debit: remaining, credit: 0 });
    if (taxTotal > 0.004) lines.push({ id: "tax", account: "ضريبة المبيعات المستحقة", debit: 0, credit: taxTotal });
    lines.push({ id: "income", account: "إيراد المبيعات (411)", debit: 0, credit: grandTotal });
    lines.push({ id: "cogs", account: "تكلفة البضاعة المباعة (511) — لم تُحسب بعد", debit: 0, credit: 0 });
    lines.push({ id: "inventory", account: "المخزون (124) — لم يُحسب الخروج بعد", debit: 0, credit: 0 });
  }

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return (
    <Modal open onClose={onClose} title="معاينة القيد المحاسبي" wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">الفاتورة: </span>
            <b>{invoiceNumber || "—"}</b>
            {hasCustomer && (
              <>
                <span className="text-muted-foreground"> — العميل: </span>
                <b>{customer}</b>
              </>
            )}
          </div>
          <div className="text-muted-foreground">
            شروط الدفع: <b className="text-foreground">{paymentTerms === "cash" ? "نقدي" : paymentTerms === "credit" ? "آجل" : "جزئي"}</b>
          </div>
        </div>

        {incomplete && (
          <div className="rounded-md border border-danger bg-danger/10 p-3 text-sm text-danger">
            <p className="font-bold">الفاتورة غير مكتملة — القيد المعروض مؤقت.</p>
            <ul className="mt-1 list-inside list-disc">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-primary-50 text-primary-800">
              <tr>
                <th className="p-2 text-right">الحساب</th>
                <th className="w-32 p-2 text-center">مدين</th>
                <th className="w-32 p-2 text-center">دائن</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-4 text-center text-muted-foreground">
                    القيد فارغ — لا توجد بيانات لإنشاء قيد بعد.
                  </td>
                </tr>
              ) : (
                lines.map((line) => (
                  <tr key={line.id} className="border-t border-border">
                    <td className="p-2">{line.account}</td>
                    <td className="p-2 text-center tabular-nums" dir="ltr">
                      {line.debit > 0.004 ? fmt(line.debit) : "—"}
                    </td>
                    <td className="p-2 text-center tabular-nums" dir="ltr">
                      {line.credit > 0.004 ? fmt(line.credit) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-primary-50 text-primary-800 border-b border-x border-border">
              <tr>
                <td className="border-t border-r border-border p-2">
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-primary-700 font-medium">المجموع</span>
                  </div>
                </td>
                <td className="border-t border-border p-2 text-center font-semibold tabular-nums" dir="ltr">
                  {fmt(totalDebit)}
                </td>
                <td className="border-t border-l border-border p-2 text-center font-semibold tabular-nums" dir="ltr">
                  {fmt(totalCredit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="text-xs text-muted-foreground">
          إجمالي الفاتورة: <b dir="ltr">{fmt(total)}</b> {currency} — الضريبة: <b dir="ltr">{fmt(taxTotal)}</b> — الإجمالي بعد الضريبة:{" "}
          <b dir="ltr">{fmt(grandTotal)}</b> {currency}. القيد النهائي يُنشأ فعليًا عند حفظ/ترحيل الفاتورة على الخادم.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
        <ButtonGray variant="normal" onClick={onClose}>
          إغلاق
        </ButtonGray>
      </div>
    </Modal>
  );
}
