// N13 智能体运营 v3：聚合口径（比率一律由分子 / 分母重新计算，不平均百分比）
import { DATA_END_DATE, findAgent, findApp, mockModelCatalogData } from './opsCatalog';
import { mockAgentDailyStatsData, mockModelDailyStatsData, shiftDate } from './opsFacts';
import { mockSessionRecordsData, mockTraceRecordsData } from './opsTraces';
import type { AgentDailyStat, HealthStatus, ModelDailyStat, RangeKey, SessionRecord, TraceRecord } from './opsTypes';

export interface StatScope {
  tenantIds?: string[] | null;
  appId?: string;
  agentId?: string;
  modelId?: string;
  range: RangeKey;
  previous?: boolean;
}

export const RANGE_DAYS: Record<RangeKey, number> = { '7d': 7, '30d': 30 };
export const RANGE_LABEL: Record<RangeKey, string> = { '7d': '近 7 天', '30d': '近 30 天' };

export function rangeDates(range: RangeKey, previous = false) {
  const days = RANGE_DAYS[range];
  const end = previous ? shiftDate(DATA_END_DATE, -days) : DATA_END_DATE;
  return Array.from({ length: days }, (_, index) => shiftDate(end, index - days + 1));
}

function inScope<T extends { date: string; tenantId: string; appId: string; agentId: string }>(row: T, scope: StatScope, dates: Set<string>) {
  return dates.has(row.date)
    && (!scope.tenantIds || scope.tenantIds.includes(row.tenantId))
    && (!scope.appId || row.appId === scope.appId)
    && (!scope.agentId || row.agentId === scope.agentId);
}

export function scopedAgentRows(scope: StatScope) {
  const dates = new Set(rangeDates(scope.range, scope.previous));
  return mockAgentDailyStatsData.filter((row) => inScope(row, scope, dates));
}

export function scopedModelRows(scope: StatScope) {
  const dates = new Set(rangeDates(scope.range, scope.previous));
  return mockModelDailyStatsData.filter((row) => inScope(row, scope, dates) && (!scope.modelId || row.modelId === scope.modelId));
}

const isEntryRow = (row: AgentDailyStat) => findAgent(row.agentId)?.role === 'main';
const sumOf = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);
const ratio = (numerator: number, denominator: number) => (denominator > 0 ? numerator / denominator : null);

export interface AggregateStats {
  invocations: number;
  requests: number;
  sessions: number;
  users: number;
  errors: number;
  timeouts: number;
  errorRate: number | null;
  successRate: number | null;
  avgLatencyMs: number | null;
  p95Ms: number | null;
  firstResponseMs: number | null;
  llmCalls: number;
  toolCalls: number;
  toolErrors: number;
  toolSuccessRate: number | null;
  ragCalls: number;
  ragHitRate: number | null;
  skillLoads: number;
  delegations: number;
  delegationSuccessRate: number | null;
  upvotes: number;
  downvotes: number;
  satisfactionRate: number | null;
  feedbackCoverage: number | null;
  evaluated: number;
  avgScore: number | null;
  riskTraces: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  cacheHitRate: number | null;
  cost: number;
  costPerRequest: number | null;
  costPerSession: number | null;
  ttftMs: number | null;
  tpotMs: number | null;
  modelCalls: number;
  modelErrors: number;
  activeAgents: number;
  activeApps: number;
  activeTenants: number;
  outcomes: Record<string, number>;
}

