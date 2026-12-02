import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { Info, RefreshCw } from 'lucide-react';
import { Badge, Button } from '@/components/ui/ui';
import {
  BARCODE_POSITIONS,
  isEanFormat,
  type BarcodeFormat,
  type BarPosition,
  type TextPosition,
} from './lib/barcodeFormat';

export interface LabelSettings {
  fullValue: string;
  format: BarcodeFormat;
  barColor: string;
  bgColor: string;
  customText: string;
  textColor: string;
  textFont: string;
  textSize: number;
  textPosition: TextPosition;
  textPosX: number;
  textPosY: number;
  customText2: string;
  textColor2: string;
  textFont2: string;
  textSize2: number;
  textPosition2: TextPosition;
  textPosX2: number;
  textPosY2: number;
  barPosition: BarPosition;
  customPosition: boolean;
  customPosX: number;
  customPosY: number;
  barWidth: number;
  quietTop: number;
  quietBottom: number;
  quietLeft: number;
  quietRight: number;
}

function BarcodeSvg({
  value,
  format,
  width,
  height,
  lineColor,
  background,
  barWidth,
  quietTop,
  quietBottom,
  quietLeft,
  quietRight,
  fontSize = 12,
  refreshKey = 0,
}: {
  value: string;
  format: BarcodeFormat;
  width: number;
  height: number;
  lineColor: string;
  background: string;
  barWidth: number;
  quietTop: number;
  quietBottom: number;
  quietLeft: number;
  quietRight: number;
  fontSize?: number;
  refreshKey?: number;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren();
    if (format === 'qrcode') {
      if (!value.trim()) return;
      let cancelled = false;
      QRCode.toString(value, {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: lineColor, light: background },
      })
        .then((svg) => {
          if (cancelled || !ref.current) return;
          ref.current.innerHTML = svg;
          const inner = ref.current.querySelector('svg');
          if (inner) {
            inner.setAttribute('width', '100%');
            inner.setAttribute('height', '100%');
          }
        })
        .catch(() => {
          if (!cancelled && ref.current) ref.current.replaceChildren();
        });
      return () => {
        cancelled = true;
      };
    }
    try {
      const ean = isEanFormat(format);
      JsBarcode(el, value, {
        format,
        width: Math.max(1, Math.round(barWidth)),
        height,
        displayValue: ean,
        fontSize,
        textMargin: ean ? 1 : 0,
        margin: 0,
        marginTop: Math.max(0, Math.round(quietTop)),
        marginBottom: Math.max(0, Math.round(quietBottom)),
        marginLeft: Math.max(0, Math.round(quietLeft)),
        marginRight: Math.max(0, Math.round(quietRight)),
        lineColor,
        background,
      });
    } catch {
      el.replaceChildren();
    }
  }, [value, format, height, lineColor, background, width, fontSize, refreshKey, barWidth, quietTop, quietBottom, quietLeft, quietRight]);
  const ean = isEanFormat(format);
  return (
    <svg
      ref={ref}
      className={ean ? 'overflow-visible' : 'h-auto'}
      style={
        format === 'qrcode'
          ? { width: '100%', display: 'block' }
          : ean
            ? { maxWidth: width, display: 'block' }
            : { maxWidth: '100%', display: 'block' }
      }
    />
  );
}

