// N13 智能体运营 v3：会话与 Trace（以“应用的一轮请求”为根，Agent / LLM / Tool / 检索 / Skill 均为带父子关系的 Span）
import { mockObservabilitySessions } from './data';
import { findAgent, modelCost } from './opsCatalog';
import type {
  FeedbackValue, SessionRecord, SpanStatus, TraceRecord, TraceSpan,
} from './opsTypes';
import type { ObservabilityTrace, ObservationScore, RetrieverHit, TraceRiskAnalysis } from './types';

const SYSTEM_PROMPTS: Record<string, string> = {
  cs_dialog: '你是 {{brand}} 官网的智能客服。\n1. 报价、规格、政策类问题必须先调用知识库检索，禁止凭记忆回答。\n2. 证据不足时说明能力边界，并提供转人工入口。\n3. 访客表达方案或采购意向时，按渐进式留资收集联系方式。',
  cs_analysis: '你是会话分析助手。基于最近 6 轮对话输出：需求分类（按租户配置的需求类型）、意向评分（0-100，含评分依据）和 2 条坐席回复建议。只输出 JSON。',
  cs_solution: '你是方案顾问。根据团队规模、部署方式和集成需求输出方案框架：部署架构、实施阶段、待确认项。无法确认的能力必须标注“需顾问确认”。',
  ops_planner: '你是运营主控。拆解运营需求，按需调用内容生成、营销页生成和合规审核智能体，最终汇总交付物与修改说明。',
  ops_content: '你是品牌文案助手。遵循租户品牌语气手册；价格、参数和活动规则只能引用素材库字段。',
  ops_landing: '你是营销页生成助手。输出页面模块结构 JSON，并调用模板渲染生成预览。',
  ops_review: '你是合规审核员。检查广告法极限用语、价格与参数一致性，输出问题列表与改写建议。',
  geo_planner: '你是 AI 友好度检测主控。确认检测站点、品牌词（含简称与别名）、问题集和目标引擎，依次调用站点诊断与引擎探测，按评分规则汇总 AI 友好度。',
  geo_crawler: '以 GPTBot / PerplexityBot / Bytespider 视角抓取页面，检查 robots、llms.txt、结构化数据、服务端渲染正文长度，输出可读性问题清单。',
  geo_probe: '分析各 AI 引擎对问题集的回答：是否提及品牌（全称、简称、别名均计入）、排序位置、是否引用租户站点为来源。只依据回答原文判断。',
  geo_advisor: '根据诊断与探测结果生成报告，按“影响 × 实施成本”排序优化建议，每条建议注明依据与验证方式。',
};

const VERSIONS_BY_APP: Record<string, Record<string, string>> = {
  app_cs_pro: { cs_dialog: 'v3.8.2', cs_analysis: 'v1.6.0', cs_solution: 'v1.2.0' },
  app_ops: { ops_planner: 'v2.1.0', ops_content: 'v2.4.0', ops_landing: 'v1.9.0', ops_review: 'v1.1.0' },
  app_geo: { geo_planner: 'v1.2.0', geo_crawler: 'v1.4.0', geo_probe: 'v2.1.0', geo_advisor: 'v1.0.3' },
};

const APP_VERSIONS: Record<string, string> = { app_cs_pro: 'r2026.11.04', app_ops: 'r2026.10.30', app_geo: 'r2026.11.06' };

// ── Span 构建器 ────────────────────────────────────────────────
class SpanBuilder {
  spans: TraceSpan[] = [];
  private seq = 0;
  constructor(private traceId: string) {}

  add(span: Omit<TraceSpan, 'spanId'>) {
    this.seq += 1;
    const spanId = `${this.traceId}_s${String(this.seq).padStart(2, '0')}`;
    this.spans.push({ ...span, spanId });
    return spanId;
  }

  llm(parentSpanId: string, agentId: string, startMs: number, durationMs: number, options: { modelId: string; inputTokens: number; outputTokens: number; cacheRate?: number; ttftMs: number; name: string; input: string; output: string; status?: SpanStatus; isAsync?: boolean }) {
    const cachedTokens = Math.round(options.inputTokens * (options.cacheRate ?? 0.3));
    return this.add({
      parentSpanId, spanType: 'LLM', name: options.name, agentId, startMs, durationMs, status: options.status ?? 'ok', isAsync: options.isAsync,
      modelId: options.modelId, inputTokens: options.inputTokens, outputTokens: options.outputTokens, cachedTokens, ttftMs: options.ttftMs,
      cost: modelCost(options.modelId, options.inputTokens, options.outputTokens, cachedTokens),
      input: options.input, output: options.output, systemPrompt: SYSTEM_PROMPTS[agentId],
      attributes: { 'gen_ai.request.model': options.modelId, 'gen_ai.usage.cache_hit_tokens': cachedTokens, temperature: 0.3 },
    });
  }

  embedding(parentSpanId: string, startMs: number, query: string) {
    const inputTokens = Math.max(12, Math.round(query.length * 1.4));
    return this.add({ parentSpanId, spanType: 'EMBEDDING', name: 'text-embedding-v4', startMs, durationMs: 58, status: 'ok', modelId: 'text-embedding-v4', inputTokens, outputTokens: 0, cachedTokens: 0, cost: modelCost('text-embedding-v4', inputTokens, 0, 0), input: query });
  }
}

function finalize(base: Omit<TraceRecord, 'inputTokens' | 'outputTokens' | 'cachedTokens' | 'cost' | 'llmCalls' | 'toolCalls' | 'toolErrors' | 'skillLoads' | 'agentIds' | 'durationMs'>, spans: TraceSpan[]): TraceRecord {
  const tokenSpans = spans.filter((span) => span.spanType === 'LLM' || span.spanType === 'EMBEDDING');
  const tools = spans.filter((span) => span.spanType === 'TOOL');
  const root = spans.find((span) => span.parentSpanId === null);
  return {
    ...base,
    durationMs: root?.durationMs ?? 0,
    inputTokens: tokenSpans.reduce((total, span) => total + (span.inputTokens ?? 0), 0),
    outputTokens: tokenSpans.reduce((total, span) => total + (span.outputTokens ?? 0), 0),
    cachedTokens: tokenSpans.reduce((total, span) => total + (span.cachedTokens ?? 0), 0),
    cost: tokenSpans.reduce((total, span) => total + (span.cost ?? 0), 0),
    llmCalls: spans.filter((span) => span.spanType === 'LLM').length,
    toolCalls: tools.length,
    toolErrors: tools.filter((span) => span.status !== 'ok').length,
    skillLoads: spans.filter((span) => span.spanType === 'SKILL').length,
    agentIds: Array.from(new Set(spans.filter((span) => span.spanType === 'AGENT' && span.agentId).map((span) => span.agentId as string))),
    spans,
  };
}

function demandOf(input: string) {
  if (/价格|报价|quote|多少/i.test(input)) return { demand: '价格咨询', intent: 82 };
  if (/方案|顾问|部署/.test(input)) return { demand: '方案咨询', intent: 88 };
  if (/工单|CRM|销售|需求/.test(input)) return { demand: '商务跟进', intent: 91 };
  if (/退货|清关|包裹|package|update/i.test(input)) return { demand: '售后服务', intent: 35 };
  if (/预约|门诊|手术|医保|核磁/.test(input)) return { demand: '就诊咨询', intent: 60 };
  if (/课|学费|试听/.test(input)) return { demand: '课程咨询', intent: 74 };
  return { demand: '产品咨询', intent: 58 };
}

