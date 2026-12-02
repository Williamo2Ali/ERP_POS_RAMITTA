import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Landmark, X } from 'lucide-react';
import { Input } from '@/components/ui/ui';
import type { AccountRow } from '@/services/accountingService';
import ModalAccountsSelect from '@/pages/accounts/ModalAccountsSelect';

interface AccountAutoSelectProps {
  /** حسابات الترحيل (listPostingAccounts) — تأتي جاهزة من VoucherEditor */
  accounts: AccountRow[];
  /** الحساب المحدد حالياً في الصف */
  value: AccountRow | null;
  /** إضافة/تعديل الحساب في الصف */
  onSelect: (acc: AccountRow) => void;
  /** مسح الحساب من الصف */
  onClear: () => void;
  placeholder?: string;
  readOnly?: boolean;
  /** تقييد الاختيار على الصندوق/البنك (سند التحويل) */
  restrictToCashBank?: boolean;
  /** أيقونة زر الاختيار (بدلاً من Landmark) */
  pickIcon?: LucideIcon;
  className?: string;
}

function displayOf(acc: AccountRow | null): string {
  return acc ? `${acc.code} — ${acc.name}` : '';
}

// حقل حساب قابل للكتابة: لا يحدث أي شيء أثناء الكتابة — عند الضغط على Enter فقط
// يُقيَّم النص (رمز = تحديد فوري، جزء اسم بنتيجة واحدة = تحديد تلقائي، نتائج
// متعددة = فتح مودال الاختيار محمّلاً بالنص). الزر الجانبي يفتح المودال يدوياً
// أو يمسح الاختيار. بلا أي تعديل على TextSearchCategories أو ModalAccountsSelect.
export default function AccountAutoSelect({
  accounts,
  value,
  onSelect,
  onClear,
  placeholder = 'اختر الحساب...',
  readOnly = false,
  restrictToCashBank = false,
  pickIcon: PickIcon = Landmark,
  className = '',
}: AccountAutoSelectProps) {
  const [text, setText] = useState(displayOf(value));
  const [modalQuery, setModalQuery] = useState('');
  const [pickOpen, setPickOpen] = useState(false);

  const candidates = restrictToCashBank ? accounts.filter((a) => a.is_cash || a.is_bank) : accounts;

  // مزامنة النص عند تغيّر الحساب من الخارج (مسودة/تعديل/قيد تلقائي لسطر الصندوق)
  const valueId = value?.id ?? null;
  useEffect(() => {
    setText(displayOf(value));
  }, [valueId, value]);

  function commit(acc: AccountRow) {
    setText(displayOf(acc));
    setPickOpen(false);
    onSelect(acc);
  }

  function evaluate(queryRaw: string) {
    const query = queryRaw.trim();
    if (query === '') return;

    // رمز الحساب: تحديد فوري عند تطابق تام وعدم وجود رمز آخر يبدأ بالنص
    const exactCode = candidates.filter((a) => a.code === query);
    if (exactCode.length === 1) {
      const hasLonger = candidates.some((a) => a.code.length > query.length && a.code.startsWith(query));
      if (!hasLonger) {
        commit(exactCode[0]);
        return;
      }
    }

    // جزء من الاسم: نتيجة واحدة ⇒ تحديد تلقائي، نتائج 2+ ⇒ مودال بالنص، 0 ⇒ لا شيء
    const matches = candidates.filter((a) => a.name.includes(query));
    if (matches.length === 1) {
      commit(matches[0]);
    } else if (matches.length > 1) {
      setModalQuery(query);
      setPickOpen(true);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    // منع إرسال النموذج (النموذج يترحّل السند عند submit)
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
          aria-label="الحساب"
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

      <ModalAccountsSelect
        open={!readOnly && pickOpen}
        initialQuery={modalQuery}
        onConfirm={(acc) => commit(acc)}
        onClose={() => setPickOpen(false)}
        restrictToCashBank={restrictToCashBank}
      />
    </>
  );
}