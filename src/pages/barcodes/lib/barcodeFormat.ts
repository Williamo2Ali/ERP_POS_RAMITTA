export type BarcodeFormat = 'code39' | 'code128' | 'codabar' | 'qrcode' | 'ean13' | 'ean8' | 'upc' | 'upce';

export const FORMAT_OPTIONS: Array<{ value: BarcodeFormat; label: string; hint: string }> = [
  { value: 'code39', label: 'Code 39', hint: 'حروف وأرقام — الداخلي والمستودعات' },
  { value: 'code128', label: 'Code 128', hint: 'الأكثر مرونة — أي نص' },
  { value: 'codabar', label: 'Codabar', hint: 'يبدأ وينتهي بـ A–D — أرقام ورموز -$:/.+' },
  { value: 'qrcode', label: 'QR Code', hint: 'رمز ثنائي الأبعاد — يقبل نصاً حراً حتى 500 خانة' },
  { value: 'ean13', label: 'EAN-13', hint: '12 رقماً تُدخل + رقم فحص تلقائي' },
  { value: 'ean8', label: 'EAN-8', hint: '7 أرقام + رقم فحص تلقائي' },
  { value: 'upc', label: 'UPC-A', hint: '11 رقماً + رقم فحص تلقائي' },
  { value: 'upce', label: 'UPC-E', hint: '6 أرقام + رقم نظام ورقم فحص تلقائي' },
];

export const NEEDS_CHECK: BarcodeFormat[] = ['ean13', 'ean8', 'upc', 'upce'];

export function isEanFormat(format: BarcodeFormat): boolean {
  return format === 'ean13' || format === 'ean8' || format === 'upc' || format === 'upce';
}

export function inputMaxLength(format: BarcodeFormat): number {
  if (format === 'ean13') return 13;
  if (format === 'ean8') return 8;
  if (format === 'upc') return 12;
  if (format === 'upce') return 8; // رقم النظام 0 + 6 خانات + رقم التحقق
  if (format === 'qrcode') return 500;
  return 64;
}

// حساب رقم الفحص GS1 — weight=3 على الخانات ذات الفهرس الزوجي مقابل الفردي
// EAN-13: الخانات الفردية ×3 — EAN-8 وUPC-A وUPC-E: الخانات الزوجية ×3
export function gs1CheckDigit(data: string, weightOnEven: boolean): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const n = Number(data[i]);
    const weight = (i % 2 === 0) === weightOnEven ? 3 : 1;
    sum += n * weight;
  }
  return (10 - (sum % 10)) % 10;
}

// قواعد توسيع UPC-E إلى UPC-A (مطابقة لجدول JsBarcode) لحساب رقم الفحص الصحيح
const UPCE_EXPANSIONS = [
  'XX00000XXX', 'XX10000XXX', 'XX20000XXX', 'XXX00000XX', 'XXXX00000X',
  'XXXXX00005', 'XXXXX00006', 'XXXXX00007', 'XXXXX00008', 'XXXXX00009',
];

export function expandUpce(raw: string): string {
  let result = '';
  let di = 0;
  const exp = UPCE_EXPANSIONS[Number(raw[5])];
  for (let i = 0; i < exp.length; i++) {
    result += exp[i] === 'X' ? raw[di++] : exp[i];
  }
  const upcA12 = '0' + result; // UPC-A الموسّع (12 خانة)
  return '0' + raw + String(gs1CheckDigit(upcA12.slice(0, 11), true));
}

export function computeFullValue(format: BarcodeFormat, raw: string): string {
  if (!NEEDS_CHECK.includes(format)) return raw;
  if (raw.length === 0) return raw;
  if (format === 'upce') {
    // القيمة كاملة (0 + 6 + رقم التحقق) تُستخدم كما هي — وإلا يُحسب التوسيع ورقم التحقق
    if (raw.length >= 8) return raw;
    return expandUpce(raw);
  }
  // القيمة كاملة (شاملة خانة التحقق) تُستخدم كما هي — وإلا تُلحق خانة التحقق تلقائياً
  if (raw.length >= inputMaxLength(format)) return raw;
  // EAN-13: الخانات الفردية ×3 — EAN-8 وUPC-A: الخانات الزوجية ×3 (مطابق لـ JsBarcode)
  return raw + String(gs1CheckDigit(raw, format !== 'ean13'));
}

export function validateFormat(format: BarcodeFormat, raw: string): { ok: boolean; message: string } {
  const max = inputMaxLength(format);
  if (NEEDS_CHECK.includes(format)) {
    if (!/^\d+$/.test(raw)) return { ok: false, message: 'يدعم الأرقام فقط.' };
    if (format === 'upce') {
      // تُقبل 6 خانات (تُحسب خانة التحقق تلقائياً) أو القيمة كاملة 8 خانات مع خانة التحقق
      if (raw.length !== 6 && raw.length !== 8)
        return { ok: false, message: 'أدخل 6 أرقام تبدأ بـ 0 — رقم التحقق يُحتسب تلقائياً، أو الصق القيمة كاملة (8).' };
    } else {
      // عدد خانات البيانات (دون خانة التحقق) — تُقبل القيمة كاملة (مع رقم التحقق) أيضاً
      const dataLen = max - 1;
      if (raw.length < dataLen) return { ok: false, message: `أدخل ${dataLen} رقماً — رقم التحقق يُحتسب تلقائياً.` };
    }
  } else if (!raw.trim()) {
    return { ok: false, message: 'أدخل قيمة الباركود.' };
  }
  if (raw.length > max) return { ok: false, message: `الحد الأقصى ${max} خانة.` };
  return { ok: true, message: '' };
}

