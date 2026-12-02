import React from 'react';

interface ButtonSelectColorProps {
  /** النص التوضيحي الذي يظهر بجانب مربع اللون */
  label: string;
  /** كود اللون الحالي (مثلاً #b1a2d9 أو اسم لون CSS) */
  color: string;
  /** دالة التنفيذ عند النقر على الزر */
  onClick?: () => void;
  /** هل الزر في حالة تحديد حالياً؟ */
  isSelected?: boolean;
  /** تعطيل الزر */
  disabled?: boolean;
  /** إظهار النص التوضيحي بجانب مربع اللون (افتراضي true) */
  showLabel?: boolean;
  /** عرض الحاوية الخارجية rcont (رقم = بكسل، نص = مثل "100%") — افتراضي 50 */
  boxWidth?: number | string;
  /** ارتفاع الحاوية الخارجية rcont بالبكسل (افتراضي 35) */
  boxHeight?: number;
  /** عرض مستطيل اللون الداخلي ccolor (رقم = بكسل، نص = مثل "100%") — افتراضي 38 */
  colorWidth?: number | string;
  /** ارتفاع مستطيل اللون الداخلي ccolor بالبكسل (افتراضي 22) */
  colorHeight?: number;
  /** الحشوة داخل الحاوية بالبكسل (افتراضي 5) */
  boxPadding?: number;
  /** ملء عرض الحاوية الأب (افتراضي false) */
  fullWidth?: boolean;
}

export const ButtonSelectColor: React.FC<ButtonSelectColorProps> = ({
  label,
  color,
  onClick,
  isSelected = false,
  disabled = false,
  showLabel = true,
  boxWidth = 50,
  boxHeight = 35,
  colorWidth = 38,
  colorHeight = 22,
  boxPadding = 5,
  fullWidth = false,
}) => {
  return (
    <div className={`select-none items-center ${showLabel ? 'gap-3' : ''} ${fullWidth ? 'flex w-full' : 'inline-flex'}`} title={label}>
      {/* زر اختيار اللون (مربّع اللون فقط) */}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={isSelected}
        className={`group ${fullWidth ? 'w-full' : ''} ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {/* الحاوية الخارجية rcont */}
        <div
          className={`rcont rounded-lg border bg-white
              flex items-center justify-center ${
            isSelected
              ? 'border-indigo-500 ring-2 ring-indigo-500/25'
              : 'border-gray-300 group-hover:border-blue-950'
          }`}
          style={{ width: boxWidth, height: boxHeight, padding: boxPadding }}
        >
          {/* مستطيل اللون الداخلي ccolor */}
          <div
            className="ccolor rounded-xs border border-black/10"
            style={{ width: colorWidth, height: colorHeight, backgroundColor: color }}
          />
        </div>
      </button>

      {/* النص التوضيحي بجانب المكون */}
      {showLabel && (
        <span className="text-sm font-medium text-gray-700 text-right">{label}</span>
      )}
    </div>
  );
};