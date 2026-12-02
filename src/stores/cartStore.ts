import { create } from 'zustand';

export interface CartLine {
  key: string;
  product_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  unit_id: string | null;
  unit_name: string | null;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  stock: number | undefined;
  factor: number;
  has_serial_number: boolean;
  require_serial_out: boolean;
  serials: string[];
}

export type CartLineInput = Omit<CartLine, 'key' | 'quantity' | 'discount_amount'> & { quantity?: number };

const lineKey = (productId: string, unitId: string | null) => `${productId}|${unitId ?? ''}`;

interface CartState {
  lines: CartLine[];
  selectedKey: string | null;
  pendingQty: string;
  add: (line: CartLineInput) => void;
  remove: (key: string) => void;
  setQty: (key: string, qty: number) => void;
  setUnitPrice: (key: string, price: number) => void;
  setDiscount: (key: string, amount: number) => void;
  setSerials: (key: string, serials: string[]) => void;
  selectLine: (key: string | null) => void;
  setPendingQty: (value: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>((set) => ({
  lines: [],
  selectedKey: null,
  pendingQty: '',
  add: (line) =>
    set((state) => {
      const buffered = parseFloat(state.pendingQty);
      const quantity = line.quantity ?? (Number.isFinite(buffered) && buffered > 0 ? buffered : 1);
      const kind = lineKey(line.product_id, line.unit_id);
      const existing = state.lines.find((l) => l.key === kind);
      const lines = existing
        ? state.lines.map((l) =>
            l.key === kind ? { ...l, quantity: l.quantity + quantity } : l
          )
        : [...state.lines, { ...line, key: kind, quantity, discount_amount: 0 }];
      return { lines, selectedKey: kind, pendingQty: '' };
    }),
  remove: (key) =>
    set((state) => ({
      lines: state.lines.filter((l) => l.key !== key),
      selectedKey: state.selectedKey === key ? null : state.selectedKey,
    })),
  setQty: (key, qty) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.key === key ? { ...l, quantity: Math.max(1, qty) } : l
      ),
    })),
  setUnitPrice: (key, price) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.key === key ? { ...l, unit_price: Math.max(0, price) } : l
      ),
    })),
  setDiscount: (key, amount) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.key === key ? { ...l, discount_amount: Math.max(0, amount) } : l
      ),
    })),
  setSerials: (key, serials) =>
    set((state) => ({
      lines: state.lines.map((l) => (l.key === key ? { ...l, serials } : l)),
    })),
  selectLine: (key) => set({ selectedKey: key, pendingQty: '' }),
  setPendingQty: (value) =>
    set({
      pendingQty: value
        .replace(/[^\d.]/g, '')
        .replace(/(\..*)\./g, '$1')
        .slice(0, 12),
    }),
  clear: () => set({ lines: [], selectedKey: null, pendingQty: '' }),
}));