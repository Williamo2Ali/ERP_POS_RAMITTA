import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'متغيرات البيئة VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY غير مضبوطة. راجع ملف .env'
  );
}

// تنبيه: هذا الملف يعمل في المتصفح، لذا يجب استخدام المفتاح العام
// (anon / publishable) فقط. لا تضع SUPABASE_SECRET_KEY هنا أبداً —
// ذلك المفتاح يتجاوز RLS بالكامل ويجب أن يبقى على الخادم فقط
// (Edge Functions)، ولا يُستخدم إطلاقاً في كود الواجهة الأمامية.
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
