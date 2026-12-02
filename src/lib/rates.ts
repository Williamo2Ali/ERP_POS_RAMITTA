const BASE_URL = 'https://api.frankfurter.dev/v2';

// المصدر: Frankfurter (ECB) — مجاني، بلا مفاتيح وبلا حدود يومية.
// endpoint متعدد العملات: /v2/rates?base=X&quotes=Y1,Y2,... يرجّع مصفوفة بكل الأزواج دفعة واحدة.
// endpoint فردي:   /v2/rate/{base}/{quote}

export interface RateResult {
  date: string;
  base: string;
  quote: string;
  rate: number;
}

function parseAmount(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function fetchSingle(base: string, quote: string): Promise<RateResult> {
  const url = `${BASE_URL}/rate/${encodeURIComponent(base)}/${encodeURIComponent(quote)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`تعذر جلب سعر الصرف ${base}/${quote} (${res.status})`);
  const data = await res.json();
  const rate = parseAmount(data?.rate);
  if (rate === null) throw new Error(`استجابة غير صالحة من مصدر الأسعار`);
  return { date: data?.date, base: data?.base, quote: data?.quote, rate };
}

/**
 * جلب أسعار صرف عدة عملات مقابل عملة أساسية واحدة في استدعاءٍ واحد.
 * يرجع خريطة: { CODE: rate } حيث rate = عدد وحدات CODE لكل 1 قاعدة.
 * أي عملة غير مدعومة تُسقط من النتيجة (مع قائمة الرموز غير الناجحة).
 */
export async function fetchRates(
  base: string,
  quotes: string[]
): Promise<{ rates: Record<string, number>; failed: string[]; date?: string }> {
  const codes = [...new Set(quotes.map((q) => q.trim().toUpperCase()).filter((q) => q))];
  const baseU = base.toUpperCase();
  const external = codes.filter((c) => c !== baseU);

  const rates: Record<string, number> = { [baseU]: 1 };
  const failed: string[] = [];

  if (external.length === 0) return { rates, failed };

  try {
    const params = new URLSearchParams({ base: baseU, quotes: external.join(',') });
    const res = await fetch(`${BASE_URL}/rates?${params.toString()}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list: unknown[] = Array.isArray(data) ? data : data?.rates;
    if (Array.isArray(list)) {
      let date: string | undefined;
      for (const item of list) {
        const obj = item as { quote?: string; rate?: number; date?: string };
        const rate = parseAmount(obj?.rate);
        if (obj?.quote && rate !== null) rates[obj.quote.toUpperCase()] = rate;
        if (!date && typeof obj?.date === 'string') date = obj.date;
      }
      // العملات المطلوبة التي لم تظهر تُعتبر فاشلة
      for (const c of external) if (!(c in rates)) failed.push(c);
      return { rates, failed, date };
    }
    throw new Error('صيغة استجابة غير متوقعة');
  } catch {
    // تراجع: جلب كل زوج على حدة عندما يفشل النداء المتعدد
    const settled = await Promise.allSettled(external.map((c) => fetchSingle(baseU, c)));
    settled.forEach((s, idx) => {
      if (s.status === 'fulfilled') rates[s.value.quote.toUpperCase()] = s.value.rate;
      else failed.push(external[idx]);
    });
    return { rates, failed };
  }
}

/**
 * يرجع سعر صرف عملة مقابلة `quote` مقابل عملة أساسية `base`.
 */
export async function getExchangeRate(base: string, quote: string): Promise<number> {
  const b = base.toUpperCase();
  const q = quote.toUpperCase();
  if (b === q) return 1;
  const { rates, failed } = await fetchRates(b, [q]);
  if (failed.includes(q)) throw new Error(`العملة ${q} غير مدعومة من مصدر الأسعار`);
  return rates[q];
}

/**
 * تحويل مبلغ من عملة إلى أخرى مباشرة عبر فرنكفورتر.
 * convertAmount(100, 'USD', 'SYP') => كم سورياً يقابل 100 دولار.
 */
export async function convertAmount(amount: number, from: string, to: string): Promise<number> {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return amount;
  const rate = await getExchangeRate(f, t);
  return amount * rate;
}
