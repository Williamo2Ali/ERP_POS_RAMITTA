import { useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  PanelRightClose,
  PanelRightOpen,
  X,
  User,
  CreditCard,
  MapPin,
  FileText,
  type LucideIcon,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, ErrorBox, Input, Spinner } from '@/components/ui/ui';
import TextSelect from '@/components/Custom/TextSelect';
import { useResizableModal } from '@/hooks/useResizableModal';
import { useToast } from '@/components/ui/Toasts';
import { createContact, updateContact, type ContactInput } from '@/services/contactsService';
import { listPostingAccounts } from '@/services/accountingService';
import { listPriceLevels } from '@/services/salesService';
import type { Database } from '@/types/database.types';
import { localScopeKey } from '@/lib/localScope';

type ContactRow = Database['public']['Tables']['contacts']['Row'];
type ContactType = Database['public']['Enums']['contact_type'];

type SupplierCardTab = 'general' | 'financial' | 'address' | 'notes';

const TABS: { id: SupplierCardTab; label: string; title: string; subtitle: string; icon: LucideIcon }[] = [
  {
    id: 'general',
    label: 'عام',
    title: 'بيانات عامة',
    subtitle: 'البيانات الأساسية للتعريف بالمورد',
    icon: User,
  },
  {
    id: 'financial',
    label: 'المالي والسياسات',
    title: 'البيانات المالية',
    subtitle: 'الحساب المرتبط والحد الائتماني ومستوى السعر',
    icon: CreditCard,
  },
  {
    id: 'address',
    label: 'العنوان',
    title: 'بيانات العنوان',
    subtitle: 'عنوان المورد للاستلام والطباعة',
    icon: MapPin,
  },
  {
    id: 'notes',
    label: 'ملاحظات',
    title: 'ملاحظات عامة',
    subtitle: 'أي ملاحظات إضافية حول المورد',
    icon: FileText,
  },
];

const PANEL_MARGIN = 4;
const POS_STORAGE_KEY = 'supplier-card-pos';

interface SuppliersCardProps {
  open: boolean;
  editing: ContactRow | null;
  onClose: () => void;
  type: 'customer' | 'supplier';
}

