// N13 智能体运营 v3：格式化与通用展示组件
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AGENT_ROLE_CONFIG, VERSION_LABEL_CONFIG } from './opsCatalog';
import { Sparkline } from './charts';
import type { AgentRole, HealthStatus, VersionLabel } from './opsTypes';

export const OPS_BASE = '/platform/agent-observability';

// ── 格式化 ─────────────────────────────────────────────────────
export const fmtInt = (value: number) => Math.round(value).toLocaleString('zh-CN');

export function fmtCompact(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1e8) return `${(value / 1e8).toFixed(2)} 亿`;
  if (abs >= 1e4) return `${(value / 1e4).toFixed(abs >= 1e6 ? 0 : 1)} 万`;
  return fmtInt(value);
}

export const fmtPct = (value: number | null | undefined, digits = 1) => (value === null || value === undefined ? '—' : `${value.toFixed(digits)}%`);
export const fmtScore = (value: number | null | undefined) => (value === null || value === undefined ? '—' : value.toFixed(2));

export function fmtMs(value: number | null | undefined) {
  if (value === null || value === undefined) return '—';
  if (value >= 10000) return `${(value / 1000).toFixed(1)} s`;
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`;
  return `${Math.round(value)} ms`;
}

export function fmtCny(value: number | null | undefined) {
  if (value === null || value === undefined) return '—';
  if (Math.abs(value) >= 10000) return `¥${(value / 10000).toFixed(2)} 万`;
  if (Math.abs(value) >= 100) return `¥${value.toFixed(0)}`;
  if (Math.abs(value) >= 1) return `¥${value.toFixed(2)}`;
  return `¥${value.toFixed(4)}`;
}

export const fmtTokens = (value: number) => fmtCompact(value);

/** 质量分最小样本数：低于该值时标注“样本不足”，不参与健康判定 */
export const MIN_SCORE_SAMPLES = 30;
export const sampleHint = (evaluated: number) => `已评 ${fmtInt(evaluated)} 条${evaluated < MIN_SCORE_SAMPLES ? ' · 样本不足' : ''}`;

export interface MetricInfo {
  /** 指标含义 */
  desc: string;
  /** 计算方式 */
  formula?: string;
  /** 使用说明 / 注意事项 */
  note?: string;
}

/** 指标口径（悬停 i 查看；参考 AgentLoop“指标说明”写法；完整口径见 document/N13智能体运营产品需求文档（PRD）.md 第十章） */
export const METRIC_INFO: Record<string, MetricInfo> = {
  活跃会话数: { desc: '所选时间范围内有交互的会话数。', formula: '入口（主）智能体产生的会话去重计数', note: '同一会话流经主智能体、子智能体和后台智能体只计一次；环比与上一个等长周期比较。' },
  对话数: { desc: '所选时间范围内用户与应用的交互轮次总数，即应用级 Trace 数。', formula: '入口智能体处理的用户请求数', note: '子智能体、后台智能体的调用不计入，避免一轮对话被重复计数。' },
  活跃智能体: { desc: '所选时间范围内有调用记录的智能体实例数。', formula: '有调用的“租户 × 智能体”去重计数', note: '同一智能体在 3 个租户运行计为 3 个实例；下方显示应用实例（租户 × 应用）数。' },
  'Token 消耗': { desc: '所有模型调用消耗的 Token 总量，用于评估资源用量与成本。', formula: '输入 Token + 输出 Token（含缓存命中的输入 Token）', note: '包含对话模型与检索向量模型；按应用、智能体、模型的拆分见“成本与模型”。' },
  'Token 用量': { desc: '所有模型调用消耗的 Token 总量。', formula: '输入 Token + 输出 Token（含缓存命中的输入 Token）' },
  '输入 / 输出 Token': { desc: '模型调用的输入（Prompt）与输出（Completion）Token 数。', note: '输入通常远大于输出：系统提示词、历史对话和检索片段都计入输入。' },
  缓存命中率: { desc: '输入 Token 中命中模型前缀缓存的比例，命中部分按更低的缓存单价计费、首 Token 更快。', formula: '缓存命中输入 Token / 输入 Token', note: '固定系统提示词与工具描述前缀可以提高命中率。' },
  模型成本: { desc: '所选时间范围内模型调用产生的费用。', formula: 'Σ[(输入 − 缓存命中) × 输入单价 + 缓存命中 × 缓存单价 + 输出 × 输出单价]，单价单位：元 / 百万 Token', note: '外部调用费（如 AI 引擎探测）另计；单价、缓存计费与分摊规则在“配置 › 成本规则”维护。仅平台可见。' },
  单会话成本: { desc: '平均每个会话的模型成本。', formula: '模型成本 / 活跃会话数' },
  单次对话成本: { desc: '平均每轮对话的模型成本。', formula: '模型成本 / 对话数' },
  '单会话 Token': { desc: '平均每个会话消耗的 Token。', formula: 'Token 消耗 / 活跃会话数' },
  '单次对话 Token': { desc: '平均每轮对话消耗的 Token。', formula: 'Token 消耗 / 对话数' },
  模型调用次数: { desc: '所有模型（对话与向量）被调用的次数。', note: '一轮对话中主智能体规划、子智能体执行、生成回复会产生多次模型调用。' },
  '平均 TTFT': { desc: 'Time To First Token：从发起模型请求到收到第一个 Token 的平均时间，反映模型响应速度。', formula: 'Σ 首 Token 时间 / 对话模型调用次数', note: '不含向量模型；下方 TPOT 为每个输出 Token 的平均生成时间。' },
  '平均 TPOT': { desc: 'Time Per Output Token：生成每个输出 Token 的平均时间，反映输出速度。', formula: '(生成耗时 − TTFT) / (输出 Token − 1)，取调用平均' },
  '平均 TTFT / TPOT': { desc: 'TTFT 为首 Token 时间，TPOT 为每个输出 Token 的平均生成时间。', note: 'TTFT 高通常是排队或输入过长；TPOT 高通常是模型负载或输出过长。' },
  请求成功率: { desc: '用户请求被成功处理的比例。', formula: '1 − 入口智能体失败请求数 / 入口智能体请求数', note: '子智能体失败若导致本轮失败，会体现在入口请求上；子智能体自身成功率在智能体详情查看。' },
  成功率: { desc: '该智能体调用成功的比例。', formula: '1 − 失败或超时调用 / 调用次数' },
  'P95 响应': { desc: '95% 的用户请求在该时间内完成，反映慢请求的体验。', formula: '入口智能体请求耗时的第 95 百分位', note: '下方“首响”为用户发送到收到第一个字的时间。原型按日 P95 以请求数加权估算，正式版由可合并的时延分布计算。' },
  平均耗时: { desc: '该智能体单次调用从开始到结束的平均时间。', formula: 'Σ 调用耗时 / 调用次数', note: '后台智能体异步执行，不计入用户等待时间。' },
  用户满意率: { desc: '用户明确反馈中正向反馈的占比。', formula: '点赞数 / (点赞数 + 点踩数)', note: '需与反馈覆盖率 =(点赞 + 点踩)/ 会话数 一起看，覆盖率过低时满意率参考价值有限。' },
  质量分: { desc: '在线评测样本的平均综合分（0–1），反映回答是否完成用户任务。', formula: '样本综合分 = Σ(评估器权重 × 分数) / Σ 有分数的权重；质量分 = Σ 样本综合分 / 已评测样本数', note: '应用 / 租户 / 平台层只取主智能体的端到端评分；没有该应用或智能体的租户不贡献样本（不按 0 计）；样本 < 30 标注“样本不足”。人工质检分会覆盖自动评分。' },
  'Tool 成功率': { desc: '工具调用成功的比例。', formula: '(工具调用数 − 失败或超时数) / 工具调用数', note: '下方为工具调用总次数；按工具拆分见智能体详情“工具与 Skill”。' },
  'RAG 命中率': { desc: '知识库检索返回有效片段的比例。', formula: '至少命中 1 条片段的检索次数 / 检索次数', note: '命中不代表答案正确，需结合质量分中的“有据可依”判断。' },
  委派成功率: { desc: '主智能体调用子智能体的成功比例。', formula: '(委派次数 − 失败次数) / 委派次数' },
  '风险 Trace': { desc: '命中任一风险信号的 Trace 数。', formula: '点踩、低分、工具失败、检索未命中、超时、告警命中任一成立即计入', note: '判定为误报的样本会被剔除；待处理的进入“问题样本”。' },
  评测覆盖率: { desc: '被在线评测抽检的调用比例。', formula: '已评测调用数 / 调用数', note: '抽样比例在“配置 › 评分卡与门禁”按评估器设置。' },
  调用次数: { desc: '该智能体被调用的次数；子智能体由主智能体委派，后台智能体每轮异步触发。' },
  'LLM 调用 / 次': { desc: '该智能体每次调用平均发起的模型请求数，反映推理循环次数。', formula: '模型调用次数 / 智能体调用次数' },
  'Token / 次': { desc: '该智能体每次调用平均消耗的 Token。', formula: 'Token 消耗 / 智能体调用次数' },
  '成本 / 次': { desc: '该智能体每次调用的平均模型成本。', formula: '模型成本 / 智能体调用次数' },
  委派次数: { desc: '主智能体调用子智能体的次数。' },
  'Bad case': { desc: '从问题样本沉淀、带归因标签与期望输出的坏例数量。', note: '修复版本必须在包含这些样本的数据集上回归通过才能发布。' },
};

// ── 环比 ───────────────────────────────────────────────────────
export function DeltaTag({ current, previous, direction = 'neutral', mode = 'relative' }: {
  current: number | null;
  previous: number | null;
  direction?: 'higher_better' | 'lower_better' | 'neutral';
  /** relative=相对变化百分比；points=百分点差 */
  mode?: 'relative' | 'points';
}) {
  if (current === null || previous === null || (mode === 'relative' && previous === 0)) return <span className="text-[11px] text-slate-400">环比 —</span>;
  const diff = mode === 'relative' ? ((current - previous) / Math.abs(previous)) * 100 : current - previous;
  const flat = Math.abs(diff) < (mode === 'relative' ? 0.5 : 0.05);
  const good = direction === 'neutral' || flat ? null : (diff > 0) === (direction === 'higher_better');
  const tone = good === null ? 'text-slate-500' : good ? 'text-emerald-700' : 'text-rose-700';
  const arrow = flat ? '→' : diff > 0 ? '↑' : '↓';
  const text = mode === 'relative' ? `${Math.abs(diff).toFixed(1)}%` : `${Math.abs(diff).toFixed(diff >= 1 || diff <= -1 ? 1 : 2)} pt`;
  return <span className={`text-[11px] font-medium ${tone}`}>{arrow} {flat ? '持平' : text}<span className="ml-1 font-normal text-slate-400">较上期</span></span>;
}

/** 指标说明浮层：悬停或聚焦 i 显示含义、计算方式与说明（fixed 定位，避免被卡片裁切） */
export function MetricHint({ label }: { label: string }) {
  const info = METRIC_INFO[label];
  const ref = useRef<HTMLButtonElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number } | null>(null);

  useEffect(() => {
    if (!position) return;
    const hide = () => setPosition(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); };
  }, [position]);

  if (!info) return null;
  const width = 300;
  function show() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.min(Math.max(8, rect.left - 16), window.innerWidth - width - 8);
    setPosition(window.innerHeight - rect.bottom < 240 ? { left, bottom: window.innerHeight - rect.top + 6 } : { left, top: rect.bottom + 6 });
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`${label}说明`}
        onMouseEnter={show}
        onMouseLeave={() => setPosition(null)}
        onFocus={show}
        onBlur={() => setPosition(null)}
        className={`inline-flex h-3.5 w-3.5 shrink-0 cursor-help items-center justify-center rounded-full border text-[9px] font-semibold leading-none ${position ? 'border-blue-400 text-blue-600' : 'border-slate-300 text-slate-400 hover:border-blue-400 hover:text-blue-600'}`}
      >i</button>
      {position && createPortal(
        <div role="tooltip" className="pointer-events-none fixed z-[100] rounded-lg border border-slate-200 bg-white p-3 text-left shadow-xl" style={{ width, left: position.left, top: position.top, bottom: position.bottom }}>
          <div className="text-xs font-semibold text-slate-900">{label}</div>
          <div className="mt-1 text-xs leading-5 text-slate-600">{info.desc}</div>
          {info.formula && <div className="mt-2"><div className="text-[10px] font-medium text-slate-400">计算方式</div><div className="mt-0.5 rounded bg-slate-50 px-2 py-1.5 font-mono text-[11px] leading-4 text-slate-700">{info.formula}</div></div>}
          {info.note && <div className="mt-2 text-[11px] leading-4 text-slate-500">{info.note}</div>}
        </div>,
        document.body,
      )}
    </>
  );
}

export function KpiTile({ label, value, delta, hint, spark, sparkColor, tone }: {
  label: string;
  value: string;
  delta?: ReactNode;
  hint?: string;
  spark?: number[];
  sparkColor?: string;
  tone?: string;
}) {
  return (
    <div className="min-w-0 border-b border-r border-slate-100 px-4 py-3">
      <div className="flex items-start justify-between gap-2"><div className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-slate-500"><span className="truncate">{label}</span><MetricHint label={label} /></div>{spark && <Sparkline values={spark} color={sparkColor} width={64} height={20} />}</div>
      <div className={`mt-1 text-xl font-semibold tracking-tight ${tone ?? 'text-slate-950'}`}>{value}</div>
      <div className="mt-1 flex min-h-4 flex-wrap items-center gap-x-2">{delta}{hint && <span className="truncate text-[11px] text-slate-400">{hint}</span>}</div>
    </div>
  );
}

export function KpiGrid({ children, columns = 'xl:grid-cols-6' }: { children: ReactNode; columns?: string }) {
  return <Card className="overflow-hidden"><CardContent className={`grid grid-cols-2 p-0 md:grid-cols-3 ${columns}`}>{children}</CardContent></Card>;
}

// ── 状态徽标 ───────────────────────────────────────────────────
export const HEALTH_CONFIG: Record<HealthStatus, { label: string; cls: string; dot: string }> = {
  healthy: { label: '健康', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  warning: { label: '关注', cls: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  risk: { label: '风险', cls: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
  no_data: { label: '无数据', cls: 'border-slate-200 bg-slate-50 text-slate-500', dot: 'bg-slate-300' },
};

export function HealthBadge({ status, reasons, skipped }: { status: HealthStatus; reasons?: string[]; skipped?: string[] }) {
  const config = HEALTH_CONFIG[status];
  const title = [reasons?.length ? reasons.join('；') : '各项指标在阈值内', skipped?.length ? `样本不足未判定：${skipped.join('、')}` : ''].filter(Boolean).join('\n');
  return <Badge className={`${config.cls} shrink-0 whitespace-nowrap`} title={title}><span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${config.dot}`} />{config.label}</Badge>;
}

