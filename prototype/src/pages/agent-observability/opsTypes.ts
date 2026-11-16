// N13 智能体运营 v3 数据模型：平台 → 租户 → 应用 → 智能体（主 / 子 / 后台）→ 会话 → Trace → Span
import type { ObservationScore, RetrieverHit, RiskLevel, TraceRiskAnalysis } from './types';

export type RangeKey = '7d' | '30d';
export type ViewerRole = 'platform' | 'tenant';
export type AgentRole = 'main' | 'sub' | 'background';
export type HealthStatus = 'healthy' | 'warning' | 'risk' | 'no_data';
export type FeedbackValue = 'up' | 'down' | 'none';

// ── 目录：租户 / 应用 / 智能体 / 模型 ───────────────────────────
export interface TenantInfo {
  tenantId: string;
  tenantName: string;
  industry: string;
  plan: 'Enterprise' | 'Pro' | 'Standard';
  customerOwner: string;
  onboardedAt: string;
  appIds: string[];
}

export interface OutcomeMetricDef {
  key: string;
  label: string;
  /** 分母：按会话或按智能体调用计算比率 */
  denominator: 'sessions' | 'invocations';
}

export interface AppInfo {
  appId: string;
  appName: string;
  category: string;
  description: string;
  entryAgentId: string;
  agentIds: string[];
  currentVersion: string;
  outcomeMetrics: OutcomeMetricDef[];
}

export interface AgentInfo {
  agentId: string;
  appId: string;
  agentName: string;
  role: AgentRole;
  parentAgentId: string | null;
  description: string;
  trigger: string;
  tools: string[];
  skills: string[];
  primaryModelId: string;
}

export interface ModelInfo {
  modelId: string;
  modelName: string;
  provider: string;
  modelType: 'chat' | 'reasoning' | 'embedding';
  contextWindow: string;
  /** 以下为平台采购单价（元 / 百万 Token），仅平台可见 */
  inputPricePerM: number;
  outputPricePerM: number;
  cachedPricePerM: number;
}

export type VersionLabel = 'production' | 'staging' | 'archived';
export type GateStatus = 'passed' | 'blocked' | 'running' | 'not_run';

export interface AgentVersionInfo {
  agentId: string;
  version: string;
  label: VersionLabel;
  publishedAt: string;
  modelId: string;
  promptVersion: string;
  skillVersions: string[];
  toolsetVersion: string;
  changeSummary: string;
  gate: GateStatus;
  evalRunId: string | null;
}

// ── 按天聚合的事实表（正式版由聚合服务按天写入，原始明细 30 天后删除）──────
export interface AgentDailyStat {
  date: string;
  tenantId: string;
  appId: string;
  agentId: string;
  version: string;
  invocations: number;
  /** 仅入口智能体记录会话数，避免同一会话在多个智能体上重复计数 */
  sessions: number;
  users: number;
  errors: number;
  timeouts: number;
  latencyMsSum: number;
  p95Ms: number;
  firstResponseMsSum: number;
  llmCalls: number;
  toolCalls: number;
  toolErrors: number;
  ragCalls: number;
  ragHits: number;
  skillLoads: number;
  delegations: number;
  delegationErrors: number;
  upvotes: number;
  downvotes: number;
  evaluated: number;
  scoreSum: number;
  riskTraces: number;
  outcomes: Record<string, number>;
}

export interface ModelDailyStat {
  date: string;
  tenantId: string;
  appId: string;
  agentId: string;
  modelId: string;
  calls: number;
  errors: number;
  latencyMsSum: number;
  ttftMsSum: number;
  tpotMsSum: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  cost: number;
}

// ── 会话 / Trace / Span ───────────────────────────────────────
export type SpanType = 'ENTRY' | 'AGENT' | 'LLM' | 'TOOL' | 'RETRIEVER' | 'EMBEDDING' | 'SKILL';
export type SpanStatus = 'ok' | 'error' | 'timeout';

export interface TraceSpan {
  spanId: string;
  parentSpanId: string | null;
  spanType: SpanType;
  name: string;
  agentId?: string;
  startMs: number;
  durationMs: number;
  status: SpanStatus;
  /** 后台智能体在主回复之后异步执行，不计入用户等待时间 */
  isAsync?: boolean;
  modelId?: string;
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
  ttftMs?: number;
  cost?: number;
  input?: string;
  output?: string;
  /** 系统提示词等平台资产，租户视角隐藏正文 */
  systemPrompt?: string;
  error?: string;
  attributes?: Record<string, string | number>;
  hits?: RetrieverHit[];
  /** 仅平台可见（如行业知识整篇加载） */
  platformOnly?: boolean;
}

export interface TraceRecord {
  traceId: string;
  sessionId: string;
  tenantId: string;
  appId: string;
  entryAgentId: string;
  userId: string;
  turnSeq: number;
  startedAt: string;
  input: string;
  output: string;
  status: SpanStatus;
  durationMs: number;
  firstResponseMs: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  cost: number;
  llmCalls: number;
  toolCalls: number;
  toolErrors: number;
  skillLoads: number;
  agentIds: string[];
  appVersion: string;
  agentVersions: Record<string, string>;
  feedback: FeedbackValue;
  scores: ObservationScore[];
  risk?: TraceRiskAnalysis;
  spans: TraceSpan[];
}

