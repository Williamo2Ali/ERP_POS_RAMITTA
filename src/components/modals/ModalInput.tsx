import { useEffect, useRef, useState } from 'react';
import { Input, Modal } from '@/components/ui/ui';
import ButtonGray from '@/components/Custom/ButtonGray';

interface ModalInputProps {
  open: boolean;
  onClose: () => void;
  title: string;
  label?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  validate?: (value: string) => string | null;
  onConfirm: (value: string) => void;
}

/**
 * مودال إدخال نصي بسيط (اسم/بيان) — حقل إدخال + زر «موافق» + زر «إلغاء» + إغلاق من الرأس.
 */
export function ModalInput({
  open,
  onClose,
  title,
  label,
  placeholder,
  initialValue = '',
  confirmLabel = 'موافق',
  cancelLabel = 'إلغاء',
  validate,
  onConfirm,
}: ModalInputProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setError(null);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, initialValue]);

  function submit() {
    const v = value.trim();
    if (!v) return;
    if (validate) {
      const err = validate(v);
      if (err) {
        setError(err);
        return;
      }
    }
    onConfirm(v);
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={title} narrow>
      <div className="space-y-3">
        {label && <label className="block text-sm font-medium text-foreground">{label}</label>}
        <Input
          ref={inputRef}
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          className="w-full"
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <ButtonGray variant="normal" onClick={onClose}>
            {cancelLabel}
          </ButtonGray>
          <ButtonGray variant="confirm" onClick={submit} disabled={!value.trim()}>
            {confirmLabel}
          </ButtonGray>
        </div>
      </div>
    </Modal>
  );
}
