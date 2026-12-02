# 🎨 مكون ColorSelect - الإصدار المحدث

مكون React متقدم لاختيار الألوان بـ **100 لون** مع **شريط تمرير أفقي** وتجربة مستخدم محسّنة.

---

## 📦 الميزات الرئيسية

### ✨ الميزات الجديدة

- **100 لون** - بدلاً من 50 لون في الإصدار السابق
- **شريط تمرير أفقي** - عرض الألوان في 5 صفوف و 20 عمود مع تمرير سلس
- **حجم ثابت** - المكون يحتفظ بنفس الحجم بغض النظر عن عدد الألوان
- **ألوان احترافية** - تدرجات لونية منظمة ومتناسقة
- **دعم RTL كامل** - متوافق تماماً مع النصوص العربية

### 🎯 الميزات الموجودة

- منتقي ألوان مخصص (HSV Picker)
- التقاط اللون من الشاشة (Eyedropper)
- ألوان حديثة المستخدمة (Recently Used)
- دعم بدون لون (No Color)
- حقول إدخال RGB
- قيم افتراضية قابلة للتخصيص
- تعطيل خيارات (disabled state)
- أيقونات من Lucide React

---

## 🚀 التثبيت والإعداد

### 1. استبدال الملف القديم

قم باستبدال ملف `ColorSelect.tsx` القديم بالملف الجديد:

```bash
cp ColorSelect.tsx src/components/Colors/ColorSelect.tsx
```

### 2. التحقق من التبعيات

تأكد من أن لديك المكتبات المطلوبة:

```bash
npm install react lucide-react
npm install -D tailwindcss
```

### 3. استيراد المكون

```tsx
import ColorSelect from '@/components/Colors/ColorSelect';
```

---

## 💻 الاستخدام

### الاستخدام الأساسي

```tsx
import { useState } from 'react';
import ColorSelect from '@/components/Colors/ColorSelect';

export function MyComponent() {
  const [color, setColor] = useState<string | null>('#1E3A5F');

  return (
    <ColorSelect 
      value={color}
      onValueChange={setColor}
      label="لون النص"
    />
  );
}
```

### مع الخيارات المخصصة

```tsx
<ColorSelect 
  value={color}
  onValueChange={setColor}
  label="اختر لونك"
  showLabel={true}
  allowNoColor={true}
  disabled={false}
  defaultValue="#1E3A5F"
  fullWidth={true}
/>
```

---

## 📋 الخصائص (Props)

### `ColorSelectProps`

| الخاصية | النوع | الافتراضي | الوصف |
|--------|-------|----------|-------|
| `value` | `string \| null` | `undefined` | اللون المختار حالياً |
| `onValueChange` | `function` | - | يُستدعى عند تغيير اللون |
| `label` | `string` | `"لون الخط"` | عنوان المكون |
| `showLabel` | `boolean` | `true` | عرض النص بجانب مربع اللون |
| `defaultValue` | `string \| null` | `"#1E3A5F"` | القيمة الافتراضية |
| `disabled` | `boolean` | `false` | تعطيل المكون |
| `fullWidth` | `boolean` | `false` | ملء عرض الحاوية الأب |
| `allowNoColor` | `boolean` | `true` | السماح بخيار "بدون لون" |
| `themeColors` | `ColorOption[][]` | DEFAULT_THEME_COLORS | ألوان السمة المخصصة |
| `standardColors` | `ColorOption[]` | DEFAULT_STANDARD_COLORS | الألوان القياسية |
| `triggerClassName` | `string` | - | CSS للزر الخارجي |
| `panelClassName` | `string` | - | CSS لحاوية اللوحة |
| `boxWidth` | `number \| string` | - | عرض مربع اللون |
| `boxHeight` | `number` | - | ارتفاع مربع اللون |
| `colorWidth` | `number \| string` | - | عرض الدائرة اللونية |
| `colorHeight` | `number` | - | ارتفاع الدائرة اللونية |
| `boxPadding` | `number` | - | الحشو الداخلي |

---

## 🎨 الألوان المتاحة

### الصفوف الخمس من الألوان

#### الصف 1️⃣ - الألوان الأساسية الفاتحة
```
#FFFFFF (أبيض)
#000000 (أسود)
#E7E6E6 (رمادي فاتح)
... و 17 لون إضافي
```

#### الصف 2️⃣ - الألوان الفاتحة جداً 80%
```
#F2F2F2 (أبيض داكن ٥٪)
#7F7F7F (أسود فاتح ٥٠٪)
#D0CECE (رمادي فاتح داكن ١٠٪)
... و 17 لون إضافي
```

#### الصف 3️⃣ - الألوان المتوسطة الفاتحة 60%
#### الصف 4️⃣ - الألوان المتوسطة 40%
#### الصف 5️⃣ - الألوان الداكنة 25%

**المجموع: 100 لون في 5 صفوف**

---

## 📱 المكونات الفرعية

### `ColorSelectPanel`

لوحة اختيار الألوان بدون زر التشغيل. مفيدة للتضمين المباشر:

```tsx
import { ColorSelectPanel } from '@/components/Colors/ColorSelect';

<ColorSelectPanel 
  value={color}
  onValueChange={setColor}
  label="اختر اللون"
/>
```

