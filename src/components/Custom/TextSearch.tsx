import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/ui';

export type TextSearchProps = {
  value: string;
  onChange: (value: string) => void;
  /** تنفيذ البحث (زر العدسة أو Enter) — يربطه الأب بأي حدث */
  onSearch: () => void;
  /** إلغاء البحث (زر X) — يربطه الأب بأي حدث */
  onClear: () => void;
  /** هل يوجد بحث مطبّق؟ يبدّل الأيقونة (عدسة ⇄ X) */
  searching: boolean;
  placeholder?: string;
  /** عرض الحاوية (مثال: "min-w-52 flex-1" أو "w-[30%] min-w-44") */
  className?: string;
  /** مرجع لمربع الإدخال الأصلي — يسمح لأي مكوّن خارجي بنقل التركيز إليه */
  inputRef?: React.Ref<HTMLInputElement>;
};

// حقل بحث عرضي بنفس تنسيق صفحة المنتجات: زر داخلي يتبدل (عدسة ⇄ X).
// بلا أي منطق — الأب يمرر القيمة والأحداث فقط.
export default function TextSearch({
  value,
  onChange,
  onSearch,
  onClear,
  searching,
  placeholder = 'بحث...',
  className = '',
  inputRef,
}: TextSearchProps) {
  return (
    <div className={`relative ${className}`}>
      <Input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSearch();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClear();
          }
        }}
        placeholder={placeholder}
        className="pl-10 text-base"
      />
      <button
        type="button"
        onClick={searching ? onClear : onSearch}
        aria-label={searching ? 'إلغاء البحث' : 'بحث'}
        title={searching ? 'إلغاء البحث' : 'بحث'}
        className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        {searching ? <X className="size-4" /> : <Search className="size-4" />}
      </button>
    </div>
  );
}
