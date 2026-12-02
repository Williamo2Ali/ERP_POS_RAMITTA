import { Barcode, Palette, Ruler, Type } from 'lucide-react';
import { Tabs } from '@/components/ui/Tabs';
import { TabBarcode } from './Tabs/TabBarcode';
import { TabAppearance } from './Tabs/TabAppearance';
import { TabDimensions } from './Tabs/TabDimensions';
import { TabText } from './Tabs/TabText';
import type { BarcodeWorkspace } from './lib/useBarcodeWorkspace';

export function CardProps({ ws }: { ws: BarcodeWorkspace }) {
  return (
    <div id="CardProps" className="flex h-full min-h-0 flex-col overflow-y-auto p-4">
      <Tabs
        tabs={[
          {
            id: 'general',
            label: 'الباركود',
            icon: <Barcode className="h-3.5 w-3.5" />,
            content: (
              <TabBarcode
                onPick={ws.onPick}
                onClear={ws.onClearSelected}
                value={ws.value}
                format={ws.format}
                maxLen={ws.maxLen}
                editable={ws.editable}
                onEditableChange={ws.onEditableChange}
                onValueChange={ws.onValueChange}
                onRandom={ws.onRandom}
                onFormatChange={ws.onFormatChange}
                selected={ws.selected}
                copies={ws.copies}
                onCopiesInput={ws.onCopiesInput}
              />
            ),
          },
          {
            id: 'appearance',
            label: 'المظهر',
            icon: <Palette className="h-3.5 w-3.5" />,
            content: (
              <TabAppearance
                barColor={ws.barColor}
                onBarColorChange={ws.onBarColorChange}
                bgColor={ws.bgColor}
                onBgColorChange={ws.onBgColorChange}
                barPosition={ws.barPosition}
                onBarPositionChange={ws.onBarPositionChange}
                customPosition={ws.customPosition}
                onCustomPositionChange={ws.onCustomPositionChange}
                customPosX={ws.customPosX}
                onCustomPosXInput={ws.onCustomPosXInput}
                customPosY={ws.customPosY}
                onCustomPosYInput={ws.onCustomPosYInput}
              />
            ),
          },
          {
            id: 'layout',
            label: 'المقاسات',
            icon: <Ruler className="h-3.5 w-3.5" />,
            content: (
              <TabDimensions
                scaleId={ws.scaleId}
                onScaleChange={ws.onScaleChange}
                onLabelWInput={ws.onLabelWInput}
                onLabelHInput={ws.onLabelHInput}
                labelWInput={ws.labelWInput}
                labelHInput={ws.labelHInput}
                barWidth={ws.barWidth}
                onBarWidthInput={ws.onBarWidthInput}
                barHeightMode={ws.barHeightMode}
                onBarHeightModeChange={ws.onBarHeightModeChange}
                onBarHeightPxInput={ws.onBarHeightPxInput}
                barHeightInput={ws.barHeightInput}
                barcodeH={ws.barcodeH}
                quietTop={ws.quietTop}
                onQuietTopInput={ws.onQuietTopInput}
                quietBottom={ws.quietBottom}
                onQuietBottomInput={ws.onQuietBottomInput}
                quietLeft={ws.quietLeft}
                onQuietLeftInput={ws.onQuietLeftInput}
                quietRight={ws.quietRight}
                onQuietRightInput={ws.onQuietRightInput}
              />
            ),
          },
          {
            id: 'text',
            label: 'النصوص',
            icon: <Type className="h-3.5 w-3.5" />,
            content: (
              <TabText
                onCustomTextChange={ws.onCustomTextChange}
                selected={ws.selected}
                textColor={ws.textColor}
                onTextColorChange={ws.onTextColorChange}
                textFont={ws.textFont}
                onTextFontChange={ws.onTextFontChange}
                textSize={ws.textSize}
                onTextSizeInput={ws.onTextSizeInput}
                textPosition={ws.textPosition}
                onTextPositionChange={ws.onTextPositionChange}
                textPosX={ws.textPosX}
                onTextPosXInput={ws.onTextPosXInput}
                textPosY={ws.textPosY}
                onTextPosYInput={ws.onTextPosYInput}
                textDraft={ws.textDraft}
                onTextDraftChange={ws.onTextDraftChange}
                onCommitText={ws.onCommitText}
                onCancelText={ws.onCancelText}
                textColor2={ws.textColor2}
                onTextColorChange2={ws.onTextColorChange2}
                textFont2={ws.textFont2}
                onTextFontChange2={ws.onTextFontChange2}
                textSize2={ws.textSize2}
                onTextSizeInput2={ws.onTextSizeInput2}
                textPosition2={ws.textPosition2}
                onTextPositionChange2={ws.onTextPositionChange2}
                textPosX2={ws.textPosX2}
                onTextPosXInput2={ws.onTextPosXInput2}
                textPosY2={ws.textPosY2}
                onTextPosYInput2={ws.onTextPosYInput2}
                textDraft2={ws.textDraft2}
                onTextDraftChange2={ws.onTextDraftChange2}
                onCommitText2={ws.onCommitText2}
                onCancelText2={ws.onCancelText2}
              />
            ),
          },
        ]}
      />
    </div>
  );
}