export function RoleBadge({ role }: { role: AgentRole }) {
  const config = AGENT_ROLE_CONFIG[role];
  return <Badge className={`${config.cls} shrink-0 whitespace-nowrap`} title={config.hint}>{config.label}</Badge>;
}

export function VersionLabelBadge({ label }: { label: VersionLabel }) {
  const config = VERSION_LABEL_CONFIG[label];
  return <Badge className={`${config.cls} shrink-0 whitespace-nowrap`}>{config.label}</Badge>;
}

export function PlatformOnlyTag() {
  return <Badge className="border-slate-300 bg-slate-100 text-[10px] text-slate-600" title="租户视角不显示">仅平台</Badge>;
}

export function SpanStatusBadge({ status }: { status: 'ok' | 'error' | 'timeout' }) {
  if (status === 'error') return <Badge className="shrink-0 whitespace-nowrap border-rose-200 bg-rose-50 text-rose-700">异常</Badge>;
  if (status === 'timeout') return <Badge className="shrink-0 whitespace-nowrap border-amber-200 bg-amber-50 text-amber-700">超时</Badge>;
  return <Badge className="shrink-0 whitespace-nowrap border-emerald-200 bg-emerald-50 text-emerald-700">成功</Badge>;
}

export function FeedbackTag({ value }: { value: 'up' | 'down' | 'none' }) {
  if (value === 'up') return <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">点赞</Badge>;
  if (value === 'down') return <Badge className="border-rose-200 bg-rose-50 text-rose-700">点踩</Badge>;
  return <span className="text-xs text-slate-400">未反馈</span>;
}

