import { useState, useRef, useEffect, useMemo } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useSettingsStore } from "@/stores/settingsStore";
import { formatDateValue } from "@/lib/dateFormat";
import {
  MONTH_NAMES_LEVANTINE,
  MONTH_NAMES_WESTERN,
  type MonthNameStyle,
} from "@/lib/dates";

interface DateSelectProps {
  label?: string;
  value: string;
  onChange: (date: string) => void;
  disabled?: boolean;
  minDate?: string;
  maxDate?: string;
  placeholder?: string;
  openUpward?: boolean;
  monthStyle?: MonthNameStyle;
  showClear?: boolean;
}

type ViewType = "days" | "months" | "years";

const YEARS_PER_PAGE = 24;
const MIN_YEAR = 1950;

const DAY_CELL_H = 36;
const DAY_CELL_GAP = 4;
const WEEKDAY_ROW_H = 28;
const WEEKDAY_GAP = 4;
const MONTHS_VIEW_HEIGHT = 200;
const YEARS_VIEW_HEIGHT = 280;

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
    const min = new Date(minDate + "T00:00:00");
    if (date < min) return true;
  }
  if (maxDate) {
    const max = new Date(maxDate + "T23:59:59");
    if (date > max) return true;
  }
  return false;
}

const WEEK_DAYS = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

