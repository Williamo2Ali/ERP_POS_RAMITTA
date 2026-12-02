import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BookOpen,
  Calculator,
  FileText,
  HandCoins,
  Layers,
} from 'lucide-react';
import type { VoucherType } from '@/services/accountingService';
import { useVoucherTypesStore, type CustomVoucherType } from '@/stores/voucherTypesStore';

export interface VoucherKindConfig {
  type: VoucherType;
  title: string;
  description: string;
  icon: LucideIcon;
  numberPrefix: string;
  accentClass: string;
  cashFirst?: 'debit' | 'credit';
  restrictedAccounts?: 'cash_bank';
  hint?: string;
  initialLines?: number;
}

export const VOUCHER_KINDS: Record<VoucherType, VoucherKindConfig> = {
  manual: {
    type: 'manual',
    title: 'قيد يومية عام',
    description: 'القيود اليدوية والتسويات الكبرى (بدون قالب)',
    icon: BookOpen,
    numberPrefix: 'JE',
    accentClass: 'text-slate-600 dark:text-slate-300',
    initialLines: 2,
  },
  receipt: {
    type: 'receipt',
    title: 'سند قبض',
    description: 'مقبوضات نقدية أو بنكية من العملاء/الجهات',
    icon: Banknote,
    numberPrefix: 'RC',
    accentClass: 'text-emerald-600 dark:text-emerald-400',
    cashFirst: 'debit',
    hint: 'يُجهَّز السطر الأول (مدين) بحساب الصندوق/البنك — ثم حدّد الجهة المقبوض منها بالجانب الدائن.',
    initialLines: 2,
  },
  payment: {
    type: 'payment',
    title: 'سند دفع',
    description: 'مدفوعات نقدية أو بنكية للموردين/المصروفات',
    icon: ArrowUpRight,
    numberPrefix: 'PY',
    accentClass: 'text-rose-600 dark:text-rose-400',
    cashFirst: 'credit',
    hint: 'يُجهَّز السطر الأول (دائن) بحساب الصندوق/البنك — ثم حدّد المستفيد/المصروف بالجانب المدين.',
    initialLines: 2,
  },
  transfer: {
    type: 'transfer',
    title: 'سند تحويل',
    description: 'نقل الأموال بين الصناديق أو البنوك',
    icon: ArrowLeftRight,
    numberPrefix: 'TR',
    accentClass: 'text-sky-600 dark:text-sky-400',
    restrictedAccounts: 'cash_bank',
    hint: 'لا يُرحَّل على حسابات غير الصندوق/البنك — سطر مدين وسطر دائن بين حسابين.',
    initialLines: 2,
  },
  adjustment: {
    type: 'adjustment',
    title: 'سند تسوية',
    description: 'معالجة الفروقات والعجز والزيادة',
    icon: Calculator,
    numberPrefix: 'AD',
    accentClass: 'text-amber-600 dark:text-amber-400',
    hint: 'سند تسويات: بلا قالب افتراضي — حدّد الحسابات والمبالغ يدوياً.',
    initialLines: 2,
  },
  multi_receipt: {
    type: 'multi_receipt',
    title: 'سند قبض متعدد',
    description: 'قبض دفعات من عدة عملاء بحركة واحدة',
    icon: HandCoins,
    numberPrefix: 'MR',
    accentClass: 'text-emerald-600 dark:text-emerald-400',
    cashFirst: 'debit',
    hint: 'سطر مدين واحد للصندوق/البنك، وحساب دائن عن كل جهة.',
    initialLines: 3,
  },
  multi_payment: {
    type: 'multi_payment',
    title: 'سند دفع متعدد',
    description: 'سداد عدة التزامات بحركة واحدة',
    icon: Layers,
    numberPrefix: 'MP',
    accentClass: 'text-rose-600 dark:text-rose-400',
    cashFirst: 'credit',
    hint: 'سطر دائن واحد للصندوق/البنك، وحساب مدين عن كل التزام.',
    initialLines: 3,
  },
};

export const VOUCHER_ORDER: VoucherType[] = [
  'manual',
  'receipt',
  'payment',
  'transfer',
  'adjustment',
  'multi_receipt',
  'multi_payment',
];

// تحويل نوع مخصص (من الإعدادات) إلى إعداد سند متوافق مع محرر السندات
export function kindFromCustom(t: CustomVoucherType): VoucherKindConfig {
  return {
    type: t.id as VoucherType,
    title: t.title,
    description: t.description,
    icon: FileText,
    numberPrefix: t.prefix,
    accentClass: 'text-slate-600 dark:text-slate-300',
    initialLines: t.initialLines,
  };
}

// حل نوع السند إلى إعداد: الأنواع النظامية من VOUCHER_KINDS، والمخصصة من الإعدادات،
// والافتراضي سند قيد عام إن لم يُعرف النوع — آمن لعرض/فتح أي سند قديم بمخصص محذوف.
export function resolveVoucherKind(type: string): VoucherKindConfig {
  const key = type as VoucherType;
  if (VOUCHER_KINDS[key]) return VOUCHER_KINDS[key];
  const custom = useVoucherTypesStore.getState().getAll().find((t) => t.id === type);
  return custom ? kindFromCustom(custom) : VOUCHER_KINDS.manual;
}