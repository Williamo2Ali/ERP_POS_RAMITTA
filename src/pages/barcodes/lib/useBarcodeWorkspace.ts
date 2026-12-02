import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/ui/Toasts';
import type { ProductWithRelations } from '@/services/productsService';
import {
  NEEDS_CHECK,
  SCALES,
  clampInt,
  computeFullValue,
  detectBarcodeFormat,
  inputMaxLength,
  validateFormat,
  type BarcodeFormat,
  type BarPosition,
  type ScaleId,
  type TextPosition,
} from '../lib/barcodeFormat';
import type { LabelSettings } from '../CardBarcode';

export interface BarcodeWorkspace {
  ready: boolean;
  copies: number;
  printing: boolean;
  print: () => void;
  onReset: () => void;

  selected: ProductWithRelations | null;
  onPick: (p: ProductWithRelations) => void;
  onClearSelected: () => void;

  value: string;
  maxLen: number;
  editable: boolean;
  onEditableChange: (v: boolean) => void;
  onValueChange: (v: string) => void;
  onRandom: () => void;
  format: BarcodeFormat;
  onFormatChange: (f: BarcodeFormat) => void;

  barColor: string;
  onBarColorChange: (v: string) => void;
  bgColor: string;
  onBgColorChange: (v: string) => void;
  barHeightMode: 'auto' | 'custom';
  onBarHeightModeChange: (m: 'auto' | 'custom') => void;
  barHeightPx: number;
  onBarHeightPxInput: (v: string) => void;
  barHeightInput: string;
  barcodeH: number;
  barPosition: BarPosition;
  onBarPositionChange: (v: BarPosition) => void;
  customPosition: boolean;
  onCustomPositionChange: (v: boolean) => void;
  customPosX: number;
  onCustomPosXInput: (v: string) => void;
  customPosY: number;
  onCustomPosYInput: (v: string) => void;

  scaleId: ScaleId;
  onScaleChange: (id: ScaleId) => void;
  labelW: number;
  onLabelWInput: (v: string) => void;
  labelH: number;
  onLabelHInput: (v: string) => void;
  labelWInput: string;
  labelHInput: string;
  barWidth: number;
  onBarWidthInput: (v: string) => void;
  quietTop: number;
  onQuietTopInput: (v: string) => void;
  quietBottom: number;
  onQuietBottomInput: (v: string) => void;
  quietLeft: number;
  onQuietLeftInput: (v: string) => void;
  quietRight: number;
  onQuietRightInput: (v: string) => void;
  onCopiesInput: (v: string) => void;
  cols: number;

  customText: string;
  onCustomTextChange: (v: string) => void;
  onClearText: () => void;
  textDraft: string;
  onTextDraftChange: (v: string) => void;
  onCommitText: () => void;
  onCancelText: () => void;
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
  customText2: string;
  onCustomTextChange2: (v: string) => void;
  onClearText2: () => void;
  textDraft2: string;
  onTextDraftChange2: (v: string) => void;
  onCommitText2: () => void;
  onCancelText2: () => void;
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

  fullValue: string;
  valid: { ok: boolean; message: string };
  currentValue: string;
  needsCheck: boolean;
  sizeLabel: string;
  barcodeW: number;
  eanFontSizePx: number;
  previewKey: number;
  onRefresh: () => void;
  onLayoutHint: () => void;
  settings: LabelSettings;
  labels: number[];
  printTextSize: number;
  printTextSize2: number;
  printCodeSize: number;
  printBarWidth: number;
}