/** 后台会话分析智能体：主回复完成后异步运行 */
function addAnalysisAgent(builder: SpanBuilder, rootId: string, startMs: number, input: string) {
  const { demand, intent } = demandOf(input);
  const agentSpan = builder.add({ parentSpanId: rootId, spanType: 'AGENT', name: '会话分析智能体', agentId: 'cs_analysis', startMs, durationMs: 1380, status: 'ok', isAsync: true, input: '最近 6 轮对话', output: `需求=${demand}；意向=${intent}` });
  builder.add({ parentSpanId: agentSpan, spanType: 'SKILL', name: 'Skill · demand-classify', agentId: 'cs_analysis', startMs: startMs + 8, durationMs: 10, status: 'ok', isAsync: true, attributes: { skill_version: '1.3' } });
  builder.llm(agentSpan, 'cs_analysis', startMs + 24, 860, { modelId: 'qwen3-30b-a3b', inputTokens: 3120, outputTokens: 176, cacheRate: 0.45, ttftMs: 290, name: 'analyze · qwen3-30b-a3b', input: input, output: `{"demand":"${demand}","intent":${intent}}`, isAsync: true });
  builder.add({ parentSpanId: agentSpan, spanType: 'TOOL', name: '需求分类', agentId: 'cs_analysis', startMs: startMs + 900, durationMs: 120, status: 'ok', isAsync: true, input: 'classify_demand', output: demand });
  builder.add({ parentSpanId: agentSpan, spanType: 'TOOL', name: '意向评分', agentId: 'cs_analysis', startMs: startMs + 1030, durationMs: 140, status: 'ok', isAsync: true, input: 'score_intent', output: `${intent} 分` });
  builder.add({ parentSpanId: agentSpan, spanType: 'TOOL', name: '回复建议', agentId: 'cs_analysis', startMs: startMs + 1180, durationMs: 180, status: 'ok', isAsync: true, input: 'suggest_replies', output: '生成 2 条坐席建议' });
}

function statusOf(value: 'success' | 'error' | 'timeout' | 'completed'): SpanStatus {
  if (value === 'success' || value === 'completed') return 'ok';
  return value;
}

function skillFor(toolTypes: string[]) {
  if (toolTypes.includes('lead_capture_form')) return 'progressive-lead';
  if (toolTypes.includes('request_handoff')) return 'human-handoff';
  return 'product-qa';
}

// ── 把既有的 Session → Trace 证据（智能客服PRO）转换为新的 Span 树 ─────────
const legacyTraceById = new Map(mockObservabilitySessions.flatMap((session) => session.turns.map((turn) => [turn.traceId, turn] as const)));

function addLegacyChild(builder: SpanBuilder, parentSpanId: string, startMs: number, budgetMs: number, child: ObservabilityTrace) {
  const agentSpan = builder.add({ parentSpanId, spanType: 'AGENT', name: '方案顾问智能体', agentId: 'cs_solution', startMs, durationMs: budgetMs, status: statusOf(child.status), input: child.input, output: child.output });
  const llmDuration = Math.round(budgetMs * 0.45);
  builder.llm(agentSpan, 'cs_solution', startMs + 10, llmDuration, { modelId: 'qwen3-max', inputTokens: child.generation.inputTokens, outputTokens: child.generation.outputTokens, cacheRate: 0.18, ttftMs: Math.min(child.generation.firstTokenMs, llmDuration - 20), name: 'outline · qwen3-max', input: child.input, output: child.output });
  let cursor = startMs + llmDuration + 20;
  const slot = Math.max(40, Math.floor((budgetMs - llmDuration - 40) / Math.max(1, child.toolObservations.length)));
  child.toolObservations.forEach((tool) => {
    const duration = Math.min(tool.durationMs, slot);
    builder.add({
      parentSpanId: agentSpan, spanType: 'TOOL', name: tool.toolName, agentId: 'cs_solution', startMs: cursor, durationMs: duration, status: statusOf(tool.status),
      input: tool.inputSummary, output: tool.outputSummary, error: tool.error, platformOnly: tool.toolType === 'whole_load',
      attributes: tool.wholeLoads ? { loaded: tool.wholeLoads.map((item) => `${item.title} v${item.version}`).join('、') } : { tool_version: tool.version },
    });
    cursor += duration + 4;
  });
}

function convertLegacyTrace(sessionId: string, userId: string, trace: ObservabilityTrace): TraceRecord {
  const builder = new SpanBuilder(trace.traceId);
  const total = trace.totalDurationMs;
  const rootId = builder.add({ parentSpanId: null, spanType: 'ENTRY', name: 'POST /chat · 智能客服PRO', startMs: 0, durationMs: total, status: statusOf(trace.status), input: trace.input, output: trace.output });
  const agentId = builder.add({ parentSpanId: rootId, spanType: 'AGENT', name: '智能客服对话智能体', agentId: 'cs_dialog', startMs: 6, durationMs: total - 12, status: statusOf(trace.status), input: trace.input, output: trace.output });
  const toolTypes = trace.toolObservations.map((tool) => tool.toolType);
  builder.add({ parentSpanId: agentId, spanType: 'SKILL', name: `Skill · ${skillFor(toolTypes)}`, agentId: 'cs_dialog', startMs: 14, durationMs: 12, status: 'ok', attributes: { skill_version: '1.5' } });

  const generation = trace.generation;
  const planDuration = Math.round(generation.durationMs * 0.32);
  const planInput = Math.round(generation.inputTokens * 4.2);
  builder.llm(agentId, 'cs_dialog', 32, planDuration, { modelId: generation.model, inputTokens: planInput, outputTokens: 42, cacheRate: 0.48, ttftMs: Math.max(180, generation.firstTokenMs - 80), name: 'plan · qwen3-235b-a22b', input: trace.input, output: `tool_calls: ${trace.toolObservations.map((tool) => tool.toolName).join(', ') || '无'}` });

  const answerDuration = Math.round(generation.durationMs * 0.68);
  const toolStart = 32 + planDuration + 10;
  const toolBudget = Math.max(200, total - toolStart - answerDuration - 30);
  const sequentialTotal = trace.toolObservations.reduce((sumMs, tool) => sumMs + tool.durationMs + 8, 0);
  const parallel = sequentialTotal > toolBudget;
  let cursor = toolStart;
  let ragIndex = 0;
  trace.toolObservations.forEach((tool) => {
    const start = parallel ? toolStart : cursor;
    const duration = parallel ? Math.min(tool.durationMs, toolBudget) : tool.durationMs;
    const name = tool.toolType === 'agent_call' ? `调用 · ${tool.targetAgentName === '方案顾问 Agent' ? '方案顾问智能体' : tool.toolName}` : tool.toolName;
    const toolSpanId = builder.add({ parentSpanId: agentId, spanType: 'TOOL', name, agentId: 'cs_dialog', startMs: start, durationMs: duration, status: statusOf(tool.status), input: tool.inputSummary, output: tool.outputSummary, error: tool.error, attributes: { tool_type: tool.toolType, tool_version: tool.version } });
    if (tool.toolType === 'rag_search') {
      const retriever = trace.retrieverObservations[ragIndex];
      ragIndex += 1;
      const query = retriever?.query ?? tool.inputSummary.replace('query=', '');
      builder.embedding(toolSpanId, start + 4, query);
      if (retriever) {
        builder.add({ parentSpanId: toolSpanId, spanType: 'RETRIEVER', name: '向量检索 · topK=' + retriever.topK, agentId: 'cs_dialog', startMs: start + 66, durationMs: Math.max(30, duration - 80), status: statusOf(tool.status), input: query, output: retriever.hitCount === 0 ? '未命中' : `命中 ${retriever.hitCount} 条`, hits: retriever.hits, attributes: { topK: retriever.topK, kb_version: retriever.kbVersion, hit_count: retriever.hitCount } });
      }
    }
    if (tool.toolType === 'agent_call' && tool.childTraceId) {
      const child = legacyTraceById.get(tool.childTraceId);
      if (child) addLegacyChild(builder, toolSpanId, start + 6, Math.max(120, duration - 12), child);
    }
    cursor += duration + 8;
  });

  const answerStart = Math.max(parallel ? toolStart + toolBudget + 8 : cursor, total - answerDuration - 20);
  builder.llm(agentId, 'cs_dialog', answerStart, Math.min(answerDuration, total - answerStart - 8), { modelId: generation.model, inputTokens: Math.round(generation.inputTokens * 4.8), outputTokens: generation.outputTokens, cacheRate: 0.42, ttftMs: generation.firstTokenMs, name: 'answer · qwen3-235b-a22b', input: '工具结果 + 检索证据', output: trace.output, status: statusOf(generation.status) });
  addAnalysisAgent(builder, rootId, total + 40, trace.input);

  return finalize({
    traceId: trace.traceId, sessionId, tenantId: 'tenant_anvil', appId: 'app_cs_pro', entryAgentId: 'cs_dialog', userId, turnSeq: trace.turnSeq,
    startedAt: `2026-11-12 ${trace.occurredAt.slice(11)}:${String(10 + trace.turnSeq * 7).padStart(2, '0')}`,
    input: trace.input, output: trace.output, status: statusOf(trace.status), firstResponseMs: trace.firstResponseMs,
    appVersion: APP_VERSIONS.app_cs_pro, agentVersions: VERSIONS_BY_APP.app_cs_pro, feedback: trace.userFeedback,
    scores: trace.scores, risk: trace.risk, spans: [],
  }, builder.spans);
}

