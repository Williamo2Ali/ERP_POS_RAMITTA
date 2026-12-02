import { useEffect, useState, useMemo } from 'react';
import { Modal } from '@/components/ui/ui';
import ButtonGray from '@/components/Custom/ButtonGray';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  MONTH_NAMES_LEVANTINE,
  MONTH_NAMES_WESTERN,
} from '@/lib/dates';

interface ModalPeriodProps {
  open: boolean;
  onClose: () => void;
  /** يُستدعى عند التأكيد — يعيد تاريخ البداية والنهاية معاً */
  onConfirm: (start: string, end: string) => void;
  initialStart?: string;
  initialEnd?: string;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  startLabel?: string;
  endLabel?: string;
  minDate?: string;
  maxDate?: string;
  /** يتطلب تحديد التاريخين معاً قبل التأكيد (الافتراضي true) */
  required?: boolean;
}

const WEEK_DAYS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

function isToday(day: number, month: number, year: number): boolean {
  const today = new Date();
  return today.getDate() === day && today.getMonth() === month && today.getFullYear() === year;
}

function isDayDisabled(
  day: number,
  month: number,
  year: number,
  minDate?: string,
  maxDate?: string,
): boolean {
  const date = new Date(year, month, day);
  if (minDate) {
    const min = new Date(minDate + 'T00:00:00');
    if (date < min) return true;
  }
  if (maxDate) {
    const max = new Date(maxDate + 'T23:59:59');
    if (date > max) return true;
  }
  return false;
}

