let baseSymbol: string | null = null;

/**
 * تعيين رمز العملة الأساسية المستخدم في العرض (مثل: ل.س، ر.س، $، €).
 * يُنادَى عند تحميل العملة الأساسية للنشاط.
 */
export function setBaseCurrencySymbol(symbol: string | null): void {
  baseSymbol = symbol && symbol.trim() ? symbol.trim() : null;
}

export function formatCurrency(value: number, currency = 'SAR'): string {
  const num = new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 2 }).format(value);
  // عندما لا يُحدَّد رمز ISO صراحةً (افتراضي SAR)، نعرض قيمة العملة الأساسية مع رمزها
  if (currency === 'SAR' && baseSymbol) {
    return `${num} ${baseSymbol}`;
  }
  return new Intl.NumberFormat('ar-SA', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number, decimals = 3): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

/**
 * اختصار رقم القيد في العرض: يُبقي الختم الزمني فقط ويحذف بادئة السند واللاحقة العشوائية
 * (مثال: JE-20260920200408-00f4cc ← 20260920200408). أي صيغة أخرى تُعرض كما هي.
 */
export function formatEntryNumber(value: string | null | undefined): string {
  if (!value) return value ?? '';
  const m = value.match(/^(?:[A-Za-z0-9_-]*?-)?(\d{14})(?:-[0-9a-fA-F]+)?$/);
  return m ? m[1] : value.trim();
}
