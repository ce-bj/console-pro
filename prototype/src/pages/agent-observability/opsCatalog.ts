// N13 智能体运营 v3：目录类数据（租户、应用、智能体、模型、版本）与展示配置
import type {
  AgentInfo, AgentRole, AgentVersionInfo, AlertScopeKind, AppInfo, AttributionL1, BadCaseSource, BadCaseStatus,
  EvalRunStatus, GateStatus, ModelInfo, SpanType, TenantInfo, VersionLabel,
} from './opsTypes';

export const DATA_END_DATE = '2026-11-12';

// ── 配置常量（静态映射，不进 meta.json）───────────────────────────
// 分类色按固定顺序分配给实体（应用 / 模型），筛选不改变实体颜色
export const SERIES_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];

export const AGENT_ROLE_CONFIG: Record<AgentRole, { label: string; cls: string; hint: string }> = {
  main: { label: '主智能体', cls: 'border-blue-200 bg-blue-50 text-blue-700', hint: '应用入口，面向用户并负责分派' },
  sub: { label: '子智能体', cls: 'border-cyan-200 bg-cyan-50 text-cyan-700', hint: '由主智能体按需调用' },
  background: { label: '后台智能体', cls: 'border-violet-200 bg-violet-50 text-violet-700', hint: '每轮异步运行，不阻塞回复' },
};

