import { useEffect, useState } from 'react';
import { Button, Modal } from '@/components/ui/ui';

interface PosWarehouseModalProps {
  open: boolean;
  warehouses: Array<{ id: string; name: string }>;
  selectedId: string;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export function PosWarehouseModal({ open, warehouses, selectedId, onClose, onSelect }: PosWarehouseModalProps) {
  const [value, setValue] = useState(selectedId);

  useEffect(() => {
    if (open) setValue(selectedId);
  }, [open, selectedId]);

  return (
    <Modal open={open} onClose={onClose} title="اختيار المستودع">
      <div className="max-h-[55vh] space-y-2 overflow-y-auto py-1">
        {(warehouses ?? []).map((w) => (
          <label
            key={w.id}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition-colors ${
              value === w.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent/50'
            }`}
          >
            <input
              type="radio"
              name="pos-warehouse"
              checked={value === w.id}
              onChange={() => setValue(w.id)}
              className="h-4 w-4 shrink-0"
              style={{ accentColor: 'var(--primary)' }}
            />
            <span className={`text-sm ${value === w.id ? 'font-medium text-primary' : 'text-foreground'}`}>
              {w.name}
            </span>
          </label>
        ))}
        {(warehouses ?? []).length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">لا توجد مستودعات متاحة.</p>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onClose}>
          إلغاء
        </Button>
        <Button
          className="flex-1"
          disabled={value === ''}
          onClick={() => {
            onSelect(value);
            onClose();
          }}
        >
          تحديد
        </Button>
      </div>
    </Modal>
  );
}