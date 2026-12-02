import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { businessScopeKey } from '@/lib/localScope';

export interface CustomVoucherType {
  id: string;
  title: string;
  description: string;
  prefix: string;
  initialLines: number;
  enabled: boolean;
}

export const DEFAULT_VOUCHER_TYPES: CustomVoucherType[] = [
  { id: 'manual', title: 'قيد يومية عام', description: 'القيود اليدوية والتسويات الكبرى', prefix: 'JE', initialLines: 2, enabled: true },
  { id: 'receipt', title: 'سند قبض', description: 'مقبوضات نقدية أو بنكية من العملاء', prefix: 'RC', initialLines: 2, enabled: true },
  { id: 'payment', title: 'سند دفع', description: 'مدفوعات نقدية أو بنكية للموردين', prefix: 'PY', initialLines: 2, enabled: true },
  { id: 'transfer', title: 'سند تحويل', description: 'نقل الأموال بين الصناديق أو البنوك', prefix: 'TR', initialLines: 2, enabled: true },
  { id: 'adjustment', title: 'سند تسوية', description: 'معالجة الفروقات والعجز والزيادة', prefix: 'AD', initialLines: 2, enabled: true },
  { id: 'multi_receipt', title: 'سند قبض متعدد', description: 'قبض دفعات من عدة عملاء بحركة واحدة', prefix: 'MR', initialLines: 3, enabled: true },
  { id: 'multi_payment', title: 'سند دفع متعدد', description: 'سداد عدة التزامات بحركة واحدة', prefix: 'MP', initialLines: 3, enabled: true },
];

interface VoucherTypesState {
  customTypes: CustomVoucherType[];
  addType: (type: Omit<CustomVoucherType, 'id' | 'enabled'>) => void;
  updateType: (id: string, patch: Partial<Omit<CustomVoucherType, 'id'>>) => void;
  removeType: (id: string) => void;
  toggleType: (id: string) => void;
  resetToDefaults: () => void;
  getAll: () => CustomVoucherType[];
  getDefault: () => CustomVoucherType[];
  getCustom: () => CustomVoucherType[];
  isEnabled: (id: string) => boolean;
}

export const useVoucherTypesStore = create<VoucherTypesState>()(
  persist(
    (set, get) => ({
      customTypes: [],

      addType: (type) =>
        set((s) => ({
          customTypes: [
            ...s.customTypes,
            { ...type, id: `custom-${Date.now()}`, enabled: true },
          ],
        })),

      updateType: (id, patch) =>
        set((s) => ({
          customTypes: s.customTypes.map((t) =>
            t.id === id ? { ...t, ...patch } : t
          ),
        })),

      removeType: (id) =>
        set((s) => ({
          customTypes: s.customTypes.filter((t) => t.id !== id),
        })),

      toggleType: (id) =>
        set((s) => ({
          customTypes: s.customTypes.map((t) =>
            t.id === id ? { ...t, enabled: !t.enabled } : t
          ),
        })),

      resetToDefaults: () => set({ customTypes: [] }),

      getAll: () => [...DEFAULT_VOUCHER_TYPES, ...get().customTypes],

      getDefault: () => [...DEFAULT_VOUCHER_TYPES],

      getCustom: () => [...get().customTypes],

      isEnabled: (id) => {
        const all = [...DEFAULT_VOUCHER_TYPES, ...get().customTypes];
        return all.find((t) => t.id === id)?.enabled ?? false;
      },
    }),
    {
      name: businessScopeKey('voucher-types'),
    }
  )
);
