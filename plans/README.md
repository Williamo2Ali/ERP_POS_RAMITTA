# Ramitta ERP / POS — نظام محاسبة ونقطة بيع

تطبيق محاسبة وإدارة مخزون ونقطة بيع (ERP + POS) بواجهة عربية كاملة (RTL)، يعمل كتطبيق سطح مكتب (Tauri) وكتطبيق ويب، مع دعم **العمل دون اتصال** لنقطة البيع ومزامنة تلقائية مع السحابة (Supabase).

> **حالة المشروع:** قيد التطوير — الإصدار `0.1.0`.
> المرحلة الحالية: **إكمال دورة المبيعات** (محرر الفاتورة جاهز واجهياً، وزر «حفظ وترحيل» ما زال غير موصول). راجع [`TODO.md`](./TODO.md) لخارطة الطريق الكاملة.

---

## 1. التقنيات

| الطبقة | التقنية |
|---|---|
| الواجهة | React 18 + TypeScript + Vite |
| التنسيق | Tailwind CSS (متغيرات CSS للثيمات) + MUI (للمنتقيات/التقاويم) + Framer Motion |
| الحالة | Zustand (حالة محلية) + TanStack Query (بيانات الخادم) |
| التوجيه | React Router v7 |
| الخلفية | Supabase: PostgreSQL + RLS + دوال RPC (`plpgsql`) + Realtime + Auth |
| سطح المكتب | Tauri v2 (Rust) + `tauri-plugin-sql` (SQLite محلي) |
| التقارير/الطباعة | jsPDF + jspdf-autotable (خط Amiri للعربية)، JsBarcode، qrcode |
| الخط | Cairo (واجهة)، Amiri (PDF) |

---

## 2. المعمارية

```
┌──────────────────────────── الواجهة (React) ────────────────────────────┐
│  pages/*  ←→  stores/* (Zustand)  ←→  services/* (استدعاءات Supabase)    │
└───────────────┬───────────────────────────────────────┬─────────────────┘
                │ متصل                                   │ دون اتصال (Tauri فقط)
                ▼                                        ▼
        Supabase (PostgreSQL)                  SQLite محلي  (src/local/*)
   RPC: process_sale, create_sales_return,      • كتالوج مُخزَّن (منتجات/وحدات/أسعار/مخزون…)
        post_stock_transfer, …                  • offline_queue: طابور فواتير بيع معلّقة
   RLS لكل business_id                                   │
                ▲                                        │
                └──────── syncEngine: pull (تغييرات) / push_sales_batch ◄──┘
```

**مبادئ أساسية في الكود:**

- **عزل المنشآت (multi-tenant):** كل جدول يحمل `business_id`، والسياسات (RLS) تعتمد `get_my_business_id()`.
- **العمليات الحرجة ذرّية في قاعدة البيانات:** البيع، المرتجع، المناقلة، إلغاء الفاتورة — كلها دوال RPC تُنشئ الفاتورة وحركة المخزون والقيد المحاسبي في معاملة واحدة. الواجهة لا تحسب المحاسبة بنفسها.
- **منع التكرار (idempotency):** `process_sale` يستقبل `p_idempotency_key` (يُستعمل `local_key` في الوضع دون اتصال).
- **مصدر الحقيقة للتنقل:** `src/navigation/navManifest.ts`.
- **المسودات محلية:** مسودات الفواتير والمناقلات والسندات تُحفظ محلياً مع حد يحدده مخطط الاشتراك (`getMaxDrafts`).

---

## 3. هيكل المجلدات

