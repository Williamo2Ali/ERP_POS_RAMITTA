import { Input } from '@/components/ui/ui';
import Toggle from '@/components/ui/Toggle';
import TextSelect from '@/components/Custom/TextSelect';
import { SCALES, type ScaleId } from '../lib/barcodeFormat';

export function TabDimensions({
  scaleId,
  onScaleChange,
  onLabelWInput,
  onLabelHInput,
  labelWInput,
  labelHInput,
  barWidth,
  onBarWidthInput,
  barHeightMode,
  onBarHeightModeChange,
  onBarHeightPxInput,
  barHeightInput,
  barcodeH,
  quietTop,
  onQuietTopInput,
  quietBottom,
  onQuietBottomInput,
  quietLeft,
  onQuietLeftInput,
  quietRight,
  onQuietRightInput,
}: {
  scaleId: ScaleId;
  onScaleChange: (id: ScaleId) => void;
  onLabelWInput: (v: string) => void;
  onLabelHInput: (v: string) => void;
  labelWInput: string;
  labelHInput: string;
  barWidth: number;
  onBarWidthInput: (v: string) => void;
  barHeightMode: 'auto' | 'custom';
  onBarHeightModeChange: (m: 'auto' | 'custom') => void;
  onBarHeightPxInput: (v: string) => void;
  barHeightInput: string;
  barcodeH: number;
  quietTop: number;
  onQuietTopInput: (v: string) => void;
  quietBottom: number;
  onQuietBottomInput: (v: string) => void;
  quietLeft: number;
  onQuietLeftInput: (v: string) => void;
  quietRight: number;
  onQuietRightInput: (v: string) => void;
}) {
  return (
    <div className="space-y-4 mt-3">
      <div>
        <label className="mb-1 block text-sm text-muted-foreground">نمط حجم اللصاقة</label>
        <TextSelect
          items={[
            ...SCALES.map((s) => ({
              id: s.id,
              content: `${s.label} (${s.w}×${s.h}px)`,
              value: s.id,
            })),
            { id: 'custom', content: 'مخصص (إدخال يدوي)', value: 'custom' },
          ]}
          value={scaleId}
          onItemChanged={(item) => onScaleChange(item.value as ScaleId)}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] text-muted-foreground">العرض (px)</label>
          <Input
            type="number"
            dir="ltr"
            min={80}
            max={600}
            value={labelWInput}
            onChange={(e) => onLabelWInput(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-muted-foreground">الارتفاع (px)</label>
          <Input
            type="number"
            dir="ltr"
            min={60}
            max={400}
            value={labelHInput}
            onChange={(e) => onLabelHInput(e.target.value)}
          />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-muted-foreground">عرض عمود الباركود (px)</label>
        <Input
          type="number"
          dir="ltr"
          min={1}
          max={5}
          value={barWidth}
          onChange={(e) => onBarWidthInput(e.target.value)}
          className="w-full"
        />
      </div>
      <div>
        <Toggle
          className="w-full"
          checked={barHeightMode === 'custom'}
          onChange={(v) => onBarHeightModeChange(v ? 'custom' : 'auto')}
          label={
            barHeightMode === 'custom'
              ? 'ارتفاع الأعمدة - ارتفاع مخصص بالبكسل'
              : 'ارتفاع الأعمدة - ارتفاع تلقائي حسب اللصاقة'
          }
        />
        <Input
          type="number"
          dir="ltr"
          min={12}
          max={220}
          value={barHeightMode === 'auto' ? barcodeH : barHeightInput}
          disabled={barHeightMode === 'auto'}
          onChange={(e) => onBarHeightPxInput(e.target.value)}
          className="mt-2 w-full"
        />
      </div>
      <div>
        <label className="mb-1 block text-sm text-muted-foreground">الهوامش</label>
        <div className="grid grid-cols-4 gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-muted-foreground">هامش أيمن</label>
            <Input
              type="number"
              dir="ltr"
              min={0}
              max={60}
              value={quietRight}
              onChange={(e) => onQuietRightInput(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-muted-foreground">هامش أيسر</label>
            <Input
              type="number"
              dir="ltr"
              min={0}
              max={60}
              value={quietLeft}
              onChange={(e) => onQuietLeftInput(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-muted-foreground">هامش علوي</label>
            <Input
              type="number"
              dir="ltr"
              min={0}
              max={60}
              value={quietTop}
              onChange={(e) => onQuietTopInput(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-muted-foreground">هامش سفلي</label>
            <Input
              type="number"
              dir="ltr"
              min={0}
              max={60}
              value={quietBottom}
              onChange={(e) => onQuietBottomInput(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}