export function aggregateRows(agentRows: AgentDailyStat[], modelRows: ModelDailyStat[], agentScoped: boolean): AggregateStats {
  // 请求类指标：未限定智能体时只看入口（主）智能体，代表用户实际感知
  const requestRows = agentScoped ? agentRows : agentRows.filter(isEntryRow);
  const invocations = sumOf(agentRows, (row) => row.invocations);
  const requests = sumOf(requestRows, (row) => row.invocations);
  const requestErrors = sumOf(requestRows, (row) => row.errors);
  const sessions = sumOf(agentRows, (row) => row.sessions);
  const upvotes = sumOf(agentRows, (row) => row.upvotes);
  const downvotes = sumOf(agentRows, (row) => row.downvotes);
  const toolCalls = sumOf(agentRows, (row) => row.toolCalls);
  const toolErrors = sumOf(agentRows, (row) => row.toolErrors);
  const ragCalls = sumOf(agentRows, (row) => row.ragCalls);
  const delegations = sumOf(agentRows, (row) => row.delegations);
  // 质量分：限定智能体时取该智能体自身评分卡；否则只取入口智能体的端到端 Trace 评分（每条样本等权），
  // 未开通某应用 / 没有某智能体的租户不贡献样本（不按 0 计）
  const scoreRows = agentScoped ? agentRows : requestRows;
  const evaluated = sumOf(scoreRows, (row) => row.evaluated);
  const firstRows = requestRows.filter((row) => row.firstResponseMsSum > 0);
  const chatRows = modelRows.filter((row) => row.modelId !== 'text-embedding-v4');
  const chatCalls = sumOf(chatRows, (row) => row.calls);
  const inputTokens = sumOf(modelRows, (row) => row.inputTokens);
  const outputTokens = sumOf(modelRows, (row) => row.outputTokens);
  const cachedTokens = sumOf(modelRows, (row) => row.cachedTokens);
  const cost = sumOf(modelRows, (row) => row.cost);
  const outcomes: Record<string, number> = {};
  agentRows.forEach((row) => Object.entries(row.outcomes).forEach(([key, value]) => { outcomes[key] = (outcomes[key] ?? 0) + value; }));
  const errorRate = ratio(requestErrors * 100, requests);
  return {
    invocations,
    requests,
    sessions,
    users: sumOf(agentRows, (row) => row.users),
    errors: sumOf(agentRows, (row) => row.errors),
    timeouts: sumOf(agentRows, (row) => row.timeouts),
    errorRate,
    successRate: errorRate === null ? null : 100 - errorRate,
    avgLatencyMs: ratio(sumOf(requestRows, (row) => row.latencyMsSum), requests),
    p95Ms: ratio(sumOf(requestRows, (row) => row.p95Ms * row.invocations), requests),
    firstResponseMs: ratio(sumOf(firstRows, (row) => row.firstResponseMsSum), sumOf(firstRows, (row) => row.invocations)),
    llmCalls: sumOf(agentRows, (row) => row.llmCalls),
    toolCalls,
    toolErrors,
    toolSuccessRate: ratio((toolCalls - toolErrors) * 100, toolCalls),
    ragCalls,
    ragHitRate: ratio(sumOf(agentRows, (row) => row.ragHits) * 100, ragCalls),
    skillLoads: sumOf(agentRows, (row) => row.skillLoads),
    delegations,
    delegationSuccessRate: ratio((delegations - sumOf(agentRows, (row) => row.delegationErrors)) * 100, delegations),
    upvotes,
    downvotes,
    satisfactionRate: ratio(upvotes * 100, upvotes + downvotes),
    feedbackCoverage: ratio((upvotes + downvotes) * 100, sessions),
    evaluated,
    avgScore: ratio(sumOf(scoreRows, (row) => row.scoreSum), evaluated),
    riskTraces: sumOf(agentRows, (row) => row.riskTraces),
    inputTokens,
    outputTokens,
    cachedTokens,
    totalTokens: inputTokens + outputTokens,
    cacheHitRate: ratio(cachedTokens * 100, inputTokens),
    cost,
    costPerRequest: ratio(cost, requests),
    costPerSession: ratio(cost, sessions),
    ttftMs: ratio(sumOf(chatRows, (row) => row.ttftMsSum), chatCalls),
    tpotMs: ratio(sumOf(chatRows, (row) => row.tpotMsSum), chatCalls),
    modelCalls: sumOf(modelRows, (row) => row.calls),
    modelErrors: sumOf(modelRows, (row) => row.errors),
    activeAgents: new Set(agentRows.filter((row) => row.invocations > 0).map((row) => `${row.tenantId}:${row.agentId}`)).size,
    activeApps: new Set(agentRows.map((row) => `${row.tenantId}:${row.appId}`)).size,
    activeTenants: new Set(agentRows.map((row) => row.tenantId)).size,
    outcomes,
  };
}

