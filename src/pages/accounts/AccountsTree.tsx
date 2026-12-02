import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, EmptyState, ErrorBox, Spinner } from '@/components/ui/ui';
import TreeView, { type TreeNode } from '@/components/Custom/TreeView';
import TextSearch from '@/components/Custom/TextSearch';
import { Plus, Pencil, Trash2, Ban, CheckCircle, Eye, RefreshCw } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { TYPE_BADGE } from './accountMeta';
import DeleteConfirmModal from './ModalDelete';
import {
  ACCOUNT_TYPE_LABELS,
  deleteAccount,
  listAccounts,
  setAccountActive,
  type AccountRow,
} from '@/services/accountingService';
import AccountsCard from './AccountsCard';

const ENTITY_GROUP_CODES = ['121', '221'];

export function AccountsTree() {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.profile?.role);
  const isManager = role === 'owner' || role === 'manager';

  const { data: accounts = [], isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => listAccounts(true),
  });

  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [codeSearch, setCodeSearch] = useState('');
  const [appliedCodeSearch, setAppliedCodeSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [addingChild, setAddingChild] = useState<AccountRow | null>(null);
  const [editing, setEditing] = useState<AccountRow | null>(null);

  // تحديد أول حساب (الجذر) افتراضياً عند التحميل
  useEffect(() => {
    if (accounts.length > 0 && !selectedId) setSelectedId(accounts[0].id);
  }, [accounts, selectedId]);

  const selected = accounts.find((a) => a.id === selectedId) ?? null;

  const toggleMutation = useMutation({
    mutationFn: (a: AccountRow) => setAccountActive(a.id, !a.is_active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
    onError: (err) => setActionError(err instanceof Error ? err.message : 'خطأ في تغيير حالة الحساب'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ['accounts'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'خطأ في حذف الحساب'),
  });

  const [deleting, setDeleting] = useState<AccountRow | null>(null);

  const { treeNodes, counts } = useMemo(() => {
    const byParent = new Map<string | null, AccountRow[]>();
    for (const a of accounts) {
      const key = a.parent_id;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(a);
    }
    for (const list of byParent.values()) list.sort((x, y) => x.code.localeCompare(y.code));

    let groups = 0;
    let leaves = 0;
    for (const a of accounts) {
      if (a.is_group) groups += 1;
      else leaves += 1;
    }

    const nameTerm = appliedSearch.trim().toLowerCase();
    const codeTerm = appliedCodeSearch.trim().toLowerCase();
    let keep = new Set<string>();
    if (nameTerm || codeTerm) {
      const matched = new Set<string>();
      const ancestors = new Set<string>();
      const walk = (id: string | null): boolean => {
        let hasMatch = false;
        for (const c of byParent.get(id) ?? []) {
          const nameMatch = nameTerm && c.name.toLowerCase().includes(nameTerm);
          const codeMatch = codeTerm && c.code.toLowerCase().includes(codeTerm);
          const self = nameMatch || codeMatch;
          const childMatch = walk(c.id);
          if (self || childMatch) {
            hasMatch = true;
            if (self) matched.add(c.id);
            if (id !== null) ancestors.add(id);
          }
        }
        return hasMatch;
      };
      walk(null);
      keep = new Set([...matched, ...ancestors]);
    }

    const build = (id: string | null, depth: number): TreeNode[] =>
      (byParent.get(id) ?? [])
        .filter((a) => (!nameTerm && !codeTerm) || keep.has(a.id))
        .map((a) => ({
          id: a.id,
          label: `${a.code} — ${a.name}`,
          level: depth,
          isRoot: id === null,
          expanded: true,
          disabled: !a.is_active,
          folder: a.is_group,
          children: build(a.id, depth + 1),
        }));

    return { treeNodes: build(null, 0), counts: { total: accounts.length, groups, leaves } };
  }, [accounts, appliedSearch, appliedCodeSearch]);

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-foreground">شجرة الحسابات</h1>
          <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>{counts.total} حساباً</span>
            <span className="font-semibold text-foreground">{counts.groups} تجميعي</span>
            <span className="font-semibold text-foreground">{counts.leaves} حركة</span>
          </div>
        </div>
        {isManager && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isRefetching}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
              aria-label="تحديث"
              title="تحديث"
            >
              <RefreshCw className={`size-5 ${isRefetching ? 'animate-spin' : ''}`} />
            </button>
            <Button
              onClick={() => {
                setActionError(null);
                setEditing(null);
                setAddingChild(null);
                setCreating(true);
              }}
            >
              + حساب جديد
            </Button>
          </div>
        )}
      </div>

      <div className="flex gap-3">
        <TextSearch
          value={search}
          onChange={setSearch}
          onSearch={() => setAppliedSearch(search)}
          onClear={() => { setSearch(''); setAppliedSearch(''); }}
          searching={Boolean(appliedSearch)}
          placeholder="بحث بالاسم..."
          className="w-[65%] min-w-44 mx-[1px]"
        />
        <TextSearch
          value={codeSearch}
          onChange={setCodeSearch}
          onSearch={() => setAppliedCodeSearch(codeSearch)}
          onClear={() => { setCodeSearch(''); setAppliedCodeSearch(''); }}
          searching={Boolean(appliedCodeSearch)}
          placeholder="بحث بالرمز..."
          className="w-[35%] min-w-32 mx-[1px]"
        />
      </div>

      {actionError && <ErrorBox message={actionError} />}
      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب الحسابات'} />}
      {isLoading ? (
        <Spinner label="جارِ تحميل شجرة الحسابات..." />
      ) : accounts.length === 0 ? (
        <EmptyState>لا توجد حسابات. يتم إنشاء شجرة الحسابات تلقائياً عند تفعيل النشاط.</EmptyState>
      ) : treeNodes.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث.</EmptyState>
      ) : (
        <Card className="flex-1 min-h-0 overflow-hidden">
          <div className="flex h-full gap-4 p-2">
            <div className="w-[65%] min-h-0 overflow-auto p-1">
              <TreeView data={treeNodes} showLines indent={22} defaultSelectedId={selectedId ?? undefined} onClick={(node) => setSelectedId(String(node.id))} />
            </div>
            {selected && (
              <div className="w-[35%] min-h-0 overflow-auto">
                <AccountDetails
                account={selected}
                accounts={accounts}
                isManager={isManager}
                togglePending={toggleMutation.isPending}
                deletePending={deleteMutation.isPending}
                onAddChild={() => {
                  setActionError(null);
                  setEditing(null);
                  setCreating(false);
                  setAddingChild(selected);
                }}
                onEdit={() => {
                  setActionError(null);
                  setAddingChild(null);
                  setCreating(false);
                  setEditing(selected);
                }}
                onDelete={() => setDeleting(selected)}
                onToggle={() => {
                  setActionError(null);
                  toggleMutation.mutate(selected);
                }}
              />
              </div>
            )}
          </div>
        </Card>
      )}

      {(creating || addingChild || editing) && (
        <AccountsCard
          open
          editing={editing}
          parent={addingChild}
          onClose={() => {
            setCreating(false);
            setAddingChild(null);
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <DeleteConfirmModal
          account={deleting}
          accounts={accounts}
          isPending={deleteMutation.isPending}
          onConfirm={() => {
            deleteMutation.mutate(deleting.id);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function AccountDetails({
  account,
  accounts,
  isManager,
  togglePending,
  deletePending,
  onAddChild,
  onEdit,
  onDelete,
  onToggle,
}: {
  account: AccountRow;
  accounts: AccountRow[];
  isManager: boolean;
  togglePending: boolean;
  deletePending: boolean;
  onAddChild: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
}) {
  const [showPreview, setShowPreview] = useState(false);
  const hasChildren = accounts.some((a) => a.parent_id === account.id);
  const isParent = account.is_group || hasChildren;
  const entityGroup = isParent && ENTITY_GROUP_CODES.includes(account.code);
  const canToggle = !account.is_system && !account.is_protected && !hasChildren;

  const directChildren = useMemo(() => {
    if (!isParent) return [];
    return accounts.filter((a) => a.parent_id === account.id);
  }, [account, accounts, isParent]);

  useEffect(() => {
    setShowPreview(false);
  }, [account.id]);

  return (
    <aside className="flex h-full flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-bold text-primary" dir="ltr">
            {account.code}
          </p>
          <h3 className="mt-1 text-lg font-bold leading-snug">{account.name}</h3>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_BADGE[account.type]}`}>
          {ACCOUNT_TYPE_LABELS[account.type]}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Badge tone={isParent ? 'default' : 'success'}>
          {isParent ? (entityGroup ? 'كيان' : 'تجميعي') : 'حركة'}
        </Badge>
        {account.is_cash && <Badge tone="success">صندوق</Badge>}
        {account.is_bank && <Badge tone="default">بنك</Badge>}
        {account.is_system && <Badge tone="default">نظامي</Badge>}
        {account.is_protected && <Badge tone="warning">محمي</Badge>}
        <Badge tone={account.is_active ? 'success' : 'default'}>{account.is_active ? 'نشط' : 'موقوف'}</Badge>
      </div>

      {isParent && (
        <p className="rounded-md bg-accent/50 px-3 py-2 text-xs text-muted-foreground">
          حساب تجميعي — لا تُرحَّل إليه حركات مباشرة.
        </p>
      )}

      {showPreview && isParent && directChildren.length > 0 && (
        <div className="flex-1 min-h-0 rounded-md border border-border bg-background p-2 overflow-hidden flex flex-col">
          <p className="mb-1 text-xs font-semibold text-muted-foreground shrink-0">الحسابات الفرعية المباشرة:</p>
          <div className="flex-1 overflow-auto space-y-0.5">
            {directChildren.map((child) => (
              <div
                key={child.id}
                className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-muted"
              >
                <span className="font-mono text-primary" dir="ltr">{child.code}</span>
                <span className="text-foreground truncate">{child.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {isManager && (
        <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-lg p-2 text-primary transition-colors hover:bg-primary hover:text-white"
            title="تعديل"
          >
            <Pencil className="size-5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={deletePending || account.is_system || account.is_protected || hasChildren}
            className="rounded-lg p-2 text-destructive transition-colors hover:bg-destructive hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
            title="حذف"
          >
            <Trash2 className="size-5" />
          </button>
          {isParent && (
            <button
              type="button"
              onClick={onAddChild}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-primary hover:text-white"
              title="إضافة حساب فرعي"
            >
              <Plus className="size-5" />
            </button>
          )}
          {isParent && (
            <button
              type="button"
              onClick={() => setShowPreview(!showPreview)}
              className={`rounded-lg p-2 transition-colors ${showPreview ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
              title={showPreview ? 'إخفاء المعاينة' : 'معاينة الحسابات الفرعية'}
            >
              <Eye className="size-5" />
            </button>
          )}
          {canToggle && (
            <button
              type="button"
              onClick={onToggle}
              disabled={togglePending}
              className={`rounded-lg p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
                account.is_active
                  ? 'text-muted-foreground hover:bg-destructive hover:text-white'
                  : 'text-muted-foreground hover:bg-green-600 hover:text-white'
              }`}
              title={account.is_active ? 'إيقاف' : 'تفعيل'}
            >
              {account.is_active ? <Ban className="size-5" /> : <CheckCircle className="size-5" />}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
