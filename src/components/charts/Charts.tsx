import { clsx } from 'clsx';

interface SeriesPoint {
  label: string;
  value: number;
}

function useId(prefix: string): string {
  // معرف فريد خفيف لكل مخطط
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

/** رسم أعمدة بسيط بـ SVG بدون مكتبات خارجية، متجاوب */
export function BarChart({
  data,
  height = 180,
  money = true,
}: {
  data: SeriesPoint[];
  height?: number;
  money?: boolean;
}) {
  const width = 640;
  const pad = 8;
  const max = Math.max(...data.map((d) => d.value), 1);
  const bw = (width - pad * 2) / Math.max(data.length, 1);
  const gid = useId('bar-gradient');

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="مخطط أعمدة">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--tw-ring-primary, #6366f1)" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.25" />
          </linearGradient>
        </defs>

        {/* خطوط أفقية إرشادية */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = height - f * height + 4;
          return (
            <line
              key={f}
              x1={pad}
              x2={width - pad}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-border"
              strokeOpacity={0.5}
              strokeDasharray="3 3"
            />
          );
        })}

        {data.map((d, i) => {
          const h = (d.value / max) * (height - 30);
          const x = pad + i * bw + bw * 0.18;
          const y = height - 22 - h;
          const active = d.value > 0;
          return (
            <g key={i}>
              <rect
                x={x}
                y={y}
                width={bw * 0.64}
                height={active ? h : 2}
                rx={4}
                fill={active ? `url(#${gid})` : 'currentColor'}
                className={active ? '' : 'text-border'}
              />
              <text
                x={x + (bw * 0.64) / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-muted-foreground"
                fontSize={10}
              >
                {d.label}
              </text>
              {active && money && (
                <text
                  x={x + (bw * 0.64) / 2}
                  y={y - 4}
                  textAnchor="middle"
                  className="fill-foreground"
                  fontSize={9}
                >
                  {d.value >= 1000 ? `${(d.value / 1000).toFixed(1)}k` : d.value.toFixed(0)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** رسم خط زمني بسيط بـ SVG (حركة المبيعات خلال الأيام) */
export function LineChart({
  data,
  height = 180,
}: {
  data: SeriesPoint[];
  height?: number;
}) {
  const width = 640;
  const pad = 24;
  const max = Math.max(...data.map((d) => d.value), 1);
  const stepX = (width - pad * 2) / Math.max(data.length - 1, 1);
  const gid = useId('line-fill');

  const points = data.map((d, i) => ({
    x: pad + i * stepX,
    y: height - pad - (d.value / max) * (height - pad * 2),
    ...d,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1]?.x ?? pad},${height - pad} L ${pad},${height - pad} Z`;

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="مخطط خطي">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          return (
            <line
              key={f}
              x1={pad}
              x2={width - pad}
              y1={height - pad - f * (height - pad * 2)}
              y2={height - pad - f * (height - pad * 2)}
              stroke="currentColor"
              className="text-border"
              strokeOpacity={0.5}
              strokeDasharray="3 3"
            />
          );
        })}

        {areaPath && <path d={areaPath} fill={`url(#${gid})`} />}
        {points.length > 0 && (
          <path d={linePath} fill="none" stroke="#6366f1" strokeWidth={2} strokeLinecap="round" />
        )}

        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={3} fill="#6366f1" className="stroke-card" strokeWidth={2} />
            <text
              x={p.x}
              y={height - 6}
              textAnchor="middle"
              className="fill-muted-foreground"
              fontSize={10}
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** رسم خط مزدوج: مبيعات وأرباح (Daily Sales & Profit) */
export function DualLineChart({
  data,
  height = 200,
}: {
  data: { label: string; sales: number; profit: number }[];
  height?: number;
}) {
  const width = 640;
  const pad = 26;
  const maxA = Math.max(...data.map((d) => d.sales), 1);
  const maxB = Math.max(...data.map((d) => d.profit), 1);
  const max = Math.max(maxA, maxB);
  const stepX = (width - pad * 2) / Math.max(data.length - 1, 1);
  const fillA = useId('dual-line-fill');

  const ptsA = data.map((d, i) => ({
    x: pad + i * stepX,
    y: height - pad - (d.sales / max) * (height - pad * 2),
  }));
  const ptsB = data.map((d, i) => ({
    x: pad + i * stepX,
    y: height - pad - (d.profit / max) * (height - pad * 2),
  }));
  const pathA = ptsA.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ');
  const pathB = ptsB.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ');
  const hasSales = data.some((d) => d.sales > 0);
  const hasProfit = data.some((d) => d.profit > 0);

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-end gap-4">
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="h-2 w-4 rounded-full bg-[#6366f1]" />
          المبيعات
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="h-2 w-4 rounded-full bg-[#10b981]" />
          الأرباح
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="مخطط المبيعات والأرباح اليومية">
        <defs>
          <linearGradient id={fillA} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = height - pad - f * (height - pad * 2);
          return (
            <line
              key={f}
              x1={pad}
              x2={width - pad}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-border"
              strokeOpacity={0.5}
              strokeDasharray="3 3"
            />
          );
        })}

        {hasSales && <path d={pathA} fill={`url(#${fillA})`} />}
        {hasSales && (
          <path d={pathA} fill="none" stroke="#6366f1" strokeWidth={2.5} strokeLinecap="round" />
        )}
        {hasProfit && (
          <path d={pathB} fill="none" stroke="#10b981" strokeWidth={2.5} strokeLinecap="round" />
        )}

        {data.map((d, i) => (
          <g key={i}>
            {hasSales && (
              <circle cx={ptsA[i].x} cy={ptsA[i].y} r={3} fill="#6366f1" className="stroke-card" strokeWidth={2} />
            )}
            {hasProfit && (
              <circle cx={ptsB[i].x} cy={ptsB[i].y} r={3} fill="#10b981" className="stroke-card" strokeWidth={2} />
            )}
            <text
              x={pad + i * stepX}
              y={height - 6}
              textAnchor="middle"
              className="fill-muted-foreground"
              fontSize={10}
            >
              {d.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** شريط تقدم أفقي لترتيب المنتجات الأكثر مبيعاً */
export function ProgressBar({
  label,
  sublabel,
  value,
  max,
  color = '#6366f1',
}: {
  label: string;
  sublabel: string;
  value: number;
  max: number;
  color?: string;
}) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{sublabel}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

/** نقطة مؤشر لتلوين البطاقات */
export function KpiDelta({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-0.5 text-xs font-medium',
        up ? 'text-success' : 'text-destructive'
      )}
    >
      {up ? '▲' : '▼'} {Math.abs(value).toFixed(1)}%
    </span>
  );
}
