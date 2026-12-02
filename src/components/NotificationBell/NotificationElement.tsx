import {
  Bell,
  Clock,
  Gavel,
  FileText,
  CheckCircle,
  CreditCard,
  CalendarDays,
  GraduationCap,
  UserPlus,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import type { ViewType } from "@/lib/mock-store";

export type NotificationType =
  | "session"
  | "case"
  | "appointment"
  | "payment"
  | "subscription"
  | "training_ends"
  | "trainee_request"
  | "system";

export interface NotificationAction {
  label: string;
  viewTarget: ViewType;
}

export interface NotificationData {
  id: string;
  title: string;
  message: string;
  description: string;
  time: string;
  isRead: boolean;
  type: NotificationType;
  referenceId?: string;
  actions?: NotificationAction[];
}

export const typeConfig: Record<
  NotificationType,
  { icon: ComponentType<SVGProps<SVGSVGElement>>; color: string }
> = {
  session: { icon: Gavel, color: "bg-accent text-accent-foreground" },
  case: { icon: FileText, color: "bg-primary text-primary-foreground" },
  appointment: { icon: CalendarDays, color: "bg-amber-500/15 text-amber-600" },
  payment: { icon: CheckCircle, color: "bg-success text-success-foreground" },
  subscription: { icon: CreditCard, color: "bg-destructive text-destructive-foreground" },
  training_ends: { icon: GraduationCap, color: "bg-warning text-warning-foreground" },
  trainee_request: { icon: UserPlus, color: "bg-primary/10 text-primary" },
  system: { icon: Bell, color: "bg-secondary text-secondary-foreground" },
};

export function normalizeNotificationType(value: unknown): NotificationType {
  const v = typeof value === "string" ? value : "";
  return (v in typeConfig ? v : "system") as NotificationType;
}

interface NotificationElementProps {
  notification: NotificationData;
  onClick: (notification: NotificationData) => void;
}

export function NotificationElement({ notification, onClick }: NotificationElementProps) {
  const config = typeConfig[notification.type];
  const Icon = config.icon;

  return (
    <button
      type="button"
      onClick={() => onClick(notification)}
      className={`flex w-full items-start gap-3 rounded-xl p-3 text-start transition-colors hover:bg-muted/50 ${
        notification.isRead ? "opacity-60" : ""
      }`}
    >
      <div
        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${config.color}`}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-foreground">{notification.title}</span>
          {!notification.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{notification.message}</p>
        <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
          <Clock className="h-3 w-3" />
          <span>{notification.time}</span>
        </div>
      </div>
    </button>
  );
}

export const defaultNotifications: NotificationData[] = [
  {
    id: "1",
    title: "تم تسجيل عملية بيع",
    message: "فاتورة مبيعات جديدة بقيمة 1,250,000 ل.س من الكاشير في الصالة",
    description:
      "تم تسجيل عملية بيع جديدة في النظام. القيمة: 1,250,000 ل.س. يمكنك مراجعة تفاصيل الفاتورة في صفحة المبيعات.",
    time: "منذ 5 دقائق",
    isRead: false,
    type: "payment",
  },
  {
    id: "2",
    title: "تنبيه: انتهاء الاشتراك قريباً",
    message: "اشتراكك سينتهي خلال 3 أيام. جدد اشتراكك الآن لمواصلة استخدام جميع المزايا.",
    description:
      "اشتراكك الحالي سينتهي خلال 3 أيام. بعد انتهاء الاشتراك، سيتم تقييد بعض المزايا مثل الإصدار الجديد للفواتير والتقارير. يُنصح بتجديد الاشتراك الآن لمواصلة استخدام التطبيق دون انقطاع.",
    time: "اليوم",
    isRead: false,
    type: "subscription",
    referenceId: "sub-current",
  },
  {
    id: "3",
    title: "تمت المزامنة مع السحابة",
    message: "تم رفع جميع الفواتير المحلية المعلقة بنجاح إلى السحابة.",
    description:
      "اكتملت المزامنة مع السحابة، ولم يتبقَّ أي فواتير محلية معلقة. أنت الآن تعمل بأحدث البيانات.",
    time: "اليوم",
    isRead: true,
    type: "system",
  },
];
