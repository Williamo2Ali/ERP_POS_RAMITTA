import { useMemo, useState } from 'react';
import { Building2, Calculator, NotebookPen, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/ui';
import type { AccountRow } from '@/services/accountingService';
import ModalCostCenterSelect from '@/pages/costcenter/ModalCostCenterSelect';
import ModalNumpad from '@/components/modals/ModalNumpad';
import ModalTextEditor from '@/components/modals/ModalTextEditor';
import TextSearchCategories from '@/components/Custom/TextSearchCategories';
import AccountAutoSelect from '@/components/Custom/AccountAutoSelect';

export interface VoucherLine {
  account_id: string;
  debit: string;
  credit: string;
  cost_center: { id: string; code: string; name: string } | null;
  description: string;
}

interface VoucherTableProps {
  accounts: AccountRow[];
  lines: VoucherLine[];
  onChange: (index: number, patch: Partial<VoucherLine>) => void;
  onRemove: (index: number) => void;
  restrictedAccounts?: 'cash_bank';
  readOnly?: boolean;
}

export function VoucherTable({ accounts, lines, onChange, onRemove, restrictedAccounts, readOnly = false }: VoucherTableProps) {
  const [pickerLine, setPickerLine] = useState<number | null>(null);
  const [numpad, setNumpad] = useState<{ line: number; side: 'debit' | 'credit' } | null>(null);
  const [descriptionEditorLine, setDescriptionEditorLine] = useState<number | null>(null);

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border bg-background">
        <table className="w-full border-collapse text-sm">
<thead>
            <tr className="bg-slate-200 text-right text-sm text-slate-700 font-medium">
              <th className="w-9 border-b border-l border-border/50 px-1 py-2.5 text-center font-bold">#</th>
              <th className="w-[23%] border-b border-l border-border/50 px-3 py-2.5 font-bold">الحساب *</th>
              <th className="w-[13%] border-b border-l border-border/50 px-3 py-2.5 text-right font-bold">مدين</th>
              <th className="w-[13%] border-b border-l border-border/50 px-3 py-2.5 text-right font-bold">دائن</th>
              <th className="w-[15%] border-b border-l border-border/50 px-3 py-2.5 font-bold">مركز الكلفة</th>
              <th className="w-[28%] border-b border-l border-border/50 px-3 py-2.5 font-bold">بيان السطر</th>
              <th className="w-[5%] border-b border-border/50 text-center" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const acc = accountsById.get(l.account_id);
              return (
                <tr key={i} className="align-top border-b border-border/50">
                  <td className="border-l border-border/50 px-2 py-1.5 text-center align-middle text-base font-semibold tabular-nums text-muted-foreground">
                    {i + 1}
                  </td>
                  <td className="border-l border-border/50 px-2 py-1.5">
                    <AccountAutoSelect
                      accounts={accounts}
                      value={acc ?? null}
                      onSelect={(a) => onChange(i, { account_id: a.id })}
                      onClear={() => onChange(i, { account_id: '' })}
                      placeholder={restrictedAccounts === 'cash_bank' ? 'حساب صندوق/بنك...' : 'اختر الحساب...'}
                      readOnly={readOnly}
                      restrictToCashBank={restrictedAccounts === 'cash_bank'}
                      className="min-w-[11rem]"
                    />
                  </td>
                  <td className="border-l border-border/50 px-2 py-1.5">
                    <div className="relative">
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={l.debit}
                        onChange={(e) =>
                          onChange(i, { debit: e.target.value.replace(/[^0-9.]/g, '') })
                        }
                        placeholder="0.00"
                        aria-label={`مدين السطر ${i + 1}`}
                        className="pl-10 text-right"
                        disabled={readOnly}
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => setNumpad({ line: i, side: 'debit' })}
                          aria-label="لوحة الأرقام — مدين"
                          title="لوحة الأرقام"
                          className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <Calculator className="size-4" />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="border-l border-border/50 px-2 py-1.5">
                    <div className="relative">
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={l.credit}
                        onChange={(e) =>
                          onChange(i, { credit: e.target.value.replace(/[^0-9.]/g, '') })
                        }
                        placeholder="0.00"
                        aria-label={`دائن السطر ${i + 1}`}
                        className="pl-10 text-right"
                        disabled={readOnly}
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => setNumpad({ line: i, side: 'credit' })}
                          aria-label="لوحة الأرقام — دائن"
                          title="لوحة الأرقام"
                          className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <Calculator className="size-4" />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="border-l border-border/50 px-2 py-1.5">
                    <TextSearchCategories
                      value={l.cost_center ? `${l.cost_center.code} — ${l.cost_center.name}` : ''}
                      hasValue={Boolean(l.cost_center)}
                      onPick={() => setPickerLine(i)}
                      onClear={() => onChange(i, { cost_center: null })}
                      placeholder="بدون مركز"
                      pickIcon={Building2}
                      className="min-w-[8rem]"
                      readOnly={readOnly}
                    />
                  </td>
                  <td className="border-l border-border/50 px-2 py-1.5">
                    <TextSearchCategories
                      value={l.description}
                      hasValue={Boolean(l.description.trim())}
                      onPick={() => setDescriptionEditorLine(i)}
                      onClear={() => onChange(i, { description: '' })}
                      placeholder="بيان السطر..."
                      pickIcon={NotebookPen}
                      clearOnValue={false}
                      className="min-w-[10rem]"
                      readOnly={readOnly}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-center align-middle">
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => onRemove(i)}
                        disabled={lines.length <= 2}
                        className="rounded-md p-2 text-destructive transition-colors hover:bg-destructive hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label="حذف السطر"
                        title="حذف السطر"
                      >
                        <Trash2 className="size-5" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ModalCostCenterSelect
        open={!readOnly && pickerLine !== null}
        onConfirm={(c) => {
          if (pickerLine !== null) onChange(pickerLine, { cost_center: c });
          setPickerLine(null);
        }}
        onClose={() => setPickerLine(null)}
      />

      <ModalNumpad
        open={!readOnly && numpad !== null}
        title="إدخال المبلغ"
        initialValue={
          numpad
            ? numpad.side === 'debit'
              ? (lines[numpad.line]?.debit ?? '')
              : (lines[numpad.line]?.credit ?? '')
            : ''
        }
        allowDecimal
        onConfirm={(value) => {
          if (numpad) {
            onChange(numpad.line, numpad.side === 'debit' ? { debit: value } : { credit: value });
          }
          setNumpad(null);
        }}
        onClose={() => setNumpad(null)}
      />

      <ModalTextEditor
        open={!readOnly && descriptionEditorLine !== null}
        title="بيان السطر"
        initialValue={descriptionEditorLine !== null ? (lines[descriptionEditorLine]?.description ?? '') : ''}
        onSave={(value) => {
          if (descriptionEditorLine !== null) onChange(descriptionEditorLine, { description: value.trim() });
          setDescriptionEditorLine(null);
        }}
        onClose={() => setDescriptionEditorLine(null)}
      />
    </>
  );
}