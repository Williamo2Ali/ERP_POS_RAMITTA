import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import TextSelect, {
  type DropdownItem,
} from "@/components/Custom/TextSelect";
import { Button, Input, Modal } from "@/components/ui/ui";
import { formatNumber } from "@/lib/formatters";
import {
  formatAmountInWords,
  type TafqitParts,
} from "@/lib/numberToWords";
import type { Database } from "@/types/database.types";

type CurrencyRow = Database["public"]["Tables"]["currencies"]["Row"];

export function CurrencyConverterModal({
  currencies,
  onClose,
}: {
  currencies: CurrencyRow[];
  onClose: () => void;
}) {
  const usable = currencies.filter((c) => c.is_base || c.is_active);
  const sorted = [...usable].sort(
    (a, b) =>
      Number(b.is_base) - Number(a.is_base) || a.code.localeCompare(b.code),
  );

  const [fromId, setFromId] = useState<string>(
    () => sorted.find((c) => c.is_base)?.id ?? sorted[0]?.id ?? "",
  );
  const [toId, setToId] = useState<string>(
    () => sorted.find((c) => !c.is_base)?.id ?? sorted[0]?.id ?? "",
  );
  const [amount, setAmount] = useState("100");

  const from = sorted.find((c) => c.id === fromId);
  const to = sorted.find((c) => c.id === toId);

  const rateOf = (c?: CurrencyRow) =>
    !c || c.is_base ? 1 : Number(c.exchange_rate) || 0;
  const fromRate = rateOf(from);
  const toRate = rateOf(to);

  const amountNum = Number(amount);
  const hasAmount = Number.isFinite(amountNum) && amountNum >= 0;
  const ratesOk = fromRate > 0 && toRate > 0;
  const result = hasAmount && ratesOk ? (amountNum * toRate) / fromRate : 0;
  const unitRate = fromRate > 0 ? toRate / fromRate : 0;

  function swap() {
    setFromId(toId);
    setToId(fromId);
  }

  const label = (c?: CurrencyRow) =>
    c?.symbol && c.symbol.trim() ? c.symbol : (c?.code ?? "");

  const tafqitParts: TafqitParts = {
    name: to?.name || undefined,
    namePlural: to?.name_plural || undefined,
    subunitName: to?.subunit_name_ar || undefined,
    subunitNamePlural: to?.subunit_name_ar_plural || undefined,
    subunitDivisor: to?.subunit_divisor || 100,
  };

  const items: DropdownItem[] = sorted.map((c) => ({
    id: c.id,
    content: (
      <span className="flex min-w-0 items-center gap-2">
        <span dir="ltr" className="shrink-0 font-mono font-semibold">
          {c.code}
        </span>
        <span className="truncate">{c.name}</span>
      </span>
    ),
  }));

  return (
    <Modal open onClose={onClose} title="محول العملات">
      {sorted.length < 2 ? (
        <p className="text-sm text-muted-foreground">
          يتطلب المحول عملتين على الأقل — أضف عملة أخرى أو ثبّت «العملات
          الافتراضية».
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                من العملة
              </label>
              <TextSelect
                items={items}
                value={fromId}
                onItemChanged={(item) => setFromId(String(item.id))}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={swap}
              title="عكس الاتجاه"
              className="mb-0.5 shrink-0"
            >
              <ArrowLeftRight className="size-4" />
            </Button>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                إلى العملة
              </label>
              <TextSelect
                items={items}
                value={toId}
                onItemChanged={(item) => setToId(String(item.id))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                المبلغ
              </label>
              <Input
                type="number"
                step="any"
                min={0}
                dir="ltr"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                النتيجة
              </label>
              <div className="flex items-center gap-2">
                <div
                  dir="ltr"
                  className="min-w-0 flex-1 rounded-md border border-input bg-secondary/40 px-3 py-2 text-right font-mono text-lg font-bold text-primary"
                >
                  {ratesOk ? (
                    formatNumber(result, 4)
                  ) : (
                    <span className="text-sm font-normal text-destructive">
                      سعر غير متاح
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-base font-semibold text-foreground">
                  {label(to)}
                </span>
              </div>
            </div>
          </div>

          {ratesOk && (
            <div className="rounded-lg border border-border bg-secondary/40 p-4">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">
                المبلغ كتابةً
              </p>
              <p className="text-sm font-medium leading-7 text-foreground">
                {formatAmountInWords(result, tafqitParts)}
              </p>
            </div>
          )}

          {ratesOk && (
            <div className="rounded-lg border border-border bg-secondary/40 p-4 text-center">
              <p dir="ltr" className="text-sm text-muted-foreground">
                1 {from?.code} = {formatNumber(unitRate, 6)} {to?.code}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                الأسعار مرجعية مقابل العملة الأساسية
                {from?.is_base
                  ? ` (${from.name})`
                  : to?.is_base
                    ? ` (${to.name})`
                    : ""}
              </p>
            </div>
          )}

          <div className="flex justify-end border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              إغلاق
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}