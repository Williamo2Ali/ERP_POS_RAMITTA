import { Ban, Play } from 'lucide-react';

// زر تبديل الحالة (نشط/معطل) — أيقونة 18px بيضاء عند الـ hover (النمط المعتمد).
// النشط يعرض Ban (للتعطيل) والمعطل يعرض Play (للتفعيل).
export function StatusToggleButton({
  active,
  onClick,
  activateLabel = 'تفعيل',
  deactivateLabel = 'تعطيل',
}: {
  active: boolean;
  onClick: () => void;
  activateLabel?: string;
  deactivateLabel?: string;
}) {
  const label = active ? deactivateLabel : activateLabel;
  const Icon = active ? Ban : Play;
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary hover:text-white"
      aria-label={label}
      title={label}
    >
      <Icon className="size-[18px]" />
    </button>
  );
}
