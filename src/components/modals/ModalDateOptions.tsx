import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  DEFAULT_DATE_FORMAT,
  formatDateValue,
  type DateFormatConfig,
  type DateDisplayMode,
  type DateOrder,
  type DateSeparator,
} from "@/lib/dateFormat";
import { MONTH_NAMES_LEVANTINE, MONTH_NAMES_WESTERN } from "@/lib/dates";

type ModalDateOptionsProps = {
  open: boolean;
  onClose: () => void;
  initial?: DateFormatConfig;
  onSave: (config: DateFormatConfig) => void;
};

const ORDERS: { value: DateOrder; label: string; example: string }[] = [
  { value: "dmy", label: "يوم / شهر / سنة", example: "d/m/y" },
  { value: "mdy", label: "شهر / يوم / سنة", example: "m/d/y" },
  { value: "ymd", label: "سنة / شهر / يوم", example: "y/m/d" },
];

const SEPARATORS: { value: DateSeparator; label: string }[] = [
  { value: "-", label: "-" },
  { value: "/", label: "/" },
  { value: ".", label: "." },
  { value: " ", label: "مسافة" },
];

const MODES: { value: DateDisplayMode; label: string; note: string }[] = [
  { value: "digits", label: "أرقام", note: "مثل 1-1-2026" },
  { value: "mixed", label: "رقم + اسم الشهر", note: "مثل 6 أيلول 2026" },
  { value: "words", label: "بالكلمات", note: "مثل اليوم الأول من شهر أيلول" },
];

function todayISO(): string {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(
    t.getDate(),
  ).padStart(2, "0")}`;
}

export default function ModalDateOptions({
  open,
  onClose,
  initial,
  onSave,
}: ModalDateOptionsProps) {
  const monthNamesStyle = useSettingsStore((s) => s.monthNamesStyle);
  const monthNames =
    monthNamesStyle === "western" ? MONTH_NAMES_WESTERN : MONTH_NAMES_LEVANTINE;

  const [draft, setDraft] = useState<DateFormatConfig>(initial ?? DEFAULT_DATE_FORMAT);

  useEffect(() => {
    if (open) setDraft(initial ?? DEFAULT_DATE_FORMAT);
  }, [open, initial]);

  if (!open) return null;

  const preview = formatDateValue(draft, todayISO(), monthNames);

  const settingLabel =
    "mb-1 block text-xs font-semibold text-muted-foreground";

  const optionBtn = (active: boolean) =>
    `rounded-md border px-3 py-1.5 text-sm transition-colors ${
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-border text-foreground hover:bg-muted"
    }`;

  const handleSave = () => {
    onSave(draft);
    onClose();
  };

  const handleReset = () => setDraft(DEFAULT_DATE_FORMAT);

  return (
    <Modal open={open} onClose={onClose} title="خيارات عرض التاريخ" wide>
      <div className="space-y-4">
        <div>
          <span className={settingLabel}>طريقة العرض</span>
          <div className="grid grid-cols-3 gap-1">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setDraft((d) => ({ ...d, mode: m.value }))}
                className={`rounded-md border p-2 text-center transition-colors ${
                  draft.mode === m.value
                    ? "border-primary bg-primary-50 text-primary"
                    : "border-border text-foreground hover:bg-muted"
                }`}
              >
                <span className="block text-sm font-semibold">{m.label}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {m.note}
                </span>
              </button>
            ))}
          </div>
        </div>

        {draft.mode === "digits" && (
          <>
            <div>
              <span className={settingLabel}>ترتيب الأجزاء</span>
              <div className="flex flex-wrap gap-1">
                {ORDERS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, order: o.value }))}
                    className={optionBtn(draft.order === o.value)}
                    title={o.example}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className={settingLabel}>الفاصل</span>
              <div className="flex flex-wrap items-center gap-1">
                {SEPARATORS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, separator: s.value }))}
                    className={optionBtn(draft.separator === s.value)}
                    dir="ltr"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, padDay: !d.padDay }))}
                className={optionBtn(draft.padDay)}
              >
                اليوم برقمين (01)
              </button>
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, padMonth: !d.padMonth }))}
                className={optionBtn(draft.padMonth)}
              >
                الشهر برقمين (01)
              </button>
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, shortYear: !d.shortYear }))}
                className={optionBtn(draft.shortYear)}
              >
                سنة قصيرة (26)
              </button>
            </div>
          </>
        )}

        <div>
          <span className={settingLabel}>معاينة (تاريخ اليوم)</span>
          <div
            className="rounded-md border border-border bg-field px-3 py-2 text-sm text-foreground"
            dir={draft.mode === "digits" ? "ltr" : "rtl"}
          >
            {preview}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <ButtonGray variant="normal" onClick={handleReset}>
          استعادة الافتراضي
        </ButtonGray>
        <div className="flex items-center gap-2">
          <ButtonGray variant="normal" onClick={onClose}>
            إلغاء
          </ButtonGray>
          <ButtonGray variant="confirm" onClick={handleSave}>
            موافق
          </ButtonGray>
        </div>
      </div>
    </Modal>
  );
}