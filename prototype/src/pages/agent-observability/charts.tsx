// N13 智能体运营：轻量 SVG 图表（趋势、排行、占比、迷你图）。单轴、细线、悬停十字线与提示。
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

const GRID = '#eceae6';
const AXIS_TEXT = '#8b8a86';

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function niceMax(value: number) {
  if (value <= 0) return 1;
  const exponent = 10 ** Math.floor(Math.log10(value));
  const fraction = value / exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * exponent;
}

function topRoundedRect(x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`;
}

export interface ChartSeries {
  key: string;
  name: string;
  color: string;
  values: Array<number | null>;
}

export function ChartLegend({ series }: { series: Array<{ key: string; name: string; color: string }> }) {
  if (series.length < 2) return null;
  return <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">{series.map((item) => <span key={item.key} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: item.color }} />{item.name}</span>)}</div>;
}

/** 趋势图：line（多序列折线）或 stacked（堆叠柱）。annotations 用于标注版本发布等事件。 */
export function TrendChart({ labels, series, format, height = 180, kind = 'line', annotations = [], emptyText = '暂无数据' }: {
  labels: string[];
  series: ChartSeries[];
  format: (value: number) => string;
  height?: number;
  kind?: 'line' | 'stacked';
  annotations?: Array<{ label: string; index: number }>;
  emptyText?: string;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padLeft = 48;
  const padRight = 12;
  const padTop = annotations.length ? 18 : 8;
  const padBottom = 22;
  const plotWidth = Math.max(10, width - padLeft - padRight);
  const plotHeight = height - padTop - padBottom;
  const count = labels.length;
  const totals = labels.map((_, index) => series.reduce((total, item) => total + (item.values[index] ?? 0), 0));
  const rawMax = kind === 'stacked' ? Math.max(0, ...totals) : Math.max(0, ...series.flatMap((item) => item.values.map((value) => value ?? 0)));
  const max = niceMax(rawMax * 1.05);
  const step = count > 1 ? plotWidth / (count - 1) : plotWidth;
  const band = plotWidth / Math.max(1, count);
  const xAt = (index: number) => (kind === 'stacked' ? padLeft + band * index + band / 2 : padLeft + (count > 1 ? step * index : plotWidth / 2));
  const yAt = (value: number) => padTop + plotHeight - (value / max) * plotHeight;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => max * ratio);
  const labelEvery = Math.max(1, Math.ceil(count / 7));
  const hasData = rawMax > 0;

  function onMove(event: ReactMouseEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const index = kind === 'stacked' ? Math.floor(x / band) : Math.round(x / Math.max(1, step));
    setHover(Math.max(0, Math.min(count - 1, index)));
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={series.map((item) => item.name).join('、')}>
          {ticks.map((tick) => <g key={tick}><line x1={padLeft} x2={width - padRight} y1={yAt(tick)} y2={yAt(tick)} stroke={GRID} strokeWidth={1} /><text x={padLeft - 6} y={yAt(tick) + 3} textAnchor="end" fontSize={10} fill={AXIS_TEXT}>{format(tick)}</text></g>)}
          {labels.map((label, index) => (index % labelEvery === 0 || index === count - 1) && <text key={label} x={xAt(index)} y={height - 6} textAnchor="middle" fontSize={10} fill={AXIS_TEXT}>{label.slice(5)}</text>)}
          {annotations.map((item) => <g key={`${item.label}-${item.index}`}><line x1={xAt(item.index)} x2={xAt(item.index)} y1={padTop - 4} y2={padTop + plotHeight} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={1} /><text x={xAt(item.index) + 3} y={padTop - 6} fontSize={10} fill="#64748b">{item.label}</text></g>)}
          {hasData && kind === 'line' && series.map((item) => {
            const points = item.values.map((value, index) => (value === null ? null : `${xAt(index)},${yAt(value)}`));
            const segments: string[] = [];
            let current: string[] = [];
            points.forEach((point) => { if (point) current.push(point); else if (current.length) { segments.push(current.join(' ')); current = []; } });
            if (current.length) segments.push(current.join(' '));
            return segments.map((segment, index) => <polyline key={`${item.key}-${index}`} points={segment} fill="none" stroke={item.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />);
          })}
          {hasData && kind === 'stacked' && labels.map((label, index) => {
            let base = 0;
            const barWidth = Math.max(2, Math.min(28, band * 0.62));
            const visible = series.filter((item) => (item.values[index] ?? 0) > 0);
            return <g key={label}>{visible.map((item, order) => {
              const value = item.values[index] ?? 0;
              const y0 = yAt(base);
              const y1 = yAt(base + value);
              base += value;
              const segHeight = Math.max(0, y0 - y1 - (order > 0 ? 1 : 0));
              const x = xAt(index) - barWidth / 2;
              return order === visible.length - 1
                ? <path key={item.key} d={topRoundedRect(x, y1, barWidth, segHeight, 3)} fill={item.color} opacity={hover === null || hover === index ? 1 : 0.55} />
                : <rect key={item.key} x={x} y={y1} width={barWidth} height={segHeight} fill={item.color} opacity={hover === null || hover === index ? 1 : 0.55} />;
            })}</g>;
          })}
          {hasData && hover !== null && kind === 'line' && <g><line x1={xAt(hover)} x2={xAt(hover)} y1={padTop} y2={padTop + plotHeight} stroke="#9ca3af" strokeWidth={1} />{series.map((item) => item.values[hover] === null ? null : <circle key={item.key} cx={xAt(hover)} cy={yAt(item.values[hover] ?? 0)} r={4} fill={item.color} stroke="#fff" strokeWidth={2} />)}</g>}
          <rect x={padLeft} y={padTop} width={plotWidth} height={plotHeight} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
        </svg>
      )}
      {!hasData && width > 0 && <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">{emptyText}</div>}
      {hasData && hover !== null && (
        <div className="pointer-events-none absolute z-10 min-w-36 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg" style={{ left: Math.min(Math.max(0, xAt(hover) + 12), Math.max(0, width - 170)), top: 4 }}>
          <div className="mb-1 font-medium text-slate-800">{labels[hover]}</div>
          {series.map((item) => <div key={item.key} className="flex items-center justify-between gap-4 text-slate-600"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: item.color }} />{item.name}</span><span className="font-medium text-slate-900">{item.values[hover] === null ? '—' : format(item.values[hover] ?? 0)}</span></div>)}
          {kind === 'stacked' && series.length > 1 && <div className="mt-1 flex justify-between border-t border-slate-100 pt-1 text-slate-500"><span>合计</span><span className="font-medium text-slate-900">{format(totals[hover])}</span></div>}
        </div>
      )}
    </div>
  );
}

export function Sparkline({ values, color = '#2a78d6', width = 84, height = 26 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * (width - 4) + 2},${height - 3 - ((value - min) / span) * (height - 6)}`).join(' ');
  return <svg width={width} height={height} aria-hidden="true"><polyline points={points} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export interface RankItem { key: string; label: ReactNode; value: number; display: string; sub?: string; color?: string }

