import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency } from '@/lib/formatters';
import type { AccountRow } from '@/services/accountingService';
import type { VoucherLine } from './VoucherTable';

interface VoucherPrintDocProps {
  title: string;
  date: string;
  description: string;
  lines: VoucherLine[];
  accounts: AccountRow[];
  debitTotal: number;
  creditTotal: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function lineBlank(l: VoucherLine): boolean {
  return (
    !l.account_id &&
    (Number(l.debit) || 0) === 0 &&
    (Number(l.credit) || 0) === 0 &&
    !l.cost_center &&
    !l.description.trim()
  );
}

// النسخة المطبوعة من السند — مخفية على الشاشة، تظهر عند الطباعة فقط.
// تُعرض عبر Portal على body مباشرة حتى لا تتقيد بعرض Overlay المودال على الشاشة
// (وإلا امتد الجدول لعرض الشاشة وانقطع عند طباعة صفحة أضيق).
export function VoucherPrintDoc({
  title,
  date,
  description,
  lines,
  accounts,
  debitTotal,
  creditTotal,
}: VoucherPrintDocProps) {
  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const visibleLines = lines.filter((l) => !lineBlank(l));
  const balanced = round2(debitTotal) === round2(creditTotal);

  const doc = (
    <div id="printable-area" dir="rtl" className="hidden print:block">
      <div className="mb-2 flex items-center justify-between border-b-2 border-black pb-2">
        <h1 className="text-lg font-bold">{title}</h1>
        <span className="text-sm">التاريخ: {date || '—'}</span>
      </div>
      <p className="mb-3 text-sm">
        <span className="font-bold">البيان: </span>
        {description.trim() || '—'}
      </p>

      <table className="mb-3 w-full border-collapse text-sm [table-layout:fixed]">
        <thead>
          <tr>
            <th className="w-[8%] border border-black px-2 py-1 text-center">#</th>
            <th className="w-[28%] border border-black px-2 py-1 text-right break-words">الحساب</th>
            <th className="w-[12%] border border-black px-2 py-1 text-left">مدين</th>
            <th className="w-[12%] border border-black px-2 py-1 text-left">دائن</th>
            <th className="w-[16%] border border-black px-2 py-1 text-right break-words">مركز الكلفة</th>
            <th className="w-[24%] border border-black px-2 py-1 text-right break-words">بيان السطر</th>
          </tr>
        </thead>
        <tbody>
          {visibleLines.map((l, i) => {
            const acc = accountsById.get(l.account_id);
            return (
              <tr key={i}>
                <td className="border border-black px-2 py-1 text-center">{i + 1}</td>
                <td className="border border-black px-2 py-1 text-right break-words">
                  {acc ? `${acc.code} — ${acc.name}` : '—'}
                </td>
                <td className="border border-black px-2 py-1 text-left tabular-nums">
                  {round2(Number(l.debit) || 0)}
                </td>
                <td className="border border-black px-2 py-1 text-left tabular-nums">
                  {round2(Number(l.credit) || 0)}
                </td>
                <td className="border border-black px-2 py-1 text-right break-words">
                  {l.cost_center ? `${l.cost_center.code} — ${l.cost_center.name}` : '—'}
                </td>
                <td className="border border-black px-2 py-1 text-right break-words">{l.description || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-black px-3 py-2 text-sm">
        <span>
          مجموع المدين: <strong className="tabular-nums">{formatCurrency(round2(debitTotal))}</strong>
        </span>
        <span>
          مجموع الدائن: <strong className="tabular-nums">{formatCurrency(round2(creditTotal))}</strong>
        </span>
        <span>{balanced ? '✓ متوازن' : 'غير متوازن'}</span>
      </div>
    </div>
  );

  return createPortal(doc, document.body);
}