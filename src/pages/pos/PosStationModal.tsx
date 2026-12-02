import { useEffect, useState } from 'react';
import { Button, Modal } from '@/components/ui/ui';

interface PosStationModalProps {
  open: boolean;
  stations: Array<{ id: string; name: string }>;
  selectedId: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export function PosStationModal({ open, stations, selectedId, onClose, onSelect }: PosStationModalProps) {
  const [value, setValue] = useState(selectedId ?? '');

  useEffect(() => {
    if (open) setValue(selectedId ?? '');
  }, [open, selectedId]);

  return (
    <Modal open={open} onClose={onClose} title="اختيار نقطة الدفع">
      <p className="pb-3 text-sm text-muted-foreground">
        اختر نقطة الدفع التي يعمل بها هذا الجهاز — تظهر طرق دفعها وإعداداتها فقط.
      </p>
      <div className="max-h-[55vh] space-y-2 overflow-y-auto py-1">
        {(stations ?? []).map((s) => (
          <label
            key={s.id}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition-colors ${
              value === s.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent/50'
            }`}
          >
            <input
              type="radio"
              name="pos-station"
              checked={value === s.id}
              onChange={() => setValue(s.id)}
              className="h-4 w-4 shrink-0"
              style={{ accentColor: 'var(--primary)' }}
            />
            <span className={`text-sm ${value === s.id ? 'font-medium text-primary' : 'text-foreground'}`}>
              {s.name}
            </span>
          </label>
        ))}
        {(stations ?? []).length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">لا توجد نقاط دفع — أنشئها من الإعدادات.</p>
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