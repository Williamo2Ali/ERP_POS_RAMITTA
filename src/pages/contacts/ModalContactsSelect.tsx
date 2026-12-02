import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button, Input } from "@/components/ui/ui";
import { useResizableModal } from "@/hooks/useResizableModal";
import { listContacts } from "@/services/contactsService";
import type { Database } from "@/types/database.types";

type ContactRow = Database["public"]["Tables"]["contacts"]["Row"];
type ContactType = Database["public"]["Enums"]["contact_type"];

type Props = {
  open: boolean;
  type: Extract<ContactType, "customer" | "supplier">;
  initialQuery?: string;
  onConfirm: (contact: ContactRow) => void;
  onClose: () => void;
};

export default function ModalContactsSelect({ open, type, initialQuery = "", onConfirm, onClose }: Props) {
  const [term, setTerm] = useState(initialQuery);
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { size, handleProps } = useResizableModal("modal-contacts-size", { width: 540, height: 560 });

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
        const contacts = await listContacts(type === "supplier" ? "supplier" : "customer", term);
        setRows(contacts);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [open, term, type]);

  const select = (contact: ContactRow) => setSelectedId(String(contact.id));

  const confirmRow = (contact: ContactRow) => {
    onConfirm(contact);
    setSelectedId(null);
  };

  const confirm = () => {
    const row = rows.find((c) => String(c.id) === selectedId);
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
          <h2 className="text-sm font-bold text-primary-900">
            {type === "customer" ? "اختيار عميل" : "اختيار مورد"}
          </h2>
        </div>
        <div className="border-b border-border p-3">
          <div className="relative">
            <Input
              autoFocus
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="اسم، هاتف، شركة أو بريد..."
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
                  <th className="border-r border-border p-2 text-right">الاسم</th>
                  <th className="border-r border-border p-2 text-right">الشركة</th>
                  <th className="border-r border-border p-2 text-right">الهاتف</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((contact) => {
                  const id = String(contact.id);
                  const selected = selectedId === id;
                  return (
                    <tr
                      key={id}
                      onClick={() => select(contact)}
                      onDoubleClick={() => confirmRow(contact)}
                      className={`border-b border-border ${selected ? "cursor-pointer bg-primary-100" : "cursor-pointer odd:bg-muted/40"}`}
                    >
                      <td className="border-t border-border p-2 text-center">
                        <input type="radio" readOnly checked={selected} aria-label="تحديد" />
                      </td>
                      <td className="border-t border-r border-border p-2 text-right">
                        {contact.name}
                      </td>
                      <td className="border-t border-r border-border p-2 text-right">
                        {contact.company || "—"}
                      </td>
                      <td className="border-t border-r border-border p-2 text-right" dir="ltr">
                        {contact.phone || "—"}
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