/** 横向排行条：用于 TOP 应用 / 租户 / 智能体 */
export function RankBars({ items, emptyText = '暂无数据' }: { items: RankItem[]; emptyText?: string }) {
  const max = Math.max(0, ...items.map((item) => item.value));
  if (items.length === 0 || max === 0) return <div className="py-6 text-center text-xs text-slate-400">{emptyText}</div>;
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.key} title={`${typeof item.label === 'string' ? item.label : item.key}：${item.display}`}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs"><span className="min-w-0 truncate text-slate-700">{item.label}</span><span className="shrink-0 font-medium text-slate-900">{item.display}{item.sub && <span className="ml-1 font-normal text-slate-400">{item.sub}</span>}</span></div>
          <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${Math.max(2, (item.value / max) * 100)}%`, background: item.color ?? '#2a78d6' }} /></div>
        </div>
      ))}
    </div>
  );
}

/** 占比条：100% 堆叠 + 图例 */
export function ShareBar({ items, format }: { items: Array<{ key: string; label: string; value: number; color: string }>; format: (value: number) => string }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return <div className="py-4 text-center text-xs text-slate-400">暂无数据</div>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">{items.filter((item) => item.value > 0).map((item) => <div key={item.key} title={`${item.label}：${format(item.value)}（${((item.value / total) * 100).toFixed(1)}%）`} style={{ width: `${(item.value / total) * 100}%`, background: item.color }} />)}</div>
      <div className="mt-3 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">{items.map((item) => <div key={item.key} className="flex items-center justify-between gap-2"><span className="inline-flex min-w-0 items-center gap-1.5 text-slate-600"><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: item.color }} /><span className="truncate">{item.label}</span></span><span className="shrink-0 text-slate-900">{format(item.value)}<span className="ml-1 text-slate-400">{((item.value / total) * 100).toFixed(1)}%</span></span></div>)}</div>
    </div>
  );
}