// ── 页面骨架 ───────────────────────────────────────────────────
export function PageHeader({ title, description, crumbs, actions, badges }: {
  title: ReactNode;
  description?: ReactNode;
  crumbs?: Array<{ label: string; to?: string }>;
  actions?: ReactNode;
  badges?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {crumbs && crumbs.length > 0 && <div className="mb-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-400">{crumbs.map((crumb, index) => <span key={`${crumb.label}-${index}`} className="inline-flex items-center gap-1">{index > 0 && <span>/</span>}{crumb.to ? <Link className="hover:text-blue-600" to={crumb.to}>{crumb.label}</Link> : <span className="text-slate-500">{crumb.label}</span>}</span>)}</div>}
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold tracking-tight text-slate-950">{title}</h2>{badges}</div>
        {description && <p className="mt-1 max-w-4xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionCard({ title, description, actions, children, bodyClassName }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-sm">{title}</CardTitle>{description && <p className="mt-1 text-xs text-slate-500">{description}</p>}</div>{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}</div></CardHeader>
      <CardContent className={bodyClassName}>{children}</CardContent>
    </Card>
  );
}

/** 页签状态保存在 URL ?tab=，便于从其他页面深链 */
export function useTabParam(defaultTab: string) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? defaultTab;
  const setTab = (next: string) => {
    const copy = new URLSearchParams(params);
    copy.set('tab', next);
    setParams(copy, { replace: true });
  };
  return [tab, setTab] as const;
}

export const appPath = (appId: string, tab?: string) => `${OPS_BASE}/apps/${appId}${tab ? `?tab=${tab}` : ''}`;
export const agentPath = (appId: string, agentId: string, tab?: string) => `${OPS_BASE}/apps/${appId}/agents/${agentId}${tab ? `?tab=${tab}` : ''}`;
export const tenantPath = (tenantId: string) => `${OPS_BASE}/tenants/${tenantId}`;
export const tracePathV2 = (traceId: string) => `${OPS_BASE}/traces/${traceId}`;
export const sessionPath = (sessionId: string) => `${OPS_BASE}/sessions/${sessionId}`;
