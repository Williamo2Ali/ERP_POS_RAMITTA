import { Printer, RotateCcw } from 'lucide-react';
import { Button, Card } from '@/components/ui/ui';
import { CardProps } from './CardProps';
import { CardBarcode, LabelTile } from './CardBarcode';
import { useBarcodeWorkspace } from './lib/useBarcodeWorkspace';

export function PageBarcode() {
  const ws = useBarcodeWorkspace();

  return (
    <>
      <div dir="rtl" className="no-print flex h-full min-h-0 flex-col gap-3 overflow-hidden p-2">
        <div className="flex shrink-0 items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">مصمم الباركود واللصاقات</h1>
            <p className="text-sm text-muted-foreground">
              تصميم مرن للصاقات الباركود من الفهرس المحلي، بألوان وأحجام ونصوص مخصصة، جاهزة للطباعة.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" className="gap-2" onClick={ws.onReset}>
              <RotateCcw className="h-4 w-4" />
              جديد
            </Button>
            
            <Button className="gap-2" disabled={!ws.ready} onClick={ws.print}>
              <Printer className="h-4 w-4" />
              معاينة وطباعة الملصقات ({ws.copies})
            </Button>
          </div>
        </div>

        <Card className="grid min-h-0 flex-1 gap-0 overflow-hidden p-0 lg:grid-cols-5">
          <div className="flex min-h-0 flex-col border-b border-border lg:col-span-2 lg:border-b-0 lg:border-e">
            <CardProps ws={ws} />
          </div>
          <div className="flex min-h-0 flex-col bg-muted/40 lg:col-span-3">
            <CardBarcode
            fullValue={ws.fullValue}
            sizeLabel={ws.sizeLabel}
            labelW={ws.labelW}
            labelH={ws.labelH}
            barcodeW={ws.barcodeW}
            barcodeH={ws.barcodeH}
            textSize={ws.textSize}
            textSize2={ws.textSize2}
            eanFontSizePx={ws.eanFontSizePx}
            previewKey={ws.previewKey}
            onRefresh={ws.onRefresh}
            onLayoutHint={ws.onLayoutHint}
            settings={ws.settings}
            valid={ws.valid}
            currentValue={ws.currentValue}
            barWidth={ws.printBarWidth}
            />
          </div>
        </Card>
      </div>

      {ws.printing && (
        <div id="printable-area" className="fixed inset-0 z-50 bg-white text-black">
          <div className="mx-auto" style={{ width: '794px' }}>
            <div className="grid p-1" style={{ gridTemplateColumns: `repeat(${ws.cols}, minmax(0, 1fr))`, gap: '0px' }}>
              {ws.labels.map((_, i) => (
                <LabelTile
                  key={i}
                  settings={ws.settings}
                  labelW={ws.labelW}
                  labelH={ws.labelH}
                  barcodeW={ws.barcodeW}
                  barcodeH={ws.barcodeH}
                  textSizePx={ws.printTextSize}
                  textSizePx2={ws.printTextSize2}
                  codeTextSizePx={ws.printCodeSize}
                  eanFontSizePx={ws.eanFontSizePx}
                  refreshKey={ws.previewKey}
                  barWidthPx={ws.printBarWidth}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}