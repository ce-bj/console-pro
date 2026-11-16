// N13 智能体运营 v3：新增交互句柄（与 actions.ts 中沿用的句柄共用同一接口前缀）
import type { AlertScopeKind, AttributionTag, BadCaseStatus, RangeKey } from './opsTypes';

interface ScopeParams { range: RangeKey; tenantId?: string }

// ACTION: 获取运营总览（按应用 / 按租户聚合）[GET] /api/platform/agent-observability/overview
export function handleFetchOpsOverview(params: ScopeParams & { dimension: 'app' | 'tenant' }) {
  console.log('fetch ops overview', params);
}

// ACTION: 获取应用列表与聚合指标 [GET] /api/platform/agent-observability/apps
export function handleFetchApps(params: ScopeParams & { keyword?: string }) {
  console.log('fetch apps', params);
}

// ACTION: 获取应用详情（智能体拓扑、趋势、模型与成本）[GET] /api/platform/agent-observability/apps/{appId}
export function handleFetchAppDetail(params: ScopeParams & { appId: string }) {
  console.log('fetch app detail', params);
}

// ACTION: 获取智能体详情（运行、工具与 Skill、模型、版本）[GET] /api/platform/agent-observability/apps/{appId}/agents/{agentId}
export function handleFetchAgentOpsDetail(params: ScopeParams & { appId: string; agentId: string }) {
  console.log('fetch agent detail', params);
}

// ACTION: 获取租户列表与聚合指标 [GET] /api/platform/agent-observability/tenants
export function handleFetchOpsTenants(params: ScopeParams & { keyword?: string; status?: string; sortBy?: string }) {
  console.log('fetch tenants', params);
}

// ACTION: 搜索租户（名称 / 编码 / 行业 / 负责人 / 拼音模糊匹配，用于各页租户选择器）[GET] /api/platform/agent-observability/tenants/search
export function handleSearchTenants(params: { keyword: string; appId?: string; limit: number }) {
  console.log('search tenants', params);
}

// ACTION: 获取租户详情（已开通应用、成本与风险）[GET] /api/platform/agent-observability/tenants/{tenantId}
export function handleFetchOpsTenantDetail(params: ScopeParams & { tenantId: string }) {
  console.log('fetch tenant detail', params);
}

// ACTION: 获取会话列表 [GET] /api/platform/agent-observability/sessions
export function handleFetchSessions(params: ScopeParams & { appId?: string; agentId?: string; status?: string; feedback?: string; quality?: string; keyword?: string; page: number; pageSize: number }) {
  console.log('fetch sessions', params);
}

// ACTION: 获取 Trace 列表 [GET] /api/platform/agent-observability/traces
export function handleFetchTraces(params: ScopeParams & { appId?: string; agentId?: string; status?: string; feedback?: string; quality?: string; keyword?: string; page: number; pageSize: number }) {
  console.log('fetch traces', params);
}

// ACTION: 获取会话详情与全部轮次 [GET] /api/platform/agent-observability/sessions/{sessionId}
export function handleFetchSessionDetail(sessionId: string) {
  console.log('fetch session detail', sessionId);
}

// ACTION: 获取 Trace 完整 Span 树 [GET] /api/platform/agent-observability/traces/{traceId}
export function handleFetchTraceDetail(traceId: string) {
  console.log('fetch trace detail', traceId);
}

// ACTION: 获取 Token 与成本分析 [GET] /api/platform/agent-observability/cost
export function handleFetchCostAnalysis(params: ScopeParams & { appId?: string; groupBy: 'app' | 'tenant' | 'agent' | 'model' }) {
  console.log('fetch cost analysis', params);
}

// ACTION: 获取模型调用统计 [GET] /api/platform/agent-observability/models/usage
export function handleFetchModelUsage(params: ScopeParams & { appId?: string; agentId?: string }) {
  console.log('fetch model usage', params);
}

