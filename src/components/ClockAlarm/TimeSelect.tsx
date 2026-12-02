import { useState, useRef, useEffect, useMemo } from "react";
import { Clock, Check, X } from "lucide-react";

interface TimeSelectProps {
  label: string;
  value: string;
  onChange: (time: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

function padZero(num: number): string {
  return num.toString().padStart(2, "0");
}

export default function TimeSelect({
  label,
  value,
  onChange,
  disabled = false,
  placeholder = "اختر الوقت...",
}: TimeSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedHour, setSelectedHour] = useState(() => {
    if (value) {
      const [h] = value.split(":").map(Number);
      return h;
    }
    return 9;
  });
  const [selectedMinute, setSelectedMinute] = useState(() => {
    if (value) {
      const [, m] = value.split(":").map(Number);
      return m;
    }
    return 0;
  });
  const [period, setPeriod] = useState<"AM" | "PM">(() => {
    if (value) {
      const [h] = value.split(":").map(Number);
      return h >= 12 ? "PM" : "AM";
    }
    return "AM";
  });

  const containerRef = useRef<HTMLDivElement>(null);

  const hours = useMemo(() => {
    const hrs: number[] = [];
    if (period === "AM") {
      for (let i = 1; i <= 12; i++) hrs.push(i);
    } else {
      for (let i = 1; i <= 12; i++) hrs.push(i);
    }
    return hrs;
  }, [period]);

  const minutes = useMemo(() => {
    const mins: number[] = [];
    for (let i = 0; i < 60; i += 5) mins.push(i);
    return mins;
  }, []);

  const formatTime = (h: number, m: number, p: "AM" | "PM"): string => {
    let hour24 = h;
    if (p === "AM" && h === 12) hour24 = 0;
    if (p === "PM" && h !== 12) hour24 = h + 12;
    return `${padZero(hour24)}:${padZero(m)}`;
  };

  const handleConfirm = () => {
    const timeStr = formatTime(selectedHour, selectedMinute, period);
    onChange(timeStr);
    setIsOpen(false);
  };

  const handleClose = () => {
    // Reset to original value
    if (value) {
      const [h, m] = value.split(":").map(Number);
      const p: "AM" | "PM" = h >= 12 ? "PM" : "AM";
      setSelectedHour(p === "AM" && h === 0 ? 12 : p === "PM" && h !== 12 ? h - 12 : h);
      setSelectedMinute(m);
      setPeriod(p);
    } else {
      setSelectedHour(9);
      setSelectedMinute(0);
      setPeriod("AM");
    }
    setIsOpen(false);
  };

  const handlePeriodChange = (newPeriod: "AM" | "PM") => {
    setPeriod(newPeriod);
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        handleClose();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [value]);

  useEffect(() => {
    if (isOpen) {
      setSelectedHour(value ? (() => {
        const [h] = value.split(":").map(Number);
        const p: "AM" | "PM" = h >= 12 ? "PM" : "AM";
        return p === "AM" && h === 0 ? 12 : p === "PM" && h !== 12 ? h - 12 : h;
      })() : 9);
      setSelectedMinute(value ? (() => {
        const [, m] = value.split(":").map(Number);
        return m;
      })() : 0);
      setPeriod(value ? (() => {
        const [h] = value.split(":").map(Number);
        return h >= 12 ? "PM" : "AM";
      })() : "AM");
    }
  }, [isOpen, value]);

  const formatDisplayTime = (timeStr: string) => {
    if (!timeStr) return "";
    const [h, m] = timeStr.split(":").map(Number);
    const period: "AM" | "PM" = h >= 12 ? "PM" : "AM";
    const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${padZero(hour12)}:${padZero(m)} ${period}`;
  };

  return (
    <div className="flex flex-col gap-2" ref={containerRef}>
      <label className="text-xs font-bold text-foreground">{label}</label>
      <div className="relative">
        <button
          type="button"
          onClick={() => !disabled && setIsOpen(true)}
          disabled={disabled}
          className="flex w-full items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground transition-colors hover:bg-muted focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={value ? "text-foreground" : "text-muted-foreground"}>
            {value ? formatDisplayTime(value) : placeholder}
          </span>
        </button>

        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {isOpen && (
          <div className="absolute z-50 mt-1 w-full min-w-[280px] rounded-xl border border-border bg-card p-4 shadow-elegant">
            <div className="mb-3 text-sm font-bold text-foreground text-center">
              اختيار الوقت
            </div>

            <div className="flex items-center justify-center gap-2 mb-4">
              {/* Hour Column */}
              <div className="flex-1 max-h-[180px] overflow-y-auto rounded-lg border border-border bg-background">
                <div className="sticky top-0 bg-background border-b border-border px-2 py-1.5 text-center">
                  <span className="text-[10px] font-bold text-muted-foreground">ساعة</span>
                </div>
                <div className="py-1">
                  {hours.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setSelectedHour(h)}
                      className={`w-full py-2 text-sm font-semibold transition-colors ${
                        selectedHour === h
                          ? "bg-accent text-accent-foreground"
                          : "text-foreground hover:bg-muted"
                      }`}
                    >
                      {padZero(h)}
                    </button>
                  ))}
                </div>
              </div>

              <span className="text-lg font-bold text-muted-foreground">:</span>

              {/* Minute Column */}
              <div className="flex-1 max-h-[180px] overflow-y-auto rounded-lg border border-border bg-background">
                <div className="sticky top-0 bg-background border-b border-border px-2 py-1.5 text-center">
                  <span className="text-[10px] font-bold text-muted-foreground">دقيقة</span>
                </div>
                <div className="py-1">
                  {minutes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSelectedMinute(m)}
                      className={`w-full py-2 text-sm font-semibold transition-colors ${
                        selectedMinute === m
                          ? "bg-accent text-accent-foreground"
                          : "text-foreground hover:bg-muted"
                      }`}
                    >
                      {padZero(m)}
                    </button>
                  ))}
                </div>
              </div>

              {/* AM/PM Column */}
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handlePeriodChange("AM")}
                  className={`px-3 py-2 rounded-lg text-sm font-bold transition-colors ${
                    period === "AM"
                      ? "bg-accent text-accent-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  ص
                </button>
                <button
                  type="button"
                  onClick={() => handlePeriodChange("PM")}
                  className={`px-3 py-2 rounded-lg text-sm font-bold transition-colors ${
                    period === "PM"
                      ? "bg-accent text-accent-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  م
                </button>
              </div>
            </div>

            {/* Preview */}
            <div className="mb-3 text-center">
              <span className="text-lg font-bold text-primary">
                {padZero(selectedHour)}:{padZero(selectedMinute)} {period}
              </span>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                <Check className="h-4 w-4" />
                موافق
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-bold text-foreground hover:bg-muted transition-colors"
              >
                <X className="h-4 w-4" />
                إغلاق
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}