# Legal Office Assistant — Executive Design System (v2)

## نظرة عامة

نظام تصميم تنفيذي لتطبيق مكتب المحام، يدعم الوضع الفاتح والداكن مع واجهة عربية (RTL).

---

## 1. الألوان الأساسية (Color Scales)

### Primary — Deep Navy (#1E3A5F)

| Token                 | Light Mode | Dark Mode |
| --------------------- | ---------- | --------- |
| `--color-primary-50`  | `#EEF2F7`  | -         |
| `--color-primary-100` | `#DCE4EE`  | -         |
| `--color-primary-200` | `#B7C7DD`  | -         |
| `--color-primary-300` | `#8BA5C4`  | -         |
| `--color-primary-400` | `#5D80A8`  | -         |
| `--color-primary-500` | `#3D6A99`  | -         |
| `--color-primary-600` | `#2E5A8A`  | -         |
| `--color-primary-700` | `#26466F`  | -         |
| `--color-primary-800` | `#1E3A5F`  | -         |
| `--color-primary-900` | `#162B47`  | -         |
| `--color-primary-950` | `#0E1D30`  | -         |

### Neutral — Slate

| Token                 | Value                    |
| --------------------- | ------------------------ |
| `--color-neutral-50`  | `oklch(0.985 0.004 256)` |
| `--color-neutral-100` | `oklch(0.969 0.005 256)` |
| `--color-neutral-200` | `oklch(0.932 0.008 256)` |
| `--color-neutral-300` | `oklch(0.869 0.012 257)` |
| `--color-neutral-400` | `oklch(0.738 0.016 257)` |
| `--color-neutral-500` | `oklch(0.601 0.018 258)` |
| `--color-neutral-600` | `oklch(0.479 0.019 259)` |
| `--color-neutral-700` | `oklch(0.384 0.02 260)`  |
| `--color-neutral-800` | `oklch(0.285 0.02 262)`  |
| `--color-neutral-900` | `oklch(0.215 0.022 263)` |
| `--color-neutral-950` | `oklch(0.143 0.02 264)`  |

### Success — Green

| Token                 | Value                    |
| --------------------- | ------------------------ |
| `--color-success-50`  | `oklch(0.975 0.024 155)` |
| `--color-success-100` | `oklch(0.945 0.045 155)` |
| `--color-success-200` | `oklch(0.89 0.06 155)`   |
| `--color-success-300` | `oklch(0.805 0.088 155)` |
| `--color-success-400` | `oklch(0.703 0.113 155)` |
| `--color-success-500` | `oklch(0.619 0.132 155)` |
| `--color-success-600` | `oklch(0.519 0.122 155)` |
| `--color-success-700` | `oklch(0.431 0.102 155)` |
| `--color-success-800` | `oklch(0.352 0.08 155)`  |
| `--color-success-900` | `oklch(0.282 0.062 155)` |

### Warning — Amber

| Token                 | Value                   |
| --------------------- | ----------------------- |
| `--color-warning-50`  | `oklch(0.975 0.032 85)` |
| `--color-warning-100` | `oklch(0.943 0.06 85)`  |
| `--color-warning-200` | `oklch(0.897 0.088 85)` |
| `--color-warning-300` | `oklch(0.839 0.128 83)` |
| `--color-warning-400` | `oklch(0.79 0.15 80)`   |
| `--color-warning-500` | `oklch(0.72 0.148 78)`  |
| `--color-warning-600` | `oklch(0.634 0.135 75)` |
| `--color-warning-700` | `oklch(0.532 0.115 71)` |
| `--color-warning-800` | `oklch(0.452 0.096 67)` |
| `--color-warning-900` | `oklch(0.382 0.078 63)` |

### Danger — Red

| Token                | Value                   |
| -------------------- | ----------------------- |
| `--color-danger-50`  | `oklch(0.971 0.017 27)` |
| `--color-danger-100` | `oklch(0.938 0.035 27)` |
| `--color-danger-200` | `oklch(0.885 0.06 27)`  |
| `--color-danger-300` | `oklch(0.804 0.102 27)` |
| `--color-danger-400` | `oklch(0.704 0.16 27)`  |
| `--color-danger-500` | `oklch(0.601 0.205 27)` |
| `--color-danger-600` | `oklch(0.522 0.195 27)` |
| `--color-danger-700` | `oklch(0.442 0.17 27)`  |
| `--color-danger-800` | `oklch(0.372 0.14 27)`  |
| `--color-danger-900` | `oklch(0.302 0.11 27)`  |