// ACTION: 导出成本账单 [POST] /api/platform/agent-observability/cost/export
export function handleExportCostReport(params: ScopeParams & { groupBy: 'app' | 'tenant' | 'agent' | 'model' }) {
  console.log('export cost report', params);
  alert('已提交导出任务，完成后发送到通知中心');
}

// ACTION: 获取问题样本（带风险分析的 Trace）[GET] /api/platform/agent-observability/issues
export function handleFetchIssues(params: ScopeParams & { appId?: string; riskLevel?: string; reviewStatus?: string; sourceSignal?: string; alertEventId?: string; keyword?: string }) {
  console.log('fetch issues', params);
}

// ACTION: 将 Trace 加入 Bad case 库（含归因标签与期望输出）[POST] /api/platform/agent-observability/bad-cases
export function handleCreateBadCase(form: { traceId: string; agentId: string; tag: AttributionTag; expectedOutput: string; datasetIds: string[] }) {
  console.log('create bad case', form);
}

// ACTION: 获取 Bad case 列表 [GET] /api/platform/agent-observability/bad-cases
export function handleFetchBadCases(params: ScopeParams & { appId?: string; status?: BadCaseStatus | 'all'; tagLevel1?: string; keyword?: string }) {
  console.log('fetch bad cases', params);
}

// ACTION: 更新 Bad case 状态与修复版本 [PATCH] /api/platform/agent-observability/bad-cases/{caseId}
export function handleUpdateBadCase(params: { caseId: string; status: BadCaseStatus; fixVersion?: string }) {
  console.log('update bad case', params);
}

// ACTION: 获取评测运行列表 [GET] /api/platform/agent-observability/eval-runs
export function handleFetchEvalRunList(params: { appId?: string; status?: string }) {
  console.log('fetch eval runs', params);
}

// ACTION: 获取评测运行详情（逐项门禁与逐条样本对比）[GET] /api/platform/agent-observability/eval-runs/{runId}
export function handleFetchEvalRunDetail(runId: string) {
  console.log('fetch eval run detail', runId);
}

// ACTION: 创建评测运行（数据集 × 基线版本 × 目标版本）[POST] /api/platform/agent-observability/eval-runs
export function handleCreateEvalRun(form: { agentId: string; datasetId: string; baselineVersion: string; targetVersion: string }) {
  console.log('create eval run', form);
}

// ACTION: 获取 Agent 资产列表 [GET] /api/platform/agent-observability/assets
export function handleFetchAssets(params: { assetType?: string; appId?: string; keyword?: string }) {
  console.log('fetch assets', params);
}

// ACTION: 获取资产版本详情 [GET] /api/platform/agent-observability/assets/{assetId}
export function handleFetchAssetDetail(assetId: string) {
  console.log('fetch asset detail', assetId);
}

// ACTION: 移动资产版本标签（发布到生产 / 预发、回滚）[PATCH] /api/platform/agent-observability/assets/{assetId}/labels
export function handleMoveAssetLabel(params: { assetId: string; label: string; version: string }) {
  console.log('move asset label', params);
}

// ACTION: 基于版本创建草稿 [POST] /api/platform/agent-observability/assets/{assetId}/versions
export function handleCreateAssetDraft(params: { assetId: string; fromVersion: string; content: string; note: string }) {
  console.log('create asset draft', params);
}

// ACTION: 获取告警规则与事件 [GET] /api/platform/agent-observability/alerts
export function handleFetchOpsAlerts(params: { tenantId?: string; scope?: AlertScopeKind | 'all'; eventStatus?: string }) {
  console.log('fetch alerts', params);
}

// ACTION: 新建告警规则（含级别，通知方式由级别策略决定）[POST] /api/platform/agent-observability/alert-rules
export function handleCreateOpsAlertRule(form: { ruleName: string; metricLabel: string; scope: AlertScopeKind; tenantId: string | null; appId: string | null; agentId: string | null; condition: string; window: string; severity: string; notifyChannels: string }) {
  console.log('create alert rule', form);
}

