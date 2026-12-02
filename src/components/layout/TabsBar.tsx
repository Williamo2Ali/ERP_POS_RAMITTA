import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Pin, X } from 'lucide-react';
import { useTabsStore, type WorkspaceTab } from '@/stores/useTabsStore';
import { findNavItem } from '@/navigation/navManifest';
import { clsx } from 'clsx';

export function TabsBar() {
  const tabs = useTabsStore((s) => s.tabs);
  const closeTab = useTabsStore((s) => s.closeTab);
  const closeAllTabs = useTabsStore((s) => s.closeAllTabs);
  const togglePin = useTabsStore((s) => s.togglePin);
  const navigate = useNavigate();
  const location = useLocation();
  const activePath = location.pathname;
  // موضع القائمة اليمينية (يمين/زر الفأرة) — يُعرض بموضع ثابت حتى لا يقتطع داخل الشريط
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  if (tabs.length === 0) return null;

  function handleClick(path: string) {
    if (path !== activePath) navigate(path);
  }

  function handleClose(path: string) {
    closeTab(path);
    // إن كنا نغلق التبويب النشط، ننتقل إلى أقرب تبويب متبقٍ أو لوحة التحكم
    if (path === activePath) {
      const remaining = tabs.filter((t) => t.path !== path || t.pinned);
      const nextActive = remaining[remaining.length - 1];
      navigate(nextActive ? nextActive.path : '/dashboard');
    }
  }

  const activeTab = tabs.find((t) => t.path === activePath);

  function handleContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  }

  function handleCloseCurrent() {
    setMenu(null);
    const target = activeTab;
    if (!target || target.pinned) return;
    handleClose(target.path);
  }

  function handleCloseAll() {
    setMenu(null);
    closeAllTabs();
    const remaining = useTabsStore.getState().tabs;
    const nextActive = remaining[remaining.length - 1];
    navigate(nextActive ? nextActive.path : '/dashboard');
  }

  return (
    <div
      dir="rtl"
      onContextMenu={handleContextMenu}
      className="flex items-center gap-1 overflow-x-auto border-b border-border bg-card px-2 py-1.5"
    >
      {tabs.map((tab) => (
        <TabPill
          key={tab.path}
          tab={tab}
          active={tab.path === activePath}
          onClick={() => handleClick(tab.path)}
          onClose={() => handleClose(tab.path)}
          onTogglePin={() => togglePin(tab.path)}
        />
      ))}

      {menu && (
        <>
          {/* خلفية تلغي القائمة عند الضغط أو النقر بالزر الأيمن خارجها */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(null);
            }}
          />
          <div
            className="fixed z-50 w-52 overflow-hidden rounded-md border border-border bg-popover py-1 shadow-dialog"
            style={{
              left: Math.min(menu.x, window.innerWidth - 220),
              top: Math.min(menu.y, window.innerHeight - 140),
            }}
          >
            <MenuButton
              disabled={!activeTab || activeTab.pinned}
              onClick={handleCloseCurrent}
            >
              إغلاق التبويب الحالي
            </MenuButton>
            <MenuButton onClick={handleCloseAll}>إغلاق كافة التبويبات</MenuButton>
          </div>
        </>
      )}
    </div>
  );
}

function MenuButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2 px-3 py-2 text-right text-sm text-foreground hover:bg-accent hover:text-white disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function TabPill({
  tab,
  active,
  onClick,
  onClose,
  onTogglePin,
}: {
  tab: WorkspaceTab;
  active: boolean;
  onClick: () => void;
  onClose: () => void;
  onTogglePin: () => void;
}) {
  const item = findNavItem(tab.path);
  const Icon = item?.icon;

  return (
    <div
      onClick={onClick}
      className={clsx(
        'group flex shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm font-medium transition-colors',
        active
          ? 'border-primary/40 bg-primary/10 text-foreground'
          : 'border-transparent text-muted-foreground hover:bg-accent hover:text-white'
      )}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0 text-current" />}
      <span className="whitespace-nowrap">{tab.label}</span>

      {/* عند التمرير يظهر زر التثبيت/الإغلاق؛ والمثبَّت يظهر باستمرار */}
      {tab.pinned ? (
        <Pin className="h-3.5 w-3.5 shrink-0 text-current" onClick={onTogglePin} />
      ) : (
        <button
          type="button"
          aria-label={`إغلاق ${tab.label}`}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="rounded p-0.5 text-current opacity-0 transition-opacity hover:bg-black/10 group-hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}