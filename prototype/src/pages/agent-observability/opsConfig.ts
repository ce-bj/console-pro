// N13 智能体运营 v3：可配置规则（成本规则、评分卡、发布门禁、告警级别与通知策略）
import type { AttributionL1 } from './opsTypes';
import type { RiskLevel } from './types';

// ── 成本规则 ───────────────────────────────────────────────────
export interface CostRuleConfig {
  effectiveFrom: string;
  /** 缓存命中的输入 Token 按缓存单价计费；关闭时按普通输入单价 */
  cacheBilling: boolean;
  /** 向量模型（检索 Embedding）计入成本 */
  embeddingIncluded: boolean;
  /** 后台智能体成本计入所属应用（关闭时单列“平台公共成本”） */
  backgroundToApp: boolean;
  /** 子智能体成本计入发起调用的应用（固定开启，展示用） */
  subAgentToCaller: boolean;
  /** 失败 / 超时请求产生的 Token 也计费 */
  billFailedCalls: boolean;
  externalFees: Array<{ feeId: string; toolName: string; unit: string; priceCny: number; note: string }>;
  fxRates: Array<{ currency: string; rateToCny: number; effectiveFrom: string }>;
}

// DataSlot: 成本规则 [GET] /api/platform/agent-observability/cost-rules
export const mockCostRuleData: CostRuleConfig = {
  effectiveFrom: '2026-11-01',
  cacheBilling: true,
  embeddingIncluded: true,
  backgroundToApp: true,
  subAgentToCaller: true,
  billFailedCalls: true,
  externalFees: [
    { feeId: 'fee_engine_probe', toolName: 'AI 引擎问答探测', unit: '次', priceCny: 0.02, note: '调用第三方 AI 搜索 / 问答接口的单次费用' },
    { feeId: 'fee_web_crawl', toolName: '网页抓取', unit: '页', priceCny: 0.002, note: '代理与渲染服务费用' },
    { feeId: 'fee_template_render', toolName: '模板渲染', unit: '次', priceCny: 0.01, note: '营销页渲染服务' },
  ],
  fxRates: [{ currency: 'USD', rateToCny: 7.2, effectiveFrom: '2026-11-01' }],
};

export interface ModelPriceVersion {
  modelId: string;
  effectiveFrom: string;
  currency: 'CNY' | 'USD';
  inputPricePerM: number;
  cachedPricePerM: number;
  outputPricePerM: number;
  sourceNote: string;
}

// DataSlot: 模型价格版本 [GET] /api/platform/agent-observability/model-prices
export const mockModelPriceVersionsData: ModelPriceVersion[] = [
  { modelId: 'qwen3-235b-a22b', effectiveFrom: '2026-09-01', currency: 'CNY', inputPricePerM: 2, cachedPricePerM: 0.8, outputPricePerM: 8, sourceNote: '阿里云百炼刊例价' },
  { modelId: 'qwen3-30b-a3b', effectiveFrom: '2026-09-01', currency: 'CNY', inputPricePerM: 0.75, cachedPricePerM: 0.3, outputPricePerM: 3, sourceNote: '阿里云百炼刊例价' },
  { modelId: 'deepseek-v3.2', effectiveFrom: '2026-10-01', currency: 'CNY', inputPricePerM: 2, cachedPricePerM: 0.2, outputPricePerM: 3, sourceNote: 'DeepSeek 官方价格（10 月调价）' },
  { modelId: 'deepseek-v3.2', effectiveFrom: '2026-09-01', currency: 'CNY', inputPricePerM: 2, cachedPricePerM: 0.5, outputPricePerM: 8, sourceNote: 'DeepSeek 官方价格' },
  { modelId: 'qwen3-max', effectiveFrom: '2026-09-01', currency: 'CNY', inputPricePerM: 6, cachedPricePerM: 2.4, outputPricePerM: 24, sourceNote: '阿里云百炼刊例价' },
  { modelId: 'gpt-4.1-mini', effectiveFrom: '2026-09-01', currency: 'USD', inputPricePerM: 0.4, cachedPricePerM: 0.1, outputPricePerM: 1.6, sourceNote: 'Azure OpenAI 合同价，按汇率折算' },
  { modelId: 'text-embedding-v4', effectiveFrom: '2026-09-01', currency: 'CNY', inputPricePerM: 0.5, cachedPricePerM: 0, outputPricePerM: 0, sourceNote: '阿里云百炼刊例价' },
];