// ACTION: 提交问题样本处置（补充知识库 / 转 Bad case / 研发工单 / 通知租户 / 无需处理）[POST] /api/platform/agent-observability/issues/{traceId}/disposition
export function handleSubmitIssueDisposition(form: { traceId: string; dispositionType: string; assignee?: string; channels?: string[]; reason?: string }) {
  console.log('submit issue disposition', form);
}

// ACTION: 更新问题样本处置进度（进入验证 / 验证通过关闭 / 验证失败重新处置）[PATCH] /api/platform/agent-observability/issues/{traceId}/stage
export function handleUpdateIssueStage(params: { traceId: string; stage: 'verifying' | 'closed' | 'to_dispose'; note?: string }) {
  console.log('update issue stage', params);
}

// ACTION: 保存成本规则（缓存计费、分摊、外部调用费、汇率）[PUT] /api/platform/agent-observability/cost-rules
export function handleSaveCostRules(form: { effectiveFrom: string; cacheBilling: boolean; embeddingIncluded: boolean; backgroundToApp: boolean; billFailedCalls: boolean; externalFees: Array<{ feeId: string; priceCny: number }>; fxRates: Array<{ currency: string; rateToCny: number }> }) {
  console.log('save cost rules', form);
}

// ACTION: 新增模型价格版本 [POST] /api/platform/agent-observability/model-prices
export function handleSaveModelPrice(form: { modelId: string; effectiveFrom: string; currency: string; inputPricePerM: number; cachedPricePerM: number; outputPricePerM: number }) {
  console.log('save model price', form);
}

// ACTION: 按新规则试算成本 [POST] /api/platform/agent-observability/cost-rules/preview
export function handlePreviewCostRules(params: { range: RangeKey }) {
  console.log('preview cost rules', params);
}

// ACTION: 保存智能体选用的评分项（从评分标准库勾选 + 权重 + 抽样）[PUT] /api/platform/agent-observability/agent-evaluators/{agentId}
export function handleSaveAgentEvaluators(form: { agentId: string; minSamples: number; items: Array<{ code: string; weight: number; samplingRate: number | null }> }) {
  console.log('save agent evaluators', form);
}

// ACTION: 保存风险识别规则 [PUT] /api/platform/agent-observability/risk-rules
export function handleSaveRiskRules(form: { rules: Array<{ ruleId: string; level: string; enabled: boolean }> }) {
  console.log('save risk rules', form);
}

// ACTION: 确认或修改自动归因 [PATCH] /api/platform/agent-observability/issues/{traceId}/attribution
export function handleConfirmAttribution(params: { traceId: string; level1: string; level2: string; accepted: boolean }) {
  console.log('confirm attribution', params);
}

// ACTION: 保存发布门禁模板 [PUT] /api/platform/agent-observability/gate-templates/{templateId}
export function handleSaveGateTemplate(form: { templateId: string; datasetIds: string[]; keySamplePolicy: string; softFailPolicy: string; rules: Array<{ metric: string; comparator: string; value: number | null; hard: boolean; minSamples: number; enabled: boolean }> }) {
  console.log('save gate template', form);
}

// ACTION: 保存告警通知策略（级别 × 渠道 × 发送时机）[PUT] /api/platform/agent-observability/notify-policies
export function handleSaveNotifyPolicies(form: { policies: Array<{ level: string; wecom: boolean; email: boolean; timing: string; repeatMinutes: number | null; escalateMinutes: number | null; respectQuietHours: boolean }> }) {
  console.log('save notify policies', form);
}

// ACTION: 新增告警接收渠道（企业微信群机器人 / 邮件）[POST] /api/platform/agent-observability/notify-channels
export function handleSaveNotifyChannel(form: { channelType: 'wecom' | 'email'; channelName: string; target: string; tenantId: string | null }) {
  console.log('save notify channel', form);
}

// ACTION: 发送测试通知 [POST] /api/platform/agent-observability/notify-channels/{channelId}/test
export function handleTestNotifyChannel(channelId: string) {
  console.log('test notify channel', channelId);
  alert('测试消息已发送');
}