// اللصاقة نفسها — تُستخدم للمعاينة الحية ولورقة الطباعة
export function LabelTile({
  settings,
  labelW,
  labelH,
  barcodeW,
  barcodeH,
  textSizePx,
  textSizePx2,
  codeTextSizePx,
  eanFontSizePx,
  refreshKey = 0,
  offsetScale = 1,
  barWidthPx,
}: {
  settings: LabelSettings;
  labelW: number;
  labelH: number;
  barcodeW: number;
  barcodeH: number;
  textSizePx: number;
  textSizePx2: number;
  codeTextSizePx: number;
  eanFontSizePx: number;
  refreshKey?: number;
  offsetScale?: number;
  barWidthPx?: number;
}) {
  const ean = isEanFormat(settings.format);
  const pos = BARCODE_POSITIONS.find((p) => p.value === settings.barPosition)!;
  const rowLayout = settings.textPosition === 'right' || settings.textPosition === 'left';
  const rowLayout2 = settings.textPosition2 === 'right' || settings.textPosition2 === 'left';
  const tx = (v: number) => Math.round(v * offsetScale);
  const moduleWidth = Math.max(1, Math.round((barWidthPx ?? settings.barWidth) * offsetScale));
  const text =
    settings.textPosition !== 'custom' && settings.customText.trim() !== '' ? (
      <div
        dir="ltr"
        className={`truncate text-center font-bold ${rowLayout ? 'min-w-0 flex-1' : 'w-full'}`}
        style={{
          color: settings.textColor,
          fontFamily: settings.textFont,
          fontSize: `${textSizePx}px`,
          transform: `translate(${tx(settings.textPosX)}px, ${tx(settings.textPosY)}px)`,
        }}
      >
        {settings.customText}
      </div>
    ) : null;
  const text2 =
    settings.textPosition2 !== 'custom' && settings.customText2.trim() !== '' ? (
      <div
        dir="ltr"
        className={`truncate text-center font-bold ${rowLayout2 ? 'min-w-0 flex-1' : 'w-full'}`}
        style={{
          color: settings.textColor2,
          fontFamily: settings.textFont2,
          fontSize: `${textSizePx2}px`,
          transform: `translate(${tx(settings.textPosX2)}px, ${tx(settings.textPosY2)}px)`,
        }}
      >
        {settings.customText2}
      </div>
    ) : null;
  const customText =
    settings.textPosition === 'custom' && settings.customText.trim() !== '' ? (
      <div
        dir="ltr"
        className="absolute z-10 truncate font-bold"
        style={{
          left: tx(settings.textPosX),
          top: tx(settings.textPosY),
          maxWidth: labelW - 6,
          color: settings.textColor,
          fontFamily: settings.textFont,
          fontSize: `${textSizePx}px`,
        }}
      >
        {settings.customText}
      </div>
    ) : null;
  const customText2 =
    settings.textPosition2 === 'custom' && settings.customText2.trim() !== '' ? (
      <div
        dir="ltr"
        className="absolute z-10 truncate font-bold"
        style={{
          left: tx(settings.textPosX2),
          top: tx(settings.textPosY2),
          maxWidth: labelW - 6,
          color: settings.textColor2,
          fontFamily: settings.textFont2,
          fontSize: `${textSizePx2}px`,
        }}
      >
        {settings.customText2}
      </div>
    ) : null;

  const barcodeBlock = (
    <div className="flex flex-col items-center" style={{ width: barcodeW }}>
      <div className="flex w-full justify-center">
        <BarcodeSvg
          value={settings.fullValue}
          format={settings.format}
          width={barcodeW}
          height={barcodeH}
          lineColor={settings.barColor}
          background={settings.bgColor}
          barWidth={moduleWidth}
          quietTop={settings.quietTop}
          quietBottom={settings.quietBottom}
          quietLeft={settings.quietLeft}
          quietRight={settings.quietRight}
          fontSize={eanFontSizePx}
          refreshKey={refreshKey}
        />
      </div>
      {!ean && (
        <div
          dir="ltr"
          className="w-full truncate text-center font-mono font-bold"
          style={{ fontSize: `${codeTextSizePx}px`, color: '#000000' }}
        >
          {settings.fullValue}
        </div>
      )}
    </div>
  );

  const topTexts = (
    <>
      {settings.textPosition === 'top' && text}
      {settings.textPosition2 === 'top' && text2}
    </>
  );
  const bottomTexts = (
    <>
      {settings.textPosition === 'bottom' && text}
      {settings.textPosition2 === 'bottom' && text2}
    </>
  );
  const rightTexts = (
    <>
      {settings.textPosition === 'right' && text}
      {settings.textPosition2 === 'right' && text2}
    </>
  );
  const leftTexts = (
    <>
      {settings.textPosition === 'left' && text}
      {settings.textPosition2 === 'left' && text2}
    </>
  );
  const hasSideText =
    settings.textPosition === 'right' ||
    settings.textPosition === 'left' ||
    settings.textPosition2 === 'right' ||
    settings.textPosition2 === 'left';

  return (
    <div
      dir="rtl"
      className="relative flex border border-dashed border-gray-400 p-2"
      style={{
        minWidth: `${labelW}px`,
        minHeight: `${labelH}px`,
        background: settings.bgColor,
      }}
    >
      {customText}
      {customText2}
      <div
        className="flex w-full"
        style={{
          justifyContent: pos.h,
          alignItems: pos.v,
          ...(settings.customPosition
            ? { transform: `translate(${settings.customPosX}px, ${settings.customPosY}px)` }
            : {}),
        }}
      >
        <div className="flex flex-col gap-1" style={hasSideText ? undefined : { width: barcodeW }}>
          {topTexts}
          {hasSideText ? (
            <div className="flex max-w-full items-center gap-1">
              {rightTexts}
              {barcodeBlock}
              {leftTexts}
            </div>
          ) : (
            barcodeBlock
          )}
          {bottomTexts}
        </div>
      </div>
    </div>
  );
}