export const VERSION_LABEL_CONFIG: Record<VersionLabel, { label: string; cls: string }> = {
  production: { label: '生产', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  staging: { label: '预发', cls: 'border-amber-200 bg-amber-50 text-amber-700' },
  archived: { label: '历史', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
};

export const GATE_STATUS_CONFIG: Record<GateStatus, { label: string; cls: string }> = {
  passed: { label: '门禁通过', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  blocked: { label: '门禁阻塞', cls: 'border-rose-200 bg-rose-50 text-rose-700' },
  running: { label: '评测中', cls: 'border-blue-200 bg-blue-50 text-blue-700' },
  not_run: { label: '未评测', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
};

export const EVAL_RUN_STATUS_CONFIG: Record<EvalRunStatus, { label: string; cls: string }> = {
  passed: { label: '通过', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  blocked: { label: '阻塞发布', cls: 'border-rose-200 bg-rose-50 text-rose-700' },
  running: { label: '运行中', cls: 'border-blue-200 bg-blue-50 text-blue-700' },
};

export const SPAN_TYPE_CONFIG: Record<SpanType, { label: string; cls: string; bar: string }> = {
  ENTRY: { label: 'ENTRY', cls: 'border-slate-300 bg-slate-100 text-slate-700', bar: '#64748b' },
  AGENT: { label: 'AGENT', cls: 'border-blue-200 bg-blue-50 text-blue-700', bar: '#2a78d6' },
  LLM: { label: 'LLM', cls: 'border-violet-200 bg-violet-50 text-violet-700', bar: '#6250d6' },
  TOOL: { label: 'TOOL', cls: 'border-orange-200 bg-orange-50 text-orange-700', bar: '#eb6834' },
  RETRIEVER: { label: 'RETRIEVER', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', bar: '#1baf7a' },
  EMBEDDING: { label: 'EMBEDDING', cls: 'border-teal-200 bg-teal-50 text-teal-700', bar: '#5eaaa8' },
  SKILL: { label: 'SKILL', cls: 'border-pink-200 bg-pink-50 text-pink-700', bar: '#e87ba4' },
};

/** 统一归因标签（两级）：质检、自动归因、Bad case、归因分析共用 */
export const ATTRIBUTION_TAXONOMY: Record<AttributionL1, string[]> = {
  知识库: ['知识缺失', '知识过期', '检索低相关', '切片不完整'],
  Prompt: ['指令冲突', '边界未约束', '输出格式不符', '上下文遗漏'],
  工具: ['参数缺失', '调用顺序错误', '工具超时', '工具不可用'],
  模型: ['事实幻觉', '指令遵循差', '推理错误'],
  编排: ['子智能体选择错误', '未委派', '重复调用', '任务未拆分', '结果未汇总'],
  业务配置: ['转人工规则', '留资字段配置', '品牌词表缺失', '坐席接待规则'],
};

export const BAD_CASE_STATUS_CONFIG: Record<BadCaseStatus, { label: string; cls: string }> = {
  open: { label: '待修复', cls: 'border-rose-200 bg-rose-50 text-rose-700' },
  fixing: { label: '修复中', cls: 'border-amber-200 bg-amber-50 text-amber-700' },
  regression_passed: { label: '回归通过', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  regression_failed: { label: '回归未通过', cls: 'border-rose-200 bg-rose-50 text-rose-700' },
  closed: { label: '已关闭', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
};

export const BAD_CASE_SOURCE_LABEL: Record<BadCaseSource, string> = {
  risk_review: '风险质检',
  downvote: '用户点踩',
  eval_failure: '评测失败',
  tenant_feedback: '租户反馈',
};

export const ALERT_SCOPE_CONFIG: Record<AlertScopeKind, { label: string; cls: string }> = {
  platform: { label: '全平台', cls: 'border-slate-300 bg-slate-100 text-slate-700' },
  tenant: { label: '租户', cls: 'border-violet-200 bg-violet-50 text-violet-700' },
  app: { label: '应用', cls: 'border-blue-200 bg-blue-50 text-blue-700' },
  agent: { label: '智能体', cls: 'border-cyan-200 bg-cyan-50 text-cyan-700' },
  tool: { label: '工具', cls: 'border-orange-200 bg-orange-50 text-orange-700' },
  model: { label: '模型', cls: 'border-pink-200 bg-pink-50 text-pink-700' },
};

// ── DataSlot: 租户目录 ──────────────────────────────────────────
export const mockOpsTenantsData: TenantInfo[] = [
  { tenantId: 'tenant_anvil', tenantName: 'Anvil 科技', industry: '制造 / B2B', plan: 'Enterprise', customerOwner: '林雪', onboardedAt: '2026-03-18', appIds: ['app_cs_pro', 'app_ops'] },
  { tenantId: 'tenant_export', tenantName: '远航跨境', industry: '跨境电商', plan: 'Enterprise', customerOwner: '周航', onboardedAt: '2026-02-09', appIds: ['app_cs_pro', 'app_ops', 'app_geo'] },
  { tenantId: 'tenant_med', tenantName: '瑞和医疗', industry: '医疗服务', plan: 'Pro', customerOwner: '许宁', onboardedAt: '2026-05-21', appIds: ['app_cs_pro'] },
  { tenantId: 'tenant_edu', tenantName: '北辰教育', industry: '教育培训', plan: 'Pro', customerOwner: '陈可', onboardedAt: '2026-04-02', appIds: ['app_cs_pro', 'app_ops'] },
  { tenantId: 'tenant_retail', tenantName: '星禾零售', industry: '零售连锁', plan: 'Standard', customerOwner: '赵一鸣', onboardedAt: '2026-08-15', appIds: ['app_ops', 'app_geo'] },
];

// ── DataSlot: 应用目录（平台产品，租户开通后获得应用实例）────────────
export const mockOpsAppsData: AppInfo[] = [
  {
    appId: 'app_cs_pro', appName: '智能客服PRO', category: '客户服务', currentVersion: 'r2026.11.04',
    description: '面向访客的多轮服务：知识问答、渐进式留资、转人工；会话分析智能体在后台给出需求分类、意向评分和坐席建议。',
    entryAgentId: 'cs_dialog', agentIds: ['cs_dialog', 'cs_analysis', 'cs_solution'],
    outcomeMetrics: [
      { key: 'resolved', label: '问题解决率', denominator: 'sessions' },
      { key: 'handoff', label: '转人工率', denominator: 'sessions' },
      { key: 'lead', label: '留资率', denominator: 'sessions' },
    ],
  },
  {
    appId: 'app_ops', appName: 'AI 运营助手', category: '内容运营', currentVersion: 'r2026.10.30',
    description: '运营主控智能体拆解任务，分派给营销页生成、内容生成与合规审核智能体，产出可发布的页面和文案。',
    entryAgentId: 'ops_planner', agentIds: ['ops_planner', 'ops_content', 'ops_landing', 'ops_review'],
    outcomeMetrics: [
      { key: 'adopted', label: '首稿采用率', denominator: 'sessions' },
      { key: 'published', label: '发布率', denominator: 'sessions' },
    ],
  },
  {
    appId: 'app_geo', appName: 'AI 友好度助手', category: 'AI 可见性（GEO）', currentVersion: 'r2026.11.06',
    description: '检测企业网站在 ChatGPT、Perplexity、DeepSeek、豆包、Kimi 等 AI 搜索中的可见性：站点可读性诊断、AI 引擎问答探测、品牌提及与引用分析，并在后台生成优化报告。',
    entryAgentId: 'geo_planner', agentIds: ['geo_planner', 'geo_crawler', 'geo_probe', 'geo_advisor'],
    outcomeMetrics: [
      { key: 'completed', label: '检测完成率', denominator: 'sessions' },
      { key: 'adopted', label: '建议采纳率', denominator: 'sessions' },
    ],
  },
];

// ── DataSlot: 智能体目录 ────────────────────────────────────────
export const mockOpsAgentsData: AgentInfo[] = [
  { agentId: 'cs_dialog', appId: 'app_cs_pro', agentName: '智能客服对话智能体', role: 'main', parentAgentId: null, description: '直接面向访客，负责问答、留资、确认弹窗和转人工。', trigger: '每轮用户消息', tools: ['知识库检索', '留资表单', '确认弹窗', '转人工', '创建工单', 'CRM 写入', '调用方案顾问'], skills: ['product-qa', 'progressive-lead', 'human-handoff', 'intent-analysis'], primaryModelId: 'qwen3-235b-a22b' },
  { agentId: 'cs_analysis', appId: 'app_cs_pro', agentName: '会话分析智能体', role: 'background', parentAgentId: 'cs_dialog', description: '每轮对话后异步运行，输出需求分类、意向评分和坐席回复建议。', trigger: '每轮回复完成后异步', tools: ['需求分类', '意向评分', '回复建议'], skills: ['demand-classify', 'intent-scoring'], primaryModelId: 'qwen3-30b-a3b' },
  { agentId: 'cs_solution', appId: 'app_cs_pro', agentName: '方案顾问智能体', role: 'sub', parentAgentId: 'cs_dialog', description: '处理私有化部署、集成与报价方案类复杂咨询。', trigger: '主智能体判定为方案类问题时调用', tools: ['知识库检索', '方案模板', '转方案顾问'], skills: ['solution-outline'], primaryModelId: 'qwen3-max' },
  { agentId: 'ops_planner', appId: 'app_ops', agentName: '运营主控智能体', role: 'main', parentAgentId: null, description: '理解运营需求、拆解任务并分派给子智能体，汇总交付物。', trigger: '每个运营任务', tools: ['调用内容生成', '调用营销页生成', '调用合规审核'], skills: ['task-planning'], primaryModelId: 'qwen3-235b-a22b' },
  { agentId: 'ops_content', appId: 'app_ops', agentName: '内容生成智能体', role: 'sub', parentAgentId: 'ops_planner', description: '按品牌规范生成文案、推文和商品描述。', trigger: '主控分派文案任务', tools: ['品牌知识检索', '敏感词检测'], skills: ['brand-writer'], primaryModelId: 'qwen3-235b-a22b' },
  { agentId: 'ops_landing', appId: 'app_ops', agentName: '营销页生成智能体', role: 'sub', parentAgentId: 'ops_planner', description: '生成活动落地页结构、模块文案并渲染预览。', trigger: '主控分派页面任务', tools: ['素材检索', '模板渲染', '页面预览发布'], skills: ['landing-page-builder'], primaryModelId: 'deepseek-v3.2' },
  { agentId: 'ops_review', appId: 'app_ops', agentName: '合规审核智能体', role: 'sub', parentAgentId: 'ops_planner', description: '检查广告法用语、事实与价格一致性。', trigger: '交付前审核', tools: ['敏感词检测', '事实核查'], skills: ['ad-compliance'], primaryModelId: 'qwen3-30b-a3b' },
  { agentId: 'geo_planner', appId: 'app_geo', agentName: '检测主控智能体', role: 'main', parentAgentId: null, description: '理解检测目标（站点、品牌词、问题集、目标引擎），编排诊断与探测，汇总 AI 友好度结论。', trigger: '每个检测任务或追问', tools: ['调用站点诊断', '调用可见性探测', '查询历史检测结果'], skills: ['geo-audit-plan'], primaryModelId: 'qwen3-235b-a22b' },
  { agentId: 'geo_crawler', appId: 'app_geo', agentName: '站点可读性诊断智能体', role: 'sub', parentAgentId: 'geo_planner', description: '以 AI 爬虫视角抓取站点，检查 robots / llms.txt、结构化数据、渲染方式与正文可读性。', trigger: '检测任务包含站点诊断时调用', tools: ['网页抓取', 'robots / llms.txt 检测', '结构化数据检测'], skills: ['site-readability'], primaryModelId: 'qwen3-30b-a3b' },
  { agentId: 'geo_probe', appId: 'app_geo', agentName: 'AI 引擎可见性探测智能体', role: 'sub', parentAgentId: 'geo_planner', description: '按问题集向多个 AI 引擎提问，识别品牌提及、排序位置与引用来源。', trigger: '检测任务包含引擎探测时调用', tools: ['AI 引擎问答探测', '品牌提及识别', '引用来源解析'], skills: ['engine-probe'], primaryModelId: 'deepseek-v3.2' },
  { agentId: 'geo_advisor', appId: 'app_geo', agentName: '优化建议智能体', role: 'background', parentAgentId: 'geo_planner', description: '检测完成后异步生成完整报告与按影响排序的优化建议。', trigger: '检测完成后异步', tools: ['报告生成', '建议优先级排序'], skills: ['geo-recommend'], primaryModelId: 'gpt-4.1-mini' },
];

// ── DataSlot: 模型目录与平台采购单价（单价仅平台可见）──────────────
export const mockModelCatalogData: ModelInfo[] = [
  { modelId: 'qwen3-235b-a22b', modelName: 'Qwen3-235B-A22B', provider: '阿里云百炼', modelType: 'chat', contextWindow: '128K', inputPricePerM: 2, outputPricePerM: 8, cachedPricePerM: 0.8 },
  { modelId: 'qwen3-30b-a3b', modelName: 'Qwen3-30B-A3B', provider: '阿里云百炼', modelType: 'chat', contextWindow: '128K', inputPricePerM: 0.75, outputPricePerM: 3, cachedPricePerM: 0.3 },
  { modelId: 'deepseek-v3.2', modelName: 'DeepSeek-V3.2', provider: 'DeepSeek', modelType: 'chat', contextWindow: '128K', inputPricePerM: 2, outputPricePerM: 3, cachedPricePerM: 0.2 },
  { modelId: 'qwen3-max', modelName: 'Qwen3-Max', provider: '阿里云百炼', modelType: 'reasoning', contextWindow: '256K', inputPricePerM: 6, outputPricePerM: 24, cachedPricePerM: 2.4 },
  { modelId: 'gpt-4.1-mini', modelName: 'GPT-4.1 mini', provider: 'Azure OpenAI', modelType: 'chat', contextWindow: '1M', inputPricePerM: 2.9, outputPricePerM: 11.6, cachedPricePerM: 0.72 },
  { modelId: 'text-embedding-v4', modelName: 'text-embedding-v4', provider: '阿里云百炼', modelType: 'embedding', contextWindow: '8K', inputPricePerM: 0.5, outputPricePerM: 0, cachedPricePerM: 0 },
];

// ── DataSlot: 智能体版本（Prompt / Skill / 模型 / 工具集的组合快照）──────
export const mockAgentVersionsData: AgentVersionInfo[] = [
  { agentId: 'cs_dialog', version: 'v3.7.4', label: 'archived', publishedAt: '2026-09-02', modelId: 'qwen3-235b-a22b', promptVersion: 'cs_dialog.system@v10', skillVersions: ['product-qa@1.3', 'progressive-lead@2.0'], toolsetVersion: 'toolset_cs@v7', changeSummary: '基线版本：知识问答 + 留资。', gate: 'passed', evalRunId: null },
  { agentId: 'cs_dialog', version: 'v3.8.1', label: 'archived', publishedAt: '2026-10-14', modelId: 'qwen3-235b-a22b', promptVersion: 'cs_dialog.system@v11', skillVersions: ['product-qa@1.4', 'progressive-lead@2.1', 'human-handoff@1.2'], toolsetVersion: 'toolset_cs@v8', changeSummary: '新增转人工 Skill 与工单工具；放宽检索 topK。', gate: 'passed', evalRunId: null },
  { agentId: 'cs_dialog', version: 'v3.8.2', label: 'production', publishedAt: '2026-11-04', modelId: 'qwen3-235b-a22b', promptVersion: 'cs_dialog.system@v12', skillVersions: ['product-qa@1.5', 'progressive-lead@2.1', 'human-handoff@1.2'], toolsetVersion: 'toolset_cs@v8', changeSummary: '压缩系统提示词并启用前缀缓存；报价类问题必须先检索再回答。', gate: 'passed', evalRunId: 'run_cs_382' },
  { agentId: 'cs_dialog', version: 'v3.9.0-rc1', label: 'staging', publishedAt: '2026-11-11', modelId: 'qwen3-235b-a22b', promptVersion: 'cs_dialog.system@v13', skillVersions: ['product-qa@1.6', 'progressive-lead@2.2', 'human-handoff@1.3'], toolsetVersion: 'toolset_cs@v9', changeSummary: '工单 priority 必填校验；证据不足时声明能力边界；新增多轮澄清。', gate: 'blocked', evalRunId: 'run_cs_390rc1' },
  { agentId: 'cs_analysis', version: 'v1.5.0', label: 'archived', publishedAt: '2026-09-01', modelId: 'qwen3-235b-a22b', promptVersion: 'cs_analysis.intent@v6', skillVersions: ['demand-classify@1.2', 'intent-scoring@1.1'], toolsetVersion: 'toolset_analysis@v3', changeSummary: '需求分类 + 意向评分 + 坐席建议。', gate: 'passed', evalRunId: null },
  { agentId: 'cs_analysis', version: 'v1.6.0', label: 'production', publishedAt: '2026-10-28', modelId: 'qwen3-30b-a3b', promptVersion: 'cs_analysis.intent@v7', skillVersions: ['demand-classify@1.3', 'intent-scoring@1.2'], toolsetVersion: 'toolset_analysis@v3', changeSummary: '模型切换为 Qwen3-30B-A3B，分类准确率持平，单次成本下降约 70%。', gate: 'passed', evalRunId: 'run_analysis_160' },
  { agentId: 'cs_solution', version: 'v1.2.0', label: 'production', publishedAt: '2026-09-01', modelId: 'qwen3-max', promptVersion: 'cs_solution.system@v5', skillVersions: ['solution-outline@1.0'], toolsetVersion: 'toolset_solution@v3', changeSummary: '私有化部署方案框架输出。', gate: 'passed', evalRunId: null },
  { agentId: 'cs_solution', version: 'v1.3.0-rc', label: 'staging', publishedAt: '2026-11-10', modelId: 'qwen3-max', promptVersion: 'cs_solution.system@v6', skillVersions: ['solution-outline@1.1'], toolsetVersion: 'toolset_solution@v4', changeSummary: '新增安全评审步骤与工单联动。', gate: 'blocked', evalRunId: 'run_solution_130' },
  { agentId: 'ops_planner', version: 'v2.1.0', label: 'production', publishedAt: '2026-09-01', modelId: 'qwen3-235b-a22b', promptVersion: 'ops_planner.system@v4', skillVersions: ['task-planning@1.1'], toolsetVersion: 'toolset_ops@v5', changeSummary: '支持页面 + 文案组合任务分派。', gate: 'passed', evalRunId: null },
  { agentId: 'ops_content', version: 'v2.4.0', label: 'production', publishedAt: '2026-09-01', modelId: 'qwen3-235b-a22b', promptVersion: 'ops_content.brand_writer@v8', skillVersions: ['brand-writer@2.0'], toolsetVersion: 'toolset_ops@v5', changeSummary: '品牌语气模板与渠道字数约束。', gate: 'passed', evalRunId: null },
  { agentId: 'ops_content', version: 'v2.5.0', label: 'staging', publishedAt: '2026-11-12', modelId: 'qwen3-235b-a22b', promptVersion: 'ops_content.brand_writer@v9', skillVersions: ['brand-writer@2.1'], toolsetVersion: 'toolset_ops@v6', changeSummary: '价格与活动信息必须引用素材库，禁止自行生成。', gate: 'running', evalRunId: 'run_ops_content_250' },
  { agentId: 'ops_landing', version: 'v1.8.0', label: 'archived', publishedAt: '2026-09-01', modelId: 'qwen3-235b-a22b', promptVersion: 'ops_landing.builder@v3', skillVersions: ['landing-page-builder@1.0'], toolsetVersion: 'toolset_ops@v5', changeSummary: '模块化落地页生成。', gate: 'passed', evalRunId: null },
  { agentId: 'ops_landing', version: 'v1.9.0', label: 'production', publishedAt: '2026-10-30', modelId: 'deepseek-v3.2', promptVersion: 'ops_landing.builder@v4', skillVersions: ['landing-page-builder@1.2'], toolsetVersion: 'toolset_ops@v5', changeSummary: '切换 DeepSeek-V3.2 生成页面结构，长输出成本下降。', gate: 'passed', evalRunId: 'run_ops_landing_190' },
  { agentId: 'ops_review', version: 'v1.1.0', label: 'production', publishedAt: '2026-09-01', modelId: 'qwen3-30b-a3b', promptVersion: 'ops_review.compliance@v3', skillVersions: ['ad-compliance@1.1'], toolsetVersion: 'toolset_ops@v5', changeSummary: '广告法极限词与价格一致性检查。', gate: 'passed', evalRunId: null },
  { agentId: 'geo_planner', version: 'v1.2.0', label: 'production', publishedAt: '2026-09-01', modelId: 'qwen3-235b-a22b', promptVersion: 'geo_planner.system@v4', skillVersions: ['geo-audit-plan@1.1'], toolsetVersion: 'toolset_geo@v3', changeSummary: '按“站点可读性 → 引擎探测 → 优化建议”三阶段编排。', gate: 'passed', evalRunId: null },
  { agentId: 'geo_crawler', version: 'v1.4.0', label: 'production', publishedAt: '2026-09-01', modelId: 'qwen3-30b-a3b', promptVersion: 'geo_crawler.readability@v3', skillVersions: ['site-readability@1.4'], toolsetVersion: 'toolset_geo@v3', changeSummary: '支持 llms.txt 与 JS 渲染正文对比。', gate: 'passed', evalRunId: null },
  { agentId: 'geo_probe', version: 'v2.0.0', label: 'archived', publishedAt: '2026-09-01', modelId: 'deepseek-v3.2', promptVersion: 'geo_probe.analyze@v5', skillVersions: ['engine-probe@2.0'], toolsetVersion: 'toolset_geo@v3', changeSummary: '支持 ChatGPT、Perplexity、DeepSeek 三个引擎，问题集 20 条。', gate: 'passed', evalRunId: null },
  { agentId: 'geo_probe', version: 'v2.1.0', label: 'production', publishedAt: '2026-11-06', modelId: 'deepseek-v3.2', promptVersion: 'geo_probe.analyze@v6', skillVersions: ['engine-probe@2.1'], toolsetVersion: 'toolset_geo@v4', changeSummary: '新增豆包与 Kimi 引擎，问题集扩到 40 条；提及识别准确率提升，单次成本上升。', gate: 'passed', evalRunId: 'run_geo_probe_210' },
  { agentId: 'geo_advisor', version: 'v1.0.3', label: 'production', publishedAt: '2026-09-01', modelId: 'gpt-4.1-mini', promptVersion: 'geo_advisor.report@v2', skillVersions: ['geo-recommend@1.0'], toolsetVersion: 'toolset_geo@v3', changeSummary: '报告与按影响排序的优化建议。', gate: 'passed', evalRunId: null },
];

// ── 目录查找工具 ───────────────────────────────────────────────
const tenantMap = new Map(mockOpsTenantsData.map((item) => [item.tenantId, item]));
const appMap = new Map(mockOpsAppsData.map((item) => [item.appId, item]));
const agentMap = new Map(mockOpsAgentsData.map((item) => [item.agentId, item]));
const modelMap = new Map(mockModelCatalogData.map((item) => [item.modelId, item]));

export const findTenant = (tenantId: string) => tenantMap.get(tenantId);
export const findApp = (appId: string) => appMap.get(appId);
export const findAgent = (agentId: string) => agentMap.get(agentId);
export const findModel = (modelId: string) => modelMap.get(modelId);
export const tenantName = (tenantId: string | null | undefined) => (tenantId ? tenantMap.get(tenantId)?.tenantName ?? tenantId : '—');
export const appName = (appId: string | null | undefined) => (appId ? appMap.get(appId)?.appName ?? appId : '—');
export const agentName = (agentId: string | null | undefined) => (agentId ? agentMap.get(agentId)?.agentName ?? agentId : '—');
export const modelName = (modelId: string | null | undefined) => (modelId ? modelMap.get(modelId)?.modelName ?? modelId : '—');

export function appColor(appId: string) {
  return SERIES_COLORS[Math.max(0, mockOpsAppsData.findIndex((item) => item.appId === appId)) % SERIES_COLORS.length];
}

export function modelColor(modelId: string) {
  return SERIES_COLORS[Math.max(0, mockModelCatalogData.findIndex((item) => item.modelId === modelId)) % SERIES_COLORS.length];
}

export function tenantColor(tenantId: string) {
  return SERIES_COLORS[Math.max(0, mockOpsTenantsData.findIndex((item) => item.tenantId === tenantId)) % SERIES_COLORS.length];
}

export function agentVersions(agentId: string) {
  return mockAgentVersionsData.filter((item) => item.agentId === agentId).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export function productionVersion(agentId: string) {
  return agentVersions(agentId).find((item) => item.label === 'production') ?? agentVersions(agentId)[0];
}

/** 某天生效的生产版本（预发版本不承接线上流量） */
export function versionOnDate(agentId: string, date: string) {
  const released = mockAgentVersionsData
    .filter((item) => item.agentId === agentId && item.label !== 'staging')
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  let active = released[0];
  for (const item of released) if (item.publishedAt <= date) active = item;
  return active;
}

export function agentsOfApp(appId: string) {
  const app = findApp(appId);
  return (app?.agentIds ?? []).map((id) => agentMap.get(id)).filter((item): item is AgentInfo => Boolean(item));
}

export function modelCost(modelId: string, inputTokens: number, outputTokens: number, cachedTokens: number) {
  const model = modelMap.get(modelId);
  if (!model) return 0;
  return ((inputTokens - cachedTokens) * model.inputPricePerM + cachedTokens * model.cachedPricePerM + outputTokens * model.outputPricePerM) / 1_000_000;
}
