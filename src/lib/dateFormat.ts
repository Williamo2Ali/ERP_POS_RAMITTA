import { numberToArabicText } from "@/components/modals/NumberToTextModal";
import { MONTH_NAMES_LEVANTINE } from "@/lib/dates";

export type DateDisplayMode = "digits" | "mixed" | "words";
export type DateOrder = "dmy" | "mdy" | "ymd";
export type DateSeparator = "-" | "/" | "." | " ";

export interface DateFormatConfig {
  /** أرقام فقط / رقم + اسم الشهر / التاريخ بالكلمات */
  mode: DateDisplayMode;
  /** ترتيب أجزاء التاريخ في وضع الأرقام */
  order: DateOrder;
  /** الفاصل بين أجزاء التاريخ في وضع الأرقام */
  separator: DateSeparator;
  /** إظهار اليوم برقمين (01 بدل 1) */
  padDay: boolean;
  /** إظهار الشهر برقمين (01 بدل 1) */
  padMonth: boolean;
  /** إظهار السنة برقمين (26 بدل 2026) */
  shortYear: boolean;
}

export const DEFAULT_DATE_FORMAT: DateFormatConfig = {
  mode: "mixed",
  order: "dmy",
  separator: "-",
  padDay: false,
  padMonth: false,
  shortYear: false,
};

const ORDINAL_DAYS: Record<number, string> = {
  1: "الأول",
  2: "الثاني",
  3: "الثالث",
  4: "الرابع",
  5: "الخامس",
  6: "السادس",
  7: "السابع",
  8: "الثامن",
  9: "التاسع",
  10: "العاشر",
  11: "الحادي عشر",
  12: "الثاني عشر",
  13: "الثالث عشر",
  14: "الرابع عشر",
  15: "الخامس عشر",
  16: "السادس عشر",
  17: "السابع عشر",
  18: "الثامن عشر",
  19: "التاسع عشر",
  20: "العشرون",
  21: "الحادي والعشرون",
  22: "الثاني والعشرون",
  23: "الثالث والعشرون",
  24: "الرابع والعشرون",
  25: "الخامس والعشرون",
  26: "السادس والعشرون",
  27: "السابع والعشرون",
  28: "الثامن والعشرون",
  29: "التاسع والعشرون",
  30: "الثلاثون",
  31: "الحادي والثلاثون",
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateValue(
  config: DateFormatConfig,
  dateStr: string,
  monthNames: readonly string[] = MONTH_NAMES_LEVANTINE,
): string {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "";

  if (config.mode === "words") {
    const day = ORDINAL_DAYS[d.getDate()] ?? String(d.getDate());
    const month = monthNames[d.getMonth()] ?? "";
    const year = numberToArabicText(d.getFullYear()) || String(d.getFullYear());
    return `اليوم ${day} من شهر ${month} لعام ${year}`;
  }

  const day = config.padDay ? pad(d.getDate()) : String(d.getDate());
  const month = config.padMonth ? pad(d.getMonth() + 1) : String(d.getMonth() + 1);
  const year = config.shortYear
    ? pad(d.getFullYear() % 100)
    : String(d.getFullYear());

  if (config.mode === "mixed") {
    return `${day} ${monthNames[d.getMonth()] ?? ""} ${year}`;
  }

  const parts: Record<DateOrder, [string, string, string]> = {
    ymd: [year, month, day],
    mdy: [month, day, year],
    dmy: [day, month, year],
  };
  return parts[config.order].join(config.separator);
}