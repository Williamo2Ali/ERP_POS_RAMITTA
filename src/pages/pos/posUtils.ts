import type { ProductWithRelations } from '@/services/productsService';
import type { Database } from '@/types/database.types';

type PaymentMethod = Database['public']['Enums']['payment_method'];

const PAYMENT_ENUM = new Set<PaymentMethod>(['cash', 'card', 'bank_transfer', 'credit']);

export function isCreditMethod(methodId: string): boolean {
  return methodId === 'credit';
}

// يحوّل معرف طريقة الدفع (حتى المخصص منها) إلى قيمة enum المتاحة في قاعدة البيانات
export function toStoredPaymentMethod(methodId: string): PaymentMethod {
  return PAYMENT_ENUM.has(methodId as PaymentMethod) ? (methodId as PaymentMethod) : 'cash';
}

export function salePrice(p: ProductWithRelations): number {
  if (!p.product_prices || p.product_prices.length === 0) return Number(p.cost_price);
  const base = p.product_prices.find((pp) => pp.price_level_id === null) ?? p.product_prices[0];
  return Number(base.price);
}

export function unitPrice(p: ProductWithRelations, unitId: string): number {
  const prices = p.product_prices ?? [];
  if (prices.length > 0) {
    const exact = prices.find((pp) => pp.unit_id === unitId && pp.price_level_id === null);
    if (exact) return Number(exact.price);
    const fallback = prices.find((pp) => pp.unit_id === unitId);
    if (fallback) return Number(fallback.price);
  }
  const unit = p.product_units?.find((u) => u.unit_id === unitId);
  return salePrice(p) * Number(unit?.factor ?? 1);
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('ar', {
    timeStyle: 'short',
    hour12: true,
  }).format(new Date(value));
}

let audioCtx: AudioContext | null = null;

function ctx(): AudioContext | null {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

// تنبيه صوتي خفيف عبر WebAudio — لا يتطلب أي ملفات
export function playBeep(kind: 'ok' | 'error'): void {
  const ac = ctx();
  if (!ac) return;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.type = kind === 'ok' ? 'sine' : 'square';
  osc.frequency.value = kind === 'ok' ? 880 : 220;
  gain.gain.setValueAtTime(0.08, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.12);
  osc.start();
  osc.stop(ac.currentTime + 0.12);
}