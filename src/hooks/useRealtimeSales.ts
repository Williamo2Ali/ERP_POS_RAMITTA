import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';

interface SaleChangePayload {
  new: {
    status?: string | null;
  };
}

/**
 * يشترك في أحداث sale_invoices الخاصة بالنشاط التجاري الحالي
 * ويستدعي onNewSale عند تسجيل فاتورة مؤكَّدة (posted).
 * يُستخدم في لوحة المدير لتحديث المبيعات لحظياً.
 */
export function useRealtimeSales(businessId: string | null | undefined, onNewSale?: () => void): void {
  const callbackRef = useRef(onNewSale);
  callbackRef.current = onNewSale;

  useEffect(() => {
    if (!businessId) return;

    const channel = supabase
      .channel(`realtime-sales-${businessId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'sale_invoices',
          filter: `business_id=eq.${businessId}`,
        },
        (payload) => {
          const row = payload as unknown as SaleChangePayload;
          if (row?.new?.status === 'posted') callbackRef.current?.();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [businessId]);
}
