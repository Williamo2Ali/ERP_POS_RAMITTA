/**
 * تفقيط المبالغ بالطريقة المحاسبية الرسمية.
 * المخرج: «فقط أربعة وخمسون درهماً واثنان وخمسون فلساً لا غير»
 * يعتمد على حقول العملة من قاعدة البيانات (الاسم، الجمع، الجزء مفرداً/جمعاً،
 * وعدد أجزاء العملة الواحدة).
 */

/** معلومات العملة المطلوبة للتفقيط (تُقرأ من صفّ العملة في قاعدة البيانات). */
export interface TafqitParts {
  /** اسم العملة مفرداً (درهم / ليرة سورية). */
  name?: string;
  /** جمع اسم العملة للمبالغ 3–10 (دراهم / ليرات سورية). */
  namePlural?: string;
  /** اسم الجزء مفرداً (فلس / هللة / قرش). */
  subunitName?: string;
  /** اسم الجزء جمعاً (فلوس / هللات / قروش). */
  subunitNamePlural?: string;
  /** عدد أجزاء العملة الواحدة (100 افتراضياً، 1000 لدينار الكويت/العراق…). */
  subunitDivisor?: number;
}

const ones: string[] = [
  "",
  "واحد",
  "اثنان",
  "ثلاثة",
  "أربعة",
  "خمسة",
  "ستة",
  "سبعة",
  "ثمانية",
  "تسعة",
  "عشرة",
  "أحد عشر",
  "اثنا عشر",
  "ثلاثة عشر",
  "أربعة عشر",
  "خمسة عشر",
  "ستة عشر",
  "سبعة عشر",
  "ثمانية عشر",
  "تسعة عشر",
];

const tens: string[] = [
  "",
  "",
  "عشرون",
  "ثلاثون",
  "أربعون",
  "خمسون",
  "ستون",
  "سبعون",
  "ثمانون",
  "تسعون",
];

const hundreds: string[] = [
  "",
  "مئة",
  "مئتان",
  "ثلاثمئة",
  "أربعمئة",
  "خمسمئة",
  "ستمئة",
  "سبعمئة",
  "ثمانمئة",
  "تسعمئة",
];

function twoDigits(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ones[n];
  const t = Math.floor(n / 10);
  const r = n % 10;
  return r === 0 ? tens[t] : `${ones[r]} و${tens[t]}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const hText = hundreds[h];
  if (rest === 0) return hText || "صفر";
  const restText = twoDigits(rest);
  return h === 0 ? restText : `${hText} و${restText}`;
}

function scaleLabel(
  q: number,
  s: { one: string; two: string; many: string },
): string {
  if (q === 1) return s.one;
  if (q === 2) return s.two;
  if (q <= 10) return `${threeDigits(q)} ${s.many}`;
  if (q % 100 === 0) return q === 200 ? `مئتا ${s.one}` : `${threeDigits(q)} ${s.one}`;
  return `${threeDigits(q)} ${s.one}ًا`;
}

const scales = [
  { div: 1_000_000_000, one: "مليار", two: "ملياران", many: "مليارات" },
  { div: 1_000_000, one: "مليون", two: "مليونان", many: "ملايين" },
  { div: 1_000, one: "ألف", two: "ألفان", many: "آلاف" },
];

/** تحويل عدد صحيح إلى كلماته. */
function toWords(n: number): string {
  if (n === 0) return "صفر";
  const parts: string[] = [];
  let rest = n;
  for (const s of scales) {
    if (rest >= s.div) {
      const q = Math.floor(rest / s.div);
      rest = rest % s.div;
      parts.push(scaleLabel(q, s));
    }
  }
  if (rest > 0) parts.push(threeDigits(rest));
  return parts.join(" و");
}

/** مثنّى الاسم: درهم → درهمان، ليرة → ليرتان. */
function dualOf(sg: string): string {
  return sg.endsWith("ة") ? `${sg.slice(0, -1)}تان` : `${sg}ان`;
}

/** منصوب/تمييز مفرد: درهم → درهماً، ليرة → ليرةً. */
function accusativeOf(sg: string): string {
  return sg.endsWith("ة") ? `${sg}ً` : `${sg}ًا`;
}

/**
 * صيغة الاسم المرفقة بالعدد المذكور (وحدة/جزء):
 *   1  → مفرد            (درهم)
 *   2  → مثنى            (درهمان)
 *   3–10 → جمع           (دراهم)
 *   مضاعفات المئة → مفرد (مئة درهم)
 *   غير ذلك → مفرد منصوب (أربعة وخمسون درهماً)
 */
function nounFor(n: number, sg: string, plural: string): string {
  const u = n % 100;
  if (u === 1) return sg;
  if (u === 2) return dualOf(sg);
  if (u >= 3 && u <= 10) return plural || sg;
  if (n % 100 === 0) return sg;
  return accusativeOf(sg);
}

/**
 * تفقيط مبلغ بالأسلوب المحاسبي الرسمي.
 * @param value المبلغ (مثال: 54.52 → «فقط أربعة وخمسون درهماً واثنان وخمسون فلساً لا غير»)
 * @param parts معلومات العملة من قاعدة البيانات.
 */
export function formatAmountInWords(value: number, parts?: TafqitParts): string {
  const divisor =
    parts?.subunitDivisor && parts.subunitDivisor > 0 ? parts.subunitDivisor : 100;
  const name = parts?.name?.trim();
  const namePlural = parts?.namePlural?.trim();
  const subName = parts?.subunitName?.trim();
  const subPlural = parts?.subunitNamePlural?.trim();

  const neg = value < 0;
  const abs = Math.abs(value);

  let whole = Math.floor(abs + 1e-9);
  let sub = Math.round((abs - whole) * divisor);

  // حمل الفائض (مثلاً قسمة تقريبية تنتج divisor أجزاء في عملة واحدة)
  if (sub >= divisor) {
    const carry = Math.floor(sub / divisor);
    sub -= carry * divisor;
    whole += carry;
  }

  const chunks: string[] = [];

  if (whole > 0) {
    const numberWord = whole === 1 || whole === 2 ? "" : `${toWords(whole)} `;
    chunks.push(`${numberWord}${nounFor(whole, name || "الوحدة", namePlural || "")}`.trim());
  }

  if (sub > 0 && subName) {
    const numberWord = sub === 1 || sub === 2 ? "" : `${toWords(sub)} `;
    chunks.push(`${numberWord}${nounFor(sub, subName, subPlural || "")}`.trim());
  }

  let text = chunks.join(" و");
  if (text === "") text = "صفر";
  if (neg) text = `سالب ${text}`;

  return `فقط ${text} لا غير`;
}