import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Modal, Badge } from '@/components/ui/ui';
import { listAvailableSerials } from '@/services/serialNumbersService';
import type { CartLine } from '@/stores/cartStore';

interface PosSerialModalProps {
  open: boolean;
  onClose: () => void;
  line: CartLine | null;
  offlineMode: boolean;
  onSave: (serials: string[]) => void;
}

export function PosSerialModal({ open, onClose, line, offlineMode, onSave }: PosSerialModalProps) {
  const required = line ? Math.max(1, Math.round(line.quantity * (line.factor || 1))) : 1;
  const [selected, setSelected] = useState<string[]>([]);
  const [term, setTerm] = useState('');
  const [input, setInput] = useState('');

  useEffect(() => {
    if (open && line) {
      setSelected(line.serials ?? []);
      setTerm('');
      setInput('');
    }
  }, [open, line]);

  const { data: available, isLoading } = useQuery({
    queryKey: ['pos-serials', line?.product_id],
    queryFn: () => listAvailableSerials(line!.product_id),
    enabled: open && !!line && !offlineMode,
  });

  const remaining = required - selected.length;

  const list = useMemo(() => {
    const rows = (available ?? []).map((r) => r.serial_no);
    const t = term.trim().toLowerCase();
    return t ? rows.filter((s) => s.toLowerCase().includes(t)) : rows;
  }, [available, term]);

  const toggle = (serial: string) => {
    setSelected((prev) =>
      prev.includes(serial) ? prev.filter((s) => s !== serial) : prev.length < required ? [...prev, serial] : prev
    );
  };

  const addFromInput = () => {
    const parts = input
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setSelected((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (next.length >= required) break;
        if (!next.includes(p)) next.push(p);
      }
      return next;
    });
    setInput('');
  };

  const handleSave = () => {
    onSave(selected);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="الأرقام التسلسلية">
      {!line ? null : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-foreground">{line.name}</p>
              <p className="text-xs text-muted-foreground">
                المطلوب {required} · المُدخل {selected.length}
              </p>
            </div>
            <Badge tone={remaining === 0 ? 'success' : 'warning'}>
              {remaining === 0 ? 'مكتمل' : `ناقص ${remaining}`}
            </Badge>
          </div>

          {offlineMode ? (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              وضع عدم الاتصال: لا يتم التحقق من الأرقام التسلسلية أو ربطها محلياً، وستُرفَع الفاتورة بدونها.
            </p>
          ) : null}

          <div className="flex gap-2">
            <Input
              value={input}
              placeholder="أدخل/الصق الأرقام ثم Enter"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addFromInput();
                }
              }}
            />
            <Button variant="outline" onClick={addFromInput} disabled={selected.length >= required}>
              إضافة
            </Button>
          </div>

          {!offlineMode ? (
            <div className="space-y-2">
              <Input
                value={term}
                placeholder="بحث في الأرقام المتوفرة..."
                onChange={(e) => setTerm(e.target.value)}
              />
              <div className="max-h-56 overflow-y-auto rounded-md border border-border">
                {isLoading ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">جارِ التحميل...</p>
                ) : list.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">لا توجد أرقام متوفرة.</p>
                ) : (
                  list.map((serial) => {
                    const isSelected = selected.includes(serial);
                    const full = !isSelected && selected.length >= required;
                    return (
                      <button
                        key={serial}
                        type="button"
                        disabled={full}
                        onClick={() => toggle(serial)}
                        className={`flex w-full items-center justify-between border-b border-border/50 px-3 py-2 text-right text-sm transition-colors last:border-0 ${
                          isSelected ? 'bg-primary/10 text-primary' : 'hover:bg-muted'
                        } ${full ? 'opacity-40' : ''}`}
                      >
                        <span className="tabular-nums">{serial}</span>
                        {isSelected ? <span className="text-xs">محدد</span> : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}

          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              إلغاء
            </Button>
            <Button className="flex-1" onClick={handleSave}>
              حفظ ({selected.length}/{required})
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