export function CardBarcode({
  fullValue,
  sizeLabel,
  labelW,
  labelH,
  barcodeW,
  barcodeH,
  textSize,
  textSize2,
  eanFontSizePx,
  previewKey,
  onRefresh,
  onLayoutHint,
  settings,
  valid,
  currentValue,
  barWidth,
}: {
  fullValue: string;
  sizeLabel: string;
  labelW: number;
  labelH: number;
  barcodeW: number;
  barcodeH: number;
  textSize: number;
  textSize2: number;
  eanFontSizePx: number;
  previewKey: number;
  onRefresh: () => void;
  onLayoutHint: () => void;
  settings: LabelSettings;
  valid: { ok: boolean; message: string };
  currentValue: string;
  barWidth: number;
}) {
  return (
    <div id="CardBarcode" className="flex h-full min-h-0 flex-col p-5">
      {fullValue === '' ? (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto">
          <p className="py-10 text-sm text-muted-foreground">اختر مادة أو أدخل قيمة لعرض الباركود.</p>
        </div>
      ) : (
        <>
          <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Badge tone="default">حجم اللصاقة: {sizeLabel} ({labelW}×{labelH}px)</Badge>
              <button
                type="button"
                onClick={onLayoutHint}
                title="حول تخطيط الورقة"
                aria-label="حول تخطيط الورقة"
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>
            <Button type="button" variant="outline" className="h-7 px-2 text-[11px]" onClick={onRefresh}>
              <RefreshCw className="ml-1 h-3.5 w-3.5" />
              تحديث المعاينة
            </Button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto">
            <LabelTile
              settings={settings}
              labelW={Math.round(labelW * 1.25)}
              labelH={Math.round(labelH * 1.25)}
              barcodeW={Math.round(barcodeW * 1.25)}
              barcodeH={Math.round(barcodeH * 1.1)}
              textSizePx={textSize + 2}
              textSizePx2={textSize2 + 2}
              codeTextSizePx={12}
              eanFontSizePx={eanFontSizePx}
              refreshKey={previewKey}
              offsetScale={1.25}
              barWidthPx={barWidth}
            />
          {/* </div>
          <div className="mt-3 shrink-0 space-y-1 border-t border-border pt-3 text-xs text-muted-foreground"> */}
            {!valid.ok && currentValue.trim() !== '' && <p className="font-semibold text-destructive">{valid.message}</p>}
          </div>
        </>
      )}
    </div>
  );
}