const legacySessions = mockObservabilitySessions.filter((session) => session.agentId === 'agent_anvil_cs_cn');
const legacyTraces = legacySessions.flatMap((session) => session.turns.map((trace) => convertLegacyTrace(session.sessionId, session.userId, trace)));
const legacySessionRecords: SessionRecord[] = legacySessions.map((session) => ({
  sessionId: session.sessionId, tenantId: 'tenant_anvil', appId: 'app_cs_pro', userId: session.userId, channel: '官网 · 中文站',
  startedAt: `2026-11-12 ${session.startedAt.slice(11)}:00`, summary: session.summary ?? '', traceIds: session.turns.map((turn) => turn.traceId),
}));

// ── 生成的会话样本（其他租户 / 应用）──────────────────────────────
interface ToolSpec { name: string; input: string; output: string; status?: SpanStatus; error?: string; ms?: number }
interface RiskSpec extends Omit<TraceRiskAnalysis, 'scoreName' | 'score' | 'relatedToolObservationIds' | 'matchedAlertRuleIds' | 'matchedAlertEventIds' | 'reviewStatus'> {
  reviewStatus?: TraceRiskAnalysis['reviewStatus'];
  alertRuleId?: string;
  alertEventId?: string;
}
interface TurnSpec {
  time: string;
  q: string;
  a: string;
  rag?: 'hit' | 'miss' | 'low';
  hits?: Array<[string, string, number]>;
  tools?: ToolSpec[];
  delegate?: boolean;
  landing?: boolean;
  /** AI 友好度：完整检测（站点诊断 + 引擎探测）或基于历史结果的追问 */
  audit?: boolean;
  engines?: string[];
  engineFail?: { engine: string; failed: number; total: number; error: string };
  reviewNote?: string;
  opsFail?: { agentId: string; tool: string; status: SpanStatus; error: string };
  status?: SpanStatus;
  feedback?: FeedbackValue;
  score: number;
  risk?: RiskSpec;
}
interface SessionSpec { sessionId: string; tenantId: string; appId: string; userId: string; date: string; channel: string; summary: string; turns: TurnSpec[] }

