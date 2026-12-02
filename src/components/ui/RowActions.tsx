import { Pencil, Trash2 } from 'lucide-react';

// أزرار التعديل والحذف — أيقونات 18px بيضاء عند الـ hover (النمط المعتمد).
export function RowActions({
  onEdit,
  onDelete,
  editLabel = 'تعديل',
  deleteLabel = 'حذف',
  deleteDisabled = false,
  deleteDisabledLabel,
}: {
  onEdit: () => void;
  onDelete: () => void;
  editLabel?: string;
  deleteLabel?: string;
  deleteDisabled?: boolean;
  deleteDisabledLabel?: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onEdit}
        className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary hover:text-white"
        aria-label={editLabel}
        title={editLabel}
      >
        <Pencil className="size-[18px]" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={deleteDisabled}
        aria-label={deleteLabel}
        title={deleteDisabled ? deleteDisabledLabel ?? deleteLabel : deleteLabel}
        className={[
          'rounded-md p-1.5 text-destructive transition-colors',
          deleteDisabled
            ? 'cursor-not-allowed opacity-40'
            : 'hover:bg-destructive hover:text-white',
        ].join(' ')}
      >
        <Trash2 className="size-[18px]" />
      </button>
    </div>
  );
}
