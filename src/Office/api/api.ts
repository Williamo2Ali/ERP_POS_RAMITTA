/**
 * نقاط الوصول المستقبلية لطلبات «موظفي المكتب» — تُستبدل بـ Supabase RPC
 * عند ربط النظام بإدارة طلبات الانضمام.
 */

export async function approveJoinRequest(_requestId: string): Promise<void> {
  throw new Error('approveJoinRequest: غير مربوط بعد');
}

export async function rejectJoinRequest(_requestId: string): Promise<void> {
  throw new Error('rejectJoinRequest: غير مربوط بعد');
}