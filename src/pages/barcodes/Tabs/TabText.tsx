import { useState } from "react";
import { ChevronDown, Eye, X } from "lucide-react";
import { Button, Input } from "@/components/ui/ui";
import TextSelect from "@/components/Custom/TextSelect";
import ColorSelect from "@/components/Colors/ColorSelect";
import { salePrice } from "@/pages/pos/posUtils";
import type { ProductWithRelations } from "@/services/productsService";
import {
  FONT_OPTIONS,
  TEXT_POSITIONS,
  type TextPosition,
} from "../lib/barcodeFormat";

function TextInputRow({
  draft,
  onDraftChange,
  placeholder,
  onCommit,
  onCancel,
}: {
  draft: string;
  onDraftChange: (v: string) => void;
  placeholder: string;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="relative min-w-0">
      <Input
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        placeholder={placeholder}
        maxLength={60}
        className="pl-[70px]"
      />
      <div className="absolute left-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
        <button
          type="button"
          onClick={onCommit}
          aria-label="معاينة النص على اللصاقة"
          title="معاينة النص على اللصاقة"
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Eye className="size-4" />
        </button>
        <button
          type="button"
          onClick={onCancel}
          aria-label="إلغاء النص"
          title="إلغاء النص"
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

function TextProps({
  font,
  onFontChange,
  size,
  onSizeInput,
  position,
  onPositionChange,
  color,
  onColorChange,
  posX,
  onPosXInput,
  posY,
  onPosYInput,
}: {
  font: string;
  onFontChange: (v: string) => void;
  size: number;
  onSizeInput: (v: string) => void;
  position: TextPosition;
  onPositionChange: (v: TextPosition) => void;
  color: string;
  onColorChange: (v: string) => void;
  posX: number;
  onPosXInput: (v: string) => void;
  posY: number;
  onPosYInput: (v: string) => void;
}) {
  return (
    <>
      <div>
        <label className="mb-1 block text-[11px] text-muted-foreground">
          الخط
        </label>
        <TextSelect
          items={FONT_OPTIONS.map((f) => ({ id: f, content: f, value: f }))}
          value={font}
          onItemChanged={(item) => onFontChange(item.value as string)}
        />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="mb-1 block text-[11px] text-muted-foreground">
            اللون
          </label>
          <ColorSelect
            value={color}
            onValueChange={(c) => onColorChange(c ?? color)}
            label="لون النص"
            allowNoColor={false}
            showLabel={false}
            boxWidth="100%"
            boxHeight={43}
            colorWidth="100%"
            colorHeight={23}
            triggerClassName="block w-full"
            fullWidth
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-muted-foreground">
            الحجم
          </label>
          <Input
            type="number"
            dir="ltr"
            min={6}
            max={48}
            value={size}
            onChange={(e) => onSizeInput(e.target.value)}
            className="w-full"
          />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-muted-foreground">
          الموقع
        </label>
        <TextSelect
          items={TEXT_POSITIONS.map((p) => ({
            id: p.value,
            content: p.label,
            value: p.value,
          }))}
          value={position}
          onItemChanged={(item) => onPositionChange(item.value as TextPosition)}
        />
      </div>
      <div className="grid grid-cols-2 gap-1.5" dir="ltr">
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">X</span>
          <Input
            type="number"
            dir="ltr"
            min={-300}
            max={300}
            value={posX}
            disabled={position !== 'custom'}
            onChange={(e) => onPosXInput(e.target.value)}
            className="w-full disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">Y</span>
          <Input
            type="number"
            dir="ltr"
            min={-300}
            max={300}
            value={posY}
            disabled={position !== 'custom'}
            onChange={(e) => onPosYInput(e.target.value)}
            className="w-full disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
      </div>
      {position === 'custom' ? (
        <p className="text-[11px] text-muted-foreground">
          {/* الموقع نسبة للصاقة من الزاوية اليسرى العلوية (X أفقي، Y عمودي). */}
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {/* اختر «مخصص» لتفعيل إحداثيات X و Y. */}
        </p>
      )}
    </>
  );
}

export function TabText({
  onCustomTextChange,
  selected,
  textColor,
  onTextColorChange,
  textFont,
  onTextFontChange,
  textSize,
  onTextSizeInput,
  textPosition,
  onTextPositionChange,
  textPosX,
  onTextPosXInput,
  textPosY,
  onTextPosYInput,
  textDraft,
  onTextDraftChange,
  onCommitText,
  onCancelText,
  textColor2,
  onTextColorChange2,
  textFont2,
  onTextFontChange2,
  textSize2,
  onTextSizeInput2,
  textPosition2,
  onTextPositionChange2,
  textPosX2,
  onTextPosXInput2,
  textPosY2,
  onTextPosYInput2,
  textDraft2,
  onTextDraftChange2,
  onCommitText2,
  onCancelText2,
}: {
  onCustomTextChange: (v: string) => void;
  selected: ProductWithRelations | null;
  textColor: string;
  onTextColorChange: (v: string) => void;
  textFont: string;
  onTextFontChange: (v: string) => void;
  textSize: number;
  onTextSizeInput: (v: string) => void;
  textPosition: TextPosition;
  onTextPositionChange: (v: TextPosition) => void;
  textPosX: number;
  onTextPosXInput: (v: string) => void;
  textPosY: number;
  onTextPosYInput: (v: string) => void;
  textDraft: string;
  onTextDraftChange: (v: string) => void;
  onCommitText: () => void;
  onCancelText: () => void;
  textColor2: string;
  onTextColorChange2: (v: string) => void;
  textFont2: string;
  onTextFontChange2: (v: string) => void;
  textSize2: number;
  onTextSizeInput2: (v: string) => void;
  textPosition2: TextPosition;
  onTextPositionChange2: (v: TextPosition) => void;
  textPosX2: number;
  onTextPosXInput2: (v: string) => void;
  textPosY2: number;
  onTextPosYInput2: (v: string) => void;
  textDraft2: string;
  onTextDraftChange2: (v: string) => void;
  onCommitText2: () => void;
  onCancelText2: () => void;
}) {
  const [expanded, setExpanded] = useState<1 | 2>(1);

  const groupHeader = (n: 1 | 2, title: string) => (
    <button
      type="button"
      onClick={() => setExpanded(n)}
      aria-expanded={expanded === n}
      className="group flex w-full items-center justify-between rounded-lg p-3 text-right transition-colors hover:bg-muted/60"
    >
      <span className="text-sm font-semibold text-foreground">{title}</span>
      <ChevronDown
        className={`h-4 w-4 shrink-0 text-muted-foreground transition-all duration-300 ease-in-out group-hover:scale-125 group-hover:text-foreground ${
          expanded === n ? "rotate-180" : ""
        }`}
      />
    </button>
  );

  const groupBody = (n: 1 | 2, content: React.ReactNode) => (
    <div
      className={`grid transition-all duration-300 ease-in-out ${
        expanded === n
          ? "grid-rows-[1fr] opacity-100"
          : "grid-rows-[0fr] opacity-0"
      }`}
    >
      <div className="min-h-0 overflow-hidden">
         <div className="space-y-2 px-3 pb-3 pt-1">{content}</div>
      </div>
    </div>
  );

  return (
    <div className="mt-5 space-y-2">
      <div className="rounded-lg border border-border">
        {groupHeader(1, "النص الأول")}
        {groupBody(
          1,
          <>
            <TextInputRow
              draft={textDraft}
              onDraftChange={onTextDraftChange}
              placeholder="مثال: 12.50 ر.س"
              onCommit={onCommitText}
              onCancel={onCancelText}
            />
            {selected && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    onCustomTextChange(selected.name);
                    onTextDraftChange(selected.name);
                  }}
                >
                  اسم المادة
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    const price = String(Number(salePrice(selected)).toFixed(2));
                    onCustomTextChange(price);
                    onTextDraftChange(price);
                  }}
                >
                  سعر البيع
                </Button>
              </div>
            )}
            <TextProps
              font={textFont}
              onFontChange={onTextFontChange}
              size={textSize}
              onSizeInput={onTextSizeInput}
              position={textPosition}
              onPositionChange={onTextPositionChange}
              color={textColor}
              onColorChange={onTextColorChange}
              posX={textPosX}
              onPosXInput={onTextPosXInput}
              posY={textPosY}
              onPosYInput={onTextPosYInput}
            />
          </>,
        )}
      </div>
      <div className="rounded-lg border border-border">
        {groupHeader(2, "النص الثاني")}
        {groupBody(
          2,
          <>
            <TextInputRow
              draft={textDraft2}
              onDraftChange={onTextDraftChange2}
              placeholder="مثال: خصم 20%"
              onCommit={onCommitText2}
              onCancel={onCancelText2}
            />
            <TextProps
              font={textFont2}
              onFontChange={onTextFontChange2}
              size={textSize2}
              onSizeInput={onTextSizeInput2}
              position={textPosition2}
              onPositionChange={onTextPositionChange2}
              color={textColor2}
              onColorChange={onTextColorChange2}
              posX={textPosX2}
              onPosXInput={onTextPosXInput2}
              posY={textPosY2}
              onPosYInput={onTextPosYInput2}
            />
          </>,
        )}
      </div>
    </div>
  );
}
