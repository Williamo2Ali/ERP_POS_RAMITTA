import { DollarSign } from "lucide-react";
import { Input, Modal } from "@/components/ui/ui";
import ButtonGray from "@/components/Custom/ButtonGray";
import TextSelect from "@/components/Custom/TextSelect";
import type { listPriceLevels } from "@/services/salesService";
import type { listUsers } from "@/services/usersService";

type Salesperson = Awaited<ReturnType<typeof listUsers>>[number];
type PriceLevel = Awaited<ReturnType<typeof listPriceLevels>>[number];
type PaymentTerms = "cash" | "credit" | "partial";

type Props = {
  open: boolean;
  onClose: () => void;
  customer: string;
  reference: string;
  setReference: (value: string) => void;
  salespersonId: string;
  setSalesperson: (id: string, name: string) => void;
  salespeople: Salesperson[];
  customerAccount: string;
  setCustomerAccount: (value: string) => void;
  taxRate: string;
  setTaxRate: (value: string) => void;
  priceLevelId: string;
  setPriceLevelId: (value: string) => void;
  priceLevels: PriceLevel[];
  paymentTerms: PaymentTerms;
  setPaymentTerms: (value: PaymentTerms) => void;
  paidAmount: string;
  setPaidAmount: (value: string) => void;
  remaining: number;
};

function OptionField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid min-w-0 grid-cols-[8rem_1fr] items-center gap-3 text-sm font-semibold text-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function PageSalesOptions({
  open,
  onClose,
  customer,
  reference,
  setReference,
  salespersonId,
  setSalesperson,
  salespeople,
  customerAccount,
  setCustomerAccount,
  taxRate,
  setTaxRate,
  priceLevelId,
  setPriceLevelId,
  priceLevels,
  paymentTerms,
  setPaymentTerms,
  paidAmount,
  setPaidAmount,
  remaining,
}: Props) {
  return (
    <Modal open={open} onClose={onClose} title="خيارات المبيعات" wide>
      <div className="space-y-4">
        <OptionField label="حساب العميل">
          <div className="relative">
            <Input
              value={customerAccount}
              onChange={(event) => setCustomerAccount(event.target.value)}
              className="bg-field pl-9"
              dir="ltr"
              placeholder="اختياري"
            />
            <DollarSign className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          </div>
        </OptionField>
        <p className="-mt-2 pr-[8.5rem] text-xs text-muted-foreground">
          {customer
            ? `يُعبأ تلقائياً من العميل المحدد: «${customer}» — ويمكنك تغييره هنا.`
            : "يُعبأ تلقائياً عند اختيار العميل — ويمكنك تغييره هنا."}
        </p>

        <OptionField label="رقم الطلبية">
          <Input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            className="bg-field"
            dir="ltr"
            placeholder="اختياري"
          />
        </OptionField>

        <OptionField label="مندوب المبيعات">
          <TextSelect
            value={salespersonId}
            placeholder="—"
            items={salespeople.map((user) => ({
              id: user.id,
              content: user.full_name || "—",
            }))}
            onItemChanged={(item) => {
              const id = String(item.id);
              const name = salespeople.find((u) => u.id === id)?.full_name ?? "";
              setSalesperson(id, name);
            }}
          />
        </OptionField>

        <OptionField label="الضريبة %">
          <Input
            value={taxRate}
            onChange={(event) => setTaxRate(event.target.value)}
            className="bg-field"
            dir="ltr"
            placeholder="0"
          />
        </OptionField>

        <OptionField label="قائمة الأسعار">
          <TextSelect
            value={priceLevelId}
            placeholder="السعر الأساسي"
            items={priceLevels.map((level) => ({
              id: level.id,
              content: level.name,
            }))}
            onItemChanged={(item) => setPriceLevelId(String(item.id))}
          />
        </OptionField>

        <OptionField label="شروط الدفع">
          <TextSelect
            value={paymentTerms}
            items={[
              { id: "cash", content: "نقدي" },
              { id: "credit", content: "آجل" },
              { id: "partial", content: "جزئي" },
            ]}
            onItemChanged={(item) => setPaymentTerms(item.id as PaymentTerms)}
          />
        </OptionField>

        <OptionField label="المبلغ المقبوض">
          <Input
            value={paidAmount}
            onChange={(event) => setPaidAmount(event.target.value)}
            className="bg-field"
            dir="ltr"
            disabled={paymentTerms === "credit"}
          />
        </OptionField>

        <OptionField label="المتبقي">
          <Input value={remaining.toFixed(2)} readOnly className="bg-field" dir="ltr" />
        </OptionField>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
        <ButtonGray variant="normal" onClick={onClose}>
          إغلاق
        </ButtonGray>
      </div>
    </Modal>
  );
}