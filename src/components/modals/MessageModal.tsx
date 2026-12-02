import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  OctagonAlert,
  X,
  type LucideIcon,
} from "lucide-react";

/*
 * MessageModal — مودال رسائل بنفس ثيم التقويم
 * يدعم 1 إلى 3 أزرار، ونصوص قابلة للتبديل بالكامل عبر props.
 */

export type MessageModalVariant = "success" | "danger" | "warning" | "info" | "question";

export type MessageModalButtonVariant =
  | "primary"
  | "secondary"
  | "danger"
  | "success"
  | "ghost";

export interface MessageModalButton {
  /** معرّف اختياري يصل مع حدث الضغط */
  id?: string | undefined;
  /** نص الزر */
  label: string;
  /** نمط ألوان الزر */
  variant?: MessageModalButtonVariant;
  /** أيقونة اختيارية داخل الزر */
  icon?: ReactNode;
  /** هل يُغلق المودال بعد الضغط؟ (افتراضيًا نعم) */
  closeOnClick?: boolean;
  /** هل يتركّز عليه عند الفتح؟ */
  autoFocus?: boolean;
  disabled?: boolean;
  onClick?: (info: MessageModalClickInfo) => void;
}

export interface MessageModalClickInfo {
  id?: string | undefined;
  label: string;
  index: number;
  button: MessageModalButton;
}

export interface MessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** نص الترويسة */
  title?: string;
  /** النص الرئيسي داخل المودال */
  message?: ReactNode;
  /** سطر تفصيلي ثانوي تحت النص الرئيسي */
  details?: ReactNode;
  /** نوع الرسالة: يحدد الأيقونة واللون */
  variant?: MessageModalVariant;
  /** الأزرار — الحد الأدنى 1 والحد الأقصى 3 */
  buttons?: MessageModalButton[];
  /** حدث عام يُستدعى عند ضغط أي زر */
  onButtonClicked?: (info: MessageModalClickInfo) => void;
  /** إظهار زر الإغلاق X في الترويسة */
  showCloseButton?: boolean;
  /** الإغلاق بالضغط على الخلفية */
  closeOnBackdrop?: boolean;
  /** الإغلاق بمفتاح Esc */
  closeOnEsc?: boolean;
  /** عرض المودال */
  size?: "sm" | "md" | "lg";
  /** محتوى إضافي (حقول، جداول، ...) */
  children?: ReactNode;
  /** استبدال الأيقونة الافتراضية */
  icon?: ReactNode;
  /** إظهار أيقونة النوع داخل جسم المودال */
  showIcon?: boolean;
  /** نص بديل للترويسة يُقرأ من قارئ الشاشة */
  ariaLabel?: string;
}

export const MESSAGE_MODAL_MAX_BUTTONS = 3;

const DEFAULT_BUTTON: MessageModalButton = {
  id: "close",
  label: "إغلاق",
  variant: "secondary",
};

const SIZE_CLASSES: Record<NonNullable<MessageModalProps["size"]>, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
};

const VARIANT_META: Record<
  MessageModalVariant,
  { Icon: LucideIcon; circle: string; text: string }
> = {
  success: {
    Icon: CheckCircle2,
    circle: "bg-success-100 text-success-700 border-success-300",
    text: "text-success-700",
  },
  danger: {
    Icon: OctagonAlert,
    circle: "bg-danger-100 text-danger-700 border-danger-300",
    text: "text-danger-700",
  },
  warning: {
    Icon: AlertTriangle,
    circle: "bg-warning-100 text-warning-800 border-warning-300",
    text: "text-warning-800",
  },
  info: {
    Icon: Info,
    circle: "bg-info-100 text-info-700 border-info-300",
    text: "text-info-700",
  },
  question: {
    Icon: HelpCircle,
    circle: "bg-primary-100 text-primary-700 border-primary-300",
    text: "text-primary-700",
  },
};

const BUTTON_CLASSES: Record<MessageModalButtonVariant, string> = {
  primary:
    "border-primary bg-primary text-primary-foreground hover:bg-primary-soft focus-visible:ring-primary",
  secondary:
    "border-border bg-surface text-foreground hover:bg-muted focus-visible:ring-primary",
  danger:
    "border-destructive bg-destructive text-destructive-foreground hover:opacity-90 focus-visible:ring-destructive",
  success:
    "border-success bg-success text-success-foreground hover:opacity-90 focus-visible:ring-success",
  ghost:
    "border-transparent bg-transparent text-primary hover:bg-muted focus-visible:ring-primary",
};

function buttonClass(variant: MessageModalButtonVariant = "secondary") {
  return [
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold",
    "transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
    "disabled:cursor-not-allowed disabled:opacity-50",
    BUTTON_CLASSES[variant],
  ].join(" ");
}

