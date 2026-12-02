import { useCallback, type ReactNode } from 'react';
import {
  NotificationProvider,
  useNotifier,
} from '@/components/NotificationToast/NotificationContext';
import type { Toast } from '@/components/NotificationToast/NotificationContext';

type ToastKind = 'success' | 'error' | 'info';

interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const kindToType: Record<ToastKind, Toast['type']> = {
  success: 'success',
  error: 'error',
  info: 'info',
};

const kindDuration: Record<ToastKind, number> = {
  success: 3500,
  error: 6000,
  info: 3500,
};

/**
 * موصل «توست التطبيق» إلى مكوّن NotificationToast القياسي.
 * كل صفحة تظل تستخدم useToast() بنفس الواجهة القديمة
 * (toast/success/error/info) والتنفيذ يعتمد NotificationProvider.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  return <NotificationProvider>{children}</NotificationProvider>;
}

export function useToast(): ToastContextValue {
  const { addToast } = useNotifier();

  const toast = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      addToast({
        type: kindToType[kind],
        title: message,
        message: '',
        duration: kindDuration[kind],
      });
    },
    [addToast]
  );

  const success = useCallback((m: string) => toast(m, 'success'), [toast]);
  const error = useCallback((m: string) => toast(m, 'error'), [toast]);
  const info = useCallback((m: string) => toast(m, 'info'), [toast]);

  return { toast, success, error, info };
}