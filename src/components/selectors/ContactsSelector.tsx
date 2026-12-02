import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Select } from '@/components/ui/ui';
import { listContacts } from '@/services/contactsService';

// منقّي موحد للعملاء/الموردين — يُستخدم في فواتير البيع والشراء
export function ContactsSelector({
  mode,
  value,
  onChange,
  disabled = false,
}: {
  mode: 'customer' | 'supplier';
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const [enabled, setEnabled] = useState(false);
  const { data: rows = [] } = useQuery({
    queryKey: ['contacts', mode],
    queryFn: () => listContacts(mode),
    enabled,
  });

  useEffect(() => {
    const t = window.setTimeout(() => setEnabled(true), 0);
    return () => window.clearTimeout(t);
  }, []);

  const list = useMemo(
    () => rows.filter((c) => c.is_active && c.type !== (mode === 'customer' ? 'supplier' : 'customer')),
    [rows, mode]
  );

  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      <option value="">{mode === 'customer' ? 'عميل نقدي' : '— اختر المورد —'}</option>
      {list.map((c) => (
        <option key={c.id} value={c.id} disabled={c.is_blocked}>
          {c.name}
          {c.is_blocked ? ' — محظور' : ''}
        </option>
      ))}
    </Select>
  );
}