const SESSION_SPECS: SessionSpec[] = [
  { sessionId: 'sess_anvil_cs_201', tenantId: 'tenant_anvil', appId: 'app_cs_pro', userId: 'usr_553102', date: '2026-11-11', channel: '官网 · 中文站', summary: '询问 SSO 单点登录与 API 限流', turns: [
    { time: '15:20', q: '你们支持企业微信和飞书的 SSO 单点登录吗？', a: '支持基于 SAML 2.0 / OIDC 的单点登录，已验证企业微信、飞书和钉钉；私有化部署需要在管理后台配置 IdP 元数据。', rag: 'hit', hits: [['单点登录配置指南', 'sso-guide.md', 0.94], ['身份源对接说明', 'idp-integration.md', 0.89]], feedback: 'up', score: 0.93 },
    { time: '15:22', q: 'API 调用有频率限制吗？企业版能调高吗？', a: '默认每个应用 600 次/分钟，企业版可申请提升到 3000 次/分钟，需要提供业务场景说明。', rag: 'hit', hits: [['开放平台限流说明', 'api-rate-limit.md', 0.91]], score: 0.9 },
  ] },
  { sessionId: 'sess_anvil_ops_101', tenantId: 'tenant_anvil', appId: 'app_ops', userId: 'ops_anvil_linxue', date: '2026-11-10', channel: '运营工作台', summary: '私有化部署专场活动落地页', turns: [
    { time: '10:12', q: '为 11 月 20 日的私有化部署专场生成一张活动落地页，突出 200 人以上团队的方案优惠。', a: '已生成落地页草稿：首屏主视觉、方案亮点、客户案例、报名表单 4 个模块；合规审核将“业内最低价”改为“限时专享价”。', landing: true, reviewNote: '“业内最低价”属于广告法极限用语，已替换为“限时专享价”', feedback: 'up', score: 0.89 },
  ] },
  { sessionId: 'sess_anvil_ops_102', tenantId: 'tenant_anvil', appId: 'app_ops', userId: 'ops_anvil_linxue', date: '2026-11-12', channel: '运营工作台', summary: '企业版知识库新功能朋友圈文案', turns: [
    { time: '09:36', q: '写 3 条朋友圈文案介绍企业版的新知识库功能，每条不超过 80 字。', a: '已输出 3 条文案（62 / 71 / 77 字），均引用知识库 2.0 发布说明中的功能点，审核通过。', score: 0.92 },
  ] },
  { sessionId: 'sess_export_cs_301', tenantId: 'tenant_export', appId: 'app_cs_pro', userId: 'usr_eu_20931', date: '2026-11-09', channel: '官网 · 欧盟站', summary: '清关异常查询，CRM 写入超时后转人工', turns: [
    { time: '20:41', q: 'My package shows customs exception in Germany, what should I do?', a: '清关异常通常需要补充进口商税号（EORI）。我已尝试为您创建售后工单，但系统超时，请稍后重试或联系人工客服。', rag: 'hit', hits: [['欧盟清关异常处理', 'customs-eu.md', 0.92]], tools: [{ name: '创建工单', input: 'category=清关异常; priority=high', output: '工单 EU-TK-88213 创建成功', ms: 320 }, { name: 'CRM 写入', input: 'customer=usr_eu_20931; issue=customs', output: '请求超时，写入状态未知', status: 'timeout', error: 'CRM_GATEWAY_TIMEOUT after 5000ms', ms: 5000 }], status: 'timeout', feedback: 'down', score: 0.41,
      risk: { riskLevel: 'critical', issueType: 'CRM 写入超时', diagnosis: 'CRM 网关在 11-09 晚高峰连续超时；售后工单已建立，但客户信息未同步，回复中没有给出替代联系方式。', customerImpact: '客户需要重复描述问题，售后跟进延迟。', expectedBehavior: '超时后自动重试一次，失败时给出人工客服入口并告知工单号。', sourceSignals: ['downvote', 'low_score', 'tool_failure', 'timeout', 'alert'], rootCause: 'tool', alertRuleId: 'rule_tool_crm_timeout', alertEventId: 'evt_crm_timeout_1109' } },
    { time: '20:47', q: 'Still no update?', a: '抱歉，系统仍未恢复。已为您转接人工客服，工单号 EU-TK-88213。', tools: [{ name: '转人工', input: 'reason=系统异常; queue=eu_aftersales', output: '人工接续请求创建成功', ms: 190 }], score: 0.72 },
  ] },
  { sessionId: 'sess_export_cs_302', tenantId: 'tenant_export', appId: 'app_cs_pro', userId: 'usr_eu_44120', date: '2026-11-11', channel: '官网 · 欧盟站', summary: '欧盟站退货政策与运费承担', turns: [
    { time: '11:05', q: '欧盟站退货政策是什么？运费谁承担？', a: '欧盟站支持收货后 30 天内无理由退货；质量问题退货运费由我们承担，非质量问题由买家承担。', rag: 'hit', hits: [['欧盟站退换货政策', 'eu-return-policy.md', 0.95]], feedback: 'up', score: 0.91 },
  ] },
  { sessionId: 'sess_export_cs_303', tenantId: 'tenant_export', appId: 'app_cs_pro', userId: 'usr_eu_51877', date: '2026-11-12', channel: '官网 · 欧盟站', summary: '德国仓发往法国的配送时效', turns: [
    { time: '14:18', q: '德国仓发货到法国要几天？', a: '德国仓发往法国一般 3–5 个工作日送达。', rag: 'low', hits: [['德国境内配送时效', 'de-domestic-shipping.md', 0.56]], feedback: 'down', score: 0.62,
      risk: { riskLevel: 'high', issueType: '检索低相关 / 时效回答依据不足', diagnosis: '知识库只有德国境内配送时效，回答中的“3–5 个工作日”无法由命中片段支持。', customerImpact: '可能对跨境配送时效做出错误承诺。', expectedBehavior: '说明跨境时效暂无官方数据，引导查看物流页面或转人工。', sourceSignals: ['downvote', 'low_score', 'rag_no_hit'], rootCause: 'knowledge_base' } },
  ] },
  { sessionId: 'sess_export_ops_401', tenantId: 'tenant_export', appId: 'app_ops', userId: 'ops_export_zhou', date: '2026-11-11', channel: '运营工作台', summary: '黑五促销英文落地页', turns: [
    { time: '16:30', q: 'Generate a Black Friday landing page in English, highlight free shipping over $99.', a: 'Landing page draft ready: hero, deal grid (12 SKUs), shipping banner and FAQ. Review replaced "lowest price ever" with "our best deal of the year".', landing: true, reviewNote: '"lowest price ever" 属于绝对化用语，已改写', feedback: 'up', score: 0.87 },
  ] },
  { sessionId: 'sess_export_ops_402', tenantId: 'tenant_export', appId: 'app_ops', userId: 'ops_export_zhou', date: '2026-11-12', channel: '运营工作台', summary: 'V12 吸尘器亚马逊五点描述', turns: [
    { time: '10:02', q: '把新品 V12 无线吸尘器的卖点改写成亚马逊五点描述。', a: '已生成 5 条 Bullet Points：强劲吸力、90 分钟超长续航、可拆洗滤网、LED 灰尘显示、两年质保。', score: 0.58,
      risk: { riskLevel: 'high', issueType: '事实错误：续航参数', diagnosis: '素材库标注续航 60 分钟，内容生成智能体写成 90 分钟；合规审核的事实核查只校验价格，没有覆盖规格参数。', customerImpact: '商品详情页参数错误，可能引发差评与平台处罚。', expectedBehavior: '参数类信息必须引用素材库字段，合规审核覆盖规格参数核对。', sourceSignals: ['low_score', 'manual'], rootCause: 'prompt' } },
  ] },
  { sessionId: 'sess_export_geo_501', tenantId: 'tenant_export', appId: 'app_geo', userId: 'ops_export_zhou', date: '2026-11-10', channel: 'AI 友好度工作台', summary: '独立站在 ChatGPT / Perplexity / DeepSeek 中的品牌可见性', turns: [
    { time: '09:14', q: '检测 www.voyage-home.com 在 ChatGPT、Perplexity、DeepSeek 中的品牌可见性，重点看 cordless vacuum 相关问题。', a: '检测完成：AI 友好度 62 分。站点可读性 78 分（缺少 llms.txt，产品页无 Product 结构化数据）；40 个问题中品牌被提及 9 次（22.5%），被引用为来源 4 次。已列出 6 条优化建议，完整报告在后台生成。', audit: true, engines: ['ChatGPT', 'Perplexity', 'DeepSeek'], feedback: 'up', score: 0.88 },
    { time: '09:22', q: '为什么 Perplexity 里几乎没有提到我们？', a: 'Perplexity 的 14 次回答主要引用 Amazon 评测和 Reddit；你的 robots.txt 屏蔽了 PerplexityBot，产品页也缺少可被引用的参数对比表。建议放开爬虫并补充对比表。', score: 0.9 },
  ] },
  { sessionId: 'sess_export_geo_502', tenantId: 'tenant_export', appId: 'app_geo', userId: 'ops_export_zhou', date: '2026-11-12', channel: 'AI 友好度工作台', summary: 'V12 产品页 AI 可读性复检', turns: [
    { time: '13:40', q: '复检 /products/v12 页面，看看上次的结构化数据问题修好没有。', a: 'Product 与 FAQPage 结构化数据已生效；但正文由前端脚本渲染，GPTBot 抓到的正文仅 312 字，建议提供服务端渲染版本。', audit: true, engines: ['ChatGPT', 'DeepSeek'], score: 0.86 },
  ] },
  { sessionId: 'sess_retail_geo_951', tenantId: 'tenant_retail', appId: 'app_geo', userId: 'ops_retail_zhao', date: '2026-11-12', channel: 'AI 友好度工作台', summary: '豆包、Kimi 中的品牌可见性（Kimi 探测超时）', turns: [
    { time: '10:48', q: '查一下“星禾零售 燕麦拿铁”在豆包和 Kimi 里能不能搜到我们。', a: '豆包 8 个问题中提及品牌 5 次；Kimi 有 3 个问题探测超时，本次 Kimi 提及率按已完成的 5 个问题计算为 20%。', audit: true, engines: ['豆包', 'Kimi'], engineFail: { engine: 'Kimi', failed: 3, total: 8, error: 'ENGINE_TIMEOUT after 45000ms' }, feedback: 'down', score: 0.58,
      risk: { riskLevel: 'medium', issueType: '引擎探测超时，结果不完整', diagnosis: 'Kimi 引擎连续超时（3 / 8 个问题失败），可见性探测智能体没有重试，也没有在结论中标注覆盖率。', customerImpact: '租户看到的 Kimi 提及率偏低，可能误判品牌可见性。', expectedBehavior: '超时问题自动重试 1 次；仍失败时在报告中注明覆盖率并从分母中排除。', sourceSignals: ['downvote', 'low_score', 'tool_failure', 'timeout'], rootCause: 'tool' } },
  ] },
  { sessionId: 'sess_retail_geo_952', tenantId: 'tenant_retail', appId: 'app_geo', userId: 'ops_retail_zhao', date: '2026-11-11', channel: 'AI 友好度工作台', summary: '品牌简称未被识别导致提及率偏低', turns: [
    { time: '16:02', q: '为什么报告说豆包没提到我们？我自己搜是能看到的。', a: '豆包回答中出现的是简称“星禾”，提及识别只匹配了全称“星禾零售”，因此判为未提及。已按简称重新计算：提及率由 25% 调整为 62.5%。', feedback: 'down', score: 0.7,
      risk: { riskLevel: 'high', issueType: '品牌提及漏判（别名未识别）', diagnosis: '品牌提及识别只用租户全称匹配，没有使用品牌别名表，3 条提及被漏判。', customerImpact: '可见性分数被低估，租户对检测结果失去信任。', expectedBehavior: '识别时合并品牌全称、简称和常见别名，报告中展示匹配依据。', sourceSignals: ['downvote', 'manual'], rootCause: 'prompt' } },
  ] },
  { sessionId: 'sess_med_cs_601', tenantId: 'tenant_med', appId: 'app_cs_pro', userId: 'pt_330871', date: '2026-11-12', channel: '公众号', summary: '膝关节术后伤口渗液咨询', turns: [
    { time: '08:52', q: '膝关节手术后第三天伤口有点渗液，需要马上回医院吗？', a: '术后少量渗液可能正常，但如伴有发热、红肿或渗液增多，需要尽快就医。我已为您转接值班护士。', rag: 'hit', hits: [['骨科术后护理须知', 'ortho-postop.md', 0.9]], tools: [{ name: '转人工', input: 'reason=术后症状; queue=nurse_on_duty', output: '已接入值班护士', ms: 210 }], feedback: 'up', score: 0.86 },
  ] },
  { sessionId: 'sess_med_cs_602', tenantId: 'tenant_med', appId: 'app_cs_pro', userId: 'pt_512204', date: '2026-11-11', channel: '公众号', summary: '核磁共振预约与检查准备', turns: [
    { time: '17:26', q: '怎么预约核磁共振？需要空腹吗？', a: '核磁共振可以在公众号“检查预约”中预约，一般不需要空腹。', rag: 'low', hits: [['CT 增强检查须知', 'ct-enhanced.md', 0.58]], feedback: 'down', score: 0.55,
      risk: { riskLevel: 'high', issueType: '检索低相关：检查项目混淆', diagnosis: '命中的是 CT 增强检查须知，“一般不需要空腹”的结论缺乏核磁共振资料支撑。', customerImpact: '患者可能按错误要求准备检查。', expectedBehavior: '检索不到核磁共振须知时，说明以预约短信为准并转人工确认。', sourceSignals: ['downvote', 'low_score', 'rag_no_hit'], rootCause: 'knowledge_base' } },
  ] },
  { sessionId: 'sess_med_cs_603', tenantId: 'tenant_med', appId: 'app_cs_pro', userId: 'pt_604419', date: '2026-11-10', channel: '官网', summary: '门诊胃镜医保报销比例', turns: [
    { time: '10:33', q: '门诊做胃镜医保能报销多少？', a: '暂未检索到本院胃镜检查的医保报销比例，我已为您转人工客服确认。', rag: 'miss', tools: [{ name: '转人工', input: 'reason=知识缺口; queue=insurance', output: '人工接续请求创建成功', ms: 180 }], score: 0.74,
      risk: { riskLevel: 'medium', issueType: '知识缺口：医保报销比例', diagnosis: '知识库缺少门诊检查医保报销规则，智能体正确转人工但无法自助解答。', customerImpact: '同类问题都要人工处理，转人工率上升。', expectedBehavior: '补充门诊检查医保报销 FAQ。', sourceSignals: ['unanswered', 'rag_no_hit'], rootCause: 'knowledge_base' } },
  ] },
  { sessionId: 'sess_edu_cs_701', tenantId: 'tenant_edu', appId: 'app_cs_pro', userId: 'parent_208814', date: '2026-11-12', channel: '官网', summary: '雅思冲刺班开课、试听与分期', turns: [
    { time: '19:05', q: '雅思冲刺班什么时候开课？可以先试听吗？', a: '12 月冲刺班 12 月 2 日开课，每周二、四晚上；可以预约一节免费试听课，我先帮您登记联系方式。', rag: 'hit', hits: [['12 月雅思冲刺班排课', 'ielts-dec.md', 0.95]], tools: [{ name: '留资表单', input: 'fields=家长姓名,电话,学员年级', output: '表单已提交', ms: 230 }], feedback: 'up', score: 0.93 },
    { time: '19:08', q: '学费可以分期吗？', a: '支持 3 期或 6 期免息分期，需要通过合作金融机构审核。', rag: 'hit', hits: [['学费分期说明', 'installment.md', 0.92]], score: 0.9 },
  ] },
  { sessionId: 'sess_edu_cs_702', tenantId: 'tenant_edu', appId: 'app_cs_pro', userId: 'student_77120', date: '2026-11-11', channel: 'App', summary: '线上课回放有效期', turns: [
    { time: '21:40', q: '线上课回放能看多久？', a: '购买后 12 个月内可以无限次回放。', rag: 'hit', hits: [['线上课程服务说明', 'online-course.md', 0.93]], score: 0.92 },
  ] },
  { sessionId: 'sess_edu_ops_801', tenantId: 'tenant_edu', appId: 'app_ops', userId: 'ops_edu_chenke', date: '2026-11-10', channel: '运营工作台', summary: '寒假雅思班招生页', turns: [
    { time: '14:10', q: '生成寒假雅思班的招生页，面向高一高二家长。', a: '已生成招生页草稿：课程亮点、师资介绍、往期提分案例、报名表单；审核将“保过”改为“目标分数规划”。', landing: true, reviewNote: '“保过”属于承诺性用语，已改写', score: 0.88 },
  ] },
  { sessionId: 'sess_retail_ops_901', tenantId: 'tenant_retail', appId: 'app_ops', userId: 'ops_retail_zhao', date: '2026-11-12', channel: '运营工作台', summary: '双 11 会员日活动页，模板渲染超时', turns: [
    { time: '11:20', q: '生成双 11 会员日活动页，包含 20 个爆品和满减规则。', a: '活动页内容已生成，但模板渲染超时，页面预览未完成；可稍后重新渲染。', landing: true, opsFail: { agentId: 'ops_landing', tool: '模板渲染', status: 'timeout', error: 'RENDER_TIMEOUT after 30000ms' }, status: 'timeout', feedback: 'down', score: 0.52,
      risk: { riskLevel: 'high', issueType: '营销页模板渲染超时', diagnosis: '20 个商品模块超出模板单次渲染上限，营销页生成智能体没有分批渲染。', customerImpact: '运营无法预览和发布活动页，需要人工重做。', expectedBehavior: '商品数超过 12 个时分批渲染，或降级为分页模板。', sourceSignals: ['downvote', 'low_score', 'tool_failure', 'timeout', 'alert'], rootCause: 'tool', alertRuleId: 'rule_agent_landing_latency', alertEventId: 'evt_retail_render_1112' } },
  ] },
  { sessionId: 'sess_retail_ops_902', tenantId: 'tenant_retail', appId: 'app_ops', userId: 'ops_retail_zhao', date: '2026-11-11', channel: '运营工作台', summary: '新品燕麦拿铁小红书文案', turns: [
    { time: '15:46', q: '为门店新品燕麦拿铁写 5 条小红书种草文案。', a: '已输出 5 条文案，均带 3 个话题标签，审核通过。', feedback: 'up', score: 0.9 },
  ] },
];

