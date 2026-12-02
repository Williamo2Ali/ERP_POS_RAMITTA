import { Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";

const ones: Record<number, string> = {
  0: "",
  1: "واحد",
  2: "اثنان",
  3: "ثلاثة",
  4: "أربعة",
  5: "خمسة",
  6: "ستة",
  7: "سبعة",
  8: "ثمانية",
  9: "تسعة",
};

const teens: Record<number, string> = {
  10: "عشرة",
  11: "أحد عشر",
  12: "اثنا عشر",
  13: "ثلاثة عشر",
  14: "أربعة عشر",
  15: "خمسة عشر",
  16: "ستة عشر",
  17: "سبعة عشر",
  18: "ثمانية عشر",
  19: "تسعة عشر",
};

const tens: Record<number, string> = {
  20: "عشرون",
  30: "ثلاثون",
  40: "أربعون",
  50: "خمسون",
  60: "ستون",
  70: "سبعون",
  80: "ثمانون",
  90: "تسعون",
};

function convertTwoDigits(num: number): string {
  if (num === 0) return "";
  if (num < 10) return ones[num]!;
  if (num < 20) return teens[num]!;
  const ten = Math.floor(num / 10) * 10;
  const one = num % 10;
  if (one === 0) return tens[ten]!;
  return `${ones[one]!} و${tens[ten]!}`;
}

function convertThreeDigits(num: number): string {
  if (num === 0) return "";
  const hundred = Math.floor(num / 100);
  const rest = num % 100;
  const restText = convertTwoDigits(rest);

  if (hundred === 0) return restText;

  let hundredText = "";
  if (hundred === 1) {
    hundredText = "مئة";
  } else if (hundred === 2) {
    hundredText = "مئتان";
  } else {
    hundredText = `${ones[hundred]!} مئة`;
  }

  if (rest === 0) return hundredText;
  return `${hundredText} و${restText}`;
}

function pluralize(word: string, num: number): string {
  if (num === 1 || num === 2) return word;
  if (word === "ألف") return "آلاف";
  if (word === "مليون") return "ملايين";
  if (word === "مليار") return "مليارات";
  return word;
}

export function numberToArabicText(num: number): string {
  if (!Number.isFinite(num) || num < 0) return "";
  if (num === 0) return "صفر";

  const parts: string[] = [];
  let remaining = Math.floor(num);

  const scales: [number, string][] = [
    [1_000_000_000, "مليار"],
    [1_000_000, "مليون"],
    [1_000, "ألف"],
  ];

  for (const [scale, label] of scales) {
    if (remaining >= scale) {
      const value = Math.floor(remaining / scale);
      remaining = remaining % scale;

      if (value === 1) {
        parts.push(label);
      } else if (value === 2) {
        parts.push(`ألفان ${label === "ألف" ? "" : label}`);
      } else {
        const text = convertThreeDigits(value);
        parts.push(`${text} ${pluralize(label, value)}`);
      }
    }
  }

  if (remaining > 0) {
    parts.push(convertThreeDigits(remaining));
  }

  return parts.join(" و");
}

export function toArabicCurrencyText(amount: number, currency: string): string {
  const integerPart = Math.floor(amount);
  const decimalPart = Math.round((amount - integerPart) * 100);

  let text = numberToArabicText(integerPart);
  if (integerPart === 1) {
    text = `${currency} واحد`;
  } else if (integerPart === 2) {
    text = `${currency}ان`;
  } else if (text) {
    text = `${text} ${currency}`;
  }

  if (decimalPart > 0) {
    const decimalText = numberToArabicText(decimalPart);
    text = text ? `${text} و${decimalText} قرش` : `${decimalText} قرش`;
  }

  return text;
}

type NumberToTextModalProps = {
  open: boolean;
  onClose: () => void;
  amount: number;
  currency?: string;
};

export default function NumberToTextModal({
  open,
  onClose,
  amount,
  currency = "ليرة سورية",
}: NumberToTextModalProps) {
  if (!open) return null;

  return (
    <Modal open onClose={onClose} title="تحويل الرقم إلى نص">
      <div className="space-y-4">
        <div>
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">
            المبلغ / الرقم
          </span>
          <div className="rounded-md border border-border bg-field px-3 py-2 text-sm tabular-nums" dir="ltr">
            {amount.toFixed(2)}
          </div>
        </div>

        <div>
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">
            النص المقروء
          </span>
          <div className="rounded-md border border-border bg-primary-50 px-3 py-2 text-sm text-foreground">
            {toArabicCurrencyText(amount, currency)}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
        <ButtonGray variant="normal" onClick={onClose}>
          إغلاق
        </ButtonGray>
      </div>
    </Modal>
  );
}