### `CustomColorArea`

منتقي ألوان مخصص مع HSV Picker:

```
- مربع التشبع والقيمة (Saturation/Value Square)
- شريط Hue
- حقول RGB
- زر التقاط اللون (Eyedropper)
```

### `ColorSwatch`

عينة اللون الفردية:

```tsx
<ColorSwatch 
  option={{ value: '#FF0000', label: 'أحمر' }}
  selected={true}
  onSelect={() => {}}
/>
```

---

## 🔄 معالجة الأحداث

### عند تغيير اللون

```tsx
const handleColorChange = (newColor: string | null) => {
  console.log('اللون المختار:', newColor);
  // newColor مثلاً: "#FF0000" أو null
};

<ColorSelect onValueChange={handleColorChange} />
```

### الألوان الحديثة

يتم تخزين آخر 8 ألوان مستخدمة تلقائياً:

```
المستخدمة مؤخرًا
#FF0000
#00FF00
#0000FF
...
```

---

## 🎨 التخصيص المتقدم

### استخدام ألوان مخصصة

```tsx
const customColors = [
  [
    { value: '#FF0000', label: 'أحمر' },
    { value: '#00FF00', label: 'أخضر' },
    // ... المزيد من الألوان
  ],
];

<ColorSelect 
  themeColors={customColors}
  standardColors={[
    { value: '#FFFFFF', label: 'أبيض' },
    { value: '#000000', label: 'أسود' },
  ]}
/>
```

### تخصيص الأنماط

```tsx
<ColorSelect 
  triggerClassName="custom-trigger-class"
  panelClassName="custom-panel-class"
/>
```

---

## 🌐 الدعم اللغوي

جميع النصوص مترجمة للعربية:

```
لون الخط ← Label
ألوان السمة ← Theme Colors
ألوان قياسية ← Standard Colors
المستخدمة مؤخرًا ← Recently Used
بدون لون ← No Color
ألوان مخصصة ← Custom Colors
التقاط لون من الشاشة ← Eyedropper
```

---

## 📐 الحسابات والتحويلات

### تحويل HSV إلى RGB

```typescript
function hsvToRgb(h: number, s: number, v: number): RGB {
  // حساب RGB من HSV
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  // ... الحسابات
}
```

### تحويل RGB إلى HEX

```typescript
function rgbToHex({ r, g, b }: RGB) {
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}
```

---

## 🎯 حالات الاستخدام

### 1. محرر المستندات
```tsx
// اختيار لون النص والخلفية
<ColorSelect label="لون النص" />
<ColorSelect label="لون الخلفية" />
```

### 2. إعدادات الموقع
```tsx
// تخصيص ألوان الموقع
<ColorSelect label="اللون الأساسي" defaultValue="#4472C4" />
```

### 3. نماذج التصميم
```tsx
// اختيار ألوان الشركة
<ColorSelect 
  themeColors={companyColors}
  allowNoColor={false}
/>
```

### 4. محرر الصور
```tsx
// التقاط ألوان من الصور
<ColorSelect showLabel={false} />
```

---

## ⚙️ الأداء

- **حجم المكون**: ~50KB (minified)
- **التحديثات**: تحديثات سريعة في الوقت الفعلي
- **الذاكرة**: استخدام محسّن للذاكرة
- **التوافقية**: يعمل على جميع المتصفحات الحديثة

---

## 🔒 الأمان

- ✅ لا توجد حقن XSS
- ✅ التحقق من قيم HEX
- ✅ معالجة آمنة للألوان
- ✅ عدم تخزين بيانات حساسة

---

## 🐛 استكشاف الأخطاء

### المشكلة: لا يظهر شريط التمرير الأفقي

**الحل**: تأكد من أن حاوية الألوان لديها `overflow-x-auto`

```tsx
// تحقق من الكود:
<div className="overflow-x-auto rounded-md border border-border bg-surface py-2">
```

### المشكلة: الألوان تظهر بحجم خاطئ

**الحل**: تأكد من أن `ColorSwatch` له حجم ثابت 7×7

```typescript
className="relative flex size-7 items-center justify-center"
```

### المشكلة: Eyedropper لا يعمل

**الحل**: تحقق من دعم المتصفح (Chrome, Edge فقط حالياً)

```typescript
const eyedropperSupported = typeof window !== "undefined" && "EyeDropper" in window;
```

---

## 📚 الموارد الإضافية

- **Tailwind CSS**: https://tailwindcss.com
- **React Documentation**: https://react.dev
- **Lucide Icons**: https://lucide.dev
- **Color Theory**: https://en.wikipedia.org/wiki/Color_space

---

## 📝 سجل التغييرات

### الإصدار 2.0 (الحالي)
- ✨ إضافة 50 لون جديد (100 لون إجمالاً)
- ✨ شريط تمرير أفقي
- 🔧 تحسين الأداء
- 🐛 إصلاح الأخطاء

### الإصدار 1.0
- الإطلاق الأولي مع 50 لون

---

## 📧 الدعم والمساعدة

للإبلاغ عن الأخطاء أو الاقتراحات، يرجى التواصل مع فريق التطوير.

---

## 📄 الترخيص

هذا المكون متاح تحت الترخيص MIT.

---

**تم آخر تحديث**: سبتمبر 2026