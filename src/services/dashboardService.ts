import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type SaleLineRow = Database['public']['Tables']['sale_invoice_lines']['Row'];

export interface DashboardKpis {
  todaySales: number;
  todayGrowthPercent: number;
  monthRevenue: number;
  monthProfit: number;
  monthExpenses: number;
  cashBalance: number;
  invoicesCountToday: number;
}

export interface PosKpis {
  totalTerminals: number;
  openTerminals: number;
  closedTerminals: number;
}

export interface DailySalesProfit {
  label: string;
  sales: number;
  profit: number;
}

export interface SalesPoint {
  label: string;
  value: number;
}

export interface TopProduct {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
  profit: number;
}

export interface LowStockItem {
  productId: string;
  name: string;
  sku: string | null;
  unit: string | null;
  quantityOnHand: number;
  reorderLevel: number;
  warehouseId: string;
  warehouseName: string | null;
}

export interface RecentTransaction {
  id: string;
  kind: 'sale' | 'payment_in' | 'payment_out';
  number: string;
  label: string;
  amount: number;
  date: string;
  status: 'paid' | 'pending' | 'posted';
}

export interface DashboardData {
  kpis: DashboardKpis;
  pos: PosKpis;
  weeklySales: SalesPoint[]; // آخر 7 أيام
  monthlySales: SalesPoint[]; // حركة الشهر الحالي (بالأيام أو بالأسابيع)
  dailySalesProfit: DailySalesProfit[]; // مبيعات وأرباح آخر 7 أيام
  topProducts: TopProduct[];
  lowStock: LowStockItem[];
  overdueInvoices: RecentTransaction[];
  recentTransactions: RecentTransaction[];
  hasSales: boolean;
}