export default function DateSelect({
  label,
  value,
  onChange,
  disabled = false,
  minDate,
  maxDate,
  placeholder = "اختر التاريخ...",
  openUpward = false,
  monthStyle,
  showClear = true,
}: DateSelectProps) {
  const settingsMonthStyle = useSettingsStore((s) => s.monthNamesStyle);
  const dateFormatConfig = useSettingsStore((s) => s.dateFormat);
  const MONTH_NAMES =
    (monthStyle ?? settingsMonthStyle) === "western"
      ? MONTH_NAMES_WESTERN
      : MONTH_NAMES_LEVANTINE;

  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<ViewType>("days");
  const [currentMonth, setCurrentMonth] = useState(() => {
    const date = value
      ? new Date(value + "T00:00:00")
      : minDate
        ? new Date(minDate + "T00:00:00")
        : new Date();
    return date.getMonth();
  });
  const [currentYear, setCurrentYear] = useState(() => {
    const date = value
      ? new Date(value + "T00:00:00")
      : minDate
        ? new Date(minDate + "T00:00:00")
        : new Date();
    return date.getFullYear();
  });
  const [yearPageStart, setYearPageStart] = useState(() => {
    const date = value
      ? new Date(value + "T00:00:00")
      : minDate
        ? new Date(minDate + "T00:00:00")
        : new Date();
    return date.getFullYear();
  });

  const containerRef = useRef<HTMLDivElement>(null);

  const daysInMonth = useMemo(
    () => new Date(currentYear, currentMonth + 1, 0).getDate(),
    [currentYear, currentMonth],
  );
  const firstDayOfMonth = useMemo(
    () => new Date(currentYear, currentMonth, 1).getDay(),
    [currentYear, currentMonth],
  );
  const monthRows = useMemo(
    () => Math.ceil((firstDayOfMonth + daysInMonth) / 7),
    [firstDayOfMonth, daysInMonth],
  );
  const daysHeight =
    WEEKDAY_ROW_H + WEEKDAY_GAP + monthRows * DAY_CELL_H + (monthRows - 1) * DAY_CELL_GAP;
  const contentHeight =
    view === "months"
      ? MONTHS_VIEW_HEIGHT
      : view === "years"
        ? YEARS_VIEW_HEIGHT
        : daysHeight;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setView("days");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen && value) {
      const d = new Date(value + "T00:00:00");
      setCurrentMonth(d.getMonth());
      setCurrentYear(d.getFullYear());
      setYearPageStart(d.getFullYear());
      setView("days");
    }
  }, [isOpen, value]);

  const handleSelectToday = () => {
    const today = new Date();
    const formattedDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    setCurrentMonth(today.getMonth());
    setCurrentYear(today.getFullYear());
    setYearPageStart(today.getFullYear());
    onChange(formattedDate);
    setIsOpen(false);
    setView("days");
  };

  const handleSelectDay = (day: number) => {
    if (isDayDisabled(day, currentMonth, currentYear, minDate, maxDate)) return;
    const date = new Date(currentYear, currentMonth, day);
    const formattedDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    onChange(formattedDate);
    setIsOpen(false);
    setView("days");
  };

  const handleSelectMonth = (month: number) => {
    setCurrentMonth(month);
    setView("days");
  };

  const handleSelectYear = (year: number) => {
    setCurrentYear(year);
    setView("months");
  };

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

  const formatDate = (dateStr: string) => formatDateValue(dateFormatConfig, dateStr, MONTH_NAMES);

  const years = useMemo(() => {
    const years: number[] = [];
    for (let i = 0; i < YEARS_PER_PAGE; i++) {
      years.push(yearPageStart + i);
    }
    return years;
  }, [yearPageStart]);

  return (
    <div className="flex w-full flex-col gap-2" ref={containerRef}>
      {label && <label className="text-xs font-bold text-foreground">{label}</label>}
      <div className="relative">
          <input
            type="text"
            readOnly
            value={value ? formatDate(value) : ""}
            placeholder={placeholder}
            onClick={() => !disabled && setIsOpen(true)}
            className="w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring bg-field pl-10 pr-8 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          />
          <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />

          {value && !disabled && showClear && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label="مسح التاريخ"
              title="مسح التاريخ"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {isOpen && (
          <div
            className={`absolute z-50 mt-1 w-full min-w-[280px] rounded-xl border border-border bg-card p-3 shadow-elegant ${
              openUpward ? "bottom-full mb-1" : ""
            }`}
          >
            <div className="mb-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setView("days");
                  setIsOpen(false);
                }}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
                title="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>

              {view === "days" ? (
                <button
                  type="button"
                  onClick={goToPrevMonth}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
                  title="الشهر السابق"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : view === "years" ? (
                <button
                  type="button"
                  onClick={goToPrevYearPage}
                  disabled={yearPageStart <= MIN_YEAR}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0 disabled:cursor-not-allowed disabled:opacity-40"
                  title="السنوات السابقة"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setView("days")}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
                  title="رجوع للأيام"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              <div className="flex-1 flex items-center justify-center gap-1">
                {view === "days" && (
                  <>
                    <button
                      type="button"
                      onClick={() => setView("months")}
                      className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1"
                      title="عرض الأشهر"
                    >
                      {MONTH_NAMES[currentMonth]}
                    </button>
                    <button
                      type="button"
                      onClick={() => setView("years")}
                      className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1"
                      title="عرض السنوات"
                    >
                      {currentYear}
                    </button>
                    <button
                      type="button"
                      onClick={handleSelectToday}
                      className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1"
                      title="تحديد تاريخ اليوم"
                    >
                      اليوم
                    </button>
                  </>
                )}
                {view === "months" && (
                  <button
                    type="button"
                    onClick={() => setView("years")}
                    className="text-sm font-bold text-foreground hover:bg-muted transition-colors rounded px-1"
                    title="عرض السنوات"
                  >
                    {currentYear}
                  </button>
                )}
                {view === "years" && (
                  <span className="text-sm font-bold text-foreground" dir="ltr">
                    {yearPageStart} - {yearPageStart + YEARS_PER_PAGE - 1}
                  </span>
                )}
              </div>

              {view === "days" ? (
                <button
                  type="button"
                  onClick={goToNextMonth}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
                  title="الشهر التالي"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              ) : view === "years" ? (
                <button
                  type="button"
                  onClick={goToNextYearPage}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
                  title="السنوات التالية"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            {/* Fixed-height content area with transition */}
            <div className="relative overflow-hidden" style={{ height: contentHeight }}>
              {/* Days View */}
              <div
                className={`absolute inset-0 transition-all duration-300 ease-in-out ${
                  view === "days"
                    ? "opacity-100 translate-x-0"
                    : "opacity-0 translate-x-4 pointer-events-none"
                }`}
              >
                {view === "days" && (
                  <>
                    <div className="mb-1 grid grid-cols-7 gap-1">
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
                        const disabled = isDayDisabled(
                          day,
                          currentMonth,
                          currentYear,
                          minDate,
                          maxDate,
                        );
                        const today = isToday(day, currentMonth, currentYear);
                        const selectedDate = new Date(currentYear, currentMonth, day);
                        const selectedFormatted = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}-${String(selectedDate.getDate()).padStart(2, "0")}`;
                        const selected = value === selectedFormatted;

                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => handleSelectDay(day)}
                            disabled={disabled}
                            className={`flex h-9 w-full items-center justify-center rounded-lg text-xs transition-colors ${
                              selected
                                ? "bg-accent text-accent-foreground font-bold"
                                : today
                                  ? "bg-accent/10 text-accent font-semibold"
                                  : disabled
                                    ? "text-muted/50 cursor-not-allowed"
                                    : "text-foreground hover:bg-muted"
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Months View */}
              <div
                className={`absolute inset-0 transition-all duration-300 ease-in-out ${
                  view === "months"
                    ? "opacity-100 translate-x-0"
                    : "opacity-0 translate-x-4 pointer-events-none"
                }`}
              >
                {view === "months" && (
                  <div className="grid grid-cols-3 gap-2 h-full content-center">
                    {MONTH_NAMES.map((monthName, index) => (
                      <button
                        key={index}
                        type="button"
                        onClick={() => handleSelectMonth(index)}
                        className={`rounded-lg py-3 text-xs font-semibold transition-colors ${
                          currentMonth === index
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-muted"
                        }`}
                      >
                        {monthName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Years View */}
              <div
                className={`absolute inset-0 transition-all duration-300 ease-in-out ${
                  view === "years"
                    ? "opacity-100 translate-x-0"
                    : "opacity-0 translate-x-4 pointer-events-none"
                }`}
              >
                {view === "years" && (
                  <div className="grid grid-cols-4 gap-2 h-full content-center">
                    {years.map((year) => (
                      <button
                        key={year}
                        type="button"
                        onClick={() => handleSelectYear(year)}
                        className={`rounded-lg py-2.5 text-xs font-semibold transition-colors ${
                          currentYear === year
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-muted"
                        }`}
                      >
                        {year}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