export default function MessageModal({
  isOpen,
  onClose,
  title = "رسالة",
  message,
  details,
  variant = "info",
  buttons,
  onButtonClicked,
  showCloseButton = true,
  closeOnBackdrop = true,
  closeOnEsc = true,
  size = "md",
  children,
  icon,
  showIcon = true,
  ariaLabel,
}: MessageModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  const resolvedButtons = useMemo(() => {
    const list = (buttons ?? [])
      .filter((button) => button && typeof button.label === "string" && button.label.length > 0)
      .slice(0, MESSAGE_MODAL_MAX_BUTTONS);
    return list.length > 0 ? list : [DEFAULT_BUTTON];
  }, [buttons]);

  const meta = VARIANT_META[variant];

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const dialog = panelRef.current;
    const focusTarget =
      dialog?.querySelector<HTMLElement>("[data-autofocus='true']") ??
      dialog?.querySelector<HTMLElement>("button:not(:disabled)") ??
      dialog;
    focusTarget?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeOnEsc) {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          "button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex='-1'])",
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;

      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [isOpen, closeOnEsc, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleClick = (button: MessageModalButton, index: number) => {
    const info: MessageModalClickInfo = {
      id: button.id,
      label: button.label,
      index,
      button,
    };
    button.onClick?.(info);
    onButtonClicked?.(info);
    if (button.closeOnClick !== false) onClose();
  };

  const panel = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      dir="rtl"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && closeOnBackdrop) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        tabIndex={-1}
        className={`w-full ${SIZE_CLASSES[size]} overflow-hidden rounded-xl border border-border bg-surface shadow-dialog outline-none animate-in fade-in-0 zoom-in-95 duration-150`}
      >
        <header className="flex min-h-12 items-center justify-between gap-3 border-b border-primary-300 bg-primary-100 px-4 py-2">
          <h2 className="truncate text-base font-bold text-primary-900">{title}</h2>
          {showCloseButton ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              title="إغلاق"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-primary-700 transition-colors outline-none hover:bg-primary-200 hover:text-primary-900 focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="size-5" />
            </button>
          ) : null}
        </header>

        <div className="space-y-4 p-5">
          {(showIcon || children) && (
            <div className="flex items-start gap-4">
              {showIcon ? (
                <span
                  className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full border ${meta.circle}`}
                  aria-hidden="true"
                >
                  {icon ?? <meta.Icon className="size-6" />}
                </span>
              ) : (
                <span className="sr-only">{title}</span>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                {message ? (
                  <p className="text-base leading-relaxed font-semibold text-foreground">
                    {message}
                  </p>
                ) : null}
                {details ? (
                  <p className="text-sm leading-relaxed text-muted-foreground">{details}</p>
                ) : null}
              </div>
            </div>
          )}

          {children ? <div className="space-y-3">{children}</div> : null}

          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row">
            {resolvedButtons.map((button, index) => (
              <button
                key={`${button.id ?? button.label}-${index}`}
                type="button"
                data-autofocus={button.autoFocus ? "true" : undefined}
                disabled={button.disabled}
                onClick={() => handleClick(button, index)}
                className={buttonClass(button.variant) + " flex-1"}
              >
                {button.icon ? (
                  <span className="shrink-0" aria-hidden="true">
                    {button.icon}
                  </span>
                ) : null}
                <span className="truncate">{button.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(panel, document.body);
}

/* ====== أمثلة جاهزة (presets) ====== */

export const messageModalPresets = {
  save: (overrides: Partial<MessageModalProps> = {}): Partial<MessageModalProps> => ({
    title: "حفظ البيانات",
    variant: "success",
    message: "هل تريد حفظ التغييرات التي أجريتها؟",
    details: "سيتم حفظ السجل في قاعدة البيانات فورًا.",
    buttons: [
      { id: "save", label: "حفظ", variant: "primary", autoFocus: true },
      { id: "cancel", label: "إلغاء", variant: "secondary" },
    ],
    ...overrides,
  }),
  delete: (overrides: Partial<MessageModalProps> = {}): Partial<MessageModalProps> => ({
    title: "تأكيد الحذف",
    variant: "danger",
    message: "سيتم حذف السجل نهائيًا ولا يمكن التراجع.",
    details: "تأكد من اختيارك قبل المتابعة.",
    buttons: [
      { id: "delete", label: "حذف", variant: "danger", autoFocus: true },
      { id: "archive", label: "أرشفة", variant: "secondary" },
      { id: "cancel", label: "إلغاء", variant: "ghost" },
    ],
    ...overrides,
  }),
  notice: (text: ReactNode, overrides: Partial<MessageModalProps> = {}): Partial<MessageModalProps> => ({
    title: "تنبيه",
    variant: "warning",
    message: text,
    buttons: [{ id: "ok", label: "فهمت", variant: "primary", autoFocus: true }],
    ...overrides,
  }),
};