### Info — Sky

| Token              | Value                    |
| ------------------ | ------------------------ |
| `--color-info-50`  | `oklch(0.971 0.014 252)` |
| `--color-info-100` | `oklch(0.938 0.028 252)` |
| `--color-info-200` | `oklch(0.884 0.05 252)`  |
| `--color-info-300` | `oklch(0.802 0.079 252)` |
| `--color-info-400` | `oklch(0.678 0.098 251)` |
| `--color-info-500` | `oklch(0.55 0.096 251)`  |
| `--color-info-600` | `oklch(0.471 0.086 251)` |
| `--color-info-700` | `oklch(0.392 0.074 252)` |
| `--color-info-800` | `oklch(0.32 0.058 252)`  |
| `--color-info-900` | `oklch(0.252 0.046 253)` |

### Fields & Utility Colors

| Token                    | Value     | Description               |
| ------------------------ | --------- | ------------------------- |
| `--color-field`          | `#FFFFFF` | Input field background    |
| `--color-field-icon`     | `#4B5563` | Input field icon color    |
| `--color-error-bg`       | `#FDE8E8` | Error banner background   |
| `--color-error-border`   | `#F8B4B4` | Error banner border       |
| `--color-error-text`     | `#C53030` | Error banner text         |
| `--color-success-bg`     | `#E9F7EF` | Success banner background |
| `--color-success-border` | `#A7E3C1` | Success banner border     |
| `--color-success-text`   | `#1B7A43` | Success banner text       |

---

## 2. الألوان الدلالية (Semantic Colors)

### الوضع الفاتح (Light Mode)

| Token                      | Value                      |
| -------------------------- | -------------------------- |
| `--background`             | `#F4F6F9`                  |
| `--foreground`             | `#1E3A5F`                  |
| `--surface`                | `#FFFFFF`                  |
| `--surface-foreground`     | `#1E3A5F`                  |
| `--card`                   | `#FFFFFF`                  |
| `--card-foreground`        | `#1E3A5F`                  |
| `--popover`                | `#FFFFFF`                  |
| `--popover-foreground`     | `#1E3A5F`                  |
| `--primary`                | `#1E3A5F`                  |
| `--primary-foreground`     | `#FFFFFF`                  |
| `--primary-soft`           | `#2E5A8A`                  |
| `--secondary`              | `var(--color-neutral-100)` |
| `--secondary-foreground`   | `#1E3A5F`                  |
| `--muted`                  | `var(--color-neutral-100)` |
| `--muted-foreground`       | `#6B7280`                  |
| `--accent`                 | `#1E3A5F`                  |
| `--accent-foreground`      | `#FFFFFF`                  |
| `--accent-soft`            | `var(--color-primary-50)`  |
| `--destructive`            | `#C53030`                  |
| `--destructive-foreground` | `#FFFFFF`                  |
| `--success`                | `var(--color-success-600)` |
| `--success-foreground`     | `#FFFFFF`                  |
| `--warning`                | `var(--color-warning-500)` |
| `--warning-foreground`     | `var(--color-primary-950)` |
| `--info`                   | `var(--color-info-600)`    |
| `--info-foreground`        | `#FFFFFF`                  |
| `--border`                 | `#D1D5DB`                  |
| `--input`                  | `#D1D5DB`                  |
| `--ring`                   | `#1E3A5F`                  |

### الوضع الداكن (Dark Mode)