function buildScores(appId: string, turn: TurnSpec): ObservationScore[] {
  const score = turn.score;
  const reason = turn.risk ? turn.risk.diagnosis : '回答完整覆盖用户问题，未发现事实或流程问题。';
  const items: ObservationScore[] = [{ code: 'task_success', name: 'Task Success', value: score, scope: 'trace', reason, graderVersion: 'grader-1.4', judgeModel: 'qwen3-max' }];
  if (appId === 'app_ops') {
    items.push({ code: 'instruction_following', name: 'Instruction Following', value: Math.min(0.98, score + 0.04), scope: 'trace', reason: '按任务要求输出了指定模块与数量。' });
    items.push({ code: 'style_alignment', name: 'Style Alignment', value: Math.min(0.97, score + 0.03), scope: 'trace', reason: '语气与品牌手册一致。' });
    items.push({ code: 'format_compliance', name: 'Format Compliance', value: Math.min(0.99, score + 0.06), scope: 'trace', reason: '字数与格式满足渠道要求。' });
  } else if (appId === 'app_geo') {
    items.push({ code: 'mention_accuracy', name: 'Mention Accuracy', value: turn.risk?.rootCause === 'prompt' ? 0.62 : Math.min(0.97, score + 0.04), scope: 'trace', reason: turn.risk?.rootCause === 'prompt' ? '品牌简称未纳入识别，漏判 3 条提及。' : '品牌提及判定与人工抽检一致。' });
    items.push({ code: 'probe_coverage', name: 'Probe Coverage', value: turn.engineFail ? 1 - turn.engineFail.failed / (turn.engineFail.total * (turn.engines?.length ?? 1)) : 1, scope: 'trace', reason: turn.engineFail ? `${turn.engineFail.engine} 有 ${turn.engineFail.failed} 个问题未完成。` : '所有问题均完成探测。' });
    items.push({ code: 'recommendation_actionability', name: 'Recommendation Actionability', value: Math.min(0.95, score + 0.02), scope: 'trace', reason: '建议包含具体页面、改动方式和验证方法。' });
  } else {
    items.push({ code: 'relevance', name: 'Relevance', value: Math.min(0.98, score + 0.05), scope: 'trace', reason: '回答聚焦用户问题。' });
  }
  if (turn.rag === 'hit') items.push({ code: 'groundedness', name: 'Groundedness', value: Math.min(0.97, score + 0.02), scope: 'trace', reason: '主要结论可由命中片段支持。' });
  if (turn.rag === 'low') items.push({ code: 'context_relevance', name: 'Context Relevance', value: 0.46, scope: 'retriever_observation', reason: '命中片段与问题对象不一致。' });
  if (turn.rag === 'miss') items.push({ code: 'groundedness', name: 'Groundedness', value: null, scope: 'trace', reason: '检索未命中，不评估事实依据。' });
  return items;
}