```
src/
├── App.tsx, main.tsx          نقطة الدخول (QueryClient, Router, تهيئة الوضع المحلي)
├── routes/                    AppRoutes, ProtectedRoute, roleGuard (معطّل حالياً)
├── navigation/navManifest.ts  تعريف القوائم والمجموعات
├── pages/                     صفحة لكل وحدة (sales, pos, products, accounts, vouchers, …)
├── components/
│   ├── layout/                الشريط الجانبي، التبويبات، رأس النافذة، مؤشر الاتصال
│   ├── Custom/                منتقيات ومكونات مخصصة (TextSelect, TreeView, OptionSelect…)
│   ├── modals/                نوافذ مشتركة (Numpad, Period, NumberToText…)
│   └── ui/                    عناصر أساسية (Button, Card, Modal, Toasts…)
├── services/                  طبقة الوصول للبيانات (Supabase) — ملف لكل مجال
├── stores/                    Zustand: auth, settings, currency, tabs, POS…
├── local/                     وضع عدم الاتصال: schema, db, queue, syncEngine, apply
├── lib/                       مساعدات (تنسيق، تواريخ، تفقيط، خط PDF)
└── types/database.types.ts    أنواع مولَّدة من Supabase

src-tauri/                     تطبيق سطح المكتب (Rust): حفظ حالة النافذة + إضافة SQL
supabase/
├── migrations/                مخطط قاعدة البيانات مرتّباً زمنياً (المصدر الرسمي)
├── scripts/                   سكربتات يدوية: بيانات تجريبية، مستخدمون، إصلاحات
├── diagnostics/               سكربتات تشخيص/إصلاح (المناقلات)
└── Tables/                    لقطة نصية للجداول والفهارس (مرجعية)
```

---

## 4. التشغيل محلياً

### المتطلبات

- Node.js 20+ و npm
- حساب/مشروع Supabase (أو `supabase start` محلياً عبر Docker)
- لنسخة سطح المكتب: Rust (stable) + متطلبات Tauri v2 لنظامك.
  ملف `.cargo/config.toml` يحصر `jobs = 1` لتفادي انهيار `rustc` على الأجهزة ضعيفة الذاكرة.

### الإعداد

```bash
# 1) التثبيت
npm install --legacy-peer-deps
# ⚠️ npm ci بدون هذا الخيار يفشل حالياً بسبب تعارض vite@8 مع @vitejs/plugin-react@4 (انظر TODO.md → 0.1)

# 2) متغيرات البيئة: أنشئ ملف .env في جذر المشروع
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon/publishable key>
# لا تضع service_role / secret key هنا أبداً — الواجهة تعمل في المتصفح.

# 3) قاعدة البيانات
npm run supabase:login
npx supabase link --project-ref <project-ref>
npm run db:push            # تطبيق كل ملفات supabase/migrations

# 4) التشغيل
npm run dev                # ويب على http://localhost:5173
npm run tauri dev          # سطح المكتب (يشغّل vite تلقائياً)   [اختصار: npm run win dev]
```

### الأوامر

| الأمر | الوظيفة |
|---|---|
| `npm run dev` | خادم التطوير (ويب) |
| `npm run build` | فحص TypeScript ثم بناء الإنتاج → `dist/` |
| `npm run lint` | ESLint (الإعداد غير مكتمل — انظر TODO) |
| `npm run tauri build` | بناء مثبّت سطح المكتب |
| `npm run db:push / db:pull / db:reset` | إدارة الهجرات |
| `npm run supabase:start / stop / status` | Supabase محلي |
| `npm run gen:types` | توليد `database.types.ts` (استبدل `YOUR_PROJECT_REF` أولاً) |

### بيانات تجريبية (اختياري)

سكربتات في `supabase/scripts/` تُشغَّل يدوياً من SQL Editor: `SeedDemoBusiness.sql`، `FakeData/01…05`، `seed_store_*`، `CreateTestUsers.sql`، `reset_all_data.sql` (⚠️ يحذف البيانات).

---

## 5. قاعدة البيانات

> المخطط يُدار بالكامل عبر `supabase/migrations` (≈ 70 ملفاً). **لا تعدّل الجداول يدوياً** — أضف migration جديداً.

**الجداول الرئيسية:** `businesses`, `profiles`, `branches`, `warehouses`, `products`, `product_units`, `product_prices`, `product_serial_numbers`, `price_levels`, `categories`, `units`, `inventory`, `inventory_batches`, `inventory_transactions`, `contacts` (زبائن/موردون), `sale_invoices(+lines, +batches)`, `sales_returns(+lines)`, `purchase_invoices(+lines)`, `stock_transfers(+lines)`, `stocktakes(+lines)`, `payments`, `accounts`, `journal_entries(+lines)`, `cost_centers`, `currencies`, `currency_rates`, `pos_stations`, `pos_sessions`, `devices`, `sync_changelog`, `subscription_plans`, `subscriptions`, `user_plans`, `settings`, `document_sequences`.

