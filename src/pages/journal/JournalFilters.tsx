import { Card } from '@/components/ui/ui';
import AccountAutoSelect from '@/components/Custom/AccountAutoSelect';
import TextSelect from '@/components/Custom/TextSelect';
import {
  JOURNAL_SORT_OPTIONS,
  type AccountRow,
  type JournalSort,
} from '@/services/accountingService';
import type { CostCenterRow } from '@/services/costCenterService';

interface JournalFiltersProps {
  accounts: AccountRow[];
  account: AccountRow | null;
  onAccountChange: (a: AccountRow | null) => void;
  costCenters: CostCenterRow[];
  costCenterId: string | null;
  onCostCenterChange: (id: string | null) => void;
  sort: JournalSort;
  onSortChange: (s: JournalSort) => void;
}

export function JournalFilters({
  accounts,
  account,
  onAccountChange,
  costCenters,
  costCenterId,
  onCostCenterChange,
  sort,
  onSortChange,
}: JournalFiltersProps) {
  const ccItems = [
    { id: 'all', content: <span>كل مراكز الكلفة</span> },
    ...costCenters.map((c) => ({
      id: c.id,
      content: (
        <span>
          <span className="font-mono text-xs text-muted-foreground">{c.code}</span>
          <span className="ms-2">{c.name}</span>
        </span>
      ),
    })),
  ];

  const sortItems = JOURNAL_SORT_OPTIONS.map((o) => ({ id: o.id, content: <span>{o.label}</span> }));

  return (
    <Card className="p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">الحساب</label>
          <AccountAutoSelect
            accounts={accounts}
            value={account}
            onSelect={(a) => onAccountChange(a)}
            onClear={() => onAccountChange(null)}
            placeholder="كل الحسابات"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">مركز الكلفة</label>
          <TextSelect
            items={ccItems}
            value={costCenterId ?? 'all'}
            placeholder="كل مراكز الكلفة"
            onItemChanged={(item) => onCostCenterChange(item.id === 'all' ? null : String(item.id))}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">ترتيب</label>
          <TextSelect
            items={sortItems}
            value={sort}
            placeholder="ترتيب"
            onItemChanged={(item) => onSortChange(item.id as JournalSort)}
          />
        </div>
      </div>
    </Card>
  );
}