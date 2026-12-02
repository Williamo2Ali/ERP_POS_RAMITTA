import type { ButtonHTMLAttributes } from 'react';
import { clsx } from 'clsx';
import styles from './ButtonGray.module.css';

/**
 * زر مستقل التصميم بأنماط CSS Module معزولة — لا يتأثر بثيم التطبيق ولا يؤثر عليه.
 * الأنواع: normal (عادي) / confirm (موافق) / close (إغلاق) / save (حفظ) / discard (تجاهل).
 */
export default function ButtonGray({
  className,
  variant = 'normal',
  size = 'default',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'normal' | 'confirm' | 'close' | 'save' | 'discard';
  size?: 'default' | 'icon';
}) {
  return (
    <button
      className={clsx(
        (styles as Record<string, string>).base,
        variant !== 'normal' && (styles as Record<string, string>)[variant],
        size === 'icon' && (styles as Record<string, string>).icon,
        className
      )}
      {...props}
    />
  );
}