// ── 发布门禁 ───────────────────────────────────────────────────
export type GateComparator = 'gte_baseline' | 'gte_baseline_minus' | 'lte_baseline_plus_pct' | 'lte_abs' | 'gte_abs' | 'lte_baseline';

export const GATE_COMPARATOR_LABEL: Record<GateComparator, string> = {
  gte_baseline: '不低于基线',
  gte_baseline_minus: '不低于基线 − 容差',
  lte_baseline: '不高于基线',
  lte_baseline_plus_pct: '不超过基线 + x%',
  lte_abs: '不超过绝对值',
  gte_abs: '不低于绝对值',
};

export const GATE_METRIC_OPTIONS = ['综合质量分', '任务完成度', '事实正确性', '回答证据支持度', '工具参数准确', '工具选择合理性', '品牌提及识别准确率', '素材事实一致性', '严重失败样本数', 'P95 耗时', '单次调用成本', '错误率'];

export interface GateRule {
  ruleId: string;
  metric: string;
  comparator: GateComparator;
  value: number | null;
  hard: boolean;
  minSamples: number;
  enabled: boolean;
}

export interface GateTemplate {
  templateId: string;
  templateName: string;
  appliesTo: string | null;
  datasetIds: string[];
  keySamplePolicy: 'critical_high_must_pass' | 'critical_must_pass' | 'none';
  softFailPolicy: 'owner_approval' | 'warn_only';
  rules: GateRule[];
}

// DataSlot: 发布门禁模板 [GET] /api/platform/agent-observability/gate-templates
export const mockGateTemplatesData: GateTemplate[] = [
  {
    templateId: 'gate_default', templateName: '默认门禁（全部智能体）', appliesTo: null, datasetIds: [], keySamplePolicy: 'critical_high_must_pass', softFailPolicy: 'owner_approval',
    rules: [
      { ruleId: 'g1', metric: '综合质量分', comparator: 'gte_baseline', value: null, hard: true, minSamples: 30, enabled: true },
      { ruleId: 'g2', metric: '严重失败样本数', comparator: 'lte_baseline', value: null, hard: true, minSamples: 30, enabled: true },
      { ruleId: 'g3', metric: 'P95 耗时', comparator: 'lte_baseline_plus_pct', value: 10, hard: true, minSamples: 30, enabled: true },
      { ruleId: 'g4', metric: '单次调用成本', comparator: 'lte_baseline_plus_pct', value: 20, hard: false, minSamples: 30, enabled: true },
      { ruleId: 'g5', metric: '错误率', comparator: 'lte_abs', value: 2, hard: true, minSamples: 30, enabled: true },
    ],
  },
  {
    templateId: 'gate_cs_dialog', templateName: '智能客服对话智能体', appliesTo: 'cs_dialog', datasetIds: ['ds_cs_regression', 'ds_cs_badcase'], keySamplePolicy: 'critical_high_must_pass', softFailPolicy: 'owner_approval',
    rules: [
      { ruleId: 'c1', metric: '任务完成度', comparator: 'gte_baseline', value: null, hard: true, minSamples: 100, enabled: true },
      { ruleId: 'c2', metric: '事实正确性', comparator: 'gte_baseline', value: null, hard: true, minSamples: 100, enabled: true },
      { ruleId: 'c3', metric: '回答证据支持度', comparator: 'gte_baseline_minus', value: 0.01, hard: true, minSamples: 100, enabled: true },
      { ruleId: 'c4', metric: '工具参数准确', comparator: 'gte_baseline', value: null, hard: true, minSamples: 100, enabled: true },
      { ruleId: 'c5', metric: '严重失败样本数', comparator: 'lte_baseline', value: null, hard: true, minSamples: 100, enabled: true },
      { ruleId: 'c6', metric: 'P95 耗时', comparator: 'lte_baseline_plus_pct', value: 10, hard: true, minSamples: 100, enabled: true },
      { ruleId: 'c7', metric: '单次调用成本', comparator: 'lte_abs', value: 0.03, hard: false, minSamples: 100, enabled: true },
    ],
  },
  {
    templateId: 'gate_geo_probe', templateName: 'AI 引擎可见性探测智能体', appliesTo: 'geo_probe', datasetIds: ['ds_geo_probe'], keySamplePolicy: 'critical_must_pass', softFailPolicy: 'warn_only',
    rules: [
      { ruleId: 'p1', metric: '品牌提及识别准确率', comparator: 'gte_baseline', value: null, hard: true, minSamples: 50, enabled: true },
      { ruleId: 'p2', metric: 'P95 耗时', comparator: 'lte_baseline_plus_pct', value: 20, hard: true, minSamples: 50, enabled: true },
      { ruleId: 'p3', metric: '单次调用成本', comparator: 'lte_abs', value: 0.1, hard: false, minSamples: 50, enabled: true },
    ],
  },
];

