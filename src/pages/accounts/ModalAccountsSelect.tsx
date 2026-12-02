import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button, Input } from "@/components/ui/ui";
import { useResizableModal } from "@/hooks/useResizableModal";
import { listPostingAccounts, ACCOUNT_TYPE_LABELS } from "@/services/accountingService";
import type { AccountRow } from "@/services/accountingService";

type Props = {
  open: boolean;
  initialQuery?: string;
  onConfirm: (account: AccountRow) => void;
  onClose: () => void;
  restrictToCashBank?: boolean;
};

export default function ModalAccountsSelect({ open, initialQuery = "", onConfirm, onClose, restrictToCashBank = false }: Props) {
  const [term, setTerm] = useState(initialQuery);
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { size, handleProps } = useResizableModal("modal-accounts-size", { width: 540, height: 560 });

  useEffect(() => {
    if (!open) return;
    setTerm(initialQuery);
    setSelectedId(null);
    setRows([]);
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        let accounts = await listPostingAccounts();
        if (restrictToCashBank) accounts = accounts.filter((a) => a.is_cash || a.is_bank);
        const t = term.trim().toLowerCase();
        const filtered = !t
          ? accounts
          : accounts.filter(
              (a) =>
                a.name.toLowerCase().includes(t) ||
                (a.code ?? "").toLowerCase().includes(t),
            );
        setRows(filtered);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [open, term, restrictToCashBank]);

  const select = (account: AccountRow) => setSelectedId(String(account.id));

  const confirmRow = (account: AccountRow) => {
    onConfirm(account);
    setSelectedId(null);
  };

  const confirm = () => {
    const row = rows.find((a) => String(a.id) === selectedId);
    if (row) onConfirm(row);
    setSelectedId(null);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex bg-black/40 p-4">
      <div
        dir="rtl"
        className="relative m-auto flex flex-col overflow-hidden rounded-lg border border-border bg-surface"
        style={{ width: size.width, height: size.height, maxWidth: "96vw", maxHeight: "92vh" }}
      >
        <div {...handleProps} />
        <div className="flex items-center justify-between border-b border-border bg-primary-100 px-4 py-2">
          <h2 className="text-sm font-bold text-primary-900">اختيار حساب</h2>
        </div>
        <div className="border-b border-border p-3">
          <div className="relative">
            <Input
              autoFocus
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="كود الحساب أو اسمه..."
              className="bg-field pl-10"
            />
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <p className="p-6 text-center text-sm text-muted-foreground">جارِ البحث...</p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">لا توجد نتائج مطابقة</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-primary-50 text-primary-800">
                <tr className="text-xs">
                  <th className="w-10 p-2 text-center">تحديد</th>
                  <th className="border-r border-border p-2 text-right">الكود</th>
                  <th className="border-r border-border p-2 text-right">الاسم</th>
                  <th className="border-r border-border p-2 text-right">النوع</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((account) => {
                  const id = String(account.id);
                  const selected = selectedId === id;
                  return (
                    <tr
                      key={id}
                      onClick={() => select(account)}
                      onDoubleClick={() => confirmRow(account)}
                      className={`border-b border-border ${selected ? "cursor-pointer bg-primary-100" : "cursor-pointer odd:bg-muted/40"}`}
                    >
                      <td className="border-t border-border p-2 text-center">
                        <input type="radio" readOnly checked={selected} aria-label="تحديد" />
                      </td>
                      <td className="border-t border-r border-border p-2 text-right ltr" dir="ltr">
                        {account.code}
                      </td>
                      <td className="border-t border-r border-border p-2 text-right">
                        {account.name}
                      </td>
                      <td className="border-t border-r border-border p-2 text-right">
                        {ACCOUNT_TYPE_LABELS[account.type]}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
          <span className="text-xs text-muted-foreground">
            {selectedId ? "تم تحديد سجل واحد" : ""}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              إغلاق
            </Button>
            <Button onClick={confirm} disabled={!selectedId}>
              موافق
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}