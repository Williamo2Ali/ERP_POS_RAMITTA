import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { PackageSearch, X } from 'lucide-react';
import { Input } from '@/components/ui/ui';
import type { ProductWithRelations } from '@/services/productsService';
import { searchSaleProducts } from '@/services/productsService';
import ModalProductsSelect from '@/pages/products/ModalProductsSelect';

interface ProductAutoSelectProps {
  /** المادة المحددة حالياً في الصف */
  value: ProductWithRelations | null;
  /** إضافة/تعديل المادة في الصف */
  onSelect: (product: ProductWithRelations) => void;
  /** مسح المادة من الصف */
  onClear: () => void;
  placeholder?: string;
  readOnly?: boolean;
  /** تحديد عدة مواد (افتراضي) أو مادة واحدة في المودال */
  multiSelect?: boolean;
  /** أيقونة زر الاختيار (بدلاً من PackageSearch) */
  pickIcon?: LucideIcon;
  className?: string;
}

function displayOf(product: ProductWithRelations | null): string {
  return product ? `${product.name} — ${product.barcode || ''}`.trim() : '';
}

// حقل مادة قابل للكتابة: لا يحدث أي شيء أثناء الكتابة — عند الضغط على Enter فقط
// يُقيَّم النص (باركود = تحديد فوري، جزء اسم بنتيجة واحدة = تحديد تلقائي،
// نتائج متعددة = فتح مودال الاختيار محمّلاً بالنص). الزر الجانبي يفتح المودال
// يدوياً أو يمسح الاختيار. بلا أي تعديل على TextSearch أو ModalProductsSelect.
// بحث المادة لا يتعامل مع رمز المادة إطلاقاً — الاسم والباركود فقط.
export default function ProductAutoSelect({
  value,
  onSelect,
  onClear,
  placeholder = 'اختر المادة...',
  readOnly = false,
  multiSelect = true,
  pickIcon: PickIcon = PackageSearch,
  className = '',
}: ProductAutoSelectProps) {
  const [text, setText] = useState(displayOf(value));
  const [modalQuery, setModalQuery] = useState('');
  const [pickOpen, setPickOpen] = useState(false);

  // مزامنة النص عند تغيّر المادة من الخارج
  const valueId = value?.id ?? null;
  useEffect(() => {
    setText(displayOf(value));
  }, [valueId, value]);

  function commit(product: ProductWithRelations) {
    setText(displayOf(product));
    setPickOpen(false);
    onSelect(product);
  }

  async function evaluate(queryRaw: string) {
    const query = queryRaw.trim();
    if (query === '') return;

    const matches = await searchSaleProducts(query);

    // باركود مطابق تماماً: تحديد فوري (لا يوجد مطابقة على رمز المادة)
    const exact = matches.filter((p) => p.barcode === query);
    if (exact.length === 1) {
      commit(exact[0]);
      return;
    }

    // جزء من الاسم: نتيجة واحدة ⇒ تحديد تلقائي، نتائج 2+ ⇒ مودال بالنص، 0 ⇒ لا شيء
    if (matches.length === 1) {
      commit(matches[0]);
    } else if (matches.length > 1) {
      setModalQuery(query);
      setPickOpen(true);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    // منع إرسال النموذج
    e.preventDefault();
    evaluate(text);
  }

  function handleClear() {
    setText('');
    setPickOpen(false);
    onClear();
  }

  function openPicker() {
    setModalQuery(text.trim());
    setPickOpen(true);
  }

  const hasValue = Boolean(value);

  return (
    <>
      <div className={`relative ${className}`}>
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="pl-10 text-base"
          disabled={readOnly}
          aria-label="المادة"
        />
        {!readOnly && (
          <button
            type="button"
            onClick={hasValue ? handleClear : openPicker}
            aria-label={hasValue ? 'إلغاء الاختيار' : 'اختيار'}
            title={hasValue ? 'إلغاء الاختيار' : 'اختيار'}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {hasValue ? <X className="size-4" /> : <PickIcon className="size-4" />}
          </button>
        )}
      </div>

      <ModalProductsSelect
        open={!readOnly && pickOpen}
        query={modalQuery}
        multiSelect={multiSelect}
        onConfirm={(products) => {
          const product = products[0];
          if (product) commit(product);
        }}
        onClose={() => setPickOpen(false)}
      />
    </>
  );
}