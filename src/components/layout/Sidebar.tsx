import { useLocation, useNavigate } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore, type SidebarMode } from '@/stores/useUiStore';
import { NAV_GROUPS } from '@/navigation/navManifest';
import { Tooltip } from '@/components/ui/Tooltip';
import { GroupControl, AccordionProvider } from '@/components/Groups/GroupControl';
import { clsx } from 'clsx';

export function Sidebar() {
  const profile = useAuthStore((s) => s.profile);
  const mode = useUiStore((s) => s.sidebarMode);
  const setMode = useUiStore((s) => s.setSidebarMode);
  const location = useLocation();
  const navigate = useNavigate();

  const isRail = mode === 'rail';
  const activePath = location.pathname;

  return (
    <aside
      className={clsx(
        'flex shrink-0 flex-col border-l border-border bg-card transition-all duration-200',
        isRail ? 'w-16 overflow-hidden' : 'w-64 overflow-hidden'
      )}
    >
      {/* الترويسة */}
      <div className={clsx('border-b border-border', isRail ? 'px-2 py-3' : 'px-4 py-5')}>
        {isRail ? (
          <div className="flex flex-col items-center gap-2">
            <span className="text-base font-bold text-primary">E</span>
            <SidebarModeToggle mode={mode} setMode={setMode} isRail />
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-lg font-bold text-primary">ERP / POS</div>
              {profile && (
                <div className="mt-1 truncate text-xs text-muted-foreground">{roleLabel(profile.role)}</div>
              )}
            </div>
            <SidebarModeToggle mode={mode} setMode={setMode} />
          </div>
        )}
      </div>

      {/* القائمة */}
      <nav className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-2">
        {!isRail ? (
          <AccordionProvider>
            {NAV_GROUPS.map((group) => (
              <GroupControl
                key={group.id}
                id={group.id}
                title={group.title}
                icon={group.icon}
                activePath={activePath}
                items={group.items.map((item) => ({
                  id: item.path,
                  label: item.label,
                  icon: item.icon,
                  badge: item.badge,
                  onClick: () => navigate(item.path),
                }))}
              />
            ))}
          </AccordionProvider>
        ) : (
          NAV_GROUPS.flatMap((group) =>
            group.items.map((item) => ({
              ...item,
              groupId: group.id,
            }))
          ).map((item) => (
            <div key={item.path} className="relative flex justify-center">
              <Tooltip label={item.label}>
                <a
                  href={item.path}
                  className={clsx(
                    'flex h-10 w-10 items-center justify-center rounded-md transition-colors',
                    activePath === item.path
                      ? 'bg-primary text-white [&_svg]:text-white'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  {item.badge && (
                    <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-destructive" />
                  )}
                </a>
              </Tooltip>
            </div>
          ))
        )}
      </nav>
    </aside>
  );
}

function SidebarModeToggle({
  mode,
  setMode,
  isRail,
}: {
  mode: SidebarMode;
  setMode: (m: SidebarMode) => void;
  isRail?: boolean;
}) {
  const next: SidebarMode = mode === 'full' ? 'rail' : 'full';
  const Icon = mode === 'full' ? PanelLeftOpen : PanelLeftClose;

  return (
    <Tooltip label={mode === 'full' ? 'طيّ الشريط إلى أيقونات' : 'توسيع الشريط'}>
      <button
        type="button"
        aria-label="تبديل وضع الشريط الجانبي"
        onClick={() => setMode(next)}
        className={clsx(
          'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-white',
          isRail && 'h-9 w-9'
        )}
      >
        <Icon className="h-4 w-4" />
      </button>
    </Tooltip>
  );
}

function roleLabel(role: string): string {
  const labels: Record<string, string> = {
    owner: 'مالك النشاط التجاري',
    admin: 'مدير عام',
    manager: 'مدير فرع',
    cashier: 'كاشير',
    accountant: 'محاسب',
    viewer: 'مستخدم للاطلاع فقط',
  };
  return labels[role] ?? role;
}