export function aggregate(scope: StatScope) {
  return aggregateRows(scopedAgentRows(scope), scopedModelRows(scope), Boolean(scope.agentId));
}

/** 当前周期与上一周期 */
export function aggregatePair(scope: StatScope) {
  return { current: aggregate(scope), previous: aggregate({ ...scope, previous: true }) };
}

export function groupBy<K extends 'tenantId' | 'appId' | 'agentId'>(scope: StatScope, key: K) {
  const agentRows = scopedAgentRows(scope);
  const modelRows = scopedModelRows(scope);
  const keys = Array.from(new Set(agentRows.map((row) => row[key])));
  return keys.map((value) => ({
    key: value,
    stats: aggregateRows(agentRows.filter((row) => row[key] === value), modelRows.filter((row) => row[key] === value), key === 'agentId'),
  }));
}

export function groupByVersion(scope: StatScope & { agentId: string }) {
  const agentRows = scopedAgentRows(scope);
  const modelRows = scopedModelRows(scope);
  const versions = Array.from(new Set(agentRows.map((row) => row.version)));
  return versions.map((version) => {
    const rows = agentRows.filter((row) => row.version === version);
    const dates = new Set(rows.map((row) => `${row.tenantId}:${row.date}`));
    return {
      version,
      days: new Set(rows.map((row) => row.date)).size,
      stats: aggregateRows(rows, modelRows.filter((row) => dates.has(`${row.tenantId}:${row.date}`)), true),
    };
  });
}

export interface DailyPoint { date: string; stats: AggregateStats }

export function dailySeries(scope: StatScope): DailyPoint[] {
  const agentRows = scopedAgentRows(scope);
  const modelRows = scopedModelRows(scope);
  return rangeDates(scope.range, scope.previous).map((date) => ({
    date,
    stats: aggregateRows(agentRows.filter((row) => row.date === date), modelRows.filter((row) => row.date === date), Boolean(scope.agentId)),
  }));
}

export interface ModelUsageRow {
  modelId: string;
  calls: number;
  errors: number;
  errorRate: number | null;
  avgLatencyMs: number | null;
  ttftMs: number | null;
  tpotMs: number | null;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  cacheHitRate: number | null;
  cost: number;
  costShare: number;
  tokenShare: number;
  agentIds: string[];
}

export function modelUsage(scope: StatScope): ModelUsageRow[] {
  const rows = scopedModelRows(scope);
  const totalCost = sumOf(rows, (row) => row.cost);
  const totalTokens = sumOf(rows, (row) => row.inputTokens + row.outputTokens);
  return mockModelCatalogData.map((model) => {
    const items = rows.filter((row) => row.modelId === model.modelId);
    const calls = sumOf(items, (row) => row.calls);
    const errors = sumOf(items, (row) => row.errors);
    const inputTokens = sumOf(items, (row) => row.inputTokens);
    const outputTokens = sumOf(items, (row) => row.outputTokens);
    const cachedTokens = sumOf(items, (row) => row.cachedTokens);
    const cost = sumOf(items, (row) => row.cost);
    const timed = model.modelType !== 'embedding';
    return {
      modelId: model.modelId,
      calls,
      errors,
      errorRate: ratio(errors * 100, calls),
      avgLatencyMs: ratio(sumOf(items, (row) => row.latencyMsSum), calls),
      ttftMs: timed ? ratio(sumOf(items, (row) => row.ttftMsSum), calls) : null,
      tpotMs: timed ? ratio(sumOf(items, (row) => row.tpotMsSum), calls) : null,
      inputTokens,
      outputTokens,
      cachedTokens,
      cacheHitRate: timed ? ratio(cachedTokens * 100, inputTokens) : null,
      cost,
      costShare: totalCost > 0 ? (cost / totalCost) * 100 : 0,
      tokenShare: totalTokens > 0 ? ((inputTokens + outputTokens) / totalTokens) * 100 : 0,
      agentIds: Array.from(new Set(items.map((row) => row.agentId))),
    };
  }).filter((row) => row.calls > 0).sort((a, b) => b.cost - a.cost);
}