export function clampInt(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, Math.round(v)));
}

export type ScaleId = 'xs' | 's' | 'm' | 'l' | 'xl' | 'custom';

export const SCALES: Array<{ id: Exclude<ScaleId, 'custom'>; label: string; w: number; h: number }> = [
  { id: 'xs', label: 'صغيرة جداً', w: 140, h: 92 },
  { id: 's', label: 'صغيرة', w: 192, h: 120 },
  { id: 'm', label: 'متوسطة', w: 240, h: 150 },
  { id: 'l', label: 'كبيرة', w: 336, h: 210 },
  { id: 'xl', label: 'كبيرة جداً', w: 432, h: 270 },
];

export const TEXT_POSITIONS = [
  { value: 'bottom', label: 'أسفل الباركود' },
  { value: 'top', label: 'أعلى الباركود' },
  { value: 'left', label: 'يسار اللصاقة (جنب الباركود)' },
  { value: 'right', label: 'يمين اللصاقة (جنب الباركود)' },
  { value: 'custom', label: 'مخصص (أحداثيات X و Y)' },
] as const;

export type TextPosition = (typeof TEXT_POSITIONS)[number]['value'];

export const FONT_OPTIONS = ['Cairo', 'Arial', 'Tahoma', 'Courier New', 'Times New Roman'];

export const BARCODE_POSITIONS = [
  { value: 'top-right', label: 'أعلى اليمين', v: 'flex-start' as const, h: 'flex-start' as const },
  { value: 'top-center', label: 'أعلى المنتصف', v: 'flex-start' as const, h: 'center' as const },
  { value: 'top-left', label: 'أعلى اليسار', v: 'flex-start' as const, h: 'flex-end' as const },
  { value: 'middle-right', label: 'منتصف اليمين', v: 'center' as const, h: 'flex-start' as const },
  { value: 'middle-center', label: 'منتصف اللصاقة', v: 'center' as const, h: 'center' as const },
  { value: 'middle-left', label: 'منتصف اليسار', v: 'center' as const, h: 'flex-end' as const },
  { value: 'bottom-right', label: 'أسفل اليمين', v: 'flex-end' as const, h: 'flex-start' as const },
  { value: 'bottom-center', label: 'أسفل المنتصف', v: 'flex-end' as const, h: 'center' as const },
  { value: 'bottom-left', label: 'أسفل اليسار', v: 'flex-end' as const, h: 'flex-end' as const },
] as const;

export type BarPosition = (typeof BARCODE_POSITIONS)[number]['value'];

// محارف Codabar المسموحة بين حرفي البداية/النهاية
const CODABAR_CHARS = '0123456789-$:/.+';
// محارف Code 39 (أحرف كبيرة وأرقام ورموز)
const CODE39_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
// ما يمكن لـ Code 128 ترميزه (طباعة ASCII القياسية)
const CODE128_PATTERN = /^[\x20-\x7E]+$/;

/**
 * تحديد نوع الباركود تلقائياً من القيمة: أرقام → EAN/UPC حسب الطول،
 * يبدأ/ينتهي بـ A–D → Codabar، محارف Code 39 → Code 39، وإلا Code 128.
 * QR Code لا يُكتشف تلقائياً من قيمته (نص حر) — يُختار يدوياً.
 * يُرجع null للقيم الفارغة أو غير القابلة للترميز (غير ASCII).
 */
export function detectBarcodeFormat(value: string): BarcodeFormat | null {
  const v = value.trim();
  if (!v) return null;

  // Codabar: حرفا بداية ونهاية من A–D (بحالتيهما) وبينهما أرقام أو -$:/.+
  if (v.length >= 5 && /^[ABCD]/i.test(v) && /[ABCD]$/i.test(v)) {
    const body = v.slice(1, -1);
    if (body.length > 0 && [...body].every((c) => CODABAR_CHARS.includes(c))) {
      return 'codabar';
    }
  }

  // أرقام خالصة → EAN/UPC حسب الطول (القيمة كاملة أو بدون رقم التحقق)
  if (/^\d+$/.test(v)) {
    if (v.length === 13) return 'ean13';
    if (v.length === 11 || v.length === 12) return 'upc';
    if (v.length === 7 || v.length === 8) return 'ean8';
    if (v.length === 6) return 'upce';
  }

  // متوافق مع Code 39؟
  if ([...v].every((c) => CODE39_CHARS.includes(c))) {
    return 'code39';
  }

  // طباعة ASCII → Code 128 (افتراضي)
  if (CODE128_PATTERN.test(v)) {
    return 'code128';
  }

  return null;
}