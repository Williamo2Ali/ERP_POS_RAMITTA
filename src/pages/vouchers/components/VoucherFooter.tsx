import { Building2, Eraser, FilePlus2, Plus, Printer, Save } from 'lucide-react';
import { Badge, Button } from '@/components/ui/ui';

interface VoucherFooterProps {
  canSubmit: boolean;
  isPending: boolean;
  submitText?: string;
  onCancel?: () => void;
  onAddLine?: () => void;
  onNew?: () => void;
  onPrint?: () => void;
  onRemoveEmpty?: () => void;
  onApplyCostCenter?: () => void;
  onSaveDraft?: () => void;
  hasEmptyLines?: boolean;
  readOnly?: boolean;
  formId?: string;
}

// تذييل المودال: أزرار الحفظ والتحكم فقط — بطاقة التوازن تُعرض داخل الجسم (VoucherBalanceCard).
export function VoucherFooter({
  canSubmit,
  isPending,
  submitText = 'ترحيل السند',
  onCancel,
  onAddLine,
  onNew,
  onPrint,
  onRemoveEmpty,
  onApplyCostCenter,
  onSaveDraft,
  hasEmptyLines = false,
  readOnly = false,
  formId,
}: VoucherFooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {!readOnly && (
        <>
          {onNew && (
            <Button type="button" variant="outline" className="bg-white text-foreground" onClick={onNew}>
              <FilePlus2 className="size-4" />
              جديد
            </Button>
          )}
          {onAddLine && (
            <Button type="button" variant="outline" className="bg-white text-foreground" onClick={onAddLine}>
              <Plus className="size-4" />
              إضافة سطر
            </Button>
          )}
          {onApplyCostCenter && (
            <Button
              type="button"
              variant="outline"
              className="bg-white text-foreground"
              onClick={onApplyCostCenter}
              title="تطبيق مركز كلفة واحد على جميع الأسطر"
            >
              <Building2 className="size-4" />
              مركز موحد
            </Button>
          )}
          {onRemoveEmpty && (
            <Button
              type="button"
              variant="outline"
              className="bg-white text-foreground"
              onClick={onRemoveEmpty}
              disabled={!hasEmptyLines}
            >
              <Eraser className="size-4" />
              حذف الفارغة
            </Button>
          )}
          {onPrint && (
            <Button type="button" variant="outline" className="bg-white text-foreground" onClick={onPrint}>
              <Printer className="size-4" />
              طباعة
            </Button>
          )}
        </>
      )}
      {readOnly ? (
        <>
          {onPrint && (
            <Button type="button" variant="outline" className="bg-white text-foreground" onClick={onPrint}>
              <Printer className="size-4" />
              طباعة
            </Button>
          )}
          <Badge tone="default">عرض فقط</Badge>
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              إغلاق
            </Button>
          )}
        </>
      ) : (
        <>
          {onSaveDraft && (
            <Button type="button" variant="outline" className="bg-white text-foreground" onClick={onSaveDraft}>
              <Save className="size-4" />
              حفظ كمسودة
            </Button>
          )}
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              إغلاق
            </Button>
          )}
          <Button type="submit" form={formId} disabled={isPending || !canSubmit}>
            {isPending ? 'جارِ الحفظ...' : submitText}
          </Button>
        </>
      )}
    </div>
  );
}