function formatSelected(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const YEARS_PER_PAGE = 24;
const MIN_YEAR = 1950;

type ViewType = 'days' | 'months' | 'years';

/**
 * مكون تقويم شهري صغير يُستخدم داخل ModalPeriod
 */
function MiniMonthCalendar({
  value,
  onChange,
  minDate,
  maxDate,
  monthNames,
}: {
  value: string;
  onChange: (date: string) => void;
  minDate?: string;
  maxDate?: string;
  monthNames: readonly string[];
}) {
  const [view, setView] = useState<ViewType>('days');
  const [currentMonth, setCurrentMonth] = useState(() => {
    const date = value
      ? new Date(value + 'T00:00:00')
      : minDate
        ? new Date(minDate + 'T00:00:00')
        : new Date();
    return date.getMonth();
  });
  const [currentYear, setCurrentYear] = useState(() => {
    const date = value
      ? new Date(value + 'T00:00:00')
      : minDate
        ? new Date(minDate + 'T00:00:00')
        : new Date();
    return date.getFullYear();
  });
  const [yearPageStart, setYearPageStart] = useState(() => {
    const date = value
      ? new Date(value + 'T00:00:00')
      : minDate
        ? new Date(minDate + 'T00:00:00')
        : new Date();
    return date.getFullYear();
  });

  useEffect(() => {
    if (value) {
      const d = new Date(value + 'T00:00:00');
      setCurrentMonth(d.getMonth());
      setCurrentYear(d.getFullYear());
      setYearPageStart(d.getFullYear());
    }
  }, [value]);

  const daysInMonth = useMemo(
    () => new Date(currentYear, currentMonth + 1, 0).getDate(),
    [currentYear, currentMonth],
  );
  const firstDayOfMonth = useMemo(
    () => new Date(currentYear, currentMonth, 1).getDay(),
    [currentYear, currentMonth],
  );

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < YEARS_PER_PAGE; i++) {
      arr.push(yearPageStart + i);
    }
    return arr;
  }, [yearPageStart]);

  const goToPrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((p) => p - 1);
    } else {
      setCurrentMonth((p) => p - 1);
    }
  };

  const goToNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((p) => p + 1);
    } else {
      setCurrentMonth((p) => p + 1);
    }
  };

  const goToPrevYearPage = () => {
    setYearPageStart((p) => Math.max(MIN_YEAR, p - YEARS_PER_PAGE));
  };

  const goToNextYearPage = () => {
    setYearPageStart((p) => p + YEARS_PER_PAGE);
  };

  const handleSelectDay = (day: number) => {
    if (isDayDisabled(day, currentMonth, currentYear, minDate, maxDate)) return;
    onChange(formatSelected(currentYear, currentMonth, day));
  };

  const handleSelectMonth = (month: number) => {
    setCurrentMonth(month);
    setView('days');
  };

  const handleSelectYear = (year: number) => {
    setCurrentYear(year);
    setView('months');
  };

  const handleSelectToday = () => {
    const today = new Date();
    setCurrentMonth(today.getMonth());
    setCurrentYear(today.getFullYear());
    setYearPageStart(today.getFullYear());
    onChange(formatSelected(today.getFullYear(), today.getMonth(), today.getDate()));
    setView('days');
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Header with navigation */}
      <div className="flex items-center justify-between">
        {view === 'days' ? (
          <button
            type="button"
            onClick={goToPrevMonth}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="الشهر السابق"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : view === 'years' ? (
          <button
            type="button"
            onClick={goToPrevYearPage}
            disabled={yearPageStart <= MIN_YEAR}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            title="السنوات السابقة"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setView('days')}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="رجوع للأيام"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}

        <div className="flex items-center gap-2">
          {view === 'days' && (
            <>
              <button
                type="button"
                onClick={handleSelectToday}
                className="text-xs font-bold text-foreground hover:bg-muted transition-colors rounded px-1.5 py-0.5"
                title="تحديد تاريخ اليوم"
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => setView('months')}
                className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1.5 py-0.5"
                title="عرض الأشهر"
              >
                {monthNames[currentMonth]}
              </button>
              <button
                type="button"
                onClick={() => {
                  setYearPageStart(currentYear);
                  setView('years');
                }}
                className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1.5 py-0.5"
                title="عرض السنوات"
              >
                {currentYear}
              </button>
            </>
          )}
          {view === 'months' && (
            <button
              type="button"
              onClick={() => setView('years')}
              className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1.5 py-0.5"
              title="عرض السنوات"
            >
              {currentYear}
            </button>
          )}
          {view === 'years' && (
            <span className="text-sm font-bold text-foreground" dir="ltr">
              {yearPageStart} - {yearPageStart + YEARS_PER_PAGE - 1}
            </span>
          )}
        </div>

        {view === 'days' ? (
          <button
            type="button"
            onClick={goToNextMonth}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="الشهر التالي"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : view === 'years' ? (
          <button
            type="button"
            onClick={goToNextYearPage}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="السنوات التالية"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {/* Days View */}
      {view === 'days' && (
        <>
          <div className="grid grid-cols-7 gap-1">
            {WEEK_DAYS.map((d) => (
              <div
                key={d}
                className="flex h-7 items-center justify-center text-[10px] font-bold text-muted-foreground"
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {[...Array(firstDayOfMonth)].map((_, i) => (
              <div key={`e${i}`} className="h-9" />
            ))}
            {[...Array(daysInMonth)].map((_, i) => {
              const day = i + 1;
              const disabled = isDayDisabled(day, currentMonth, currentYear, minDate, maxDate);
              const today = isDayDisabled(day, currentMonth, currentYear)
                ? false
                : isToday(day, currentMonth, currentYear);
              const selectedFormatted = formatSelected(currentYear, currentMonth, day);
              const selected = value === selectedFormatted;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  disabled={disabled}
                  className={`flex h-9 w-full items-center justify-center rounded-lg text-xs transition-colors ${
                    selected
                      ? 'bg-accent text-accent-foreground font-bold'
                      : today
                        ? 'bg-accent/10 text-accent font-semibold'
                        : disabled
                          ? 'text-muted/50 cursor-not-allowed'
                          : 'text-foreground hover:bg-muted'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Months View */}
      {view === 'months' && (
        <div className="grid grid-cols-3 gap-2">
          {monthNames.map((monthName, index) => (
            <button
              key={index}
              type="button"
              onClick={() => handleSelectMonth(index)}
              className={`rounded-lg py-3 text-xs font-semibold transition-colors ${
                currentMonth === index
                  ? 'bg-accent text-accent-foreground'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              {monthName}
            </button>
          ))}
        </div>
      )}

      {/* Years View */}
      {view === 'years' && (
        <div className="grid grid-cols-4 gap-2">
          {years.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => handleSelectYear(year)}
              className={`rounded-lg py-2.5 text-xs font-semibold transition-colors ${
                currentYear === year
                  ? 'bg-accent text-accent-foreground'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              {year}
            </button>
          ))}
        </div>
      )}

      {value && (
        <div className="text-center text-xs text-muted-foreground pt-1 border-t border-border">
          المحدد: {value.replace(/-/g, '/')}
        </div>
      )}
    </div>
  );
}

/**
 * مودال عام لتحديد فترة (تاريخ بداية + تاريخ نهاية) بتقويمين شهريين مترابطين:
 * البداية لا تتجاوز النهاية والعكس. يمكن تمرير قيم ابتدائية عبر initialStart/initialEnd.
 */
export default function ModalPeriod({
  open,
  onClose,
  onConfirm,
  initialStart = '',
  initialEnd = '',
  title = 'اختيار الفترة',
  confirmLabel = 'موافق',
  cancelLabel = 'إلغاء',
  startLabel = 'تاريخ البداية',
  endLabel = 'تاريخ النهاية',
  minDate,
  maxDate,
  required = true,
}: ModalPeriodProps) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);

  const settingsMonthStyle = useSettingsStore((s) => s.monthNamesStyle);
  const MONTH_NAMES =
    settingsMonthStyle === 'western' ? MONTH_NAMES_WESTERN : MONTH_NAMES_LEVANTINE;

  useEffect(() => {
    if (open) {
      setStart(initialStart);
      setEnd(initialEnd);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function submit() {
    if (required && (!start || !end)) return;
    if (start && end && start >= end) return;
    onConfirm(start, end);
    onClose();
  }

  const canConfirm = required ? Boolean(start && end) && (!start || !end || start < end) : true;

  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="mb-2 text-xs font-bold text-foreground">{startLabel}</div>
          <MiniMonthCalendar
            value={start}
            onChange={setStart}
            maxDate={end || maxDate || undefined}
            monthNames={MONTH_NAMES}
          />
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="mb-2 text-xs font-bold text-foreground">{endLabel}</div>
          <MiniMonthCalendar
            value={end}
            onChange={setEnd}
            minDate={start || minDate || undefined}
            monthNames={MONTH_NAMES}
          />
        </div>
      </div>
      <div className="mt-5 flex items-center justify-end gap-2 border-t border-border pt-4">
        <ButtonGray variant="normal" onClick={onClose}>
          {cancelLabel}
        </ButtonGray>
        <ButtonGray variant="confirm" onClick={submit} disabled={!canConfirm}>
          {confirmLabel}
        </ButtonGray>
      </div>
    </Modal>
  );
}