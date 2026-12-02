import { createContext, useContext, useState, type ComponentType, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { clsx } from 'clsx';

export type GroupControlItem = {
  id: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  badge?: string;
  onClick?: () => void;
};

type AccordionCtxValue = {
  expandedId: string | null;
  toggle: (id: string) => void;
};

const AccordionCtx = createContext<AccordionCtxValue | null>(null);

export function AccordionProvider({ children }: { children: ReactNode }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const toggle = (id: string) => setExpandedId((prev) => (prev === id ? null : id));
  return <AccordionCtx.Provider value={{ expandedId, toggle }}>{children}</AccordionCtx.Provider>;
}

type GroupControlProps = {
  id: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
  items: GroupControlItem[];
  activePath?: string;
  className?: string;
  size?: 'sm' | 'md';
};

export function GroupControl({
  id,
  title,
  icon: GroupIcon,
  items,
  activePath,
  className,
  size = 'md',
}: GroupControlProps) {
  const ctx = useContext(AccordionCtx);
  const [expandedInternal, setExpandedInternal] = useState(false);

  const expanded = ctx ? ctx.expandedId === id : expandedInternal;
  const toggle = ctx
    ? () => ctx.toggle(id)
    : () => setExpandedInternal((v) => !v);

  const isSmall = size === 'sm';

  return (
    <div className={clsx('group-control', className)}>
      <button
        type="button"
        onClick={toggle}
        className={clsx(
          'flex w-full items-center justify-between gap-2 rounded-md transition-colors',
          isSmall ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm',
          expanded
            ? 'bg-primary text-white'
            : 'text-muted-foreground hover:bg-accent hover:text-white'
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <GroupIcon className={clsx('shrink-0', isSmall ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
          <span className="truncate font-semibold">{title}</span>
        </span>
        <ChevronDown
          className={clsx(
            'shrink-0 transition-transform duration-200',
            isSmall ? 'h-3.5 w-3.5' : 'h-4 w-4',
            expanded ? 'rotate-180 text-white' : 'text-muted-foreground'
          )}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className={clsx('space-y-0.5 px-1 pt-1', isSmall && 'px-0.5')}>
              {items.map((item) => (
                <GroupControlItem
                  key={item.id}
                  item={item}
                  active={activePath ? item.id === activePath : false}
                  isSmall={isSmall}
                />
              ))}
            </div>
            <div aria-hidden="true" className="mx-2 my-1 h-px bg-border" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function GroupControlItem({
  item,
  active,
  isSmall,
}: {
  item: GroupControlItem;
  active: boolean;
  isSmall: boolean;
}) {
  const Icon = item.icon;

  return (
    <button
      type="button"
      onClick={item.onClick}
      className={clsx(
        'flex w-full items-center gap-2 rounded-md transition-colors text-right',
        isSmall ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm',
        active
          ? 'bg-muted text-foreground font-semibold'
          : 'text-foreground hover:bg-accent hover:text-accent-foreground'
      )}
    >
      {Icon && <Icon className={clsx('shrink-0', isSmall ? 'h-3.5 w-3.5' : 'h-4 w-4')} />}
      <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
      {item.badge && (
        <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
          {item.badge}
        </span>
      )}
      {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
    </button>
  );
}