export function modelDailyCost(scope: StatScope) {
  const rows = scopedModelRows(scope);
  const models = Array.from(new Set(rows.map((row) => row.modelId)));
  return {
    models,
    points: rangeDates(scope.range, scope.previous).map((date) => {
      const dayRows = rows.filter((row) => row.date === date);
      const values: Record<string, { cost: number; tokens: number }> = {};
      models.forEach((modelId) => {
        const items = dayRows.filter((row) => row.modelId === modelId);
        values[modelId] = { cost: sumOf(items, (row) => row.cost), tokens: sumOf(items, (row) => row.inputTokens + row.outputTokens) };
      });
      return { date, values };
    }),
  };
}

// ── 健康判定（与告警规则阈值保持一致）──────────────────────────────
/** 健康判定的最小样本：低于门槛的指标不参与判定（PRD 10.2） */
export const HEALTH_MIN_SAMPLES = { requests: 100, feedback: 20, evaluated: 30, ragCalls: 50, toolCalls: 50 };

export function healthOf(stats: AggregateStats): { status: HealthStatus; reasons: string[]; skipped: string[] } {
  if (stats.requests === 0) return { status: 'no_data', reasons: ['所选时间范围内没有调用'], skipped: [] };
  const risk: string[] = [];
  const warning: string[] = [];
  const skipped: string[] = [];
  const feedback = stats.upvotes + stats.downvotes;
  if (stats.requests < HEALTH_MIN_SAMPLES.requests) skipped.push('错误率');
  else if (stats.errorRate !== null && stats.errorRate > 3) risk.push(`错误率 ${stats.errorRate.toFixed(1)}%`);
  else if (stats.errorRate !== null && stats.errorRate > 1.5) warning.push(`错误率 ${stats.errorRate.toFixed(1)}%`);
  if (feedback > 0 && feedback < HEALTH_MIN_SAMPLES.feedback) skipped.push('满意率');
  else if (stats.satisfactionRate !== null && stats.satisfactionRate < 78) risk.push(`满意率 ${stats.satisfactionRate.toFixed(1)}%`);
  else if (stats.satisfactionRate !== null && stats.satisfactionRate < 86) warning.push(`满意率 ${stats.satisfactionRate.toFixed(1)}%`);
  if (stats.evaluated > 0 && stats.evaluated < HEALTH_MIN_SAMPLES.evaluated) skipped.push('质量分');
  else if (stats.avgScore !== null && stats.avgScore < 0.75) risk.push(`质量分 ${stats.avgScore.toFixed(2)}`);
  else if (stats.avgScore !== null && stats.avgScore < 0.82) warning.push(`质量分 ${stats.avgScore.toFixed(2)}`);
  if (stats.ragCalls > 0 && stats.ragCalls < HEALTH_MIN_SAMPLES.ragCalls) skipped.push('RAG 命中率');
  else if (stats.ragHitRate !== null && stats.ragHitRate < 75) risk.push(`RAG 命中 ${stats.ragHitRate.toFixed(1)}%`);
  else if (stats.ragHitRate !== null && stats.ragHitRate < 82) warning.push(`RAG 命中 ${stats.ragHitRate.toFixed(1)}%`);
  if (stats.toolCalls > 0 && stats.toolCalls < HEALTH_MIN_SAMPLES.toolCalls) skipped.push('Tool 成功率');
  else if (stats.toolSuccessRate !== null && stats.toolSuccessRate < 95) warning.push(`Tool 成功 ${stats.toolSuccessRate.toFixed(1)}%`);
  if (risk.length) return { status: 'risk', reasons: [...risk, ...warning], skipped };
  if (warning.length) return { status: 'warning', reasons: warning, skipped };
  return { status: 'healthy', reasons: [], skipped };
}

