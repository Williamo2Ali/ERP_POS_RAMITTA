# GUID — مكوّنات الإشعارات والتوستم والساعة والتقويم

يشرح هذا الدليل المكوّنات الأربعة تحت `src/components/` وكيفية استخدامها
داخل التطبيق وكيفية تثبيت مكتباتها.

## المكتبات المطلوبة (مثبّتة)

| المكتبة | تُستخدم في |
|---|---|
| `lucide-react` | كل المكوّنات (الأيقونات) |
| `framer-motion` | `NotificationToast` (حركات الظهور/الخروج) |
| `sonner` | `NotificationBell/NotificationDialog` (توست مدمج) |
| `@mui/x-date-pickers` + `dayjs` + `@mui/material` + `@emotion/react` + `@emotion/styled` | `ClockAlarm/CustomTimePicker` |

ملاحظة عند التثبيت: يوجد تعارض peer قديم بين `vite@8` و`@vitejs/plugin-react@4`
فاستخدم `--legacy-peer-deps`:

```bash
npm install --legacy-peer-deps <الحزم...>
```

## 1) NotificationToast — توست التطبيق (معمَّم)

هذه الطريقة أصبحت **توست التطبيق الافتراضي** في كل الصفحات.

### البنية

- `NotificationContext.tsx` — مزوّد السياق + دالة `useNotifier()`.
- `NotificationManager.tsx` — حاوية التوستات أعلى المنتصف.
- `NotificationToast.tsx` — بطاقة التوست الواحد (نجاح/خطأ/معلومة).
- `src/components/ui/Toasts.tsx` — **الموصّل** بين واجهة `useToast()` القديمة
  و`NotificationProvider` حتى لا تتغير أي صفحة.

### طريقة الاستخدام داخل أي صفحة

```tsx
import { useToast } from '@/components/ui/Toasts';

function MyPage() {
  const toast = useToast();

  toast.success('تم الحفظ بنجاح');
  toast.error('تعذر الحفظ');
  toast.info('تمت المزامنة');
  toast('رسالة عامة', 'info');
}
```

ولا تحتاج أي صفحة لمزوّد إضافي: `ToastProvider` مسجّل مرة واحدة في `App.tsx`.

### توست غني (عنوان + وصف) عبر useNotifier مباشرة

```tsx
import { useNotifier } from '@/components/NotificationToast/NotificationContext';

const { addToast } = useNotifier();
addToast({ type: 'success', title: 'تم إنشاء الحساب', message: 'رمز الحساب: 121001' });
```

`Toast` يحمل: `type: 'success'|'error'|'info'` و`title` و`message` و`duration?`.

## 2) NotificationBell — جرس الإشعارات (عند احتياجه)

- `NotificationBell.tsx` — الجرس مع قائمة منسدلة وعلامة غير المقروء.
- `NotificationElement.tsx` — صف إشعار + `typeConfig`/`defaultNotifications`.
- `NotificationDialog.tsx` — نافذة تفاصيل + أزرار الموافقة/الرفض لأعضاء المكتب.

يعتمد على `useStore()` من `src/lib/mock-store.ts` (زوج من Zustand مُجهّز)
و`@/Office/api/api.ts` (نقاط `approveJoinRequest`/`rejectJoinRequest` ستُربط
لاحقاً بـ Supabase RPC). البنية جاهزة لكنها **غير مستوردة في التطبيق حالياً**
حتى تُربط بجدول الإشعارات الفعلي؛ عندها:

```tsx
import { NotificationBell } from '@/components/NotificationBell/NotificationBell';
// داخل الشريط العلوي:
<NotificationBell />
```

## 3) ClockAlarm — منتقي الوقت

- `AnalogTimePicker.tsx` — ساعة تناظرية (عقارب) كاملة بالسحب/النقر.
- `AnalogTimeSelect.tsx` — حقل منتقي مخصص (`label/value/onChange`)
  يدعم «صباحاً/مساءً» أو فترات محلية.
- `CustomTimePicker.tsx` — نظير MUI (`@mui/x-date-pickers`).

الاستخدام الشائع:

```tsx
import AnalogTimeSelect from '@/components/ClockAlarm/AnalogTimeSelect';

// value بصيغة 24 ساعة: "HH:mm"
<AnalogTimeSelect label="وقت الجلسة" value={time} onChange={setTime} />
```

## 4) Calendar — التقويم الشهري

- `MonthCalendar.tsx` — شبكة شهرية تبدأ من السبت، أحداث لكل يوم، تلميحات
  عائمة (portal)، وعداد شهر/سنة.

```tsx
import MonthCalendar, { type CalendarEvent } from '@/components/Calendar/MonthCalendar';

<MonthCalendar
  events={[{ date: '2026-08-28', title: 'جولة بيع', time: '10:00 ص' }]}
  onSelect={(key) => console.log(key)}
/>
```

يعتمد على `src/lib/dates.ts` (أسماء الشهور اللبنانية والغربية + `monthName`).

## ملاحظات عامة

- كل المكوّنات جاهزة للاستخدام ومغلقة النمط (لا تعتمد على مكتبة واجهة خارجية
  سوى `lucide-react` و`framer-motion` واختيارياً MUI للوقت).
- أي صفحة جديدة تعرض إشعارات تميل إلى `useToast()` أولاً، ثم
  `useNotifier().addToast` للتوستات الغنية.