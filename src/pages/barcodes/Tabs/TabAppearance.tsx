import { Input } from "@/components/ui/ui";
import Toggle from "@/components/ui/Toggle";
import ColorSelect from "@/components/Colors/ColorSelect";
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Move,
  type LucideIcon,
} from "lucide-react";
import { BARCODE_POSITIONS, type BarPosition } from "../lib/barcodeFormat";

const POSITION_CARDS: Record<BarPosition, { label: string; Icon: LucideIcon }> = {
  "top-right": { label: "أعلى اليمين", Icon: ArrowUpRight },
  "top-center": { label: "أعلى المنتصف", Icon: ArrowUp },
  "top-left": { label: "أعلى اليسار", Icon: ArrowUpLeft },
  "middle-right": { label: "منتصف اليمين", Icon: ArrowRight },
  "middle-center": { label: "منتصف اللصاقة", Icon: Move },
  "middle-left": { label: "منتصف اليسار", Icon: ArrowLeft },
  "bottom-right": { label: "أسفل اليمين", Icon: ArrowDownRight },
  "bottom-center": { label: "أسفل المنتصف", Icon: ArrowDown },
  "bottom-left": { label: "أسفل اليسار", Icon: ArrowDownLeft },
};

export function TabAppearance({
  barColor,
  onBarColorChange,
  bgColor,
  onBgColorChange,
  barPosition,
  onBarPositionChange,
  customPosition,
  onCustomPositionChange,
  customPosX,
  onCustomPosXInput,
  customPosY,
  onCustomPosYInput,
}: {
  barColor: string;
  onBarColorChange: (v: string) => void;
  bgColor: string;
  onBgColorChange: (v: string) => void;
  barPosition: BarPosition;
  onBarPositionChange: (v: BarPosition) => void;
  customPosition: boolean;
  onCustomPositionChange: (v: boolean) => void;
  customPosX: number;
  onCustomPosXInput: (v: string) => void;
  customPosY: number;
  onCustomPosYInput: (v: string) => void;
}) {
  return (
    <div className="mt-5 space-y-10">
      <section>
        <div className="grid grid-cols-2 gap-3">
          <ColorSelect
            value={barColor}
            onValueChange={(c) => onBarColorChange(c ?? barColor)}
            label="لون أعمدة الباركود"
            allowNoColor={false}
          />
          <ColorSelect
            value={bgColor}
            onValueChange={(c) => onBgColorChange(c ?? bgColor)}
            label="لون خلفية اللصاقة"
          />
        </div>
      </section>
      <section>
        <div>
          <Toggle
            className="w-full"
            checked={customPosition}
            onChange={onCustomPositionChange}
            label={
              customPosition
                ? "تحديد موقع الباركود بإحداثيات مخصصة"
                : "تحديد موقع الباركود بالقيم الافتراضية"
            }
          />
        </div>
        {customPosition ? (
          <div className="mt-3 space-y-2">
            <div dir="ltr" className="flex items-center gap-2">
              <span className="shrink-0 text-xs font-semibold text-muted-foreground">X</span>
              <Input
                type="number"
                dir="ltr"
                min={-300}
                max={300}
                value={customPosX}
                onChange={(e) => onCustomPosXInput(e.target.value)}
                className="w-full"
              />
            </div>
            <div dir="ltr" className="flex items-center gap-2">
              <span className="shrink-0 text-xs font-semibold text-muted-foreground">Y</span>
              <Input
                type="number"
                dir="ltr"
                min={-300}
                max={300}
                value={customPosY}
                onChange={(e) => onCustomPosYInput(e.target.value)}
                className="w-full"
              />
            </div>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BARCODE_POSITIONS.map((p) => {
              const { Icon } = POSITION_CARDS[p.value];
              const active = barPosition === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  title={p.label}
                  aria-label={p.label}
                  aria-pressed={active}
                  onClick={() => onBarPositionChange(p.value)}
                  className={`flex h-10 items-center justify-center rounded-lg border transition-colors ${
                    active
                      ? "border-primary-600 bg-primary-50 text-primary-700"
                      : "border-input bg-field text-muted-foreground hover:border-primary-400 hover:text-foreground"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
