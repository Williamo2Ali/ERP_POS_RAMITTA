import { Dices } from 'lucide-react';
import { Badge, Button, Input } from '@/components/ui/ui';
import Toggle from '@/components/ui/Toggle';
import TextSelect from '@/components/Custom/TextSelect';
import ProductAutoSelect from '@/components/Custom/ProductAutoSelect';
import type { ProductWithRelations } from '@/services/productsService';
import { FORMAT_OPTIONS, NEEDS_CHECK, type BarcodeFormat } from '../lib/barcodeFormat';

export function TabBarcode({
  onPick,
  onClear,
  value,
  format,
  maxLen,
  editable,
  onEditableChange,
  onValueChange,
  onRandom,
  onFormatChange,
  selected,
  copies,
  onCopiesInput,
}: {
  onPick: (p: ProductWithRelations) => void;
  onClear: () => void;
  value: string;
  format: BarcodeFormat;
  maxLen: number;
  editable: boolean;
  onEditableChange: (v: boolean) => void;
  onValueChange: (v: string) => void;
  onRandom: () => void;
  onFormatChange: (f: BarcodeFormat) => void;
  selected: ProductWithRelations | null;
  copies: number;
  onCopiesInput: (v: string) => void;
}) {
  const needsCheck = NEEDS_CHECK.includes(format);
  const dataLen = needsCheck ? (format === 'upce' ? 6 : maxLen - 1) : maxLen;
  // في وضع الإدخال اليدوي تُحذف الأنواع التي تحتاج خانة تحقق (تُعتمد قيمتها كما تُكتب)
  const availableFormats = editable ? FORMAT_OPTIONS.filter((fo) => !NEEDS_CHECK.includes(fo.value)) : FORMAT_OPTIONS;
  return (
    <div className="space-y-3">
      <div className="mt-5">
        <ProductAutoSelect value={selected} onSelect={onPick} onClear={onClear} multiSelect={false} placeholder="اختيار مادة من الفهرس المحلي..." />
      </div>

      <div className="pt-3">
        <label className="mb-1 block text-sm text-muted-foreground">
          قيمة الباركود {needsCheck && `(${dataLen} رقماً + رقم تحقق)`}
        </label>
        <div className="flex gap-2">
          <Input
            dir="ltr"
            value={value}
            readOnly={!editable}
            inputMode={needsCheck ? 'numeric' : 'text'}
            maxLength={maxLen}
            onChange={(e) => onValueChange(e.target.value)}
            placeholder={needsCheck ? '0-9 فقط' : 'الكود'}
            className="min-w-0 flex-1 font-mono text-center read-only:cursor-not-allowed read-only:opacity-70"
          />
          <Button type="button" variant="outline" className="shrink-0 px-3" title="توليد عشوائي" onClick={onRandom}>
            <Dices className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-sm text-muted-foreground">نوع الباركود</label>
        <TextSelect
          className="w-full"
          items={availableFormats.map((fo) => ({
            id: fo.value,
            content: fo.label,
            value: fo.value,
          }))}
          value={format}
          onItemChanged={(item) => onFormatChange(item.value as BarcodeFormat)}
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          {availableFormats.find((fo) => fo.value === format)?.hint}
        </p>
      </div>

      {selected && (
        <Badge className="max-w-full">
          <span className="truncate">{selected.name}</span>
        </Badge>
      )}

      <div className="border-t border-border pt-3">
        <Toggle
          checked={editable}
          onChange={onEditableChange}
          label="إدخال يدوي"
          description="السماح بكتابة قيمة الباركود يدوياً — عند الإيقاف تُضبط القيمة تلقائياً فقط (من المادة أو التوليد)."
        />
      </div>

      <div>
        <label className="mb-1 block text-sm text-muted-foreground">عدد الملصقات</label>
        <Input
          type="number"
          dir="ltr"
          min={1}
          max={200}
          value={copies}
          onChange={(e) => onCopiesInput(e.target.value)}
          className="w-full"
        />
      </div>
    </div>
  );
}