**الدوال (RPC) المعتمدة من الواجهة:**

| المجال | الدوال |
|---|---|
| المبيعات | `process_sale`, `void_sale_invoice`, `create_sales_return`, `product_unit_factor` |
| المناقلات | `create_draft_transfer`, `update_stock_transfer_draft`, `post_stock_transfer`, `reverse_stock_transfer`, `void_stock_transfer`, `delete_transfer_draft` |
| المحاسبة | `create_manual_journal`, `update_manual_voucher`, `delete_manual_voucher`, `get_journal_page`, `get_journal_totals`, `get_contact_statement`, `get_account_balance`, `seed_full_chart` |
| المنشأة/المستخدمون | `register_business`, `admin_create_profile_user`, `admin_update_profile_user`, `admin_reset_user_password`, `change_my_password` |
| الاشتراك | `get_my_subscription`, `upgrade_subscription`, `check_item_limit`, `check_pos_limit`, `check_user_limit` |
| POS/المزامنة | `generate_pos_activation_code`, `activate_pos_device`, `register_device`, `ping_device`, `pull_catalog_snapshot`, `pull_sync_changes`, `push_sales_batch`, `push_pos_stations` |

**المحاسبة التلقائية في `process_sale`:** يُنشئ قيداً من: الصندوق/الذمم (مدين) ← الإيراد (دائن)، وتكلفة البضاعة/المخزون (WAC)، وحساب الهدايا. تُقرأ الحسابات من جدول `settings` (`cash_account_id`, `sales_income_account_id`, `cogs_account_id`, `inventory_account_id`, `ar_account_id`, `gifts_expense_account_id`).

**الاشتراكات:** خطط (`subscription_plans`) تحدّ من الفروع ونقاط البيع والمستخدمين والأصناف والمسودات؛ تُفحص في قاعدة البيانات والواجهة معاً.

---

## 6. العمل دون اتصال (Tauri فقط)

1. عند التشغيل: `initLocalMode()` يهيّئ SQLite ويسجّل الجهاز ويراقب الاتصال.
2. **السحب:** لقطة كاملة للكتالوج عند أول مزامنة (`pull_catalog_snapshot`) ثم تغييرات تزايدية بمؤشر `last_pull_id`.
3. **الدفع:** عند انقطاع الاتصال تُحفظ مبيعات الكاشير في `offline_queue` وتُرفع لاحقاً عبر `push_sales_batch` (يعتمد `process_sale` لمنع التكرار).
4. المخزون المحلي يُنقَص فور البيع (`decrementLocalStock`) ويُصحَّح عند السحب التالي.

**قيود معروفة حالياً:** الأرقام التسلسلية (Serial) غير مدعومة دون اتصال، والهدايا/العملات غير ممرَّرة في حمولة الرفع. التفاصيل في `TODO.md` (المرحلة 5).

---

## 7. حالة الوحدات

الرموز: ✅ مكتمل وظيفياً · 🟡 جزئي · ⛔ غير موجود/غير موصول
> التقييم مبني على قراءة المسارات والخدمات والهجرات وبناء المشروع. لم تُراجَع كل وحدة سطراً بسطر، وتحتاج الوحدات المعلَّمة ✅ اختباراً يدوياً شاملاً قبل الإطلاق.