export interface SessionRecord {
  sessionId: string;
  tenantId: string;
  appId: string;
  userId: string;
  channel: string;
  startedAt: string;
  summary: string;
  traceIds: string[];
}

// ── 质量闭环：归因标签 / Bad case / 数据集 / 评测 ─────────────────
export type AttributionL1 = '知识库' | 'Prompt' | '工具' | '模型' | '编排' | '业务配置';

export interface AttributionTag {
  level1: AttributionL1;
  level2: string;
}

export type AutoAttributionStatus = 'auto' | 'needs_confirm' | 'insufficient' | 'confirmed' | 'modified';

/** 自动诊断与归因结果（异步生成，人工确认或修改后回写） */
export interface AutoAttribution {
  traceId: string;
  status: AutoAttributionStatus;
  level1: AttributionL1 | null;
  level2: string | null;
  confidence: number;
  candidates: Array<{ level1: AttributionL1; level2: string; confidence: number }>;
  evidence: Array<{ spanName: string; finding: string }>;
  suggestion: string;
  judgeModel: string;
  attributedAt: string;
}

export type BadCaseStatus = 'open' | 'fixing' | 'regression_passed' | 'regression_failed' | 'closed';
export type BadCaseSource = 'risk_review' | 'downvote' | 'eval_failure' | 'tenant_feedback';

export interface BadCaseItem {
  caseId: string;
  traceId: string;
  tenantId: string;
  appId: string;
  agentId: string;
  input: string;
  actualOutput: string;
  expectedOutput: string;
  tag: AttributionTag;
  severity: RiskLevel;
  source: BadCaseSource;
  createdAt: string;
  status: BadCaseStatus;
  fixVersion: string | null;
  datasetIds: string[];
  lastRegression: { runId: string; passed: boolean; score: number } | null;
}

export interface DatasetInfo {
  datasetId: string;
  datasetName: string;
  appId: string;
  agentId: string;
  itemCount: number;
  sourceLabel: string;
  updatedAt: string;
}

export type EvalRunStatus = 'passed' | 'blocked' | 'running';

export interface EvalMetricResult {
  key: string;
  label: string;
  baseline: number;
  target: number;
  threshold: string;
  direction: 'higher' | 'lower';
  unit: 'score' | 'ms' | 'cny' | 'percent' | 'count';
  pass: boolean;
}

export interface EvalSampleResult {
  caseId: string | null;
  input: string;
  expected: string;
  baselineOutput: string;
  targetOutput: string;
  baselineScore: number;
  targetScore: number;
  verdict: 'improved' | 'regressed' | 'same';
}

export interface EvalRunItem {
  runId: string;
  runName: string;
  appId: string;
  agentId: string;
  datasetId: string;
  baselineVersion: string;
  targetVersion: string;
  status: EvalRunStatus;
  startedAt: string;
  sampleCount: number;
  evaluators: string[];
  conclusion: string;
  metrics: EvalMetricResult[];
  samples: EvalSampleResult[];
}

// ── Agent 资产：Prompt / Skill / 模型配置 / 工具集 ─────────────────
export type AssetType = 'prompt' | 'skill' | 'model_config' | 'toolset';

export interface AssetVersionMetrics {
  calls: number;
  avgScore: number;
  avgLatencyMs: number;
  avgCostPerCall: number;
  errorRate: number;
}

export interface AssetVersion {
  version: string;
  labels: string[];
  createdAt: string;
  author: string;
  note: string;
  content: string;
  metrics: AssetVersionMetrics | null;
}

export interface AgentAsset {
  assetId: string;
  assetType: AssetType;
  assetName: string;
  appId: string;
  agentIds: string[];
  description: string;
  versions: AssetVersion[];
}

// ── 告警 ───────────────────────────────────────────────────────
export type AlertScopeKind = 'platform' | 'tenant' | 'app' | 'agent' | 'tool' | 'model';

export interface AlertRuleItem {
  ruleId: string;
  ruleName: string;
  metricLabel: string;
  scope: AlertScopeKind;
  scopeTargetLabel: string;
  tenantId: string | null;
  appId: string | null;
  agentId: string | null;
  condition: string;
  window: string;
  minSamples: number;
  severity: RiskLevel;
  notifyChannels: string;
  owner: string;
  enabled: boolean;
  lastTriggeredAt: string | null;
}

export type AlertEventState = 'open' | 'acknowledged' | 'recovered';

export interface AlertEventItem {
  eventId: string;
  ruleId: string;
  tenantId: string | null;
  appId: string | null;
  agentId: string | null;
  observedValue: string;
  threshold: string;
  status: AlertEventState;
  summary: string;
  triggeredAt: string;
  recoveredAt: string | null;
  traceIds: string[];
}
