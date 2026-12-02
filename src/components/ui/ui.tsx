import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { clsx } from 'clsx';

export function Button({
  className,
  variant = 'primary',
  size = 'default',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'destructive' | 'link';
  size?: 'default' | 'icon' | 'sm';
}) {
  const variants = {
    primary: 'bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50',
    secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50',
    outline: 'border border-border text-foreground hover:bg-accent hover:text-accent-foreground',
    ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
    danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50',
    destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50',
    link: 'text-primary underline-offset-4 hover:underline',
  };
  const sizes = {
    default: 'px-3 py-2',
    sm: 'h-8 px-2 text-xs',
    icon: 'size-9 p-0',
  };
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed',
        sizes[size],
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

const fieldClass =
  'w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={clsx(fieldClass, className)} {...props} />;
  }
);

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(fieldClass, 'py-2', className)} {...props}>
      {children}
    </select>
  );
}

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx('rounded-xl border border-border bg-card shadow', className)} {...rest}>
      {children}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  narrow,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  narrow?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex overflow-y-auto bg-black/40 p-4">
      <div
        className={clsx(
          'm-auto w-full rounded-xl border border-border bg-card p-6 shadow-xl',
          narrow ? 'max-w-xs' : wide ? 'max-w-3xl' : 'max-w-lg'
        )}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-md px-2 py-1 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-muted-foreground">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{children}</div>;
}

export function Badge({
  children,
  tone = 'default',
  className,
}: {
  children: ReactNode;
  tone?: 'default' | 'success' | 'danger' | 'warning';
  className?: string;
}) {
  const tones = {
    default: 'bg-secondary text-secondary-foreground',
    success: 'bg-success/15 text-success',
    danger: 'bg-destructive/15 text-destructive',
    warning: 'bg-warning/15 text-warning',
  };
  return (
    <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone], className)}>
      {children}
    </span>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>
  );
}