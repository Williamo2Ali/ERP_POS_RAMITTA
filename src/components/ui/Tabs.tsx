import { useState, type ReactNode } from 'react';
import { clsx } from 'clsx';

export type TabItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  content?: ReactNode;
};

// تبويبات عرضية خفيفة — تحكم مسيطر/غير مسيطر مع تبويب نشط واحد
export function Tabs({
  tabs,
  defaultValue,
  activeId,
  onActiveChange,
  className,
}: {
  tabs: TabItem[];
  defaultValue?: string;
  activeId?: string;
  onActiveChange?: (id: string) => void;
  className?: string;
}) {
  const [internal, setInternal] = useState(defaultValue ?? tabs[0]?.id ?? '');
  const current = activeId ?? internal;
  const setCurrent = (id: string) => {
    if (activeId === undefined) setInternal(id);
    onActiveChange?.(id);
  };
  const activeTab = tabs.find((t) => t.id === current);
  return (
    <div className={clsx('flex h-full flex-col', className)} role="tablist">
      <div className="-mx-4 flex gap-1 border-b border-border px-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === current}
            onClick={() => setCurrent(t.id)}
            className={clsx(
              'flex min-w-0 items-center gap-2.5 border-b-2 px-2 py-2 text-xs font-medium transition-colors',
              t.id === current
                ? 'border-primary font-bold text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t.icon}
            <span className="truncate leading-normal">{t.label}</span>
          </button>
        ))}
      </div>
      <div className="flex-1 py-1">{activeTab?.content ?? null}</div>
    </div>
  );
}