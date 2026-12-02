import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from '@/routes/AppRoutes';
import { useAuthStore } from '@/stores/authStore';
import { useCurrencyInit } from '@/hooks/useCurrencyInit';
import { ToastProvider } from '@/components/ui/Toasts';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export default function App() {
  const init = useAuthStore((s) => s.init);

  // تحميل عملة العرض + التحديث التلقائي اليومي للأسعار (إن كان مفعّلاً)
  useCurrencyInit();

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    // داخل تطبيق سطح المكتب فقط: تهيئة SQLite المحلية ومراقبة المزامنة
    void import('@/local/tauri')
      .then(async ({ isTauri }) => {
        if (isTauri()) {
          const { initLocalMode } = await import('@/local/syncEngine');
          await initLocalMode();
        }
      })
      .catch((e) => console.error('فشل تهيئة الوضع المحلي:', e));
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
