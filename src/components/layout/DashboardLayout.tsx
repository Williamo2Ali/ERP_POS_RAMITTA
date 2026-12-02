import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { WindowHeader } from './WindowHeader';
import { TabsBar } from './TabsBar';
import { useAuthStore } from '@/stores/authStore';
import { useTabsStore } from '@/stores/useTabsStore';
import { findNavItem } from '@/navigation/navManifest';


export function DashboardLayout() {
  const profile = useAuthStore((s) => s.profile);
  const location = useLocation();
 

  const openTab = useTabsStore((s) => s.openTab);
  useEffect(() => {
    const path = location.pathname;
    const item = findNavItem(path);
    if (!item) return;
    const pinned = path === '/dashboard';
    openTab({ path, label: item.label, pinned });
  }, [location.pathname, openTab]);

  if (!profile || !profile.business_id) {
    return <Navigate to="/create-store" replace />;
  }

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <WindowHeader />
        <TabsBar />
    
        <main className={`flex-1 overflow-y-auto ${location.pathname === '/sales' || location.pathname === '/transfers' ? 'p-0' : 'p-3 sm:p-6'}`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
