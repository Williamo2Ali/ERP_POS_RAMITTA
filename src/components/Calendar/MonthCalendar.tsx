import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  monthName,
  MONTH_NAMES_LEVANTINE,
  MONTH_NAMES_WESTERN,
  type MonthNameStyle,
} from "@/lib/dates";

export type CalendarEvent = {
  /** ISO date: YYYY-MM-DD */
  date: string;
  title: string;
  time?: string;
};

/** أيام الأسبوع بدءاً من السبت */
const WEEKDAYS = ["سبت", "احد", "اثنين", "ثلاثاء", "اربعاء", "خميس", "جمعة"];

const DEFAULT_EVENTS: CalendarEvent[] = [
  { date: "2026-03-16", title: "طرد من إيباي" },
  { date: "2026-03-21", title: "طرد من إيباي" },
  { date: "2026-04-02", title: "طرد من إيباي" },
  { date: "2026-04-03", title: "جيف ويليامز", time: "11:00 ص" },
];

function toKey(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function formatDateLabel(key: string, style: MonthNameStyle): string {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${date.getDate()} ${monthName(date.getMonth(), style)} ${date.getFullYear()}`;
}

function buildGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 1) % 7));
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  );
}

export type MonthCalendarProps = {
  events?: CalendarEvent[];
  initialDate?: Date;
  initialSelected?: string;
  onSelect?: (dateKey: string) => void;
  monthStyle?: MonthNameStyle;
};

export default function MonthCalendar({
  events = DEFAULT_EVENTS,
  initialDate,
  initialSelected = "2026-03-15",
  onSelect,
  monthStyle,
}: MonthCalendarProps) {
  const settingsMonthStyle = useSettingsStore((s) => s.monthNamesStyle);
  const activeStyle = monthStyle ?? settingsMonthStyle;
  const MONTHS = activeStyle === "western" ? MONTH_NAMES_WESTERN : MONTH_NAMES_LEVANTINE;
  const [viewDate, setViewDate] = useState(() => initialDate ?? new Date(2026, 2, 1));
  const [selected, setSelected] = useState<string>(initialSelected);
  const [picker, setPicker] = useState<"none" | "month" | "year">("none");
  const [yearPage, setYearPage] = useState(2016);
  const headerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{
    key: string;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (picker === "none") return;
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setPicker("none");
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPicker("none");
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [picker]);

  useEffect(() => {
    const clear = () => setHover(null);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("resize", clear);
    return () => {
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("resize", clear);
    };
  }, []);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const days = useMemo(() => buildGrid(year, month), [year, month]);
  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  const todayKey = toKey(new Date());

  const pick = (key: string) => {
    setSelected(key);
    onSelect?.(key);
  };

  const handleCellMove = (key: string, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setHover({ key, left: rect.left, top: rect.top, width: rect.width, height: rect.height });
  };

  return (
    <div dir="rtl" className="w-full text-right">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative" ref={headerRef}>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <button
              type="button"
              onClick={() => setPicker((p) => (p === "month" ? "none" : "month"))}
              aria-expanded={picker === "month"}
              className="rounded-md px-2 py-0.5 transition-colors hover:bg-primary-50 aria-expanded:bg-primary-50"
            >
              {MONTHS[month]}
            </button>
            <button
              type="button"
              onClick={() => {
                setYearPage(year - (((year % 12) + 12) % 12));
                setPicker((p) => (p === "year" ? "none" : "year"));
              }}
              aria-expanded={picker === "year"}
              className="rounded-md px-2 py-0.5 transition-colors hover:bg-primary-50 aria-expanded:bg-primary-50"
            >
              <span dir="ltr">{year}</span>
            </button>
          </h1>
          <p className="mt-1 px-2 text-sm text-muted-foreground">
            التقويم الشهري للمواعيد والأحداث
          </p>

          {picker !== "none" && (
            <div className="absolute right-0 top-full z-20 mt-2 w-72 rounded-lg border border-border bg-surface p-3 shadow-dialog">
              {picker === "month" ? (
                <div className="grid grid-cols-3 gap-2">
                  {MONTHS.map((m, i) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setViewDate(new Date(year, i, 1));
                        setPicker("none");
                      }}
                      className={[
                        "rounded-md px-2 py-2 text-xs font-medium transition-colors",
                        i === month
                          ? "bg-primary-600 text-primary-foreground"
                          : "text-neutral-700 hover:bg-primary-50",
                      ].join(" ")}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setYearPage((y) => y - 12)}
                      className="rounded-md px-2 py-1 text-sm text-neutral-700 hover:bg-primary-50"
                    >
                      ›
                    </button>
                    <span dir="ltr" className="text-sm font-semibold text-foreground">
                      {yearPage} – {yearPage + 11}
                    </span>
                    <button
                      type="button"
                      onClick={() => setYearPage((y) => y + 12)}
                      className="rounded-md px-2 py-1 text-sm text-neutral-700 hover:bg-primary-50"
                    >
                      ‹
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 12 }, (_, i) => yearPage + i).map((y) => (
                      <button
                        key={y}
                        type="button"
                        dir="ltr"
                        onClick={() => {
                          setViewDate(new Date(y, month, 1));
                          setPicker("none");
                        }}
                        className={[
                          "rounded-md px-2 py-2 text-sm font-medium transition-colors",
                          y === year
                            ? "bg-primary-600 text-primary-foreground"
                            : "text-neutral-700 hover:bg-primary-50",
                        ].join(" ")}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium text-surface-foreground transition-colors hover:bg-accent-soft"
          >
            الشهر السابق ›
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
              pick(toKey(now));
            }}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            اليوم
          </button>
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium text-surface-foreground transition-colors hover:bg-accent-soft"
          >
            ‹ الشهر التالي
          </button>
        </div>
      </header>

      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
        {/* رأس أيام الأسبوع */}
        <div className="grid grid-cols-7 border-b border-border">
          {WEEKDAYS.map((wd, i) => {
            const isActiveCol = (new Date(selected + "T00:00:00").getDay() + 1) % 7 === i;
            return (
              <div
                key={wd}
                className={[
                  "truncate border-l border-border px-2 py-2 text-2xs font-semibold tracking-wide last:border-l-0",
                  isActiveCol
                    ? "bg-primary-100 text-primary-800"
                    : "bg-primary-50 text-primary-600",
                ].join(" ")}
              >
                {wd}
              </div>
            );
          })}
        </div>

        {/* الأسابيع */}
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = toKey(day);
            const inMonth = day.getMonth() === month;
            const isFirstOfMonth = day.getDate() === 1;
            const isSelected = key === selected;
            const isToday = key === todayKey;
            const dayEvents = eventsByDay.get(key) ?? [];

            return (
              <button
                key={key}
                type="button"
                onClick={() => pick(key)}
                onMouseMove={(e) => handleCellMove(key, e.currentTarget)}
                onMouseLeave={() => setHover(null)}
                onFocus={(e) => handleCellMove(key, e.currentTarget)}
                onBlur={() => setHover(null)}
                aria-pressed={isSelected}
                aria-label={
                  dayEvents.length > 0
                    ? `${key}: ${dayEvents
                        .map((ev) => (ev.time ? `${ev.time} ${ev.title}` : ev.title))
                        .join("، ")}`
                    : undefined
                }
                className={[
                  "h-24 border-b border-l border-border p-1.5 text-right align-top transition-colors last:border-l-0 sm:h-28",
                  isSelected
                    ? "bg-primary-600 text-primary-foreground"
                    : inMonth
                      ? "bg-surface hover:bg-primary-50"
                      : "bg-neutral-50 hover:bg-primary-50",
                ].join(" ")}
              >
                <span
                  className={[
                    "block text-xs sm:text-sm",
                    isSelected
                      ? "font-semibold"
                      : isFirstOfMonth || isToday
                        ? "font-bold text-foreground"
                        : inMonth
                          ? "text-neutral-700"
                          : "text-neutral-400",
                  ].join(" ")}
                >
                  {isFirstOfMonth ? `1 ${MONTHS[day.getMonth()]}` : day.getDate()}
                </span>

                <span className="mt-1 flex flex-col gap-1">
                  {dayEvents.map((ev, i) => (
                    <span
                      key={i}
                      className={[
                        "block truncate rounded-xs border-r-2 px-1 py-0.5 text-2xs",
                        isSelected
                          ? "border-r-primary-100 bg-primary-500 text-primary-foreground"
                          : "border-r-primary-500 bg-primary-100 text-primary-800",
                      ].join(" ")}
                    >
                      {ev.time ? `${ev.time} ` : ""}
                      {ev.title}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {hover &&
        (() => {
          const evs = eventsByDay.get(hover.key) ?? [];
          if (evs.length === 0) return null;
          const below = hover.top < 80;
          return createPortal(
            <div
              dir="rtl"
              role="tooltip"
              className="pointer-events-none fixed z-50 max-w-xs rounded-xl border border-border bg-surface p-3 text-right shadow-dialog"
              style={{
                left: hover.left + hover.width / 2,
                top: below ? hover.top + hover.height + 8 : hover.top - 8,
                transform: below ? "translate(-50%, 0)" : "translate(-50%, -100%)",
              }}
            >
              <div className="mb-1.5 border-b border-border/60 pb-1 text-xs font-bold text-foreground">
                {formatDateLabel(hover.key, activeStyle)}
              </div>
              <ul className="space-y-1">
                {evs.map((ev, i) => (
                  <li
                    key={i}
                    className="flex items-baseline gap-1.5 text-[11px] leading-snug text-muted-foreground"
                  >
                    {ev.time && (
                      <span className="shrink-0 font-semibold text-accent">{ev.time}</span>
                    )}
                    <span className="truncate">{ev.title}</span>
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          );
        })()}
    </div>
  );
}