| الوحدة | المسار | الحالة | ملاحظات |
|---|---|---|---|
| المصادقة + إنشاء المتجر + الإعداد الأولي | `/login`, `/create-store` | ✅ | تسجيل منشأة، فرع رئيسي، نقاط بيع |
| لوحة التحكم | `/dashboard` | ✅ | تحديث لحظي عبر Realtime |
| المنتجات (بطاقة، وحدات، أسعار، سيريال) | `/products` | ✅ | `ProductCard` ضخم (2000 سطر) |
| التصنيفات / الوحدات | `/categories`, `/units` | ✅ | |
| المستودعات والفروع | `/warehouses`, `/store-branches` | ✅ | شجرة مستودعات + فروع متعددة |
| المخزون (عرض) | `/stock` | 🟡 | عرض فقط؛ لا أرصدة افتتاحية/تسويات/جرد |
| المناقلات | `/transfers` | ✅ | مسودات، ترحيل، عكس، فحوصات سلامة |
| الزبائن / الموردون | `/customers`, `/suppliers` | ✅ | حساب محاسبي تلقائي لكل جهة |
| كشف حساب العميل | نافذة في `/customers` | 🟡 | الترحيل/الأرصدة مؤجلة (`Statmentplan.md`) |
| العملات وأسعار الصرف | `/currencies` | ✅ | تحديث تلقائي يومي اختياري |
| مراكز الكلفة | `/cost-centers` | ✅ | |
| الباركود | `/barcodes` | ✅ | مصمم ملصقات |
| شجرة الحسابات / اليومية / الأستاذ / السندات | `/accounting/*` | ✅ | أدلة حسابات حسب الدولة |
| **فواتير المبيعات — القائمة والإلغاء** | `/sales` | ✅ | |
| **فواتير المبيعات — المحرر** | `PageSales` | 🟡 | واجهة كاملة؛ **«حفظ وترحيل» غير موصول** |
| مرتجعات المبيعات | `/sales/returns` | 🟡 | يعمل عبر `ReturnForm`؛ بحاجة تحسين وتكامل |
| نقطة البيع (كاشير) | `/pos` | ✅/🟡 | يعمل؛ ينقصه ورديات/طباعة إيصال/مرتجع في POS |
| **المشتريات** | `/purchases` | ⛔ | الجداول موجودة فقط؛ لا مسار ولا خدمة ولا دالة |
| الجرد | — | ⛔ | جداول `stocktakes` فقط |
| سندات القبض/الدفع على الفواتير | — | ⛔ | جدول `payments` موجود؛ لا واجهة ربط |
| التقارير | `/reports` | 🟡 | قائمة الدخل + الميزانية فقط، تُحسب في المتصفح |
| الإعدادات | `/settings` | 🟡 | بعض الأقسام `EmptyTab` |
| الاشتراكات | `/billing` | ✅ | |
| الأدوار والصلاحيات | — | ⛔ | `roleGuard` معطّل (الجميع مدير) |
| الاختبارات / CI | — | ⛔ | لا توجد |

---

## 8. مشاكل معروفة (مُلخّص)

- `npm ci` يفشل بدون `--legacy-peer-deps` (تعارض إصدارات).
- `process_sale` يضبط `tax_total = 0` — الضريبة في محرر الفاتورة لا تُحفظ.
- `PageSales` لا يحفظ المندوب/المرجع/شروط الدفع الآجل في قاعدة البيانات بعد.
- ملفات مولَّدة مُتتبَّعة في git (`vite.config.js`, `*.tsbuildinfo`, `vite.config.d.ts`) تتغيّر عند كل بناء.
- `.gitignore` يتجاهل المجلد `plans` والملف `.env.example`.
- ملف `supabase/.temp/` يحوي معرّف المشروع ومُتتبَّع.

الخطة التفصيلية لمعالجتها في [`TODO.md`](./TODO.md).

---

## 9. التوثيق وخطط العمل

- [`TODO.md`](./TODO.md): الخارطة الكاملة مقسّمة إلى مراحل.
- `docs/roadmap/PHASE-XX-*.md`: خطة تفصيلية لكل مرحلة تُنشأ عند البدء بها.
- `src/pages/customers/Statmentplan.md`, `src/styles/Theme.md`, `src/components/NotificationToast/GUID.md`: توثيق محلي لمكونات محددة.

## 10. اصطلاحات الكود

- واجهة عربية RTL؛ النصوص مكتوبة مباشرة بالعربية (لا نظام i18n حالياً).
- أرقام الفواتير والأكواد تُعرض `dir="ltr"`.
- كل منطق مالي/مخزني جديد = **دالة RPC + migration**، والواجهة تستدعيها عبر `services/`.
- لا مفاتيح سرية في الواجهة. الأسماء بالإنجليزية للكود والعربية للنصوص المعروضة.
