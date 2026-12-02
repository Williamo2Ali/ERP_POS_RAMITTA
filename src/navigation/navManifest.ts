import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  Boxes,
  Tags,
  Ruler,
  Warehouse,
  Package,
  Barcode,
  ShoppingBag,
  Truck,
  BookOpenCheck,
  BookOpen,
  Coins,
  BarChart3,
  CreditCard,
  Settings,
  Receipt,
  Undo2,
  Target,
  ClipboardList,
  FileText,  Landmark,
  Store,
  Wrench,
  ArrowLeftRight,
} from 'lucide-react';

export type NavItem = {
  path: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
};

export type NavGroup = {
  id: string;
  title: string;
  icon: LucideIcon;
  items: NavItem[];
};

/**
 * مصدر الحقيقة الوحيد لقائمة التنقّل.
 * مُجمَّع في أقسام دلالية قابلة للطي في الشريط الجانبي،
 * ويُستخدم أيضاً عند الحاجة للبحث العام (⌘K) مستقبلاً.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    title: 'لوحة التحكم',
    icon: LayoutDashboard,
    items: [{ path: '/dashboard', label: 'الرئيسية', icon: LayoutDashboard }],
  },
  {
    id: 'tools',
    title: 'أدوات',
    icon: Wrench,
    items: [
      { path: '/units', label: 'واحدات القياس', icon: Ruler },
      { path: '/barcodes', label: 'الباركود', icon: Barcode },
      { path: '/cost-centers', label: 'مراكز الكلفة', icon: Target },
      { path: '/currencies', label: 'العملات', icon: Coins },
    ],
  },
  {
    id: 'stock',
    title: 'المنتجات والمخزون',
    icon: Boxes,
    items: [
      { path: '/products', label: 'المنتجات', icon: Package },
      { path: '/categories', label: 'التصنيفات', icon: Tags },
      { path: '/stock', label: 'المخزون', icon: Boxes },
      { path: '/warehouses', label: 'المستودعات', icon: Warehouse },
      { path: '/transfers', label: 'المناقلات', icon: ArrowLeftRight },
    ],
  },
  {
    id: 'branches',
    title: 'فروع المتجر',
    icon: Store,
    items: [{ path: '/store-branches', label: 'فروع المتجر', icon: Store }],
  },
  {
    id: 'customers',
    title: 'العملاء',
    icon: Users,
    items: [
      { path: '/customers', label: 'الزبائن', icon: Users },
      { path: '/suppliers', label: 'الموردون', icon: Truck },
    ],
  },
  {
    id: 'sales',
    title: 'المبيعات',
    icon: ShoppingCart,
    items: [
      { path: '/pos', label: 'نقطة البيع', icon: Receipt, badge: 'POS' },
      { path: '/sales', label: 'فواتير المبيعات', icon: ShoppingCart },
      { path: '/sales/returns', label: 'فواتير مرتجع المبيعات', icon: Undo2 },
    ],
  },
  {
    id: 'purchases',
    title: 'المشتريات',
    icon: Truck,
    items: [
      { path: '/purchases', label: 'المشتريات', icon: ShoppingBag },
    ],
  },
  {
    id: 'gl',
    title: 'الحسابات العامة',
    icon: Landmark,
    items: [
      { path: '/accounting/chart', label: 'شجرة الحسابات', icon: BookOpen },
      { path: '/accounting/journal', label: 'دفتر اليومية', icon: ClipboardList },
      { path: '/accounting/ledger', label: 'دفتر الأستاذ', icon: FileText },
      { path: '/accounting/vouchers', label: 'سندات القيد', icon: BookOpenCheck },
    ],
  },
  {
    id: 'reports',
    title: 'التقارير',
    icon: BarChart3,
    items: [
      { path: '/reports', label: 'التقارير', icon: BarChart3 },
    ],
  },
  {
    id: 'admin',
    title: 'الإدارة',
    icon: Settings,
    items: [
      { path: '/billing', label: 'الاشتراكات', icon: CreditCard },
      { path: '/settings', label: 'الإعدادات', icon: Settings },
    ],
  },
];

/** قائمة مسطّحة بكل العناصر (للحصول على بحث سريع أو فهرسة التبويبات). */
export function flattenNavItems(): NavItem[] {
  return NAV_GROUPS.flatMap((g) => g.items);
}

/** إيجاد مجموعة عنصر معيّن عبر مساره. */
export function findGroupForPath(path: string): NavGroup | undefined {
  return NAV_GROUPS.find((g) => g.items.some((i) => i.path === path));
}

/** إيجاد العنصر عبر مساره (أو عبر بادئة المسار، مثل /dashboard). */
export function findNavItem(path: string): NavItem | undefined {
  for (const g of NAV_GROUPS) {
    const hit = g.items.find((i) => i.path === path);
    if (hit) return hit;
  }
  return undefined;
}
