import { useCallback, useState } from "react";
import { cn } from "@/lib/utils";

export type ToggleSize = "sm" | "md" | "lg";
export type ToggleColor = "primary" | "success" | "warning" | "danger" | "info";
export type ToggleDirection = "rtl" | "ltr";

export type ToggleChangeInfo = {
  checked: boolean;
  id?: string | undefined;
};

export type ToggleProps = {
  /** تحديد من الخارج (controlled) */
  checked?: boolean;
  /** تحديد ابتدائي (uncontrolled) */
  defaultChecked?: boolean;
  /** يُستدعى عند تغيّر الحالة */
  onChange?: (checked: boolean, info: ToggleChangeInfo) => void;
  /** النص داخل المفتاح في حالة التشغيل */
  onText?: string;
  /** النص داخل المفتاح في حالة الإيقاف */
  offText?: string;
  /** عنوان بجانب المفتاح */
  label?: React.ReactNode;
  /** سطر وصفي تحت العنوان */
  description?: React.ReactNode;
  /** أيقونة داخل المقبض */
  icon?: React.ReactNode;
  color?: ToggleColor;
  size?: ToggleSize;
  disabled?: boolean;
  loading?: boolean;
  /** معرّف يُمرَّر مع الحدث */
  id?: string;
  /** اسم الحقل في النماذج */
  name?: string;
  /** إظهار المفتاح على الجهة المقابلة للعنوان */
  reverse?: boolean;
  /** اتجاه المكوّن: "rtl" أو "ltr" (افتراضيًا rtl) */
  dir?: ToggleDirection;
  /** مكافئ لـ dir: rtl={false} يعني dir="ltr" */
  rtl?: boolean;
  required?: boolean;
  className?: string;
};

/**
 * أبعاد المفتاح بالبكسل.
 * قطر المقبض يُشتق دائمًا: thumb = h - pad * 2
 * فيصبح التباعد أعلى وأسفل يسار ويمين متساويًا تمامًا.
 */
const SIZES: Record<
  ToggleSize,
  { w: number; h: number; pad: number; text: string }
> = {
  sm: { w: 36, h: 20, pad: 3, text: "text-[9px]" },
  md: { w: 44, h: 24, pad: 3, text: "text-2xs" },
  lg: { w: 56, h: 28, pad: 3, text: "text-[11px]" },
};

/** مساحة إضافية في المسار عندما يوجد نص داخلي */
const TEXT_EXTRA: Record<ToggleSize, number> = { sm: 20, md: 26, lg: 32 };

const COLORS: Record<ToggleColor, { on: string; ring: string }> = {
  primary: { on: "bg-primary", ring: "peer-focus-visible:ring-primary" },
  success: { on: "bg-success", ring: "peer-focus-visible:ring-success" },
  warning: { on: "bg-warning", ring: "peer-focus-visible:ring-warning" },
  danger: { on: "bg-destructive", ring: "peer-focus-visible:ring-destructive" },
  info: { on: "bg-info", ring: "peer-focus-visible:ring-info" },
};

/** مفتاح تبديل (Switch) بنفس ثيم التقويم — يدعم RTL و LTR */
export default function Toggle({
  checked,
  defaultChecked = false,
  onChange,
  onText,
  offText,
  label,
  description,
  icon,
  color = "primary",
  size = "md",
  disabled = false,
  loading = false,
  id,
  name,
  reverse = false,
  dir,
  rtl = true,
  required = false,
  className = "",
}: ToggleProps) {
  const isControlled = checked !== undefined;
  const [internal, setInternal] = useState(defaultChecked);
  const isActive = isControlled ? !!checked : internal;

  const resolvedDir: ToggleDirection = dir ?? (rtl ? "rtl" : "ltr");
  const isRtl = resolvedDir === "rtl";

  const dims = SIZES[size];
  const palette = COLORS[color];
  const pad = dims.pad;
  const thumb = dims.h - pad * 2; // قطر المقبض: منتصف المسار رياضيًا
  const hasText = Boolean(onText || offText);
  const trackWidth = hasText ? dims.w + TEXT_EXTRA[size] : dims.w;
  const travel = trackWidth - thumb - pad * 2;
  const clearance = thumb + pad * 2 + 2;
  const edge = pad + 3;

  const handleChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      if (disabled || loading) {
        event.preventDefault();
        return;
      }
      const next = event.target.checked;
      if (!isControlled) setInternal(next);
      onChange?.(next, { checked: next, id });
    },
    [disabled, isControlled, loading, id, onChange],
  );

  const switchBox = (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden rounded-full border border-neutral-400 transition-colors duration-200",
        "peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface",
        isActive
          ? cn(palette.on, palette.ring)
          : "bg-muted peer-focus-visible:ring-ring",
        (disabled || loading) && "cursor-default opacity-50",
        !disabled && !loading && "cursor-pointer",
      )}
      style={{ width: trackWidth, height: dims.h }}
    >
      {/* نص داخل المفتاح — يأخذ الجهة الخالية من المقبض */}
      {hasText && (
        <span
          className={cn(
            "absolute inset-0 flex items-center overflow-hidden text-ellipsis whitespace-nowrap font-semibold transition-colors",
            dims.text,
            isActive ? "text-primary-foreground" : "text-muted-foreground",
          )}
          style={{
            justifyContent: "flex-start",
            paddingInlineStart: isActive ? edge : clearance,
            paddingInlineEnd: isActive ? clearance : edge,
            textAlign: isActive ? "start" : "end",
          }}
        >
          {isActive ? onText : offText}
        </span>
      )}

      {/* المقبض: مثبّت من الحافة البادية، يتحرك مسافة travel كاملة */}
      <span
        className="absolute flex items-center justify-center rounded-full bg-surface shadow-[0_1px_2px_oklch(0.26_0.05_264/0.28)] transition-transform duration-200 ease-out"
        style={{
          top: "50%",
          insetInlineStart: pad,
          width: thumb,
          height: thumb,
          transform: `translate(${isActive ? (isRtl ? -travel : travel) : 0}px, -50%)`,
        }}
      >
        {loading ? (
          <span className="size-1/2 animate-spin rounded-full border-2 border-neutral-300 border-t-primary" />
        ) : (
          icon
        )}
      </span>
    </span>
  );

  return (
    <label
      dir={resolvedDir}
      className={cn(
        "inline-flex select-none items-center gap-3",
        reverse && "flex-row-reverse",
        disabled ? "cursor-default opacity-60" : "cursor-pointer",
        className,
      )}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        name={name}
        required={required}
        checked={isControlled ? !!checked : undefined}
        defaultChecked={isControlled ? undefined : defaultChecked}
        disabled={disabled}
        onChange={handleChange}
      />
      {switchBox}

      {(label || description) && (
        <span className="min-w-0 flex-1">
          {label && (
            <span className="block text-sm font-semibold text-foreground">{label}</span>
          )}
          {description && (
            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
}
