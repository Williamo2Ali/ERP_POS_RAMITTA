import { useState } from 'react';
import { Calendar, X } from 'lucide-react';
import ModalPeriod from '@/components/modals/ModalPeriod';

interface DatePeriodProps {
  label?: string;
  /** تاريخ البداية (ISO yyyy-mm-dd) — يقرأه الأب ويتحكم به */
  startValue: string;
  /** تاريخ النهاية (ISO yyyy-mm-dd) — يقرأه الأب ويتحكم به */
  endValue: string;
  /** يُستدعى عند تأكيد الفترة من المودال أو مسحها — يعيد القيمتين معاً */
  onChange: (start: string, end: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  disabled?: boolean;
}

/**
 * حقل فترة موحّد شبيه بـ DateSelect: يعرض تاريخي البداية والنهاية في حقل
 * واحد للقراءة فقط، وزر (تاريخ) داخلي يفتح مودال ModalPeriod لتحديد الفترة.
 * القيمة مُتحكَّم بها من الأب عبر startValue/endValue وonChange.
 */
export default function DatePeriod({
  label,
  startValue,
  endValue,
  onChange,
  placeholder = 'الفترة...',
  minDate,
  maxDate,
  disabled = false,
}: DatePeriodProps) {
  const [open, setOpen] = useState(false);

  const formatNumeric = (dateStr: string) => {
    if (!dateStr) return '';
    return dateStr.replace(/-/g, '/');
  };

  let display = '';
  if (startValue && endValue) display = `${formatNumeric(startValue)} — ${formatNumeric(endValue)}`;
  else if (startValue) display = `${formatNumeric(startValue)} — ...`;
  else if (endValue) display = `... — ${formatNumeric(endValue)}`;

  const hasValue = Boolean(startValue || endValue);

  return (
    <div className="flex w-full flex-col gap-2">
      {label && <label className="text-xs font-bold text-foreground">{label}</label>}
      <div className="relative">
        <input
          type="text"
          readOnly
          value={display}
          placeholder={placeholder}
          className="w-full rounded-md border border-input bg-card px-3 py-2 pl-10 pr-8 text-foreground outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        />
        <button
          type="button"
          onClick={() => !disabled && setOpen(true)}
          disabled={disabled}
          aria-label="اختيار الفترة"
          title="اختيار الفترة"
          className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Calendar className="size-4" />
        </button>
        {hasValue && !disabled && (
          <button
            type="button"
            onClick={() => onChange('', '')}
            aria-label="مسح الفترة"
            title="مسح الفترة"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <ModalPeriod
        open={open}
        onClose={() => setOpen(false)}
        initialStart={startValue}
        initialEnd={endValue}
        minDate={minDate}
        maxDate={maxDate}
        onConfirm={(start, end) => onChange(start, end)}
      />
    </div>
  );
}