import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { ErrorBox, Input, Modal, Spinner } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";
import AccountAutoSelect from "@/components/Custom/AccountAutoSelect";
import ModalCostCenterSelect from "@/pages/costcenter/ModalCostCenterSelect";
import {
  listPostingAccounts,
  type AccountRow,
} from "@/services/accountingService";

export interface TransportExpense {
  amount: string;
  expenseAccount: AccountRow | null;
  creditAccount: AccountRow | null;
  costCenterId: string;
  costCenterName: string;
}

export const emptyTransportExpense = (): TransportExpense => ({
  amount: "",
  expenseAccount: null,
  creditAccount: null,
  costCenterId: "",
  costCenterName: "",
});

interface Props {
  open: boolean;
  value: TransportExpense;
  onChange: (v: TransportExpense) => void;
  onClose: () => void;
}

export default function TransferOptions({ open, value, onChange, onClose }: Props) {
  const [costCenterOpen, setCostCenterOpen] = useState(false);
  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ["posting-accounts"],
    queryFn: () => listPostingAccounts(),
    enabled: open,
  });

  const set = (patch: Partial<TransportExpense>) => onChange({ ...value, ...patch });
  const amountNum = Number.parseFloat(value.amount);

  return (
    <Modal open={open} onClose={onClose} title="أجور النقل (اختياري)">
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          اختياري: عند ترحيل المناقلة يُنشئ الخادم قيد أجور نقل مرتبطاً بالفاتورة في نفس
          المعاملة (مدين: حساب المصروف · دائن: الحساب الدائن). اترك المبلغ فارغاً لعدم إنشاء أي قيد.
        </p>
        {isLoading ? (
          <Spinner label="جارِ تحميل الحسابات..." />
        ) : (
          <>
            <label className="grid min-w-0 grid-cols-[7rem_1fr] items-center gap-2 font-semibold text-foreground">
              <span>مبلغ الأجور</span>
              <Input
                type="number"
                min={0}
                step="any"
                value={value.amount}
                onChange={(e) => set({ amount: e.target.value })}
                placeholder="0"
              />
            </label>
            <div className="grid min-w-0 grid-cols-[7rem_1fr] items-center gap-2">
              <span className="font-semibold text-foreground">حساب المصروف (مدين)</span>
              <AccountAutoSelect
                accounts={accounts}
                value={value.expenseAccount}
                onSelect={(acc) => set({ expenseAccount: acc })}
                onClear={() => set({ expenseAccount: null })}
                placeholder="مثال: مصاريف نقل بضائع..."
              />
            </div>
            <div className="grid min-w-0 grid-cols-[7rem_1fr] items-center gap-2">
              <span className="font-semibold text-foreground">الحساب الدائن</span>
              <AccountAutoSelect
                accounts={accounts}
                value={value.creditAccount}
                onSelect={(acc) => set({ creditAccount: acc })}
                onClear={() => set({ creditAccount: null })}
                placeholder="صندوق / بنك / ذمة شركة الشحن..."
              />
            </div>
            <div className="grid min-w-0 grid-cols-[7rem_1fr] items-center gap-2">
              <span className="font-semibold text-foreground">مركز الكلفة</span>
              <div className="flex gap-2">
                <Input
                  value={value.costCenterName}
                  readOnly
                  onClick={() => setCostCenterOpen(true)}
                  placeholder="بدون مركز كلفة"
                  className="bg-field"
                />
                <ButtonGray size="icon" onClick={() => setCostCenterOpen(true)} aria-label="اختيار مركز الكلفة">
                  بحث
                </ButtonGray>
                {value.costCenterId && (
                  <ButtonGray
                    size="icon"
                    onClick={() => set({ costCenterId: "", costCenterName: "" })}
                    aria-label="مسح مركز الكلفة"
                  >
                    <X />
                  </ButtonGray>
                )}
              </div>
            </div>
            {value.amount.trim() !== "" &&
              !(Number.isFinite(amountNum) && amountNum > 0) && (
                <ErrorBox message="مبلغ الأجور يجب أن يكون رقماً أكبر من صفر — أو اتركه فارغاً" />
              )}
          </>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <ButtonGray
            variant="normal"
            onClick={() => {
              onChange(emptyTransportExpense());
            }}
          >
            مسح أجور النقل
          </ButtonGray>
          <ButtonGray variant="confirm" onClick={onClose}>
            تم
          </ButtonGray>
        </div>
      </div>
      <ModalCostCenterSelect
        open={costCenterOpen}
        onClose={() => setCostCenterOpen(false)}
        onConfirm={(c) => {
          set({ costCenterId: c.id, costCenterName: c.name });
          setCostCenterOpen(false);
        }}
      />
    </Modal>
  );
}
