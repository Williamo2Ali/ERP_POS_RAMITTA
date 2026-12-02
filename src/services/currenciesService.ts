import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';
import { fetchRates } from '@/lib/rates';

type CurrencyRow = Database['public']['Tables']['currencies']['Row'];
type CurrencyRateRow = Database['public']['Tables']['currency_rates']['Row'];

export interface Currency {
  id: string;
  business_id: string;
  code: string;
  name: string;
  name_plural: string | null;
  symbol: string | null;
  subunit_name_ar: string | null;
  subunit_name_ar_plural: string | null;
  subunit_name_en: string | null;
  subunit_symbol: string | null;
  subunit_divisor: number;
  exchange_rate: number;
  is_base: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CurrencyPartsInput {
  name_plural?: string;
  subunit_name_ar?: string;
  subunit_name_ar_plural?: string;
  subunit_name_en?: string;
  subunit_symbol?: string;
  subunit_divisor?: number | null;
}

export async function listCurrencies(): Promise<CurrencyRow[]> {
  const { data, error } = await supabase
    .from('currencies')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('is_base', { ascending: false })
    .order('name');
  if (error) throw new Error(error.message);
  return data ?? [];
}

function partsToRow(input: CurrencyPartsInput) {
  const divisor =
    input.subunit_divisor && input.subunit_divisor > 0
      ? input.subunit_divisor
      : 100;
  return {
    name_plural: input.name_plural?.trim() || null,
    subunit_name_ar: input.subunit_name_ar?.trim() || null,
    subunit_name_ar_plural: input.subunit_name_ar_plural?.trim() || null,
    subunit_name_en: input.subunit_name_en?.trim() || null,
    subunit_symbol: input.subunit_symbol?.trim() || null,
    subunit_divisor: divisor,
  };
}

export async function createCurrency(
  input: {
    code: string;
    name: string;
    symbol: string;
    exchange_rate: number;
  } & CurrencyPartsInput,
): Promise<CurrencyRow> {
  const { data, error } = await supabase
    .from('currencies')
    .insert({
      business_id: requireBusinessId(),
      code: input.code,
      name: input.name,
      symbol: input.symbol || null,
      exchange_rate: input.exchange_rate || 1,
      ...partsToRow(input),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateCurrency(
  id: string,
  input: { name: string; symbol: string; code?: string } & CurrencyPartsInput,
): Promise<void> {
  const { error } = await supabase
    .from('currencies')
    .update({
      name: input.name,
      symbol: input.symbol || null,
      ...(input.code ? { code: input.code } : {}),
      ...partsToRow(input),
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function toggleCurrencyActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('currencies').update({ is_active: isActive }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteCurrency(id: string): Promise<void> {
  const { error } = await supabase.from('currencies').delete().eq('id', id).eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
}

export async function setCurrencyRate(currencyId: string, rate: number): Promise<void> {
  const { error } = await supabase.rpc('set_currency_rate', { p_currency_id: currencyId, p_rate: rate });
  if (error) throw new Error(error.message);
}

export async function setBaseCurrency(currencyId: string, code: string): Promise<void> {
  const { error } = await supabase.rpc('set_base_currency', { p_currency_id: currencyId });
  if (error) throw new Error(error.message);

  // إبقاء عملة النشاط (businesses.currency) متزامنة مع العملة الأساسية الفعّالة
  // حتى يُعكس التغيير فوراً في كل صفحات التطبيق دون إعادة تشغيل/تحديث يدوي.
  // (إن فشل التحديث هنا بسبب الصلاحيات، لا نُفشل تغيير الأساسية التي نجحت أصلاً.)
  const biz = requireBusinessId();
  const { error: bizErr } = await supabase
    .from('businesses')
    .update({ currency: code })
    .eq('id', biz);
  if (bizErr) {
    console.warn('تعذّر مزامنة عملة النشاط مع العملة الأساسية:', bizErr.message);
  }
}

export async function listCurrencyRates(currencyId: string): Promise<CurrencyRateRow[]> {
  const { data, error } = await supabase
    .from('currency_rates')
    .select('*')
    .eq('business_id', requireBusinessId())
    .eq('currency_id', currencyId)
    .order('valid_from', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * إضافة العملات الافتراضية (العربية + العالمية) للبذرة إن لم تكن موجودة.
 */
export async function seedMyCurrencies(): Promise<void> {
  const { error } = await supabase.rpc('seed_my_currencies');
  if (error) throw new Error(error.message);
}

/**
 * جلب أحدث أسعار الصرف من فرنكفورتر (مجاني) وتحديث سعر كل عملة مقابل الأساسية.
 * تُسجَّل الأسعار تاريخياً عبر set_currency_rate.
 * يرجع عدد العملات التي حُدِّثت.
 */
export async function updateRatesFromInternet(): Promise<{ updated: number; total: number; skipped: string[] }> {
  const currencies = await listCurrencies();
  const base = currencies.find((c) => c.is_base);
  if (!base) throw new Error('لا توجد عملة أساسية محددة');
  if (!base.is_active) throw new Error('العملة الأساسية غير نشطة');

  const active = currencies.filter((c) => c.is_active && !c.is_base && c.code.toUpperCase() !== base.code.toUpperCase());

  // استدعاء واحد إلى فرنكفورتر لكافة العملات مقابل الأساسية
  const { rates, failed } = await fetchRates(base.code, active.map((c) => c.code));
  const skipped: string[] = [...failed];
  let updated = 0;

  // تأكد أن سعر العملة الأساسية = 1 دائماً
  if (base.exchange_rate !== 1) {
    await setCurrencyRate(base.id, 1);
  }

  for (const c of active) {
    const rate = rates[c.code.toUpperCase()];
    if (rate === undefined || Number.isNaN(rate) || rate <= 0) {
      skipped.push(c.code);
      continue;
    }
    await setCurrencyRate(c.id, Number(rate.toFixed(6)));
    updated += 1;
  }

  return { updated, total: active.length, skipped };
}