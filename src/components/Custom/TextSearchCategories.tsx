import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { List, X } from 'lucide-react';
import { Input } from '@/components/ui/ui';

export type TextSearchCategoriesProps = {
  /** النص المعروض (مثال: "12 — مجموعة") — فارغ عند عدم الاختيار */
  value: string;
  /** يوجد اختيار؟ يبدّل الأيقونة (قائمة ⇄ X) */
  hasValue: boolean;
  /** فتح نافذة الاختيار — يربطه الأب بأي حدث */
  onPick: () => void;
  /** مسح الاختيار — يربطه الأب بأي حدث */
  onClear: () => void;
  /** كتابة يدوية في الحقل (اختياري): يُبلَّغ الأب بكل ما يُكتب */
  onChange?: (value: string) => void;
  placeholder?: string;
  /** عرض الحاوية (مثال: "w-[30%] min-w-44") */
  className?: string;
  /** للقراءة فقط (مقفل): يمنع الكتابة ويخفي زر التبديل (قائمة ⇄ X) */
  readOnly?: boolean;
  /** منتقي فقط: يمنع الكتابة مع إبقاء زر التبديل ظاهراً (مثل حقول الفلاتر والمنتقي من مودال) */
  typingDisabled?: boolean;
  /** أيقونة زر الاختيار (بدلاً من List) — أي أيقونة من lucide */
  pickIcon?: LucideIcon;
  /** عند true: الزر يتحول إلى X عند وجود قيمة. عند false: الزر دائماً يفتح الاختيار */
  clearOnValue?: boolean;
};

// حقل اختيار تصنيف عرضي بنفس تنسيق صفحة المنتجات: قابل للكتابة افتراضياً مع زر
// داخلي يتبدل (قائمة ⇄ X). يُمنع التحرير فقط عند تمرير readOnly من الأب.
export default function TextSearchCategories({
  value,
  hasValue,
  onPick,
  onClear,
  onChange,
  placeholder = 'اختيار...',
  className = '',
  readOnly = false,
  typingDisabled = false,
  pickIcon: PickIcon = List,
  clearOnValue = true,
}: TextSearchCategoriesProps) {
  const showClear = clearOnValue && hasValue;
  // نص الحقل: قابل للكتابة افتراضياً، ويتزامن مع قيمة الأب كلما تغيّرت
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  return (
    <div className={`relative ${className}`}>
      <Input
        readOnly={readOnly || typingDisabled}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange?.(event.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClear();
          }
        }}
        placeholder={placeholder}
        className="pl-10 text-base"
      />
      {!readOnly && (
        <button
          type="button"
          onClick={showClear ? onClear : onPick}
          aria-label={showClear ? 'إلغاء الاختيار' : 'اختيار'}
          title={showClear ? 'إلغاء الاختيار' : 'اختيار'}
          className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {showClear ? <X className="size-4" /> : <PickIcon className="size-4" />}
        </button>
      )}
    </div>
  );
}
