import { useState } from 'react';
import { Modal } from '@/components/ui/ui';
import ButtonGray from '@/components/Custom/ButtonGray';
import type { AccountRow } from '@/services/accountingService';

type Props = {
  account: AccountRow;
  accounts: AccountRow[];
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function DeleteConfirmModal({
  account,
  accounts,
  isPending,
  onConfirm,
  onCancel,
}: Props) {
  const [typedName, setTypedName] = useState('');
  const hasChildren = accounts.some((a) => a.parent_id === account.id);
  const isSystem = account.is_system || account.is_protected;
  const blocked = isSystem || hasChildren;
  const canDelete = !blocked && typedName === account.name;

  return (
    <Modal open onClose={onCancel} title="حذف حساب" wide>
      <div className="space-y-4">
        {isSystem && (
          <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-3">
            <p className="text-sm font-bold text-destructive">لا يمكن حذف هذا الحساب</p>
            <p className="mt-1 text-xs text-muted-foreground">الحسابات النظامية والمحمية لا يمكن حذفها بأي شكل.</p>
          </div>
        )}

        {hasChildren && (
          <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-3">
            <p className="text-sm font-bold text-destructive">لا يمكن حذف حساب له حسابات فرعية</p>
            <p className="mt-1 text-xs text-muted-foreground">يجب حذف جميع الحسابات الفرعية أولاً ثم حذف هذا الحساب.</p>
          </div>
        )}

        {!blocked && (
          <>
            <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-3 space-y-2">
              <p className="text-sm font-bold text-destructive">تحذير: حذف الحسابات قد يسبب مشاكل خطيرة</p>
              <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                <li>الحسابات الرئيسية (الأصول، الخصوم، حقوق الملكية، الإيرادات، المصروفات) هي основة النظام المحاسبي — حذفها يُخلّ بالهيكل كاملاً</li>
                <li>الحسابات المرتبطة بالقيد التلقائي (الصندوق، المخزون، المبيعات، التكلفة) لا يمكن حذفها</li>
                <li>الحسابات المرتبطة بزبائن/موردون لا يمكن حذفها</li>
                <li>الحسابات التي بها حركات محاسبية سابقة لا يمكن حذفها</li>
                <li>لا يمكن التراجع عن هذا الإجراء</li>
              </ul>
            </div>

            <div className="rounded-lg bg-background border border-border p-3">
              <p className="text-sm text-foreground">
                الحساب المراد حذفه: <span className="font-bold">{account.code} — {account.name}</span>
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                اكتب اسم الحساب بالضبط للتأكيد: <span className="font-bold text-destructive">{account.name}</span>
              </label>
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder={account.name}
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
              />
            </div>
          </>
        )}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-border pt-4">
        <ButtonGray variant="normal" onClick={onCancel}>
          إلغاء
        </ButtonGray>
        <ButtonGray
          variant="confirm"
          onClick={() => { if (!blocked && canDelete) onConfirm(); }}
          disabled={isPending || (!blocked && !canDelete)}
          className="bg-destructive text-white hover:bg-destructive/90 disabled:bg-muted disabled:text-muted-foreground"
        >
          {isPending ? 'جارِ الحذف...' : blocked ? 'لا يمكن الحذف' : 'حذف الحساب'}
        </ButtonGray>
      </div>
    </Modal>
  );
}
