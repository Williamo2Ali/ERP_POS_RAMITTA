import { Ban, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/ui';

// شارة حالة المنتج — للاستخدام في عمود "الحالة" (جدول/كاردات).
// نشط: خلفية خضراء خفيفة + أيقونة CheckCircle.
// معطل: خلفية رمادية خفيفة + أيقونة Ban.
export function ProductStatus({ active }: { active: boolean }) {
  return active ? (
    <Badge tone="success" className="gap-1">
      <CheckCircle2 className="size-3.5" aria-hidden />
      نشط
    </Badge>
  ) : (
    <Badge tone="default" className="gap-1">
      <Ban className="size-3.5" aria-hidden />
      معطل
    </Badge>
  );
}
