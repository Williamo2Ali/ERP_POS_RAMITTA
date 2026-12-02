import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Card, Input } from '@/components/ui/ui';
import TextSearchCategories from '@/components/Custom/TextSearchCategories';
import ModalSelection from '@/components/modals/ModalSelection';
import DatePeriod from '@/components/Calendar/DatePeriod';
import {
  VOUCHER_NUMBER_PREFIXES,
  type JournalPostedFilter,
  type VoucherType,
} from '@/services/accountingService';
import { useVoucherTypesStore, type CustomVoucherType } from '@/stores/voucherTypesStore';

export interface VoucherFiltersState {
  from: string;
  to: string;
  search: string;
  posted: JournalPostedFilter;
}

interface VoucherFiltersProps {
  filters: VoucherFiltersState;
  onChange: (patch: Partial<VoucherFiltersState>) => void;
  className?: string;
  typeValue?: VoucherType | 'all';
  onTypeChange?: (v: VoucherType | 'all') => void;
}

export function VoucherFilters({ filters, onChange, className, typeValue, onTypeChange }: VoucherFiltersProps) {
  const { getAll } = useVoucherTypesStore();
  const allTypes = getAll();
  const [typeModalOpen, setTypeModalOpen] = useState(false);

  const selectedType = typeValue && typeValue !== 'all' ? allTypes.find((t) => t.id === typeValue) : undefined;
  const typeText = selectedType
    ? `${selectedType.title} (${VOUCHER_NUMBER_PREFIXES[typeValue as VoucherType] ?? selectedType.prefix})`
    : '';

  function pickType(t: CustomVoucherType) {
    onTypeChange?.(t.id as VoucherType | 'all');
    setTypeModalOpen(false);
  }

  return (
    <Card className={`p-4 ${className ?? ''}`}>
      <div className={`grid gap-3 sm:grid-cols-2 ${onTypeChange ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {onTypeChange && (
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">نوع السند</label>
            <TextSearchCategories
              value={typeText}
              hasValue={Boolean(selectedType)}
              onPick={() => setTypeModalOpen(true)}
              onClear={() => onTypeChange?.('all')}
              placeholder="الكل"
              pickIcon={FileText}
              typingDisabled
            />
            <ModalSelection
              open={typeModalOpen}
              onClose={() => setTypeModalOpen(false)}
              title="اختيار نوع السند"
              items={allTypes}
              getItemId={(t) => t.id}
              mode="single"
              onConfirm={(s) => pickType(s as CustomVoucherType)}
              columns={[
                {
                  key: 'title',
                  label: 'نوع السند',
                  render: (t) => (
                    <span className="inline-flex items-center gap-2">
                      <span className="font-semibold">{t.title}</span>
                      <span dir="ltr" className="rounded bg-secondary px-1.5 font-mono text-[11px] text-muted-foreground">
                        {VOUCHER_NUMBER_PREFIXES[t.id as VoucherType] ?? t.prefix}
                      </span>
                    </span>
                  ),
                },
              ]}
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">الفترة</label>
          <DatePeriod
            startValue={filters.from}
            endValue={filters.to}
            onChange={(from, to) => onChange({ from, to })}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-foreground">بحث</label>
          <Input
            value={filters.search}
            onChange={(e) => onChange({ search: e.target.value })}
            placeholder="رقم السند أو البيان..."
          />
        </div>
      </div>
    </Card>
  );
}
