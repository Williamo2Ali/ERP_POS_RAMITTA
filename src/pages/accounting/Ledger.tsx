import { LedgerTab } from '@/pages/accounting/LedgerTab';

export function Ledger() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-foreground">دفتر الأستاذ</h1>
        <p className="text-sm text-muted-foreground">كشف حساب تفصيلي لكل حساب: أرصدة حركات إجماليات</p>
      </div>
      <LedgerTab />
    </div>
  );
}