export default function SuppliersCard({ open, editing, onClose, type }: SuppliersCardProps) {
  const qc = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<SupplierCardTab>('general');
  const [name, setName] = useState(editing?.name ?? '');
  const [company, setCompany] = useState(editing?.company ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [accountId, setAccountId] = useState(editing?.account_id ?? '');
  const [creditLimit, setCreditLimit] = useState(editing?.credit_limit ?? 0);
  const [priceLevelId, setPriceLevelId] = useState(editing?.price_level_id ?? '');
  const [taxNumber, setTaxNumber] = useState(editing?.tax_number ?? '');
  const [openingBalance, setOpeningBalance] = useState(editing?.opening_balance ?? 0);
  const [address, setAddress] = useState(editing?.address ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const { data: postingAccounts = [], isLoading: loadingAccounts } = useQuery({
    queryKey: ['posting-accounts'],
    queryFn: () => listPostingAccounts(),
  });

  const { data: priceLevels = [] } = useQuery({
    queryKey: ['price-levels'],
    queryFn: () => listPriceLevels(),
  });

  const { size, handleProps } = useResizableModal(
    'supplier-card-size',
    { width: 820, height: 560 },
    { width: 600, height: 440 },
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const input: ContactInput = {
        name: name.trim(),
        type: editing?.type ?? (type as ContactType),
        phone,
        company,
        email,
        address,
        tax_number: taxNumber,
        notes,
        opening_balance: Number(openingBalance) || 0,
        credit_limit: Number(creditLimit) || 0,
        is_active: isActive,
        account_id: accountId || null,
      };
      if (editing) {
        await updateContact(editing.id, input);
      } else {
        await createContact(input);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contacts', type] });
      toast.success(editing ? 'تم تحديث بيانات المورد' : 'تمت إضافة المورد بنجاح');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في حفظ البيانات'),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('اسم المورد مطلوب');
      return;
    }
    mutation.mutate();
  }

  // --- Position & Drag ---
  const [pos, setPos] = useState(() => {
    try {
      const raw = localStorage.getItem(localScopeKey(POS_STORAGE_KEY));
      if (raw) {
        const p = JSON.parse(raw) as { left: number; top: number };
        if (typeof p.left === 'number' && typeof p.top === 'number') return p;
      }
    } catch {
      // تجاهل
    }
    return {
      left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
      top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
    };
  });
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

  function onHeaderPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    headerDragRef.current = { sx: e.clientX, sy: e.clientY, ol: posRef.current.left, ot: posRef.current.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const drag = headerDragRef.current;
    if (!drag) return;
    const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    const left = Math.min(Math.max(drag.ol + (e.clientX - drag.sx), PANEL_MARGIN), maxLeft);
    const top = Math.min(Math.max(drag.ot + (e.clientY - drag.sy), PANEL_MARGIN), maxTop);
    setPos({ left, top });
  }

  function onHeaderPointerUp() {
    if (!headerDragRef.current) return;
    headerDragRef.current = null;
    try {
      localStorage.setItem(localScopeKey(POS_STORAGE_KEY), JSON.stringify(posRef.current));
    } catch {
      // تجاهل
    }
  }

  const [railOpen, setRailOpen] = useState(true);

  // --- Account items for DropdownSelect ---
  const accountItems = [
    { id: '', content: '— تلقائي (يُنشأ عند الحفظ) —' },
    ...postingAccounts
      .filter((a) => a.is_active && !a.is_group)
      .map((a) => ({
        id: a.id,
        content: `${a.code} — ${a.name}`,
      })),
  ];

  // --- Price level items for DropdownSelect ---
  const priceLevelItems = [
    { id: '', content: '— افتراضي —' },
    ...priceLevels
      .filter((pl) => pl.is_active)
      .map((pl) => ({
        id: pl.id,
        content: `${pl.name} (معامل ${pl.factor})`,
      })),
  ];

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <div
        dir="rtl"
        className="absolute flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl"
        style={{
          left: pos.left,
          top: pos.top,
          width: size.width,
          height: size.height,
          maxWidth: `calc(100vw - ${PANEL_MARGIN * 2}px)`,
          maxHeight: `calc(100vh - ${PANEL_MARGIN * 2}px)`,
        }}
      >
        <div {...handleProps} />

        {/* هيدر النافذة */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-14 shrink-0 cursor-move touch-none select-none items-center justify-between gap-3 border-b border-border bg-card px-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setRailOpen((v) => !v)}
              className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label={railOpen ? 'طي قائمة التبويبات' : 'إظهار قائمة التبويبات'}
              title={railOpen ? 'طي قائمة التبويبات' : 'إظهار قائمة التبويبات'}
            >
              {railOpen ? <PanelRightClose className="size-5" /> : <PanelRightOpen className="size-5" />}
            </button>
            <h2 className="truncate text-base font-bold text-foreground">
              {editing ? 'بطاقة مورد' : `${type === 'customer' ? 'زبون' : 'مورد'} جديد`}
            </h2>
            {editing && editing.is_active && <Badge tone="success">نشط</Badge>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={onClose}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="إغلاق"
              title="إغلاق"
            >
              <X className="size-5" />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* اللائحة اليمنى للتبويبات */}
          {railOpen && (
            <aside className="flex w-48 shrink-0 flex-col overflow-hidden border-l border-border bg-secondary">
              <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3" aria-label="تبويبات المورد">
                <ul className="space-y-1.5">
                  {TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setTab(t.id)}
                          aria-current={tab === t.id}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-right text-sm font-semibold transition-colors ${
                            tab === t.id
                              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                              : 'text-muted-foreground hover:bg-card hover:text-foreground'
                          }`}
                        >
                          <Icon className="size-4 shrink-0" />
                          <span className="truncate">{t.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </aside>
          )}

          {/* المحتوى الرئيسي */}
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3">
              <h3 className="text-sm font-bold text-foreground">
                {TABS.find((t) => t.id === tab)?.title}
              </h3>
              <span className="text-xs text-muted-foreground">
                {TABS.find((t) => t.id === tab)?.subtitle}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
              <div className="flex-1 space-y-4">
                {tab === 'general' && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الاسم *</label>
                      <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم المورد" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الشركة</label>
                      <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="اسم الشركة (اختياري)" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الهاتف</label>
                      <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="05XXXXXXXX" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">البريد الإلكتروني</label>
                      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" placeholder="email@example.com" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="h-4 w-4 accent-primary"
                        />
                        المورد نشط
                      </label>
                    </div>
                  </div>
                )}

                {tab === 'financial' && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الحساب المرتبط</label>
                      {loadingAccounts ? (
                        <Spinner label="جارِ تحميل الحسابات..." />
                      ) : (
                        <TextSelect
                          items={accountItems}
                          value={accountId}
                          onItemChanged={(item) => setAccountId(item.id as string)}
                          placeholder="— تلقائي (يُنشأ عند الحفظ) —"
                        />
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">اتركه فارغاً لإنشاء حساب تلقائياً</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الحد الائتماني</label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        value={creditLimit}
                        onChange={(e) => setCreditLimit(Number(e.target.value))}
                        placeholder="0"
                      />
                    </div>
                    {priceLevels.length > 0 && (
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">مستوى السعر</label>
                        <TextSelect
                          items={priceLevelItems}
                          value={priceLevelId}
                          onItemChanged={(item) => setPriceLevelId(item.id as string)}
                          placeholder="— افتراضي —"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الرقم الضريبي</label>
                      <Input value={taxNumber} onChange={(e) => setTaxNumber(e.target.value)} dir="ltr" placeholder="الرقم الضريبي (اختياري)" />
                    </div>
                    {editing && (
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">الرصيد الافتتاحي</label>
                        <Input
                          type="number"
                          step="any"
                          value={openingBalance}
                          onChange={(e) => setOpeningBalance(Number(e.target.value))}
                          placeholder="0"
                        />
                        <p className="mt-1 text-xs text-muted-foreground">يُستخدم عند التعديل فقط</p>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'address' && (
                  <div>
                    <label className="mb-1 block text-sm font-medium text-foreground">العنوان</label>
                    <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="العنوان الكامل (اختياري)" />
                  </div>
                )}

                {tab === 'notes' && (
                  <div>
                    <label className="mb-1 block text-sm font-medium text-foreground">ملاحظات</label>
                    <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات عامة حول المورد..." />
                  </div>
                )}

                {error && <ErrorBox message={error} />}
              </div>

              {/* شريط الحفظ السفلي */}
              <div className="sticky bottom-0 flex shrink-0 justify-end gap-2 border-t border-border bg-background pt-4">
                <Button type="button" variant="outline" onClick={onClose}>
                  إلغاء
                </Button>
                <Button type="submit" disabled={mutation.isPending || !name.trim()}>
                  {mutation.isPending ? 'جارِ الحفظ...' : 'حفظ'}
                </Button>
              </div>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
}