/** “需要关注” = 风险 + 关注；无数据不计入 */
export const needsAttention = (status: HealthStatus) => status === 'risk' || status === 'warning';

// ── 会话 / Trace ──────────────────────────────────────────────
export interface TraceFilter {
  tenantIds?: string[] | null;
  appId?: string;
  agentId?: string;
  status?: 'all' | 'ok' | 'error' | 'timeout' | 'risk';
  feedback?: 'all' | 'up' | 'down' | 'none';
  quality?: 'all' | 'high' | 'medium' | 'low';
  keyword?: string;
}

export function traceScore(trace: TraceRecord) {
  return trace.scores.find((item) => item.code === 'task_success')?.value ?? null;
}

export function filterTraces(filter: TraceFilter) {
  const keyword = filter.keyword?.trim().toLowerCase();
  return mockTraceRecordsData.filter((trace) => {
    const score = traceScore(trace);
    return (!filter.tenantIds || filter.tenantIds.includes(trace.tenantId))
      && (!filter.appId || trace.appId === filter.appId)
      && (!filter.agentId || trace.agentIds.includes(filter.agentId))
      && (!filter.status || filter.status === 'all' || (filter.status === 'risk' ? Boolean(trace.risk) : trace.status === filter.status))
      && (!filter.feedback || filter.feedback === 'all' || trace.feedback === filter.feedback)
      && (!filter.quality || filter.quality === 'all'
        || (filter.quality === 'high' && score !== null && score >= 0.85)
        || (filter.quality === 'medium' && score !== null && score >= 0.7 && score < 0.85)
        || (filter.quality === 'low' && score !== null && score < 0.7))
      && (!keyword || [trace.traceId, trace.sessionId, trace.userId, trace.input, trace.output].some((value) => value.toLowerCase().includes(keyword)));
  });
}

export interface SessionSummary {
  session: SessionRecord;
  traces: TraceRecord[];
  turns: number;
  durationMs: number;
  totalTokens: number;
  cost: number;
  avgScore: number | null;
  feedback: 'up' | 'down' | 'none';
  status: 'ok' | 'error' | 'timeout';
  riskCount: number;
  agentIds: string[];
  toolCalls: number;
  toolErrors: number;
}

export function summarizeSession(session: SessionRecord): SessionSummary {
  const traces = session.traceIds.map((id) => mockTraceRecordsData.find((item) => item.traceId === id)).filter((item): item is TraceRecord => Boolean(item)).sort((a, b) => a.turnSeq - b.turnSeq);
  const scores = traces.map(traceScore).filter((value): value is number => value !== null);
  return {
    session,
    traces,
    turns: traces.length,
    durationMs: sumOf(traces, (trace) => trace.durationMs),
    totalTokens: sumOf(traces, (trace) => trace.inputTokens + trace.outputTokens),
    cost: sumOf(traces, (trace) => trace.cost),
    avgScore: scores.length ? scores.reduce((total, value) => total + value, 0) / scores.length : null,
    feedback: traces.some((trace) => trace.feedback === 'down') ? 'down' : traces.some((trace) => trace.feedback === 'up') ? 'up' : 'none',
    status: traces.some((trace) => trace.status === 'error') ? 'error' : traces.some((trace) => trace.status === 'timeout') ? 'timeout' : 'ok',
    riskCount: traces.filter((trace) => trace.risk).length,
    agentIds: Array.from(new Set(traces.flatMap((trace) => trace.agentIds))),
    toolCalls: sumOf(traces, (trace) => trace.toolCalls),
    toolErrors: sumOf(traces, (trace) => trace.toolErrors),
  };
}

export function filterSessions(filter: TraceFilter) {
  const traceIds = new Set(filterTraces(filter).map((trace) => trace.traceId));
  return mockSessionRecordsData
    .filter((session) => session.traceIds.some((id) => traceIds.has(id)))
    .map(summarizeSession);
}

/** 应用的入口智能体名 */
export function entryAgentOf(appId: string) {
  return findAgent(findApp(appId)?.entryAgentId ?? '');
}
