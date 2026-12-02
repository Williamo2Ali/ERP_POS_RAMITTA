import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Modal, Spinner } from '@/components/ui/ui';
import MessageModal from '@/components/modals/MessageModal';
import { RowActions } from '@/components/ui/RowActions';
import TextSearch from '@/components/Custom/TextSearch';
import { useToast } from '@/components/ui/Toasts';
import {
  createStoreBranch,
  deleteStoreBranch,
  listStoreBranches,
  storeBranchUsage,
  updateStoreBranch,
  type StoreBranchRow,
  type StoreBranchUsage,
} from '@/services/storeBranchesService';
import { formatNumber } from '@/lib/formatters';

type DeletePhase = 'idle' | 'checking' | 'ready' | 'blocked';

export function PageStoreBranches() {
  const qc = useQueryClient();
  const toast = useToast();
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StoreBranchRow | null>(null);
  const [deleting, setDeleting] = useState<StoreBranchRow | null>(null);
  const [deletePhase, setDeletePhase] = useState<DeletePhase>('idle');
  const [usage, setUsage] = useState<StoreBranchUsage | null>(null);
  const [deleteWarning, setDeleteWarning] = useState<string | null>(null);

  const { data: rows = [], isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['store-branches'],
    queryFn: () => listStoreBranches(),
  });

  const query = search.trim().toLowerCase();
  const filtered = !query
    ? rows
    : rows.filter(
        (b) =>
          b.name.toLowerCase().includes(query) || (b.code ?? '').toLowerCase().includes(query),
      );

  const activeCount = rows.filter((b) => b.is_active).length;

  function refreshAll() {
    setSearchDraft('');
    setSearch('');
    refetch();
  }

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteStoreBranch(id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['store-branches'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
      toast.success('تم حذف فرع المتجر');
      setDeleting(null);
      setUsage(null);
      setDeleteWarning(null);
      setDeletePhase('idle');
    },
    onError: (err) => {
      setDeleteWarning(err instanceof Error ? err.message : 'خطأ في حذف الفرع');
      setDeletePhase('blocked');
    },
  });

  async function handleDeleteClick(b: StoreBranchRow) {
    setDeleting(b);
    setDeletePhase('checking');
    setUsage(null);
    setDeleteWarning(null);
    try {
      const u = await storeBranchUsage(b.id);
      setUsage(u);
      if (!u.can_delete) {
        setDeleteWarning(
          `لا يمكن الحذف: يوجد ${formatNumber(u.open_sessions)} جلسة نقطة بيع مفتوحة على هذا الفرع. أغلقها أولاً.`,
        );
        setDeletePhase('blocked');
      } else {
        setDeletePhase('ready');
      }
    } catch (err) {
      setDeleteWarning(err instanceof Error ? err.message : 'تعذر فحص الفرع');
      setDeletePhase('blocked');
    }
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">فروع المتجر</h1>
          <p className="text-sm text-muted-foreground">الواجهة التجارية: البيع والكاشير والموظفون — مستقلة عن المستودعات</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refreshAll}
            disabled={isRefetching}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            aria-label="تحديث"
            title="تحديث"
          >
            <RefreshCw className={`size-5 ${isRefetching ? 'animate-spin' : ''}`} />
          </button>
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            + فرع متجر جديد
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">إجمالي الفروع</div>
          <div className="text-2xl font-bold text-foreground">{formatNumber(rows.length)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">فروع نشطة</div>
          <div className="text-2xl font-bold text-success">{formatNumber(activeCount)}</div>
        </Card>
      </div>

      <div className="min-w-52 flex-1">
        <TextSearch
          className="w-full"
          value={searchDraft}
          onChange={setSearchDraft}
          onSearch={() => setSearch(searchDraft.trim())}
          onClear={() => {
            setSearchDraft('');
            setSearch('');
          }}
          searching={search !== ''}
          placeholder="ابحث باسم الفرع أو الكود..."
        />
      </div>

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب الفروع'} />}
      {isLoading ? (
        <Spinner label="جارِ تحميل فروع المتجر..." />
      ) : rows.length === 0 ? (
        <EmptyState>لا توجد فروع بعد. أنشئ أول فرع متجر من الزر أعلاه.</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">الاسم</th>
                <th className="px-4 py-2.5 font-semibold">الكود</th>
                <th className="px-4 py-2.5 font-semibold">العنوان</th>
                <th className="px-4 py-2.5 font-semibold">الهاتف</th>
                <th className="px-4 py-2.5 font-semibold">الحالة</th>
                <th className="px-4 py-2.5 font-semibold">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => (
                <tr key={b.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
                  <td className="px-4 py-2.5 font-semibold text-foreground">{b.name}</td>
                  <td className="px-4 py-2.5" dir="ltr">
                    {b.code ? (
                      <span className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono text-foreground">
                        {b.code}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{b.address ?? '—'}</td>
                  <td className="px-4 py-2.5 text-muted-foreground" dir="ltr">{b.phone ?? '—'}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={b.is_active ? 'success' : 'default'}>{b.is_active ? 'نشط' : 'موقوف'}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <RowActions
                      onEdit={() => {
                        setEditing(b);
                        setModalOpen(true);
                      }}
                      onDelete={() => handleDeleteClick(b)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <StoreBranchModal
          key={editing?.id ?? 'new'}
          editing={editing}
          onClose={() => setModalOpen(false)}
        />
      )}

      <MessageModal
        isOpen={!!deleting}
        onClose={() => {
          setDeleting(null);
          setUsage(null);
          setDeleteWarning(null);
          setDeletePhase('idle');
        }}
        title="تأكيد حذف فرع المتجر"
        variant="danger"
        size="sm"
        message={deleting ? `سيتم حذف فرع المتجر «${deleting.name}» نهائياً.` : ''}
        details={
          deletePhase === 'checking' ? (
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 shrink-0 animate-spin" />
              جارِ التحقق من الارتباطات...
            </span>
          ) : deleteWarning ? (
            deleteWarning
          ) : usage ? (
            `سيتم فك ارتباط ${formatNumber(usage.users)} مستخدم و ${formatNumber(usage.pos_stations)} نقطة بيع — وستبقى موجودة بلا فرع.`
          ) : (
            'لا يمكن التراجع عن هذا الإجراء.'
          )
        }
        buttons={[
          {
            id: 'delete',
            label:
              deleteMutation.isPending
                ? 'جارِ الحذف...'
                : deletePhase === 'checking'
                  ? 'جارِ الفحص...'
                  : deletePhase === 'blocked'
                    ? 'غير مسموح'
                    : 'حذف',
            icon:
              deletePhase === 'checking' || deleteMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : undefined,
            variant: 'danger',
            autoFocus: deletePhase === 'ready',
            disabled: deletePhase !== 'ready' || deleteMutation.isPending,
            closeOnClick: false,
            onClick: () => {
              if (deleting) deleteMutation.mutate(deleting.id);
            },
          },
          { id: 'cancel', label: 'إلغاء', variant: 'secondary' },
        ]}
      />
    </div>
  );
}

function StoreBranchModal({
  editing,
  onClose,
}: {
  editing: StoreBranchRow | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(editing?.name ?? '');
  const [code, setCode] = useState(editing?.code ?? '');
  const [address, setAddress] = useState(editing?.address ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const input = {
        name: name.trim(),
        code: code.trim(),
        address: address.trim(),
        phone: phone.trim(),
        is_active: isActive,
      };
      if (editing) {
        await updateStoreBranch(editing.id, input);
      } else {
        await createStoreBranch(input);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['store-branches'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
      toast.success(editing ? 'تم تحديث فرع المتجر' : 'تم إنشاء فرع المتجر');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في الحفظ'),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('اسم الفرع مطلوب');
      return;
    }
    mutation.mutate();
  }

  return (
    <Modal open onClose={onClose} title={editing ? `فرع متجر — ${editing.name}` : 'فرع متجر جديد'}>
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">
              اسم الفرع <span className="text-destructive">*</span>
            </label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: الفرع الرئيسي"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">الكود</label>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="مثال: B01"
              dir="ltr"
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">العنوان</label>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="المدينة، المنطقة، الشارع..."
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">الهاتف</label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="رقم الهاتف"
              dir="ltr"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          الفرع نشط
        </label>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" disabled={mutation.isPending || !name.trim()}>
            {mutation.isPending ? 'جارِ الحفظ...' : 'حفظ'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