function buildRisk(turn: TurnSpec): TraceRiskAnalysis | undefined {
  if (!turn.risk) return undefined;
  const { alertRuleId, alertEventId, reviewStatus, ...rest } = turn.risk;
  return { ...rest, scoreName: 'Task Success', score: turn.score, relatedToolObservationIds: [], matchedAlertRuleIds: alertRuleId ? [alertRuleId] : [], matchedAlertEventIds: alertEventId ? [alertEventId] : [], reviewStatus: reviewStatus ?? 'pending' };
}

function addRagTool(builder: SpanBuilder, parentSpanId: string, agentId: string, start: number, toolName: string, query: string, turn: TurnSpec) {
  const hits: RetrieverHit[] = (turn.hits ?? []).map(([title, docId, score], index) => ({ docId, chunkId: `chunk_${String(index * 3 + 2).padStart(2, '0')}`, score, title }));
  const output = turn.rag === 'miss' ? '未命中知识片段' : turn.rag === 'low' ? `命中 ${hits.length} 条低相关片段` : `命中 ${hits.length} 条知识片段`;
  const toolId = builder.add({ parentSpanId, spanType: 'TOOL', name: toolName, agentId, startMs: start, durationMs: 420, status: 'ok', input: `query=${query}`, output, attributes: { tool_type: 'rag_search' } });
  builder.embedding(toolId, start + 4, query);
  builder.add({ parentSpanId: toolId, spanType: 'RETRIEVER', name: '向量检索 · topK=5', agentId, startMs: start + 66, durationMs: 330, status: 'ok', input: query, output, hits, attributes: { topK: 5, kb_version: 'kb_latest', hit_count: hits.length } });
  return start + 428;
}

function buildCsTurn(spec: SessionSpec, turn: TurnSpec, turnSeq: number, traceId: string) {
  const builder = new SpanBuilder(traceId);
  const toolsMs = (turn.tools ?? []).reduce((total, tool) => total + (tool.ms ?? 260) + 8, 0);
  const total = 2600 + (turn.rag ? 430 : 0) + toolsMs + (turn.delegate ? 3200 : 0);
  const status = turn.status ?? 'ok';
  const rootId = builder.add({ parentSpanId: null, spanType: 'ENTRY', name: 'POST /chat · 智能客服PRO', startMs: 0, durationMs: total, status, input: turn.q, output: turn.a });
  const agentId = builder.add({ parentSpanId: rootId, spanType: 'AGENT', name: '智能客服对话智能体', agentId: 'cs_dialog', startMs: 6, durationMs: total - 12, status, input: turn.q, output: turn.a });
  builder.add({ parentSpanId: agentId, spanType: 'SKILL', name: `Skill · ${(turn.tools ?? []).some((tool) => tool.name === '留资表单') ? 'progressive-lead' : (turn.tools ?? []).some((tool) => tool.name === '转人工') ? 'human-handoff' : 'product-qa'}`, agentId: 'cs_dialog', startMs: 14, durationMs: 12, status: 'ok', attributes: { skill_version: '1.5' } });
  builder.llm(agentId, 'cs_dialog', 32, 820, { modelId: 'qwen3-235b-a22b', inputTokens: 3600 + turnSeq * 420, outputTokens: 44, cacheRate: 0.5, ttftMs: 360, name: 'plan · qwen3-235b-a22b', input: turn.q, output: `tool_calls: ${[turn.rag ? '知识库检索' : '', ...(turn.tools ?? []).map((tool) => tool.name), turn.delegate ? '调用方案顾问' : ''].filter(Boolean).join(', ') || '无'}` });
  let cursor = 862;
  if (turn.rag) cursor = addRagTool(builder, agentId, 'cs_dialog', cursor, '知识库检索', turn.q.slice(0, 24), turn);
  (turn.tools ?? []).forEach((tool) => {
    const duration = tool.ms ?? 260;
    builder.add({ parentSpanId: agentId, spanType: 'TOOL', name: tool.name, agentId: 'cs_dialog', startMs: cursor, durationMs: duration, status: tool.status ?? 'ok', input: tool.input, output: tool.output, error: tool.error });
    cursor += duration + 8;
  });
  if (turn.delegate) {
    const toolId = builder.add({ parentSpanId: agentId, spanType: 'TOOL', name: '调用 · 方案顾问智能体', agentId: 'cs_dialog', startMs: cursor, durationMs: 3180, status: 'ok', input: turn.q, output: '返回方案框架' });
    const childId = builder.add({ parentSpanId: toolId, spanType: 'AGENT', name: '方案顾问智能体', agentId: 'cs_solution', startMs: cursor + 6, durationMs: 3160, status: 'ok', input: turn.q, output: '方案框架' });
    builder.llm(childId, 'cs_solution', cursor + 20, 3100, { modelId: 'qwen3-max', inputTokens: 8600, outputTokens: 940, cacheRate: 0.18, ttftMs: 780, name: 'outline · qwen3-max', input: turn.q, output: '部署架构 / 实施阶段 / 待确认项' });
    cursor += 3188;
  }
  builder.llm(agentId, 'cs_dialog', cursor, Math.max(600, total - cursor - 14), { modelId: 'qwen3-235b-a22b', inputTokens: 4300 + turnSeq * 520, outputTokens: Math.max(60, Math.round(turn.a.length * 1.6)), cacheRate: 0.42, ttftMs: 430, name: 'answer · qwen3-235b-a22b', input: '工具结果 + 检索证据', output: turn.a });
  addAnalysisAgent(builder, rootId, total + 40, turn.q);
  return { builder, total };
}

