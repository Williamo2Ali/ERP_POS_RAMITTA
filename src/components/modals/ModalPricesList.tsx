import { Modal, Spinner } from "@/components/ui/ui";

export interface PriceOption {
  id: string;
  label: string;
  price: number;
}

type Props = {
  open: boolean;
  /** اسم المادة المعروضة */
  productName: string;
  /** الوحدة الحالية في السطر (نص) */
  unitLabel: string;
  options: PriceOption[];
  loading: boolean;
  /** السعر الحالي في السطر لتحديد الخيار المطابق */
  currentPrice: number | null;
  onPick: (price: number) => void;
  onClose: () => void;
};

// نافذة طرائق التسعير لمادة محددة — كل تسعيرة عنصر radio.
export default function ModalPricesList({
  open,
  productName,
  unitLabel,
  options,
  loading,
  currentPrice,
  onPick,
  onClose,
}: Props) {
  if (!open) return null;
  const matchedId =
    currentPrice != null ? options.find((o) => o.price === currentPrice)?.id : undefined;
  return (
    <Modal open onClose={onClose} title={`التسعيرات — ${productName}`}>
      {unitLabel && (
        <p className="mb-3 text-xs text-muted-foreground">الوحدة الحالية في السطر: {unitLabel}</p>
      )}
      {loading ? (
        <Spinner label="جارِ تحميل التسعيرات..." />
      ) : options.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">لا توجد تسعيرات لهذه المادة.</p>
      ) : (
        <div className="max-h-80 space-y-1 overflow-y-auto pl-1">
          {options.map((o) => (
            <label
              key={o.id}
              className="group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-primary hover:text-white"
            >
              <input
                type="radio"
                name="sale-price-option"
                checked={matchedId !== undefined ? matchedId === o.id : false}
                onChange={() => onPick(o.price)}
                className="h-4 w-4 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground group-hover:text-white">
                {o.label}
              </span>
              <span dir="ltr" className="shrink-0 text-sm font-semibold tabular-nums text-foreground group-hover:text-white">
                {o.price.toFixed(2)}
              </span>
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}