// ── 告警级别与通知策略 ──────────────────────────────────────────
export const ALERT_LEVEL_CONFIG: Record<RiskLevel, { code: string; label: string; cls: string; meaning: string }> = {
  critical: { code: 'P1', label: 'P1 紧急', cls: 'border-rose-300 bg-rose-50 text-rose-700', meaning: '用户正在受影响（大面积失败、核心工具不可用）' },
  high: { code: 'P2', label: 'P2 重要', cls: 'border-orange-200 bg-orange-50 text-orange-700', meaning: '质量或体验明显下降，需当天处理' },
  medium: { code: 'P3', label: 'P3 一般', cls: 'border-amber-200 bg-amber-50 text-amber-700', meaning: '趋势性问题或单租户指标异常' },
  low: { code: 'P4', label: 'P4 提示', cls: 'border-slate-200 bg-slate-50 text-slate-600', meaning: '仅供观察，不打扰' },
};

export type NotifyTiming = 'immediate' | 'hourly_digest' | 'daily_digest' | 'none';

export const NOTIFY_TIMING_LABEL: Record<NotifyTiming, string> = {
  immediate: '立即发送',
  hourly_digest: '每小时汇总',
  daily_digest: '每日 09:00 摘要',
  none: '不通知（仅站内记录）',
};

export interface NotifyPolicy {
  level: RiskLevel;
  wecom: boolean;
  email: boolean;
  timing: NotifyTiming;
  repeatMinutes: number | null;
  escalateMinutes: number | null;
  respectQuietHours: boolean;
}

// DataSlot: 告警通知策略 [GET] /api/platform/agent-observability/notify-policies
export const mockNotifyPoliciesData: NotifyPolicy[] = [
  { level: 'critical', wecom: true, email: true, timing: 'immediate', repeatMinutes: 15, escalateMinutes: 30, respectQuietHours: false },
  { level: 'high', wecom: true, email: false, timing: 'immediate', repeatMinutes: 60, escalateMinutes: null, respectQuietHours: true },
  { level: 'medium', wecom: false, email: true, timing: 'daily_digest', repeatMinutes: null, escalateMinutes: null, respectQuietHours: true },
  { level: 'low', wecom: false, email: false, timing: 'none', repeatMinutes: null, escalateMinutes: null, respectQuietHours: true },
];

export interface NotifyChannel {
  channelId: string;
  channelType: 'wecom' | 'email';
  channelName: string;
  target: string;
  /** null = 平台渠道；tenantId = 该租户自己的接收渠道 */
  tenantId: string | null;
  enabled: boolean;
}