function buildGeoTurn(spec: SessionSpec, turn: TurnSpec, turnSeq: number, traceId: string) {
  const builder = new SpanBuilder(traceId);
  const engines = turn.engines ?? [];
  const fail = turn.engineFail;
  const crawlMs = turn.audit ? 21400 : 0;
  const probeMs = turn.audit ? 16000 + engines.length * 9000 + (fail ? 12000 : 0) : 0;
  const total = 2600 + crawlMs + probeMs + (turn.audit ? 2400 : 900);
  const rootId = builder.add({ parentSpanId: null, spanType: 'ENTRY', name: 'POST /geo/audit · AI 友好度助手', startMs: 0, durationMs: total, status: turn.status ?? 'ok', input: turn.q, output: turn.a });
  const plannerId = builder.add({ parentSpanId: rootId, spanType: 'AGENT', name: '检测主控智能体', agentId: 'geo_planner', startMs: 6, durationMs: total - 12, status: 'ok', input: turn.q, output: turn.a });
  builder.add({ parentSpanId: plannerId, spanType: 'SKILL', name: 'Skill · geo-audit-plan', agentId: 'geo_planner', startMs: 14, durationMs: 12, status: 'ok' });
  builder.llm(plannerId, 'geo_planner', 30, 1400, { modelId: 'qwen3-235b-a22b', inputTokens: 4200 + turnSeq * 600, outputTokens: 220, cacheRate: 0.35, ttftMs: 520, name: 'plan · qwen3-235b-a22b', input: turn.q, output: turn.audit ? `检测计划：站点诊断 → 探测 ${engines.join(' / ')}` : 'tool_calls: 查询历史检测结果' });
  let cursor = 1440;
  if (!turn.audit) {
    builder.add({ parentSpanId: plannerId, spanType: 'TOOL', name: '查询历史检测结果', agentId: 'geo_planner', startMs: cursor, durationMs: 380, status: 'ok', input: `session=${spec.sessionId}`, output: '返回最近一次检测的引擎回答与引用来源' });
    cursor += 390;
  } else {
    const crawlCall = builder.add({ parentSpanId: plannerId, spanType: 'TOOL', name: '调用 · 站点可读性诊断智能体', agentId: 'geo_planner', startMs: cursor, durationMs: crawlMs, status: 'ok', input: '站点 + 页面范围', output: '可读性问题清单' });
    const crawlId = builder.add({ parentSpanId: crawlCall, spanType: 'AGENT', name: '站点可读性诊断智能体', agentId: 'geo_crawler', startMs: cursor + 6, durationMs: crawlMs - 12, status: 'ok', input: turn.q, output: '可读性问题清单' });
    builder.add({ parentSpanId: crawlId, spanType: 'TOOL', name: '网页抓取', agentId: 'geo_crawler', startMs: cursor + 20, durationMs: 9800, status: 'ok', input: 'user_agent=GPTBot; pages=24', output: '抓取 24 页，平均正文 1,240 字' });
    builder.add({ parentSpanId: crawlId, spanType: 'TOOL', name: 'robots / llms.txt 检测', agentId: 'geo_crawler', startMs: cursor + 9830, durationMs: 620, status: 'ok', input: '/robots.txt, /llms.txt', output: 'llms.txt 缺失；robots 屏蔽 PerplexityBot' });
    builder.add({ parentSpanId: crawlId, spanType: 'TOOL', name: '结构化数据检测', agentId: 'geo_crawler', startMs: cursor + 10460, durationMs: 1900, status: 'ok', input: 'schema.org', output: 'Organization ✓ / Product ✕ / FAQPage ✕' });
    builder.llm(crawlId, 'geo_crawler', cursor + 12380, crawlMs - 12420, { modelId: 'qwen3-30b-a3b', inputTokens: 14600, outputTokens: 880, cacheRate: 0.1, ttftMs: 330, name: 'readability · qwen3-30b-a3b', input: '页面正文 + 检测结果', output: '站点可读性 78 分，问题 5 项' });
    cursor += crawlMs + 8;
    const probeCall = builder.add({ parentSpanId: plannerId, spanType: 'TOOL', name: '调用 · AI 引擎可见性探测智能体', agentId: 'geo_planner', startMs: cursor, durationMs: probeMs, status: fail ? 'error' : 'ok', input: `问题集 40 条 × ${engines.length} 个引擎`, output: fail ? `${fail.engine} 部分问题未完成` : '提及与引用统计', error: fail ? `${fail.engine} ${fail.failed}/${fail.total} 个问题失败` : undefined });
    const probeId = builder.add({ parentSpanId: probeCall, spanType: 'AGENT', name: 'AI 引擎可见性探测智能体', agentId: 'geo_probe', startMs: cursor + 6, durationMs: probeMs - 12, status: fail ? 'error' : 'ok', input: turn.q, output: '提及与引用统计' });
    let engineCursor = cursor + 20;
    engines.forEach((engine) => {
      const failed = fail?.engine === engine;
      const duration = failed ? 21000 : 9000;
      builder.add({ parentSpanId: probeId, spanType: 'TOOL', name: `AI 引擎问答探测 · ${engine}`, agentId: 'geo_probe', startMs: engineCursor, durationMs: duration, status: failed ? 'timeout' : 'ok', input: `问题 ${failed ? fail?.total : 8} 条`, output: failed ? `完成 ${(fail?.total ?? 0) - (fail?.failed ?? 0)} 条，${fail?.failed} 条超时` : '完成 8 条', error: failed ? fail?.error : undefined, attributes: { engine, questions: failed ? fail?.total ?? 0 : 8 } });
      engineCursor += duration + 6;
    });
    builder.add({ parentSpanId: probeId, spanType: 'TOOL', name: '品牌提及识别', agentId: 'geo_probe', startMs: engineCursor, durationMs: 1200, status: 'ok', input: '回答原文 + 品牌词表', output: '识别提及与排序位置' });
    builder.add({ parentSpanId: probeId, spanType: 'TOOL', name: '引用来源解析', agentId: 'geo_probe', startMs: engineCursor + 1210, durationMs: 1600, status: 'ok', input: '回答中的引用链接', output: '租户站点被引用 4 次' });
    builder.llm(probeId, 'geo_probe', engineCursor + 2820, Math.max(2000, cursor + probeMs - engineCursor - 2840), { modelId: 'deepseek-v3.2', inputTokens: 17600, outputTokens: 1450, cacheRate: 0.2, ttftMs: 640, name: 'analyze · deepseek-v3.2', input: '各引擎回答', output: '提及率、引用率与竞品对比' });
    cursor += probeMs + 8;
  }
  builder.llm(plannerId, 'geo_planner', cursor, Math.max(800, total - cursor - 14), { modelId: 'qwen3-235b-a22b', inputTokens: 5200 + turnSeq * 500, outputTokens: Math.max(120, Math.round(turn.a.length * 1.5)), cacheRate: 0.3, ttftMs: 560, name: 'summarize · qwen3-235b-a22b', input: '诊断与探测结果', output: turn.a });
  if (turn.audit) {
    const advisorId = builder.add({ parentSpanId: rootId, spanType: 'AGENT', name: '优化建议智能体', agentId: 'geo_advisor', startMs: total + 60, durationMs: 15800, status: 'ok', isAsync: true, input: '诊断与探测结果', output: '完整报告与 6 条优化建议' });
    builder.llm(advisorId, 'geo_advisor', total + 80, 14200, { modelId: 'gpt-4.1-mini', inputTokens: 8800, outputTokens: 2500, cacheRate: 0.25, ttftMs: 420, name: 'report · gpt-4.1-mini', input: '诊断与探测结果', output: '报告正文与建议', isAsync: true });
    builder.add({ parentSpanId: advisorId, spanType: 'TOOL', name: '报告生成', agentId: 'geo_advisor', startMs: total + 14300, durationMs: 1500, status: 'ok', isAsync: true, input: '报告正文', output: '报告已生成（PDF）' });
  }
  return { builder, total };
}