export function useBarcodeWorkspace(): BarcodeWorkspace {
  const toast = useToast();

  const [selected, setSelected] = useState<ProductWithRelations | null>(null);
  const [value, setValue] = useState('');
  const [editable, setEditable] = useState(false);
  const [format, setFormat] = useState<BarcodeFormat>('code128');
  const [copies, setCopies] = useState(24);
  const [printing, setPrinting] = useState(false);

  const [barColor, setBarColor] = useState('#000000');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [scaleId, setScaleId] = useState<ScaleId>('m');
  const [customW, setCustomW] = useState(240);
  const [customH, setCustomH] = useState(150);
  const [customWInput, setCustomWInput] = useState('240');
  const [customHInput, setCustomHInput] = useState('150');
  const [barWidth, setBarWidth] = useState(2);
  const [quietTop, setQuietTop] = useState(0);
  const [quietBottom, setQuietBottom] = useState(0);
  const [quietLeft, setQuietLeft] = useState(10);
  const [quietRight, setQuietRight] = useState(10);

  const [customText, setCustomText] = useState('');
  const [textColor, setTextColor] = useState('#000000');
  const [textFont, setTextFont] = useState('Cairo');
  const [textSize, setTextSize] = useState(12);
  const [textPosition, setTextPosition] = useState<TextPosition>('bottom');
  const [customText2, setCustomText2] = useState('');
  const [textColor2, setTextColor2] = useState('#000000');
  const [textFont2, setTextFont2] = useState('Cairo');
  const [textSize2, setTextSize2] = useState(12);
  const [textPosition2, setTextPosition2] = useState<TextPosition>('top');
  const [textDraft, setTextDraft] = useState('');
  const [textDraft2, setTextDraft2] = useState('');
  const [textPosX, setTextPosX] = useState(0);
  const [textPosY, setTextPosY] = useState(0);
  const [textPosX2, setTextPosX2] = useState(0);
  const [textPosY2, setTextPosY2] = useState(0);
  const [barPosition, setBarPosition] = useState<BarPosition>('middle-center');
  const [customPosition, setCustomPosition] = useState(false);
  const [customPosX, setCustomPosX] = useState(0);
  const [customPosY, setCustomPosY] = useState(0);
  const [barHeightMode, setBarHeightMode] = useState<'auto' | 'custom'>('auto');
  const [barHeightPx, setBarHeightPx] = useState(50);
  const [barHeightInput, setBarHeightInput] = useState('50');
  const [previewKey, setPreviewKey] = useState(0);

  useEffect(() => {
    const onAfter = () => setPrinting(false);
    window.addEventListener('afterprint', onAfter);
    return () => window.removeEventListener('afterprint', onAfter);
  }, []);

  const maxLen = inputMaxLength(format);
  const fullValue = computeFullValue(format, value);
  const valid = validateFormat(format, value);
  const needsCheck = NEEDS_CHECK.includes(format);

  const preset = SCALES.find((s) => s.id === scaleId);
  const isCustomSize = scaleId === 'custom';
  const sizeLabel = isCustomSize ? 'مخصص' : (preset?.label ?? 'متوسطة');

  const parsedW = parseInt(customWInput, 10);
  const parsedH = parseInt(customHInput, 10);

  const labelW = isCustomSize
    ? Number.isNaN(parsedW)
      ? customW
      : clampInt(parsedW, 80, 600)
    : (preset?.w ?? 240);
  const labelH = isCustomSize
    ? Number.isNaN(parsedH)
      ? customH
      : clampInt(parsedH, 60, 400)
    : (preset?.h ?? 150);
  const sizeFactor = labelW / 240; // نسب المقاس إلى الحجم المتوسط
  const barcodeW = Math.max(100, labelW - 30);
  const barcodeH =
    barHeightMode === 'auto'
      ? Math.max(20, Math.round(50 * sizeFactor))
      : Math.max(12, Math.round(barHeightPx));
  const printTextSize = Math.max(8, Math.round(textSize * sizeFactor));
  const printTextSize2 = Math.max(8, Math.round(textSize2 * sizeFactor));
  const printCodeSize = Math.max(10, Math.round(12 * sizeFactor));
  const printBarWidth = clampInt(Math.round(barWidth * sizeFactor), 1, 8);
  const eanFontSizePx = Math.max(11, Math.round(14 * sizeFactor));
  const cols = Math.max(1, Math.min(10, Math.floor(794 / labelW)));

  const labels = useMemo(
    () => Array.from({ length: Math.max(1, Math.min(200, copies)) }, (_, i) => i),
    [copies]
  );

  const settings: LabelSettings = {
    fullValue,
    format,
    barColor,
    bgColor,
    customText,
    textColor,
    textFont,
    textSize,
    textPosition,
    textPosX,
    textPosY,
    customText2,
    textColor2,
    textFont2,
    textSize2,
    textPosition2,
    textPosX2,
    textPosY2,
    barPosition,
    customPosition,
    customPosX,
    customPosY,
    barWidth,
    quietTop,
    quietBottom,
    quietLeft,
    quietRight,
  };

  const handleValueChange = (v: string) => {
    const cleaned = needsCheck ? v.replace(/\D/g, '') : v;
    setValue(cleaned.slice(0, maxLen));
  };

  const handleFormatChange = (f: BarcodeFormat) => {
    setFormat(f);
    // تفريغ قيمة الباركود عند تغيير النوع كي لا تبقى قيمة غير صالحة للنوع الجديد
    setValue('');
  };

  const handleEditableChange = (v: boolean) => {
    setEditable(v);
    // في وضع الإدخال اليدوي لا تتوفر الأنواع التي تحتاج خانة تحقق — ننتقل إلى Code 128
    if (v && NEEDS_CHECK.includes(format)) {
      setFormat('code128');
      setValue('');
    }
  };

  const handleScaleChange = (id: ScaleId) => {
    setScaleId(id);
    const p = SCALES.find((s) => s.id === id);
    if (p) {
      setCustomW(p.w);
      setCustomH(p.h);
      setCustomWInput(String(p.w));
      setCustomHInput(String(p.h));
    }
  };

  // يُبقي القيمة النصية كما كتبها المستخدم (يسمح بالحذف والإعادة) ويحدّث الرقم الصالح فقط
  const handleLabelWInput = (v: string) => {
    setCustomWInput(v);
    setScaleId('custom');
    const n = parseInt(v, 10);
    if (!Number.isNaN(n)) setCustomW(clampInt(n, 80, 600));
  };

  const handleLabelHInput = (v: string) => {
    setCustomHInput(v);
    setScaleId('custom');
    const n = parseInt(v, 10);
    if (!Number.isNaN(n)) setCustomH(clampInt(n, 60, 400));
  };

  const handleBarWidthInput = (v: string) => {
    const n = parseInt(v, 10);
    setBarWidth(Number.isNaN(n) ? barWidth : clampInt(n, 1, 5));
  };
  const handleQuiet = (setter: (n: number) => void, prev: number) => (v: string) => {
    const n = parseInt(v, 10);
    setter(Number.isNaN(n) ? prev : clampInt(n, 0, 60));
  };
  const handleQuietTopInput = handleQuiet(setQuietTop, quietTop);
  const handleQuietBottomInput = handleQuiet(setQuietBottom, quietBottom);
  const handleQuietLeftInput = handleQuiet(setQuietLeft, quietLeft);
  const handleQuietRightInput = handleQuiet(setQuietRight, quietRight);
  const handleCopiesInput = (v: string) => setCopies(Math.max(1, Math.min(200, parseInt(v) || 1)));
  const handleBarHeightModeChange = (m: 'auto' | 'custom') => {
    setBarHeightMode(m);
    if (m === 'custom') setBarHeightInput(String(barHeightPx));
  };
  const handleBarHeightPxInput = (v: string) => {
    setBarHeightMode('custom');
    setBarHeightInput(v);
    const n = parseInt(v, 10);
    if (!Number.isNaN(n)) setBarHeightPx(clampInt(n, 12, 220));
  };
  const handleTextSizeInput = (v: string) => setTextSize(Math.max(6, Math.min(48, parseInt(v) || 12)));
  const handleTextSizeInput2 = (v: string) => setTextSize2(Math.max(6, Math.min(48, parseInt(v) || 12)));

  const handleCustomPosXInput = (v: string) => {
    const n = parseInt(v);
    setCustomPosX(Number.isNaN(n) ? customPosX : clampInt(n, -300, 300));
  };
  const handleTextPos = (setter: (n: number) => void, prev: number) => (v: string) => {
    const n = parseInt(v, 10);
    setter(Number.isNaN(n) ? prev : clampInt(n, -300, 300));
  };
  const handleTextPosXInput = handleTextPos(setTextPosX, textPosX);
  const handleTextPosYInput = handleTextPos(setTextPosY, textPosY);
  const handleTextPosXInput2 = handleTextPos(setTextPosX2, textPosX2);
  const handleTextPosYInput2 = handleTextPos(setTextPosY2, textPosY2);  const handleCustomPosYInput = (v: string) => {
    const n = parseInt(v);
    setCustomPosY(Number.isNaN(n) ? customPosY : clampInt(n, -300, 300));
  };

  const showLayoutHint = () => {
    toast.info(
      `يتكيف تخطيط الورقة تلقائياً: ${cols} أعمدة في A4 بهذا المقاس (${labelW}×${labelH}px للصقة الواحدة).`
    );
  };

  // إعادة كل القيم إلى الافتراضية (زر «جديد»)
  const resetWorkspace = () => {
    setSelected(null);
    setValue('');
    setEditable(false);
    setFormat('code128');
    setCopies(24);
    setBarColor('#000000');
    setBgColor('#ffffff');
    setScaleId('m');
    setCustomW(240);
    setCustomH(150);
    setCustomWInput('240');
    setCustomHInput('150');
    setBarWidth(2);
    setQuietTop(0);
    setQuietBottom(0);
    setQuietLeft(10);
    setQuietRight(10);
    setCustomText('');
    setTextColor('#000000');
    setTextFont('Cairo');
    setTextSize(12);
    setTextPosition('bottom');
    setCustomText2('');
    setTextColor2('#000000');
    setTextFont2('Cairo');
    setTextSize2(12);
    setTextPosition2('top');
    setTextDraft('');
    setTextDraft2('');
    setTextPosX(0);
    setTextPosY(0);
    setTextPosX2(0);
    setTextPosY2(0);
    setBarPosition('middle-center');
    setCustomPosition(false);
    setCustomPosX(0);
    setCustomPosY(0);
    setBarHeightMode('auto');
    setBarHeightPx(50);
    setBarHeightInput('50');
    setPreviewKey((k) => k + 1);
  };

  const randomValue = () => {
    let s = '';
    if (needsCheck) {
      if (format === 'upce') {
        // UPC-E: رقم النظام 0 ثم 5 خانات عشوائية — الحقل يستقبل القيمة كاملة مع خانة التحقق (8)
        s = '0';
        for (let i = 0; i < 5; i++) s += Math.floor(Math.random() * 10);
        setValue(computeFullValue(format, s));
      } else {
        // توليد رقم كامل بخانة التحقق (مثل مبدأ CardBarcode) كي لا تختلف القيمة في الحقل عن الباركود
        const dataLen = inputMaxLength(format) - 1;
        for (let i = 0; i < dataLen; i++) s += Math.floor(Math.random() * 10);
        setValue(computeFullValue(format, s));
      }
    } else if (format === 'codabar') {
      // Codabar: حرف بداية A + أرقام + حرف نهاية A لتكون القيمة صالحة دائماً
      s = 'A';
      for (let i = 0; i < 8; i++) s += Math.floor(Math.random() * 10);
      s += 'A';
      setValue(s);
    } else {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
      setValue(s);
    }
  };

  const pickProduct = (p: ProductWithRelations) => {
    setSelected(p);
    const bc = p.barcode ?? p.product_units?.find((u) => u.is_active && u.barcode)?.barcode ?? p.sku ?? '';

    if (!bc) {
      toast.error('المادة لا تملك باركود — أدخل القيمة يدوياً.');
      setValue('');
      return;
    }

    // تحديد نوع الباركود تلقائياً من قيمة المادة وفق الأنواع المدعومة
    const detected = detectBarcodeFormat(bc);
    if (detected) {
      // في وضع الإدخال اليدوي لا تُستخدم الأنواع التي تحتاج خانة تحقق — Code 128 بديلاً
      const f = editable && NEEDS_CHECK.includes(detected) ? 'code128' : detected;
      setFormat(f);
      // EAN/UPC: رقم التحقق المخزّن قد يكون غير مطابق فتُفرّغ JsBarcode المعاينة.
      // نبقي على خانات البيانات فقط كي يُعيد computeFullValue حساب رقم تحقق صالح.
      const len = inputMaxLength(f);
      if (NEEDS_CHECK.includes(f) && bc.length >= len) {
        const dataLen = f === 'upce' ? 6 : len - 1;
        setValue(bc.slice(0, dataLen));
      } else {
        setValue(bc);
      }
    } else {
      toast.error('نوع هذا الباركود غير مدعوم حالياً في التطبيق');
      setValue('');
    }
  };

  const clearSelected = () => {
    setSelected(null);
  };

  const doPrint = () => {
    if (!valid.ok) {
      toast.error(valid.message);
      return;
    }
    setPrinting(true);
    requestAnimationFrame(() => {
      setTimeout(() => window.print(), 60);
    });
  };

  return {
    ready: valid.ok,
    copies: Math.max(1, Math.min(200, copies)),
    printing,
    print: doPrint,
    onReset: resetWorkspace,

    selected,
    onPick: pickProduct,
    onClearSelected: clearSelected,

    value,
    maxLen,
    editable,
    onEditableChange: handleEditableChange,
    onValueChange: handleValueChange,
    onRandom: randomValue,
    format,
    onFormatChange: handleFormatChange,

    barColor,
    onBarColorChange: setBarColor,
    bgColor,
    onBgColorChange: setBgColor,
    barHeightMode,
    onBarHeightModeChange: handleBarHeightModeChange,
    barHeightPx,
    onBarHeightPxInput: handleBarHeightPxInput,
    barHeightInput,
    barcodeH,
    barPosition,
    onBarPositionChange: setBarPosition,
    customPosition,
    onCustomPositionChange: setCustomPosition,
    customPosX,
    onCustomPosXInput: handleCustomPosXInput,
    customPosY,
    onCustomPosYInput: handleCustomPosYInput,

    scaleId,
    onScaleChange: handleScaleChange,
    labelW,
    onLabelWInput: handleLabelWInput,
    labelH,
    onLabelHInput: handleLabelHInput,
    labelWInput: customWInput,
    labelHInput: customHInput,
    barWidth,
    onBarWidthInput: handleBarWidthInput,
    quietTop,
    onQuietTopInput: handleQuietTopInput,
    quietBottom,
    onQuietBottomInput: handleQuietBottomInput,
    quietLeft,
    onQuietLeftInput: handleQuietLeftInput,
    quietRight,
    onQuietRightInput: handleQuietRightInput,
    onCopiesInput: handleCopiesInput,
    cols,

    customText,
    onCustomTextChange: setCustomText,
    onClearText: () => {
      setCustomText('');
      setTextDraft('');
    },
    textDraft,
    onTextDraftChange: setTextDraft,
    onCommitText: () => setCustomText(textDraft),
    onCancelText: () => {
      setTextDraft('');
      setCustomText('');
    },
    textColor,
    onTextColorChange: setTextColor,
    textFont,
    onTextFontChange: setTextFont,
    textSize,
    onTextSizeInput: handleTextSizeInput,
    textPosition,
    onTextPositionChange: setTextPosition,
    textPosX,
    onTextPosXInput: handleTextPosXInput,
    textPosY,
    onTextPosYInput: handleTextPosYInput,
    customText2,
    onCustomTextChange2: setCustomText2,
    onClearText2: () => {
      setCustomText2('');
      setTextDraft2('');
    },
    textDraft2,
    onTextDraftChange2: setTextDraft2,
    onCommitText2: () => setCustomText2(textDraft2),
    onCancelText2: () => {
      setTextDraft2('');
      setCustomText2('');
    },
    textColor2,
    onTextColorChange2: setTextColor2,
    textFont2,
    onTextFontChange2: setTextFont2,
    textSize2,
    onTextSizeInput2: handleTextSizeInput2,
    textPosition2,
    onTextPositionChange2: setTextPosition2,
    textPosX2,
    onTextPosXInput2: handleTextPosXInput2,
    textPosY2,
    onTextPosYInput2: handleTextPosYInput2,

    fullValue,
    valid,
    currentValue: value,
    needsCheck,
    sizeLabel,
    barcodeW,
    eanFontSizePx,
    previewKey,
    onRefresh: () => setPreviewKey((k) => k + 1),
    onLayoutHint: showLayoutHint,
    settings,
    labels,
    printTextSize,
    printTextSize2,
    printCodeSize,
    printBarWidth,
  };
}