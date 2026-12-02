import { useEffect, useState } from "react";
import { Banknote, Check, Delete, Hash, LogOut, Percent } from "lucide-react";
import { Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";

// نمط الإدخال — زر الخيارات يبدّل بينها (يُخصَّص سلوكه لاحقاً عبر onModeChange)
export type NumpadMode = "number" | "money" | "percent";

const MODE_META: Record<NumpadMode, { label: string }> = {
  number: { label: "رقم عادي" },
  money: { label: "مبلغ مالي" },
  percent: { label: "نسبة مئوية" },
};

const MODE_ORDER: NumpadMode[] = ["number", "money", "percent"];

const MODE_ICON = { number: Hash, money: Banknote, percent: Percent };

export type ModalNumpadProps = {
  open: boolean;
  /** عنوان النافذة */
  title?: string;
  /** القيمة الابتدائية من الحقل المستدعي */
  initialValue?: string;
  /** السماح بالفاصلة العشرية (للمبالغ) */
  allowDecimal?: boolean;
  /** أقصى طول للإدخال */
  maxLength?: number;
  /** النمط الابتدائي لزر الخيارات */
  initialMode?: NumpadMode;
  /** يُستدعى عند تبديل النمط (لتخصيص سلوك الزر لاحقاً) */
  onModeChange?: (mode: NumpadMode) => void;
  /** القيمة النهائية كنص + النمط المختار — تصلح لأي input */
  onConfirm: (value: string, mode: NumpadMode) => void;
  onClose: () => void;
};

// لوحة أرقام عامة: أي حقل إدخال يستطيع استخدامها لكتابة الأرقام والمبالغ.
export default function ModalNumpad({
  open,
  title = "إدخال رقم",
  initialValue = "",
  allowDecimal = true,
  maxLength = 15,
  initialMode = "number",
  onModeChange,
  onConfirm,
  onClose,
}: ModalNumpadProps) {
  const [value, setValue] = useState(initialValue);
  const [mode, setMode] = useState<NumpadMode>(initialMode);

  // تهيئة مع كل فتح (القيمة الابتدائية + النمط الابتدائي)
  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setMode(initialMode);
    }
  }, [open, initialValue, initialMode]);

  if (!open) return null;

  const cycleMode = () => {
    const next = MODE_ORDER[(MODE_ORDER.indexOf(mode) + 1) % MODE_ORDER.length];
    setMode(next);
    onModeChange?.(next);
  };

  const pressDigit = (d: string) => {
    setValue((prev) => {
      const next = prev === "0" ? d : prev + d;
      return next.length > maxLength ? prev : next;
    });
  };

  const pressDot = () => {
    if (!allowDecimal) return;
    setValue((prev) => {
      if (prev.includes(".")) return prev;
      const next = prev === "" ? "0." : `${prev}.`;
      return next.length > maxLength ? prev : next;
    });
  };

  const backspace = () => setValue((prev) => prev.slice(0, -1));
  const clearAll = () => setValue("");

  const keyClass =
    "flex h-10 items-center justify-center rounded-lg bg-secondary text-base font-bold tabular-nums text-foreground transition-colors hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40";

  const ModeIcon = MODE_ICON[mode];

  return (
    <Modal open onClose={onClose} title={title} narrow>
      <div className="space-y-2.5" dir="rtl">
        {/* شاشة العرض */}
        <div
          dir="ltr"
          className="flex min-h-11 items-center justify-end rounded-lg border border-border bg-field px-3 text-xl font-bold tabular-nums text-foreground"
        >
          {value === "" ? <span className="text-muted-foreground">0</span> : value}
        </div>

        {/* اللوحة: 4 صفوف × 4 أعمدة */}
        <div className="grid grid-cols-4 gap-1.5" dir="ltr">
          {["1", "2", "3"].map((d) => (
            <button key={d} type="button" onClick={() => pressDigit(d)} className={keyClass}>
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={backspace}
            disabled={value === ""}
            aria-label="مسح رقم"
            title="مسح رقم"
            className={keyClass}
          >
            <Delete className="size-5" />
          </button>

          {["4", "5", "6"].map((d) => (
            <button key={d} type="button" onClick={() => pressDigit(d)} className={keyClass}>
              {d}
            </button>
          ))}
          <ButtonGray
            variant="discard"
            onClick={cycleMode}
            aria-label={`خيارات — ${MODE_META[mode].label}`}
            title={`خيارات — ${MODE_META[mode].label}`}
            className="h-10 w-full"
          >
            <ModeIcon className="size-5" />
          </ButtonGray>

          {["7", "8", "9"].map((d) => (
            <button key={d} type="button" onClick={() => pressDigit(d)} className={keyClass}>
              {d}
            </button>
          ))}
          <ButtonGray
            variant="close"
            onClick={onClose}
            aria-label="إغلاق"
            title="إغلاق"
            className="h-10 w-full"
          >
            <LogOut className="size-5" />
          </ButtonGray>

          <button type="button" onClick={clearAll} disabled={value === ""} className={keyClass}>
            <span className="text-base font-bold">C</span>
          </button>
          <button type="button" onClick={() => pressDigit("0")} className={keyClass}>
            0
          </button>
          <button type="button" onClick={pressDot} className={keyClass}>
            .
          </button>
          <ButtonGray
            variant="save"
            onClick={() => onConfirm(value, mode)}
            aria-label="موافق"
            title="موافق"
            className="h-10 w-full"
          >
            <Check className="size-5" />
          </ButtonGray>
        </div>
      </div>
    </Modal>
  );
}