// DataSlot: 告警接收渠道 [GET] /api/platform/agent-observability/notify-channels
export const mockNotifyChannelsData: NotifyChannel[] = [
  { channelId: 'ch_wecom_oncall', channelType: 'wecom', channelName: '企业微信 · 平台值班群', target: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=****3f9a', tenantId: null, enabled: true },
  { channelId: 'ch_wecom_product', channelType: 'wecom', channelName: '企业微信 · 智能体产品群', target: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=****b12c', tenantId: null, enabled: true },
  { channelId: 'ch_mail_ops', channelType: 'email', channelName: '邮件 · 平台运营组', target: 'agent-ops@platform.example.com', tenantId: null, enabled: true },
  { channelId: 'ch_wecom_export', channelType: 'wecom', channelName: '企业微信 · 远航跨境客服群', target: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=****77de', tenantId: 'tenant_export', enabled: true },
  { channelId: 'ch_mail_export', channelType: 'email', channelName: '邮件 · 远航跨境管理员', target: 'admin@voyage-home.example.com', tenantId: 'tenant_export', enabled: true },
  { channelId: 'ch_wecom_med', channelType: 'wecom', channelName: '企业微信 · 瑞和医疗运营群', target: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=****0c41', tenantId: 'tenant_med', enabled: true },
  { channelId: 'ch_mail_retail', channelType: 'email', channelName: '邮件 · 星禾零售运营', target: 'ops@xinghe-retail.example.com', tenantId: 'tenant_retail', enabled: true },
];

export const QUIET_HOURS = '22:00 – 08:00';

// ── 风险识别规则 ───────────────────────────────────────────────
export interface RiskRule {
  ruleId: string;
  signal: string;
  condition: string;
  level: RiskLevel;
  dataSource: string;
  enabled: boolean;
}

// DataSlot: 风险识别规则 [GET] /api/platform/agent-observability/risk-rules
export const mockRiskRulesData: RiskRule[] = [
  { ruleId: 'rr_downvote', signal: '用户点踩', condition: '本轮反馈 = 点踩', level: 'high', dataSource: 'Score：user_feedback（前端 SDK 写入）', enabled: true },
  { ruleId: 'rr_downvote_low', signal: '点踩 + 低分', condition: '点踩，且任务完成度 < 0.6', level: 'critical', dataSource: 'Score：user_feedback + task_success', enabled: true },
  { ruleId: 'rr_low_score', signal: '低分', condition: '任务完成度 < 0.6（< 0.4 升为严重）', level: 'high', dataSource: 'Score：task_success（LLM-as-a-Judge）', enabled: true },
  { ruleId: 'rr_hallucination', signal: '幻觉 / 违规', condition: '幻觉检测 = true，或广告法合规检出违规未拦截', level: 'critical', dataSource: 'Score：hallucination / ad_compliance', enabled: true },
  { ruleId: 'rr_tool_fail_turn', signal: '工具失败导致本轮失败', condition: 'TOOL Observation 状态为 error / timeout，且根 Observation 状态非成功', level: 'critical', dataSource: 'Observation：level = ERROR', enabled: true },
  { ruleId: 'rr_tool_fail_recovered', signal: '工具失败但已降级', condition: '工具失败，本轮仍成功（重试或转人工）', level: 'medium', dataSource: 'Observation：level = ERROR / WARNING', enabled: true },
  { ruleId: 'rr_rag_miss', signal: '检索未命中 / 未回答', condition: 'RETRIEVER 命中 0 条，且回复未声明能力边界或未转人工', level: 'high', dataSource: 'RETRIEVER Observation 输出 + Score：groundedness 为空', enabled: true },
  { ruleId: 'rr_rag_miss_handoff', signal: '检索未命中已转人工', condition: 'RETRIEVER 命中 0 条，已转人工', level: 'medium', dataSource: 'RETRIEVER + TOOL（转人工）', enabled: true },
  { ruleId: 'rr_rag_low', signal: '检索低相关', condition: '检索相关性 < 0.5，且回复给出确定结论', level: 'high', dataSource: 'Score：context_relevance', enabled: true },
  { ruleId: 'rr_slow', signal: '超时 / 过慢', condition: '用户等待 > 应用阈值（客服 30s、运营 120s、AI 友好度 180s）；请求超时失败升为严重', level: 'medium', dataSource: '根 Observation latency', enabled: true },
  { ruleId: 'rr_frustration', signal: '用户不满', condition: '用户不满识别 ≥ 2', level: 'medium', dataSource: 'Score：user_frustration（决策模型）', enabled: true },
  { ruleId: 'rr_alert', signal: '告警命中', condition: '属于告警事件的命中 Trace；P1→严重、P2→高、P3→中、P4→低', level: 'high', dataSource: '告警事件 traceIds', enabled: true },
];

export const RISK_MERGE_POLICY = [
  '一条 Trace 只生成一条问题样本；命中多个信号时信号合并展示，风险等级取最高。',
  '同一会话 30 分钟内、同一智能体、同一自动诊断问题类型的多轮，合并为一条样本，以最严重的一轮为代表，其余作为“关联轮次”。',
  '判定为误报的样本从风险 Trace 统计中剔除；同一信号在 7 天内误报率 > 40% 时，规则自动标记“需复核阈值”。',
  '风险样本 100% 进入在线评测（不受评分项抽样比例限制），评分完成后才触发自动诊断与归因。',
];

// ── 统一归因标签（两级）详情 ────────────────────────────────────
export type DefaultDisposition = 'knowledge' | 'badcase' | 'ticket' | 'tenant_config';

export interface AttributionTagDetail {
  level1: AttributionL1;
  level2: string;
  description: string;
  evidenceHint: string;
  defaultDisposition: DefaultDisposition;
}

export const ATTRIBUTION_DETAILS: AttributionTagDetail[] = [
  { level1: '知识库', level2: '知识缺失', description: '知识库中没有能回答该问题的内容', evidenceHint: 'RETRIEVER 命中 0 条，或命中内容与问题对象不同', defaultDisposition: 'knowledge' },
  { level1: '知识库', level2: '知识过期', description: '命中内容与当前事实不符（价格、政策已变化）', evidenceHint: '命中片段的更新时间早于业务变更时间', defaultDisposition: 'knowledge' },
  { level1: '知识库', level2: '检索低相关', description: '知识库可能有内容，但检索没有找对', evidenceHint: '检索相关性 < 0.5；同问题换 Query 能命中', defaultDisposition: 'knowledge' },
  { level1: '知识库', level2: '切片不完整', description: '命中片段被截断，缺少关键条件', evidenceHint: '片段首尾不完整、表格被拆分', defaultDisposition: 'knowledge' },
  { level1: 'Prompt', level2: '指令冲突', description: '系统提示词中的规则互相矛盾', evidenceHint: '两条规则在同一场景给出相反要求', defaultDisposition: 'badcase' },
  { level1: 'Prompt', level2: '边界未约束', description: '提示词没有限制在证据不足、超范围时的行为', evidenceHint: '证据不足时仍给出确定结论；参数未要求引用素材', defaultDisposition: 'badcase' },
  { level1: 'Prompt', level2: '输出格式不符', description: '输出结构、字数、语言不满足要求', evidenceHint: '格式合规评分低；下游解析失败', defaultDisposition: 'badcase' },
  { level1: 'Prompt', level2: '上下文遗漏', description: '没有把历史对话或必要上下文传给模型', evidenceHint: '上下文记忆评分低；重复追问已知信息', defaultDisposition: 'badcase' },
  { level1: '工具', level2: '参数缺失', description: '调用工具时必填参数缺失或格式错误', evidenceHint: 'TOOL Observation 报参数校验错误；工具参数准确 < 0.9', defaultDisposition: 'badcase' },
  { level1: '工具', level2: '调用顺序错误', description: '工具调用顺序不符合业务流程', evidenceHint: '先写 CRM 后收集信息等', defaultDisposition: 'badcase' },
  { level1: '工具', level2: '工具超时', description: '下游服务响应超时', evidenceHint: 'TOOL Observation 状态 timeout；同时段同工具超时集中', defaultDisposition: 'ticket' },
  { level1: '工具', level2: '工具不可用', description: '下游服务报错或不可达', evidenceHint: 'TOOL Observation 状态 error，错误码为 5xx / 连接失败', defaultDisposition: 'ticket' },
  { level1: '模型', level2: '事实幻觉', description: '模型编造了证据中不存在的信息', evidenceHint: '幻觉检测 = true；回答内容在检索与工具返回中都找不到', defaultDisposition: 'badcase' },
  { level1: '模型', level2: '指令遵循差', description: '提示词已约束，但模型没有遵守', evidenceHint: '提示词中有明确规则，输出违反', defaultDisposition: 'badcase' },
  { level1: '模型', level2: '推理错误', description: '计算、比较或逻辑推理出错', evidenceHint: '输入数据正确，结论错误', defaultDisposition: 'badcase' },
  { level1: '编排', level2: '子智能体选择错误', description: '委派给了不合适的子智能体', evidenceHint: '委派正确性评分低', defaultDisposition: 'badcase' },
  { level1: '编排', level2: '未委派', description: '应委派子智能体却由主智能体直接回答', evidenceHint: '方案、报价类问题没有子智能体 Span', defaultDisposition: 'badcase' },
  { level1: '编排', level2: '重复调用', description: '同一工具或子智能体被重复调用', evidenceHint: '执行步骤效率评分低；相同参数连续调用', defaultDisposition: 'badcase' },
  { level1: '编排', level2: '任务未拆分', description: '大任务没有拆成可完成的批次', evidenceHint: '单次调用输入规模超过工具上限后超时', defaultDisposition: 'badcase' },
  { level1: '编排', level2: '结果未汇总', description: '子智能体结果没有正确用于最终回复', evidenceHint: '子智能体输出与最终回复矛盾或被忽略', defaultDisposition: 'badcase' },
  { level1: '业务配置', level2: '转人工规则', description: '租户的转人工规则不合理或缺失', evidenceHint: '转人工合理性评分低，规则未覆盖该场景', defaultDisposition: 'tenant_config' },
  { level1: '业务配置', level2: '留资字段配置', description: '留资字段、触发条件配置不当', evidenceHint: '留资时机合理性评分低', defaultDisposition: 'tenant_config' },
  { level1: '业务配置', level2: '品牌词表缺失', description: '品牌简称、别名、禁用词等租户词表缺失', evidenceHint: '品牌提及漏判；违规词未拦截', defaultDisposition: 'tenant_config' },
  { level1: '业务配置', level2: '坐席接待规则', description: '人工坐席排班、接待队列配置导致转人工后无人接待', evidenceHint: '转人工成功但坐席超时未接入', defaultDisposition: 'tenant_config' },
];

export const AUTO_ATTRIBUTION_POLICY = {
  judgeModel: 'qwen3-max',
  prefillConfidence: 0.75,
  showConfidence: 0.5,
  inputs: ['根 Observation 输入 / 输出', '执行轨迹摘要（agent_trajectory）', '工具调用与返回（tool_context）', '检索片段（rag_context）', '全部评分项分数与理由', 'Prompt / Skill / 模型 / 工具集版本', '统一归因标签及证据特征'],
};

/** 自动诊断与归因提示词（落地为 N13 归因服务的系统提示词；输出以 Langfuse Score 写回） */
export const ATTRIBUTION_PROMPT = `你是智能体问题诊断专家。根据一条问题 Trace 的证据，判断问题出在哪一层，并给出可执行的修复建议。

【用户输入】{{input}}
【智能体最终回复】{{output}}
【执行轨迹（按时间顺序：智能体、LLM、工具、检索，含状态与耗时）】{{agent_trajectory}}
【工具调用与返回】{{tool_context}}
【检索片段】{{rag_context}}
【评分项结果与理由】{{scores}}
【版本】{{versions}}
【归因标签表（一级 / 二级 / 证据特征）】{{taxonomy}}

要求：
1. 只能从归因标签表中选择标签；先找证据，再下结论。
2. 每个结论必须引用至少一个 Span 名称和其中的具体现象作为证据。
3. 证据能同时支持多个标签时，按“离用户最近的根因”优先：工具失败 > 知识库缺失 > Prompt 边界 > 模型能力。
4. 证据不足以区分时，置信度给 0.5 以下，并列出候选标签，不要强行下结论。

只输出 JSON：
{"issueType": "<10 字以内问题类型>", "diagnosis": "<一到两句诊断>", "customerImpact": "<对用户 / 租户的影响>", "expectedBehavior": "<期望的正确行为>",
 "level1": "<一级标签或 null>", "level2": "<二级标签或 null>", "confidence": <0–1>,
 "candidates": [{"level1": "...", "level2": "...", "confidence": <0–1>}],
 "evidence": [{"spanName": "...", "finding": "..."}], "suggestion": "<修复建议>"}`;
