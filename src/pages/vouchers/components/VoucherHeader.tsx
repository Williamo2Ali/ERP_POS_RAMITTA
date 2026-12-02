import { Input } from '@/components/ui/ui';
import DateSelect from '@/components/Calendar/DateSelect';

interface VoucherHeaderProps {
  hint?: string;
  date: string;
  onDateChange: (v: string) => void;
  description: string;
  onDescriptionChange: (v: string) => void;
  readOnly?: boolean;
}

export function VoucherHeader({
  hint,
  date,
  onDateChange,
  description,
  onDescriptionChange,
  readOnly = false,
}: VoucherHeaderProps) {
  return (
    <div className="rounded-xl border border-border bg-accent/30 p-4">
      <div className="grid gap-3 sm:grid-cols-[30fr_70fr]">
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">التاريخ *</label>
          <DateSelect value={date} onChange={onDateChange} placeholder="اختر التاريخ..." disabled={readOnly} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">السبب / البيان *</label>
          <Input
            required
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder="اكتب سبب القيد..."
            disabled={readOnly}
          />
        </div>
      </div>

      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}