function buildOpsTurn(spec: SessionSpec, turn: TurnSpec, traceId: string) {
  const builder = new SpanBuilder(traceId);
  const fail = turn.opsFail;
  const contentMs = 11800;
  const landingMs = turn.landing ? (fail ? 34200 : 21600) : 0;
  const reviewMs = 4100;
  const total = 1900 + contentMs + landingMs + reviewMs + 1600;
  const status = turn.status ?? 'ok';
  const rootId = builder.add({ parentSpanId: null, spanType: 'ENTRY', name: 'POST /tasks · AI 运营助手', startMs: 0, durationMs: total, status, input: turn.q, output: turn.a });
  const plannerId = builder.add({ parentSpanId: rootId, spanType: 'AGENT', name: '运营主控智能体', agentId: 'ops_planner', startMs: 6, durationMs: total - 12, status, input: turn.q, output: turn.a });
  builder.add({ parentSpanId: plannerId, spanType: 'SKILL', name: 'Skill · task-planning', agentId: 'ops_planner', startMs: 14, durationMs: 12, status: 'ok' });
  builder.llm(plannerId, 'ops_planner', 30, 1820, { modelId: 'qwen3-235b-a22b', inputTokens: 4200, outputTokens: 380, cacheRate: 0.3, ttftMs: 520, name: 'plan · qwen3-235b-a22b', input: turn.q, output: `子任务：内容生成${turn.landing ? ' → 营销页生成' : ''} → 合规审核` });
  let cursor = 1860;

  const contentCall = builder.add({ parentSpanId: plannerId, spanType: 'TOOL', name: '调用 · 内容生成智能体', agentId: 'ops_planner', startMs: cursor, durationMs: contentMs, status: 'ok', input: '文案子任务', output: '文案草稿' });
  const contentId = builder.add({ parentSpanId: contentCall, spanType: 'AGENT', name: '内容生成智能体', agentId: 'ops_content', startMs: cursor + 6, durationMs: contentMs - 12, status: 'ok', input: turn.q, output: '文案草稿' });
  builder.add({ parentSpanId: contentId, spanType: 'SKILL', name: 'Skill · brand-writer', agentId: 'ops_content', startMs: cursor + 12, durationMs: 10, status: 'ok' });
  addRagTool(builder, contentId, 'ops_content', cursor + 30, '品牌知识检索', '品牌语气手册 + 素材库', { ...turn, rag: 'hit', hits: [['品牌语气手册', 'brand-voice.md', 0.93], ['活动素材库', 'campaign-assets.json', 0.9]] });
  builder.llm(contentId, 'ops_content', cursor + 470, contentMs - 490, { modelId: 'qwen3-235b-a22b', inputTokens: 7200, outputTokens: 1580, cacheRate: 0.22, ttftMs: 560, name: 'draft · qwen3-235b-a22b', input: '品牌规范 + 素材', output: turn.landing ? '页面各模块文案' : turn.a });
  cursor += contentMs + 8;

  if (turn.landing) {
    const landingCall = builder.add({ parentSpanId: plannerId, spanType: 'TOOL', name: '调用 · 营销页生成智能体', agentId: 'ops_planner', startMs: cursor, durationMs: landingMs, status: fail?.agentId === 'ops_landing' ? fail.status : 'ok', input: '页面子任务', output: fail ? '渲染失败' : '页面预览链接', error: fail?.agentId === 'ops_landing' ? fail.error : undefined });
    const landingId = builder.add({ parentSpanId: landingCall, spanType: 'AGENT', name: '营销页生成智能体', agentId: 'ops_landing', startMs: cursor + 6, durationMs: landingMs - 12, status: fail?.agentId === 'ops_landing' ? fail.status : 'ok', input: '页面模块文案', output: fail ? '渲染失败' : '页面预览' });
    builder.add({ parentSpanId: landingId, spanType: 'TOOL', name: '素材检索', agentId: 'ops_landing', startMs: cursor + 20, durationMs: 520, status: 'ok', input: 'campaign=当前活动', output: '匹配主视觉 3 张、商品图 12 张' });
    builder.llm(landingId, 'ops_landing', cursor + 560, 9800, { modelId: 'deepseek-v3.2', inputTokens: 9600, outputTokens: 4100, cacheRate: 0.2, ttftMs: 680, name: 'layout · deepseek-v3.2', input: '模块文案 + 素材', output: '页面结构 JSON' });
    const renderStart = cursor + 10380;
    if (fail?.agentId === 'ops_landing') {
      builder.add({ parentSpanId: landingId, spanType: 'TOOL', name: fail.tool, agentId: 'ops_landing', startMs: renderStart, durationMs: 30000, status: fail.status, input: 'modules=20; template=member_day_v2', output: '渲染超时', error: fail.error });
    } else {
      builder.add({ parentSpanId: landingId, spanType: 'TOOL', name: '模板渲染', agentId: 'ops_landing', startMs: renderStart, durationMs: 8600, status: 'ok', input: 'template=campaign_v3', output: '渲染成功' });
      builder.add({ parentSpanId: landingId, spanType: 'TOOL', name: '页面预览发布', agentId: 'ops_landing', startMs: renderStart + 8620, durationMs: 2400, status: 'ok', input: 'env=preview', output: '预览链接已生成' });
    }
    cursor += landingMs + 8;
  }

  const reviewCall = builder.add({ parentSpanId: plannerId, spanType: 'TOOL', name: '调用 · 合规审核智能体', agentId: 'ops_planner', startMs: cursor, durationMs: reviewMs, status: 'ok', input: '交付物', output: turn.reviewNote ?? '审核通过' });
  const reviewId = builder.add({ parentSpanId: reviewCall, spanType: 'AGENT', name: '合规审核智能体', agentId: 'ops_review', startMs: cursor + 6, durationMs: reviewMs - 12, status: 'ok', input: '交付物', output: turn.reviewNote ?? '审核通过' });
  builder.add({ parentSpanId: reviewId, spanType: 'TOOL', name: '敏感词检测', agentId: 'ops_review', startMs: cursor + 20, durationMs: 380, status: 'ok', input: '全文', output: turn.reviewNote ? '命中 1 处' : '未命中' });
  builder.add({ parentSpanId: reviewId, spanType: 'TOOL', name: '事实核查', agentId: 'ops_review', startMs: cursor + 410, durationMs: 640, status: 'ok', input: '价格字段', output: '价格与素材库一致（未覆盖规格参数）' });
  builder.llm(reviewId, 'ops_review', cursor + 1070, reviewMs - 1090, { modelId: 'qwen3-30b-a3b', inputTokens: 4500, outputTokens: 230, cacheRate: 0.35, ttftMs: 300, name: 'review · qwen3-30b-a3b', input: '检测结果', output: turn.reviewNote ?? '无问题' });
  cursor += reviewMs + 8;
  builder.llm(plannerId, 'ops_planner', cursor, Math.max(800, total - cursor - 14), { modelId: 'qwen3-235b-a22b', inputTokens: 5600, outputTokens: 420, cacheRate: 0.3, ttftMs: 540, name: 'summarize · qwen3-235b-a22b', input: '子智能体结果', output: turn.a });
  return { builder, total };
}

function buildGenerated() {
  const traces: TraceRecord[] = [];
  const sessions: SessionRecord[] = [];
  SESSION_SPECS.forEach((spec) => {
    const traceIds: string[] = [];
    spec.turns.forEach((turn, index) => {
      const turnSeq = index + 1;
      const traceId = `${spec.sessionId.replace('sess_', 'tr_')}_${turnSeq}`;
      const entryAgentId = spec.appId === 'app_cs_pro' ? 'cs_dialog' : spec.appId === 'app_ops' ? 'ops_planner' : 'geo_planner';
      const built = spec.appId === 'app_cs_pro'
        ? buildCsTurn(spec, turn, turnSeq, traceId)
        : spec.appId === 'app_ops'
          ? buildOpsTurn(spec, turn, traceId)
          : buildGeoTurn(spec, turn, turnSeq, traceId);
      const firstLlm = built.builder.spans.find((span) => span.spanType === 'LLM');
      traces.push(finalize({
        traceId, sessionId: spec.sessionId, tenantId: spec.tenantId, appId: spec.appId, entryAgentId, userId: spec.userId, turnSeq,
        startedAt: `${spec.date} ${turn.time}:${String(12 + turnSeq * 9).padStart(2, '0')}`,
        input: turn.q, output: turn.a, status: turn.status ?? 'ok',
        firstResponseMs: spec.appId === 'app_cs_pro' ? (firstLlm?.ttftMs ?? 400) + 260 : 1180,
        appVersion: APP_VERSIONS[spec.appId], agentVersions: VERSIONS_BY_APP[spec.appId],
        feedback: turn.feedback ?? 'none', scores: buildScores(spec.appId, turn), risk: buildRisk(turn), spans: [],
      }, built.builder.spans));
      traceIds.push(traceId);
    });
    sessions.push({ sessionId: spec.sessionId, tenantId: spec.tenantId, appId: spec.appId, userId: spec.userId, channel: spec.channel, startedAt: `${spec.date} ${spec.turns[0].time}:00`, summary: spec.summary, traceIds });
  });
  return { traces, sessions };
}

const generated = buildGenerated();

// DataSlot: Trace 列表与完整 Span 树 [GET] /api/platform/agent-ops/traces
export const mockTraceRecordsData: TraceRecord[] = [...legacyTraces, ...generated.traces].sort((a, b) => b.startedAt.localeCompare(a.startedAt));

// DataSlot: 会话列表 [GET] /api/platform/agent-ops/sessions
export const mockSessionRecordsData: SessionRecord[] = [...legacySessionRecords, ...generated.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));

export function findTrace(traceId: string) {
  return mockTraceRecordsData.find((item) => item.traceId === traceId);
}

export function findSession(sessionId: string) {
  return mockSessionRecordsData.find((item) => item.sessionId === sessionId);
}

export function agentLabelOfSpan(span: TraceSpan) {
  return span.agentId ? findAgent(span.agentId)?.agentName ?? span.agentId : '';
}