| Token                      | Value                                |
| -------------------------- | ------------------------------------ |
| `--background`             | `var(--color-primary-950)` (#0E1D30) |
| `--foreground`             | `var(--color-neutral-100)`           |
| `--surface`                | `var(--color-primary-900)` (#162B47) |
| `--surface-foreground`     | `var(--color-neutral-100)`           |
| `--card`                   | `var(--color-primary-900)`           |
| `--card-foreground`        | `var(--color-neutral-100)`           |
| `--popover`                | `var(--color-primary-900)`           |
| `--popover-foreground`     | `var(--color-neutral-100)`           |
| `--primary`                | `var(--color-primary-500)` (#3D6A99) |
| `--primary-foreground`     | `var(--color-neutral-50)`            |
| `--primary-soft`           | `var(--color-primary-300)` (#8BA5C4) |
| `--secondary`              | `var(--color-primary-700)` (#26466F) |
| `--secondary-foreground`   | `var(--color-neutral-100)`           |
| `--muted`                  | `var(--color-primary-800)` (#1E3A5F) |
| `--muted-foreground`       | `var(--color-neutral-400)`           |
| `--accent`                 | `var(--color-primary-500)`           |
| `--accent-foreground`      | `var(--color-neutral-50)`            |
| `--accent-soft`            | `var(--color-primary-800)`           |
| `--destructive`            | `var(--color-danger-500)`            |
| `--destructive-foreground` | `var(--color-neutral-50)`            |
| `--success`                | `var(--color-success-500)`           |
| `--success-foreground`     | `var(--color-neutral-50)`            |
| `--warning`                | `var(--color-warning-400)`           |
| `--warning-foreground`     | `var(--color-primary-950)`           |
| `--info`                   | `var(--color-info-500)`              |
| `--info-foreground`        | `var(--color-neutral-50)`            |
| `--border`                 | `oklch(1 0 0 / 12%)`                 |
| `--input`                  | `oklch(1 0 0 / 15%)`                 |
| `--ring`                   | `#8BA5C4`                            |

---

## 3. نصف الأقطار (Border Radius)

| Token          | Value                        |
| -------------- | ---------------------------- |
| `--radius`     | `0.875rem`                   |
| `--radius-xs`  | `0.25rem`                    |
| `--radius-sm`  | `calc(var(--radius) - 4px)`  |
| `--radius-md`  | `calc(var(--radius) - 2px)`  |
| `--radius-lg`  | `var(--radius)`              |
| `--radius-xl`  | `calc(var(--radius) + 4px)`  |
| `--radius-2xl` | `calc(var(--radius) + 8px)`  |
| `--radius-3xl` | `calc(var(--radius) + 12px)` |

---

## 4. الظلال (Shadows)

| Token                 | Value                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `--shadow-card`       | `0 1px 2px oklch(0.26 0.05 264 / 0.06), 0 4px 16px -2px oklch(0.26 0.05 264 / 0.1)`         |
| `--shadow-card-hover` | `0 2px 4px oklch(0.26 0.05 264 / 0.06), 0 12px 28px -6px oklch(0.26 0.05 264 / 0.16)`       |
| `--shadow-dialog`     | `0 8px 24px -4px oklch(0.26 0.05 264 / 0.14), 0 24px 48px -12px oklch(0.26 0.05 264 / 0.2)` |
| `--shadow-float`      | `0 4px 12px oklch(0.26 0.05 264 / 0.08), 0 12px 24px -6px oklch(0.26 0.05 264 / 0.14)`      |
| `--shadow-elegant`    | `0 10px 30px -12px color-mix(in oklab, var(--primary) 25%, transparent)`                    |
| `--shadow-gold`       | `0 12px 32px -8px color-mix(in oklab, var(--accent) 45%, transparent)`                      |

---

## 5. الخطوط (Typography)

| Token                     | Value                                           |
| ------------------------- | ----------------------------------------------- |
| `--font-sans`             | `"Cairo", ui-sans-serif, system-ui, sans-serif` |
| `--font-display`          | `"Cairo", ui-sans-serif, system-ui, sans-serif` |
| `--font-mono`             | `"Cairo", ui-sans-serif, system-ui, sans-serif` |
| `--text-2xs`              | `0.6875rem`                                     |
| `--text-2xs--line-height` | `1rem`                                          |

---

## 6. المسافات والأحجام (Spacing & Sizes)

### Sidebar

| Property               | Value   |
| ---------------------- | ------- |
| Sidebar Width          | `16rem` |
| Sidebar Width (Mobile) | `18rem` |
| Sidebar Width (Icon)   | `3rem`  |

### Header

| Property      | Value         |
| ------------- | ------------- |
| Header Height | `4rem` (h-16) |

---

## 7. المكونات (Components)

### Button Variants

| Variant     | Class                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------ |
| Default     | `bg-primary text-primary-foreground shadow hover:bg-primary/90`                            |
| Destructive | `bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90`             |
| Outline     | `border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground` |
| Secondary   | `bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80`                   |
| Ghost       | `hover:bg-accent hover:text-accent-foreground`                                             |
| Link        | `text-primary underline-offset-4 hover:underline`                                          |

### Button Sizes

| Size    | Class                         |
| ------- | ----------------------------- |
| Default | `h-10 px-4 py-2`              |
| Small   | `h-8 rounded-md px-3 text-xs` |
| Large   | `h-11 rounded-lg px-8`        |
| Icon    | `h-9 w-9`                     |

### Badge Variants

| Variant     | Class                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------- |
| Default     | `border-transparent bg-primary text-primary-foreground shadow hover:bg-primary/80`             |
| Secondary   | `border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80`              |
| Destructive | `border-transparent bg-destructive text-destructive-foreground shadow hover:bg-destructive/80` |
| Outline     | `text-foreground`                                                                              |

### Card

| Element          | Class                                                   |
| ---------------- | ------------------------------------------------------- |
| Card             | `rounded-xl border bg-card text-card-foreground shadow` |
| Card Header      | `flex flex-col space-y-1.5 p-6`                         |
| Card Title       | `font-semibold leading-none tracking-tight`             |
| Card Description | `text-sm text-muted-foreground`                         |
| Card Content     | `p-6 pt-0`                                              |
| Card Footer      | `flex items-center p-6 pt-0`                            |

### Input

| Property   | Value                                             |
| ---------- | ------------------------------------------------- |
| Height     | `h-10`                                            |
| Border     | `border border-input`                             |
| Background | `bg-card`                                         |
| Text       | `text-sm`                                         |
| Focus Ring | `focus-visible:ring-1 focus-visible:ring-ring`    |
| Disabled   | `disabled:cursor-not-allowed disabled:opacity-50` |

### Dialog

| Property | Value                                                  |
| -------- | ------------------------------------------------------ |
| Overlay  | `fixed inset-0 z-50 bg-black/80`                       |
| Content  | `fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg` |
| Border   | `border bg-background`                                 |
| Shadow   | `shadow-lg`                                            |

### Tabs

| Element | Class                                                                                                |
| ------- | ---------------------------------------------------------------------------------------------------- |
| List    | `inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground`          |
| Trigger | `inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium` |
| Active  | `data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow`   |

---

## 8. الأدوات المساعدة (Utility Classes)

### Safe Areas (Mobile)

```css
.app-top-safe {
  padding-top: env(safe-area-inset-top, 0px);
}
.app-bottom-safe {
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
```

### Chat Wallpaper

```css
.chat-wallpaper {
  background-image:
    radial-gradient(
      circle at 20% 20%,
      color-mix(in oklab, var(--primary) 4%, transparent) 0,
      transparent 40%
    ),
    radial-gradient(
      circle at 80% 60%,
      color-mix(in oklab, var(--primary) 3%, transparent) 0,
      transparent 45%
    ),
    radial-gradient(
      circle at 40% 90%,
      color-mix(in oklab, var(--primary) 3%, transparent) 0,
      transparent 40%
    );
}
```

### No Scrollbar

```css
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
```

---

## 9. الوضع الداكن (Dark Mode)

يتم تفعيل الوضع الداكن بإضافة class `.dark` على عنصر `<html>`:

```tsx
// تفعيل الوضع الداكن
<html class="dark">
```

### تبديل بين الوضعين

```tsx
import { useEffect, useState } from "react";

function useTheme() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [isDark]);

  return { isDark, toggle: () => setIsDark(!isDark) };
}
```

---

## 10. الثوابت الأخرى (Additional Constants)

### ألوان إضافية مستخدمة في التطبيق

| Color             | Hex Value | Usage            |
| ----------------- | --------- | ---------------- |
| Amber             | `#F59E0B` | Warning icons    |
| Sky               | `#0EA5E9` | Info icons       |
| Emerald           | `#10B981` | Success icons    |
| Violet            | `#8B5CF6` | Token balance    |
| Destructive Light | `#FEF2F2` | Error background |

### أبعاد خاصة

| Property          | Value             |
| ----------------- | ----------------- |
| Mobile Breakpoint | `768px` (md)      |
| Tablet Breakpoint | `1024px` (lg)     |
| Card Padding      | `1.5rem` (p-6)    |
| Grid Gap          | `0.75rem` (gap-3) |

---

## 11. بنية الملفات (File Structure)

```
src/
├── styles.css              # ملف الثيم الرئيسي
├── components/
│   └── ui/                 # مكونات واجهة المستخدم
│       ├── button.tsx
│       ├── card.tsx
│       ├── dialog.tsx
│       ├── input.tsx
│       ├── badge.tsx
│       ├── tabs.tsx
│       └── ...
└── lib/
    └── utils.ts            # أدوات مساعدة (cn function)
```

---

## 12. مثال للتطبيق (Implementation Example)

```css
@import "tailwindcss" source(none);
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

@theme {
  /* Primary Scale */
  --color-primary-50: #eef2f7;
  --color-primary-100: #dce4ee;
  --color-primary-200: #b7c7dd;
  --color-primary-300: #8ba5c4;
  --color-primary-400: #5d80a8;
  --color-primary-500: #3d6a99;
  --color-primary-600: #2e5a8a;
  --color-primary-700: #26466f;
  --color-primary-800: #1e3a5f;
  --color-primary-900: #162b47;
  --color-primary-950: #0e1d30;

  /* Typography */
  --font-sans: "Cairo", ui-sans-serif, system-ui, sans-serif;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  /* ... other semantic colors ... */
}

:root {
  --radius: 0.875rem;
  --background: #f4f6f9;
  --foreground: #1e3a5f;
  --primary: #1e3a5f;
  --primary-foreground: #ffffff;
  /* ... other light mode values ... */
}

.dark {
  --background: var(--color-primary-950);
  --foreground: var(--color-neutral-100);
  --primary: var(--color-primary-500);
  /* ... other dark mode values ... */
}

@layer base {
  * {
    border-color: var(--color-border);
  }
  html,
  body {
    font-family: "Cairo", sans-serif;
    background-color: var(--color-background);
    color: var(--color-foreground);
  }
}
```

---

## 13. ملاحظات مهمة (Important Notes)

1. **RTL Support**: التطبيق يدعم الاتجاه من اليمين لليسار، تأكد من إضافة `dir="rtl"` على عنصر `<html>`

2. **Tailwind CSS v4**: يستخدم النظام Tailwind CSS v4 مع صيغة `@theme` الجديدة

3. **الخط**: خط Cairo هو الخط الأساسي ويجب استيراده من Google Fonts

4. **المتغيرات**: جميع الألوان معرفة كـ CSS Custom Properties لسهولة التخصيص

5. **الوضع الداكن**: يتم التحكم به عبر class `.dark` على العنصر الجذري

6. **الأداء**: يتم استخدام `oklch` للألوان المحايدة لضبط أفضل للتباين

---

## 14. تراخيص المكتبات (Library Licenses)

| Library                    | Version  | Purpose             |
| -------------------------- | -------- | ------------------- |
| `@radix-ui/*`              | ^1.1.x   | UI primitives       |
| `tailwindcss`              | ^4.2.1   | Utility-first CSS   |
| `class-variance-authority` | ^0.7.1   | Component variants  |
| `clsx`                     | ^2.1.1   | Conditional classes |
| `tailwind-merge`           | ^3.5.0   | Class merging       |
| `tw-animate-css`           | ^1.3.4   | CSS animations      |
| `lucide-react`             | ^0.575.0 | Icons               |
| `vaul`                     | ^1.1.2   | Drawer component    |
| `sonner`                   | ^2.0.7   | Toast notifications |
| `framer-motion`            | ^12.42.2 | Animations          |
| `recharts`                 | ^2.15.4  | Charts              |
| `react-hook-form`          | ^7.71.2  | Form handling       |
| `zod`                      | ^3.24.2  | Schema validation   |

---

_آخر تحديث: 2026-08-27_
_الإصدار: v2.0_