function startOfToday(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function startOfYesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function startOfMonth(): string {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/** يبني قائمة نقاط لأيام N السابقة (من الأقدم للأحدث) */
function daySeries(days: number, fmt: (d: Date) => string): { start: string; end: string; label: string }[] {
  const out: { start: string; end: string; label: string }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const s = new Date(d);
    s.setHours(0, 0, 0, 0);
    const e = new Date(d);
    e.setHours(23, 59, 59, 999);
    out.push({ start: s.toISOString(), end: e.toISOString(), label: fmt(d) });
  }
  return out;
}

function weekday(d: Date): string {
  return new Intl.DateTimeFormat('ar', { weekday: 'short' }).format(d);
}

export async function getDashboardData(): Promise<DashboardData> {
  const biz = requireBusinessId();
  const today = startOfToday();
  const yesterday = startOfYesterday();
  const monthStart = startOfMonth();

  // ---- المبيعات: فواتير اليوم/أمس/الشهر ----
  const [{ data: salesToday }, { data: salesYesterday }, { data: salesMonth }] = await Promise.all([
    supabase
      .from('sale_invoices')
      .select('total, paid_amount, status')
      .eq('business_id', biz)
      .gte('date', today),
    supabase
      .from('sale_invoices')
      .select('total')
      .eq('business_id', biz)
      .gte('date', yesterday)
      .lt('date', today),
    supabase
      .from('sale_invoices')
      .select('total')
      .eq('business_id', biz)
      .gte('date', monthStart),
  ]);

  const sumTotal = (rows: { total: number }[] | null) =>
    (rows ?? []).reduce((sum, r) => sum + Number(r.total ?? 0), 0);

  const todaySales = sumTotal(salesToday as { total: number }[]);
  const yesterdaySales = sumTotal(salesYesterday as { total: number }[]);
  const monthRevenue = sumTotal(salesMonth as { total: number }[]);
  const todayGrowthPercent =
    yesterdaySales > 0 ? ((todaySales - yesterdaySales) / yesterdaySales) * 100 : todaySales > 0 ? 100 : 0;

  // ---- سنعلق ربح الشهر من سطور الفواتير المسجّلة بالمبيعات خلال الشهر ----
  const { data: saleIdsThisMonth } = await supabase
    .from('sale_invoices')
    .select('id')
    .eq('business_id', biz)
    .gte('date', monthStart);
  const ids = (saleIdsThisMonth ?? []).map((r) => r.id);

  let monthProfit = 0;
  if (ids.length > 0 && ids.length <= 2000) {
    const { data: lines } = await supabase
      .from('sale_invoice_lines')
      .select('profit')
      .eq('business_id', biz)
      .in('sale_invoice_id', ids);
    monthProfit = (lines ?? []).reduce((sum, l) => sum + Number(l.profit ?? 0), 0);
  }

  // ---- المصروفات والنقدية من سندات الدفع ----
  const [{ data: expensesThisMonth }, { data: receiptsThisMonth }, { data: posSessions }] = await Promise.all([
    supabase
      .from('payments')
      .select('amount')
      .eq('business_id', biz)
      .eq('type', 'out')
      .gte('paid_at', monthStart),
    supabase
      .from('payments')
      .select('amount')
      .eq('business_id', biz)
      .eq('type', 'in')
      .gte('paid_at', monthStart),
    supabase.from('pos_sessions').select('status').eq('business_id', biz),
  ]);

  const posSessionsCasted = (posSessions ?? []) as unknown as { status: string }[];
  const posTotal = posSessionsCasted.length;
  const posOpen = posSessionsCasted.filter((s) => s.status === 'open').length;
  const posClosed = posSessionsCasted.filter(
    (s) => s.status === 'closed' || s.status === 'z_reported' || s.status === 'completed'
  ).length;
  const monthExpenses = (expensesThisMonth ?? []).reduce((s, p) => s + Number(p.amount ?? 0), 0);
  const monthReceipts = (receiptsThisMonth ?? []).reduce((s, p) => s + Number(p.amount ?? 0), 0);

  // النقدية الحالية: محاولة من أرصدة الحسابات النقدية، وإلا من مجمل الحركة الشهرية
  const { data: cashAccounts } = await supabase
    .from('accounts')
    .select('id, name, is_cash, is_bank')
    .eq('business_id', biz)
    .or('is_cash.eq.true,is_bank.eq.true');
  const hasCashAccounts = (cashAccounts ?? []).length > 0;
  const cashBalance = hasCashAccounts
    ? (cashAccounts ?? []).reduce((s) => s + 0, 0) // الرصيد الحقيقي يُحسب من journal (غير متاح بعد)
    : monthReceipts + (todaySales > 0 ? todaySales : 0) - monthExpenses;

  // ---- حركة الأسبوع (7 أيام) ----
  const week = daySeries(7, (d) => weekday(d));
  const weeklySales: SalesPoint[] = await Promise.all(
    week.map(async (day) => {
      const { data } = await supabase
        .from('sale_invoices')
        .select('total')
        .eq('business_id', biz)
        .gte('date', day.start)
        .lt('date', day.end);
      return { label: day.label, value: sumTotal(data as { total: number }[]) };
    })
  );

  // ---- المبيعات والأرباح اليومية (آخر 7 أيام) للرسم المزدوج ----
  const dailySalesProfit: DailySalesProfit[] = await Promise.all(
    week.map(async (day) => {
      const { data: dayInv } = await supabase
        .from('sale_invoices')
        .select('id, total')
        .eq('business_id', biz)
        .gte('date', day.start)
        .lt('date', day.end);
      const rows = (dayInv ?? []) as { id: string; total: number }[];
      const sales = rows.reduce((s, r) => s + Number(r.total ?? 0), 0);
      let profit = 0;
      const idsDay = rows.map((r) => r.id);
      if (idsDay.length > 0 && idsDay.length <= 2000) {
        const { data: dayLines } = await supabase
          .from('sale_invoice_lines')
          .select('profit')
          .eq('business_id', biz)
          .in('sale_invoice_id', idsDay);
        profit = (dayLines ?? []).reduce((s, l) => s + Number(l.profit ?? 0), 0);
      }
      return { label: day.label, sales, profit: Math.round(profit * 100) / 100 };
    })
  );

  // ---- أكثر 5 منتجات مبيعاً (بهذا الشهر) ----
  let topProducts: TopProduct[] = [];
  if (ids.length > 0 && ids.length <= 2000) {
    const { data: lines } = await supabase
      .from('sale_invoice_lines')
      .select('product_id, quantity, total_price, profit, product:products(id, name)')
      .eq('business_id', biz)
      .in('sale_invoice_id', ids)
      .limit(5000);
    const map = new Map<string, { name: string; quantity: number; revenue: number; profit: number }>();
    for (const l of (lines ?? []) as unknown as (SaleLineRow & { product: { id: string; name: string } | null })[]) {
      const pid = l.product_id;
      const name = l.product?.name ?? 'منتج محذوف';
      const cur = map.get(pid) ?? { name, quantity: 0, revenue: 0, profit: 0 };
      cur.quantity += Number(l.quantity ?? 0);
      cur.revenue += Number(l.total_price ?? 0);
      cur.profit += Number(l.profit ?? 0);
      map.set(pid, cur);
    }
    topProducts = Array.from(map.entries())
      .map(([productId, v]) => ({ productId, ...v }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }

  // ---- النواقص (low stock) ----
  const { data: inv } = await supabase
    .from('inventory')
    .select(
      'product_id, warehouse_id, quantity_on_hand, reorder_level, product:products(id, name, sku, unit:units(name)), warehouse:warehouses(name)'
    )
    .eq('business_id', biz);
  const lowStock: LowStockItem[] = ((inv ?? []) as unknown as any[])
    .filter((r) => Number(r.reorder_level ?? 0) > 0 && Number(r.quantity_on_hand ?? 0) <= Number(r.reorder_level ?? 0))
    .map((r) => ({
      productId: r.product_id,
      name: r.product?.name ?? 'منتج',
      sku: r.product?.sku ?? null,
      unit: r.product?.unit?.name ?? null,
      quantityOnHand: Number(r.quantity_on_hand ?? 0),
      reorderLevel: Number(r.reorder_level ?? 0),
      warehouseId: r.warehouse_id,
      warehouseName: r.warehouse?.name ?? null,
    }))
    .slice(0, 10);

  // ---- آخر الحركات: آخر فواتير المبيعات + آخر سندات الدفع ----
  const recentSalesRes = await supabase
    .from('sale_invoices')
    .select('id, invoice_number, total, paid_amount, status, date, contact:contacts(name)')
    .eq('business_id', biz)
    .order('date', { ascending: false })
    .limit(6);
  const recentPaymentsRes = await supabase
    .from('payments')
    .select('id, type, amount, method, paid_at, contact:contacts(name)')
    .eq('business_id', biz)
    .order('paid_at', { ascending: false })
    .limit(6);

  type RecentSaleRow = {
    id: string;
    invoice_number: string;
    total: number;
    paid_amount: number;
    date: string;
    contact: { name: string } | null;
  };
  type RecentPaymentRow = {
    id: string;
    type: string;
    amount: number;
    method: Database['public']['Enums']['payment_method'];
    paid_at: string;
    contact: { name: string } | null;
  };

  const recentSales = (recentSalesRes.data ?? []) as unknown as RecentSaleRow[];
  const recentPayments = (recentPaymentsRes.data ?? []) as unknown as RecentPaymentRow[];

  const recentTransactions: RecentTransaction[] = [
    ...recentSales.map((s) => ({
      id: s.id,
      kind: 'sale' as const,
      number: s.invoice_number ?? '',
      label: s.contact?.name ?? 'مبيعات نقدية',
      amount: Number(s.total ?? 0) - Number(s.paid_amount ?? 0),
      date: s.date,
      status: (Number(s.paid_amount ?? 0) >= Number(s.total ?? 0)
        ? 'paid'
        : 'pending') as RecentTransaction['status'],
    })),
    ...recentPayments.map((p) => ({
      id: p.id,
      kind: (p.type === 'in' ? 'payment_in' : 'payment_out') as RecentTransaction['kind'],
      number: '',
      label: p.contact?.name ?? (p.type === 'in' ? 'سند قبض' : 'سند صرف'),
      amount: p.type === 'out' ? -Number(p.amount ?? 0) : Number(p.amount ?? 0),
      date: p.paid_at,
      status: 'posted' as const,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 8);

  // الديون المستحقة المتأخرة (فواتير غير مدفوعة بالكامل)
  const { data: overdueRaw } = await supabase
    .from('sale_invoices')
    .select('id, invoice_number, total, paid_amount, date, contact:contacts(name)')
    .eq('business_id', biz)
    .filter('total', 'gt', 'paid_amount')
    .order('date', { ascending: false })
    .limit(8);
  const overdue = (overdueRaw ?? []) as unknown as RecentSaleRow[];
  const overdueInvoices: RecentTransaction[] = overdue.map((s) => ({
    id: s.id,
    kind: 'sale' as const,
    number: s.invoice_number ?? '',
    label: s.contact?.name ?? 'مبيعات آجلة',
    amount: Number(s.total ?? 0) - Number(s.paid_amount ?? 0),
    date: s.date,
    status: 'pending' as const,
  }));

  const anySales = ids.length > 0 || todaySales > 0;

  return {
    kpis: {
      todaySales,
      todayGrowthPercent: Math.round(todayGrowthPercent * 10) / 10,
      monthRevenue,
      monthProfit: Math.round(monthProfit * 100) / 100,
      monthExpenses,
      cashBalance: Math.round(cashBalance * 100) / 100,
      invoicesCountToday: (salesToday ?? []).length,
    },
    weeklySales,
    monthlySales: weeklySales,
    dailySalesProfit,
    pos: {
      totalTerminals: posTotal,
      openTerminals: posOpen,
      closedTerminals: posClosed,
    },
    topProducts,
    lowStock,
    overdueInvoices,
    recentTransactions,
    hasSales: anySales,
  };
}
