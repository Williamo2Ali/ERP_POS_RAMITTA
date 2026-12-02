import React, { useState, useRef, useEffect } from 'react';

export type TimeDisplayMode = 'am-pm' | 'local-periods';

export type LocalPeriod = 'morning' | 'midday' | 'afternoon' | 'evening';

export const LOCAL_PERIOD_ORDER: LocalPeriod[] = [
  'morning',
  'midday',
  'afternoon',
  'evening',
];

export function getLocalPeriod(
  hours: number,
  period: 'AM' | 'PM'
): LocalPeriod {
  if (period === 'AM') return 'morning';
  if (hours >= 12 && hours <= 2) return 'midday';
  if (hours >= 3 && hours <= 5) return 'afternoon';
  return 'evening';
}

export const LOCAL_PERIOD_LABELS: Record<LocalPeriod, string> = {
  morning: 'صباحاً',
  midday: 'ظهراً',
  afternoon: 'عصراً',
  evening: 'مساءً',
};

interface AnalogTimePickerProps {
  onTimeSelect: (time: { hours: number; minutes: number; period: 'AM' | 'PM' }) => void;
  timeDisplayMode?: TimeDisplayMode;
  autoDetectPeriod?: boolean;
}

export default function AnalogTimePicker({
  onTimeSelect,
  timeDisplayMode = 'am-pm',
  autoDetectPeriod = true,
}: AnalogTimePickerProps) {
  const [mode, setMode] = useState<'hours' | 'minutes'>('hours');
  const [hours, setHours] = useState<number>(12);
  const [minutes, setMinutes] = useState<number>(0);
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');
  const [localPeriod, setLocalPeriod] = useState<LocalPeriod>(() =>
    getLocalPeriod(12, 'AM')
  );
  const clockRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef<number>(0);

  // حساب زاوية دوران العقرب بناءً على الوضع الحالي
  const getRotationAngle = () => {
    let targetAngle: number;
    if (mode === 'hours') {
      targetAngle = (hours % 12) * 30;
    } else {
      targetAngle = (minutes / 5) * 30;
    }

    const current = rotationRef.current % 360;
    const diff = targetAngle - current;

    if (Math.abs(diff) < 180) {
      rotationRef.current = current + diff;
    } else if (diff > 0) {
      rotationRef.current = current - (360 - diff);
    } else {
      rotationRef.current = current + (360 + diff);
    }

    return rotationRef.current;
  };

  // حساب القيمة المختارة من إحداثيات النقر
  const getSelectedValue = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!clockRef.current) return null;
    const rect = clockRef.current.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    const x = e.clientX - rect.left - centerX;
    const y = e.clientY - rect.top - centerY;

    let radians = Math.atan2(y, x);
    let degrees = radians * (180 / Math.PI) + 90;
    if (degrees < 0) degrees += 360;

    if (mode === 'hours') {
      let selectedH = Math.round(degrees / 30);
      if (selectedH === 0) selectedH = 12;
      return selectedH;
    } else {
      // حساب الدقائق بناءً على القرب من الـ 12 موضع (مضروبة في 5)
      let selectedIndex = Math.round(degrees / 30);
      if (selectedIndex === 12 || selectedIndex === 0) selectedIndex = 0;
      let selectedM = selectedIndex * 5;
      if (selectedM === 60) selectedM = 0;
      return selectedM;
    }
  };

  // النقرة الواحدة: تحديد الساعة، وعند إعادة النقر على نفس الساعة يتم الانتقال إلى الدقائق
  const handleClockClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const value = getSelectedValue(e);
    if (value === null) return;

    if (mode === 'hours') {
      if (value === hours) {
        onTimeSelect({ hours: value, minutes, period });
        setMode('minutes');
      } else {
        setHours(value);
        if (autoDetectPeriod) {
          setLocalPeriod(getLocalPeriod(value, period));
        }
      }
    } else {
      setMinutes(value);
      onTimeSelect({ hours, minutes: value, period });
    }
  };

  const handleLocalPeriodSelect = (p: LocalPeriod) => {
    setLocalPeriod(p);
    const ampm: 'AM' | 'PM' = p === 'morning' ? 'AM' : 'PM';
    setPeriod(ampm);
    onTimeSelect({ hours, minutes, period: ampm });
  };

  useEffect(() => {
    if (mode === 'hours') {
      rotationRef.current = (hours % 12) * 30;
    } else {
      rotationRef.current = (minutes / 5) * 30;
    }
  }, [mode]);

  return (
    <div
      className="flex flex-col items-center mx-auto select-none"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      {/* شاشة العرض العلوية */}
      <div dir="ltr" className="flex items-center justify-between w-full mb-6 px-4">
        <div dir="ltr" className="flex items-baseline gap-1 text-5xl font-bold text-primary-800">
          {/* عرض الساعات أولاً */}
          <button
            onClick={() => setMode('hours')}
            className={`transition-colors ${mode === 'hours' ? 'text-primary-800 border-b-4 border-primary-800' : 'text-gray-400'}`}
          >
            {String(hours).padStart(2, '0')}
          </button>
          <span>:</span>
          {/* عرض الدقائق ثانياً */}
          <button
            onClick={() => setMode('minutes')}
            className={`transition-colors ${mode === 'minutes' ? 'text-primary-800 border-b-4 border-primary-800' : 'text-gray-400'}`}
          >
            {String(minutes).padStart(2, '0')}
          </button>
          <span>:</span>
          {/* الثواني دائماً 00 */}
          <span className="text-3xl text-gray-400">00</span>
        </div>

        {/* زر التبديل صباحاً / مساءً أو الفترات المحلية */}
        {timeDisplayMode === 'local-periods' ? (
          <div className="flex flex-col border border-gray-300 rounded-lg overflow-hidden text-xs font-semibold">
            {LOCAL_PERIOD_ORDER.map((key) => {
              const active = localPeriod === key;
              return (
                <button
                  key={key}
                  onClick={() => handleLocalPeriodSelect(key)}
                  className={`px-2 py-1 ${active ? 'bg-primary-800 text-white' : 'bg-gray-100 text-gray-600'}`}
                >
                  {LOCAL_PERIOD_LABELS[key]}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col border border-gray-300 rounded-lg overflow-hidden text-xs font-semibold">
            <button
              onClick={() => { setPeriod('AM'); onTimeSelect({ hours, minutes, period: 'AM' }); }}
              className={`px-2 py-1 ${period === 'AM' ? 'bg-primary-800 text-white' : 'bg-gray-100 text-gray-600'}`}
            >
              صباحا
            </button>
            <button
              onClick={() => { setPeriod('PM'); onTimeSelect({ hours, minutes, period: 'PM' }); }}
              className={`px-2 py-1 ${period === 'PM' ? 'bg-primary-800 text-white' : 'bg-gray-100 text-gray-600'}`}
            >
              مساءا
            </button>
          </div>
        )}
      </div>

      <p className="text-sm font-semibold text-primary-800 mb-1">
        {mode === 'hours' ? 'اختر الساعة' : 'اختر الدقائق'}
      </p>
      <p className="text-xs text-primary-800 mb-4">
        {mode === 'hours' ? 'انقر لاختيار الساعة' : 'انقر لاختيار الدقائق'}
      </p>

      {/* لوحة الساعة التناظرية */}
      <div
        ref={clockRef}
        onClick={handleClockClick}
        className="relative w-64 h-64 bg-gray-100 rounded-full cursor-pointer flex items-center justify-center border-4 border-gray-300 shadow-inner"
      >
        {/* عقرب الساعة المتحرك */}
        <div
          className="absolute w-1 bg-primary-800 top-1/2 left-1/2 origin-bottom transition-transform duration-300 ease-out"
          style={{
            height: mode === 'hours' ? '35%' : '35%',
            transform: `translate(-50%, -100%) rotate(${getRotationAngle()}deg)`
          }}
        >
          <div className="absolute -top-2 -left-1.5 w-4 h-4 bg-primary-800 rounded-full"></div>
        </div>

        {/* نقطة المنتصف */}
        <div className="w-3 h-3 bg-primary-900 rounded-full z-10"></div>

        {/* عرض أرقام الساعات (1 إلى 12) */}
        {mode === 'hours' && [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((num) => {
          const angle = (num * 30 - 90) * (Math.PI / 180);
          const radius = 85;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          return (
            <span
              key={num}
              className={`absolute text-sm font-semibold w-8 h-8 flex items-center justify-center rounded-full ${
                hours === num ? 'bg-primary-800 text-white' : 'text-gray-700'
              }`}
              style={{ transform: `translate(${x}px, ${y}px)` }}
            >
              {num}
            </span>
          );
        })}

        {/* عرض أرقام الدقائق بزيادة 5 (0, 5, 10, 15, ... 55) موزعة على الـ 12 موضع */}
        {mode === 'minutes' && [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((min, index) => {
          const num = index === 0 ? 12 : index; // لتوزيع الزوايا بشكل صحيح على مواقع الساعة
          const angle = (num * 30 - 90) * (Math.PI / 180);
          const radius = 85;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          return (
            <span
              key={min}
              className={`absolute text-xs font-bold w-8 h-8 flex items-center justify-center rounded-full ${
                minutes === min ? 'bg-primary-800 text-white' : 'text-gray-600'
              }`}
              style={{ transform: `translate(${x}px, ${y}px)` }}
            >
              {min}
            </span>
          );
        })}
      </div>
    </div>
  );
}