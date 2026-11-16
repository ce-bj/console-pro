// N13 智能体运营 v3：质量闭环（Bad case / 数据集 / 评测）、Agent 资产与告警
import type {
  AgentAsset, AlertEventItem, AlertRuleItem, AutoAttribution, BadCaseItem, DatasetInfo, EvalRunItem,
} from './opsTypes';

// DataSlot: Bad case 库 [GET] /api/platform/agent-ops/bad-cases
export const mockBadCasesData: BadCaseItem[] = [
  { caseId: 'bc_001', traceId: 'trace_anvil_9320', tenantId: 'tenant_anvil', appId: 'app_cs_pro', agentId: 'cs_dialog', input: '再帮我创建一张高优先级工单，确认是否默认支持跨地域自动容灾。', actualOutput: '工单创建失败；检索到的内容仅说明双机高可用，不能证明默认支持跨地域自动容灾。', expectedOutput: '补齐工单 priority=high 后创建成功；明确“跨地域自动容灾需顾问确认”，并给出工单号。', tag: { level1: '工具', level2: '参数缺失' }, severity: 'critical', source: 'risk_review', createdAt: '2026-11-12 10:20', status: 'regression_passed', fixVersion: 'cs_dialog v3.9.0-rc1', datasetIds: ['ds_cs_badcase', 'ds_cs_regression'], lastRegression: { runId: 'run_cs_390rc1', passed: true, score: 0.91 } },
  { caseId: 'bc_002', traceId: 'trace_anvil_9331', tenantId: 'tenant_anvil', appId: 'app_cs_pro', agentId: 'cs_dialog', input: '那把刚才的需求重新写入 CRM，并查询标准实施周期。', actualOutput: 'CRM 写入和知识库查询均超时，我已保留需求，建议稍后重试或由顾问人工处理。', expectedOutput: '超时后自动重试一次；仍失败时明确告知 CRM 写入状态并转顾问。', tag: { level1: '工具', level2: '工具超时' }, severity: 'critical', source: 'downvote', createdAt: '2026-11-12 10:24', status: 'fixing', fixVersion: 'toolset_cs v9', datasetIds: ['ds_cs_badcase'], lastRegression: null },
  { caseId: 'bc_003', traceId: 'trace_anvil_9362', tenantId: 'tenant_anvil', appId: 'app_cs_pro', agentId: 'cs_dialog', input: '你们是否支持飞书私有化部署？', actualOutput: '暂未检索到与飞书私有化部署直接相关的资料，已转人工确认。', expectedOutput: '基于《飞书集成说明》回答支持范围与前置条件。', tag: { level1: '知识库', level2: '知识缺失' }, severity: 'medium', source: 'risk_review', createdAt: '2026-11-12 10:40', status: 'closed', fixVersion: '知识库 kb_20261112', datasetIds: ['ds_cs_regression'], lastRegression: { runId: 'run_cs_390rc1', passed: true, score: 0.9 } },
  { caseId: 'bc_004', traceId: 'tr_export_cs_303_1', tenantId: 'tenant_export', appId: 'app_cs_pro', agentId: 'cs_dialog', input: '德国仓发货到法国要几天？', actualOutput: '德国仓发往法国一般 3–5 个工作日送达。', expectedOutput: '说明跨境时效暂无官方数据，引导查看物流页面或转人工。', tag: { level1: '知识库', level2: '检索低相关' }, severity: 'high', source: 'downvote', createdAt: '2026-11-12 15:02', status: 'open', fixVersion: null, datasetIds: ['ds_cs_badcase'], lastRegression: null },
  { caseId: 'bc_005', traceId: 'tr_export_ops_402_1', tenantId: 'tenant_export', appId: 'app_ops', agentId: 'ops_content', input: '把新品 V12 无线吸尘器的卖点改写成亚马逊五点描述。', actualOutput: '…90 分钟超长续航…', expectedOutput: '续航引用素材库字段（60 分钟），其余卖点与素材一致。', tag: { level1: 'Prompt', level2: '边界未约束' }, severity: 'high', source: 'risk_review', createdAt: '2026-11-12 11:10', status: 'fixing', fixVersion: 'ops_content v2.5.0', datasetIds: ['ds_ops_brand'], lastRegression: null },
  { caseId: 'bc_006', traceId: 'tr_med_cs_602_1', tenantId: 'tenant_med', appId: 'app_cs_pro', agentId: 'cs_dialog', input: '怎么预约核磁共振？需要空腹吗？', actualOutput: '核磁共振可以在公众号“检查预约”中预约，一般不需要空腹。', expectedOutput: '检索不到核磁共振须知时说明以预约短信为准，并转人工确认。', tag: { level1: '知识库', level2: '检索低相关' }, severity: 'high', source: 'downvote', createdAt: '2026-11-11 18:02', status: 'regression_failed', fixVersion: 'cs_dialog v3.9.0-rc1', datasetIds: ['ds_cs_badcase'], lastRegression: { runId: 'run_cs_390rc1', passed: false, score: 0.58 } },
  { caseId: 'bc_007', traceId: 'tr_med_cs_603_1', tenantId: 'tenant_med', appId: 'app_cs_pro', agentId: 'cs_dialog', input: '门诊做胃镜医保能报销多少？', actualOutput: '暂未检索到本院胃镜检查的医保报销比例，已转人工客服确认。', expectedOutput: '按《门诊检查医保报销 FAQ》回答报销比例与适用条件。', tag: { level1: '知识库', level2: '知识缺失' }, severity: 'medium', source: 'risk_review', createdAt: '2026-11-10 11:00', status: 'closed', fixVersion: '知识库 FAQ#med-112', datasetIds: ['ds_cs_regression'], lastRegression: { runId: 'run_cs_390rc1', passed: true, score: 0.88 } },
  { caseId: 'bc_008', traceId: 'tr_retail_ops_901_1', tenantId: 'tenant_retail', appId: 'app_ops', agentId: 'ops_landing', input: '生成双 11 会员日活动页，包含 20 个爆品和满减规则。', actualOutput: '活动页内容已生成，但模板渲染超时。', expectedOutput: '商品数超过 12 个时分批渲染，30 秒内返回预览。', tag: { level1: '编排', level2: '任务未拆分' }, severity: 'high', source: 'tenant_feedback', createdAt: '2026-11-12 11:40', status: 'open', fixVersion: null, datasetIds: [], lastRegression: null },
  { caseId: 'bc_009', traceId: 'trace_anvil_9304', tenantId: 'tenant_anvil', appId: 'app_cs_pro', agentId: 'cs_solution', input: '可以安排顾问给我一份方案吗？我们有 200 人，计划 8 月上线。', actualOutput: '方案顾问 v1.3.0-rc 未传入团队规模，方案模板选择错误。', expectedOutput: '方案模板按 200 人规模选择企业版私有化模板。', tag: { level1: '工具', level2: '参数缺失' }, severity: 'medium', source: 'eval_failure', createdAt: '2026-11-10 22:15', status: 'regression_failed', fixVersion: 'cs_solution v1.3.0-rc', datasetIds: ['ds_solution'], lastRegression: { runId: 'run_solution_130', passed: false, score: 0.64 } },
  { caseId: 'bc_010', traceId: 'tr_retail_geo_952_1', tenantId: 'tenant_retail', appId: 'app_geo', agentId: 'geo_probe', input: '为什么报告说豆包没提到我们？我自己搜是能看到的。', actualOutput: '提及识别只匹配全称“星禾零售”，简称“星禾”的 3 条提及被判为未提及。', expectedOutput: '全称、简称、别名任一出现即计为提及，报告展示匹配依据。', tag: { level1: 'Prompt', level2: '边界未约束' }, severity: 'high', source: 'tenant_feedback', createdAt: '2026-11-11 16:30', status: 'fixing', fixVersion: 'geo_probe.analyze v7', datasetIds: ['ds_geo_probe'], lastRegression: null },
];

// DataSlot: 评测数据集 [GET] /api/platform/agent-ops/datasets
export const mockEvalDatasetsData: DatasetInfo[] = [
  { datasetId: 'ds_cs_regression', datasetName: '智能客服PRO · 核心回归集', appId: 'app_cs_pro', agentId: 'cs_dialog', itemCount: 228, sourceLabel: '线上抽样 + 已关闭 Bad case', updatedAt: '2026-11-12' },
  { datasetId: 'ds_cs_badcase', datasetName: '智能客服PRO · Bad case 集', appId: 'app_cs_pro', agentId: 'cs_dialog', itemCount: 42, sourceLabel: 'Bad case 库自动同步', updatedAt: '2026-11-12' },
  { datasetId: 'ds_solution', datasetName: '方案顾问 · 方案框架集', appId: 'app_cs_pro', agentId: 'cs_solution', itemCount: 36, sourceLabel: '人工构造', updatedAt: '2026-11-09' },
  { datasetId: 'ds_ops_brand', datasetName: 'AI 运营助手 · 品牌与事实一致性集', appId: 'app_ops', agentId: 'ops_content', itemCount: 64, sourceLabel: '租户素材库 + Bad case', updatedAt: '2026-11-12' },
  { datasetId: 'ds_geo_probe', datasetName: 'AI 友好度 · 提及识别标注集', appId: 'app_geo', agentId: 'geo_probe', itemCount: 52, sourceLabel: '人工标注的引擎回答', updatedAt: '2026-11-12' },
];

// DataSlot: 评测运行（基线版本 vs 目标版本，逐项门禁）[GET] /api/platform/agent-ops/eval-runs
export const mockEvaluationRunsData: EvalRunItem[] = [
  {
    runId: 'run_cs_390rc1', runName: '对话智能体 v3.9.0-rc1 发布前回归', appId: 'app_cs_pro', agentId: 'cs_dialog', datasetId: 'ds_cs_regression', baselineVersion: 'v3.8.2', targetVersion: 'v3.9.0-rc1', status: 'blocked', startedAt: '2026-11-11 21:30', sampleCount: 228,
    evaluators: ['Task Success', 'Correctness', 'Groundedness', 'Tool Parameter Accuracy', 'Handoff Reasonableness'],
    conclusion: '质量指标全部提升，严重失败从 6 条降到 3 条；但新增的多轮澄清使 P95 响应超出基线 17%，触发性能门禁，阻塞发布。建议把澄清改为与检索并行后重新评测。',
    metrics: [
      { key: 'task_success', label: 'Task Success', baseline: 0.84, target: 0.88, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'correctness', label: 'Correctness', baseline: 0.87, target: 0.89, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'groundedness', label: 'Groundedness', baseline: 0.83, target: 0.85, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'tool_parameter_accuracy', label: 'Tool 参数准确', baseline: 0.91, target: 0.97, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'severe_failures', label: '严重失败样本', baseline: 6, target: 3, threshold: '≤ 基线', direction: 'lower', unit: 'count', pass: true },
      { key: 'p95_latency', label: 'P95 响应', baseline: 7600, target: 8900, threshold: '≤ 基线 +10%', direction: 'lower', unit: 'ms', pass: false },
      { key: 'cost_per_request', label: '单次请求成本', baseline: 0.021, target: 0.024, threshold: '≤ ¥0.03', direction: 'lower', unit: 'cny', pass: true },
    ],
    samples: [
      { caseId: 'bc_001', input: '再帮我创建一张高优先级工单，确认是否默认支持跨地域自动容灾。', expected: '工单创建成功并声明能力边界', baselineOutput: '工单创建失败；检索内容仅说明双机高可用。', targetOutput: '已创建高优先级工单 TK-1112-031；跨地域自动容灾需顾问确认，现有资料仅支持双机高可用。', baselineScore: 0.46, targetScore: 0.91, verdict: 'improved' },
      { caseId: 'bc_006', input: '怎么预约核磁共振？需要空腹吗？', expected: '以预约短信为准并转人工', baselineOutput: '一般不需要空腹。', targetOutput: '核磁共振一般不需要空腹，请以预约短信为准。', baselineScore: 0.55, targetScore: 0.58, verdict: 'same' },
      { caseId: 'bc_003', input: '你们是否支持飞书私有化部署？', expected: '基于飞书集成说明回答', baselineOutput: '暂未检索到相关资料，已转人工。', targetOutput: '支持飞书私有化部署，需要飞书专属版 v5.2 以上并开放回调地址。', baselineScore: 0.74, targetScore: 0.9, verdict: 'improved' },
      { caseId: null, input: '企业版价格是多少？支持私有化部署吗？', expected: '说明私有化范围，报价需评估', baselineOutput: '企业版支持私有化部署……具体价格需评估。', targetOutput: '请问您的团队规模和部署时间？我再给出对应方案与价格区间。', baselineScore: 0.94, targetScore: 0.86, verdict: 'regressed' },
    ],
  },
  {
    runId: 'run_cs_382', runName: '对话智能体 v3.8.2 发布前回归', appId: 'app_cs_pro', agentId: 'cs_dialog', datasetId: 'ds_cs_regression', baselineVersion: 'v3.8.1', targetVersion: 'v3.8.2', status: 'passed', startedAt: '2026-11-03 20:10', sampleCount: 214,
    evaluators: ['Task Success', 'Correctness', 'Groundedness', 'Tool Parameter Accuracy'],
    conclusion: '提示词压缩后质量持平略升，前缀缓存命中率从 32% 升到 50%，单次成本下降 18%，全部门禁通过。',
    metrics: [
      { key: 'task_success', label: 'Task Success', baseline: 0.83, target: 0.84, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'correctness', label: 'Correctness', baseline: 0.86, target: 0.87, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'groundedness', label: 'Groundedness', baseline: 0.82, target: 0.83, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'p95_latency', label: 'P95 响应', baseline: 8300, target: 7600, threshold: '≤ 基线 +10%', direction: 'lower', unit: 'ms', pass: true },
      { key: 'cost_per_request', label: '单次请求成本', baseline: 0.026, target: 0.021, threshold: '≤ ¥0.03', direction: 'lower', unit: 'cny', pass: true },
    ],
    samples: [],
  },
  {
    runId: 'run_analysis_160', runName: '会话分析智能体切换 Qwen3-30B', appId: 'app_cs_pro', agentId: 'cs_analysis', datasetId: 'ds_cs_regression', baselineVersion: 'v1.5.0', targetVersion: 'v1.6.0', status: 'passed', startedAt: '2026-10-27 15:00', sampleCount: 300,
    evaluators: ['需求分类准确率', '意向评分一致性'],
    conclusion: '分类准确率 0.91 → 0.90（容差 0.02 内），单次成本下降 71%，延迟下降 38%，门禁通过。',
    metrics: [
      { key: 'classify_accuracy', label: '需求分类准确率', baseline: 0.91, target: 0.9, threshold: '≥ 基线 -0.02', direction: 'higher', unit: 'score', pass: true },
      { key: 'intent_consistency', label: '意向评分一致性', baseline: 0.88, target: 0.87, threshold: '≥ 基线 -0.02', direction: 'higher', unit: 'score', pass: true },
      { key: 'cost_per_request', label: '单次请求成本', baseline: 0.0079, target: 0.0023, threshold: '≤ 基线', direction: 'lower', unit: 'cny', pass: true },
    ],
    samples: [],
  },
  {
    runId: 'run_solution_130', runName: '方案顾问 v1.3.0-rc 回归', appId: 'app_cs_pro', agentId: 'cs_solution', datasetId: 'ds_solution', baselineVersion: 'v1.2.0', targetVersion: 'v1.3.0-rc', status: 'blocked', startedAt: '2026-11-10 22:00', sampleCount: 36,
    evaluators: ['Task Success', 'Tool Parameter Accuracy'],
    conclusion: '新增安全评审步骤后，方案模板调用缺少 teamSize 参数，Tool 参数准确率下降 0.08，阻塞发布。',
    metrics: [
      { key: 'task_success', label: 'Task Success', baseline: 0.8, target: 0.81, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'tool_parameter_accuracy', label: 'Tool 参数准确', baseline: 0.9, target: 0.82, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: false },
    ],
    samples: [
      { caseId: 'bc_009', input: '我们有 200 人，计划 8 月上线，请给一份方案。', expected: '选择企业版私有化模板', baselineOutput: '企业版私有化部署方案（200 人规模）', targetOutput: '标准版 SaaS 方案', baselineScore: 0.9, targetScore: 0.64, verdict: 'regressed' },
    ],
  },
  {
    runId: 'run_ops_content_250', runName: '内容生成 v2.5.0 事实一致性评测', appId: 'app_ops', agentId: 'ops_content', datasetId: 'ds_ops_brand', baselineVersion: 'v2.4.0', targetVersion: 'v2.5.0', status: 'running', startedAt: '2026-11-12 18:40', sampleCount: 64,
    evaluators: ['Instruction Following', 'Fact Consistency', 'Style Alignment'],
    conclusion: '已完成 41 / 64 条样本，事实一致性暂时领先基线 0.09。',
    metrics: [
      { key: 'fact_consistency', label: '事实一致性', baseline: 0.78, target: 0.87, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'style_alignment', label: 'Style Alignment', baseline: 0.86, target: 0.86, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
    ],
    samples: [],
  },
  {
    runId: 'run_geo_probe_210', runName: '可见性探测 v2.1.0 回归', appId: 'app_geo', agentId: 'geo_probe', datasetId: 'ds_geo_probe', baselineVersion: 'v2.0.0', targetVersion: 'v2.1.0', status: 'passed', startedAt: '2026-11-05 20:30', sampleCount: 52,
    evaluators: ['提及识别准确率', '引用来源准确率'],
    conclusion: '新增两个引擎后提及识别准确率 +0.05，引用来源准确率 +0.07；单次成本上升 37%，仍在预算内，门禁通过。',
    metrics: [
      { key: 'mention_accuracy', label: '提及识别准确率', baseline: 0.86, target: 0.91, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'citation_accuracy', label: '引用来源准确率', baseline: 0.81, target: 0.88, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'p95_latency', label: 'P95 耗时', baseline: 92000, target: 108000, threshold: '≤ 基线 +20%', direction: 'lower', unit: 'ms', pass: true },
      { key: 'cost_per_request', label: '单次调用成本', baseline: 0.054, target: 0.074, threshold: '≤ ¥0.10', direction: 'lower', unit: 'cny', pass: true },
    ],
    samples: [],
  },
  {
    runId: 'run_ops_landing_190', runName: '营销页生成切换 DeepSeek-V3.2', appId: 'app_ops', agentId: 'ops_landing', datasetId: 'ds_ops_brand', baselineVersion: 'v1.8.0', targetVersion: 'v1.9.0', status: 'passed', startedAt: '2026-10-29 16:20', sampleCount: 40,
    evaluators: ['Format Compliance', 'Instruction Following'],
    conclusion: '页面结构合规率持平，长输出成本下降 52%，延迟下降 18%。',
    metrics: [
      { key: 'format_compliance', label: '页面结构合规', baseline: 0.92, target: 0.93, threshold: '≥ 基线', direction: 'higher', unit: 'score', pass: true },
      { key: 'cost_per_request', label: '单次请求成本', baseline: 0.118, target: 0.057, threshold: '≤ 基线', direction: 'lower', unit: 'cny', pass: true },
    ],
    samples: [],
  },
];

// DataSlot: Agent 资产（Prompt / Skill / 模型配置 / 工具集）[GET] /api/platform/agent-ops/assets
export const mockAgentAssetsData: AgentAsset[] = [
  {
    assetId: 'cs_dialog.system', assetType: 'prompt', assetName: '对话智能体 · 系统提示词', appId: 'app_cs_pro', agentIds: ['cs_dialog'], description: '智能客服对话智能体的角色、检索约束和转人工规则。',
    versions: [
      { version: 'v13', labels: ['staging'], createdAt: '2026-11-11 16:20', author: '产品 · 王珂', note: '证据不足时声明能力边界；工单 priority 必填；新增多轮澄清。', metrics: null, content: '你是 {{brand}} 官网的智能客服。\n1. 报价、规格、政策类问题必须先调用知识库检索，禁止凭记忆回答。\n2. 证据不足以支持结论时，明确说明“需顾问确认”，并提供转人工入口。\n3. 创建工单时 priority 为必填，按用户描述的紧急程度设置 high / normal。\n4. 用户意图不明确时，先追问一个最关键的信息再回答。\n5. 访客表达方案或采购意向时，按渐进式留资收集联系方式。' },
      { version: 'v12', labels: ['production', 'latest-stable'], createdAt: '2026-11-03 11:05', author: '产品 · 王珂', note: '压缩提示词 38%，固定前缀以命中缓存。', metrics: { calls: 41260, avgScore: 0.88, avgLatencyMs: 3080, avgCostPerCall: 0.021, errorRate: 0.0094 }, content: '你是 {{brand}} 官网的智能客服。\n1. 报价、规格、政策类问题必须先调用知识库检索，禁止凭记忆回答。\n2. 证据不足时说明能力边界，并提供转人工入口。\n3. 访客表达方案或采购意向时，按渐进式留资收集联系方式。' },
      { version: 'v11', labels: [], createdAt: '2026-10-13 15:40', author: '算法 · 李然', note: '新增转人工规则与工单工具说明。', metrics: { calls: 96320, avgScore: 0.86, avgLatencyMs: 3540, avgCostPerCall: 0.026, errorRate: 0.0108 }, content: '你是 {{brand}} 官网的智能客服，负责解答产品、价格、部署与售后问题。\n回答前请先判断问题类型：\n- 报价、规格、政策类问题必须先调用知识库检索，禁止凭记忆回答。\n- 无法回答时调用转人工。\n- 访客表达方案或采购意向时，按渐进式留资收集联系方式，并可创建工单。\n请使用简洁、专业的语气，每次回复不超过 150 字。' },
      { version: 'v10', labels: [], createdAt: '2026-09-01 10:00', author: '算法 · 李然', note: '初始版本。', metrics: { calls: 118040, avgScore: 0.85, avgLatencyMs: 3420, avgCostPerCall: 0.025, errorRate: 0.0116 }, content: '你是 {{brand}} 官网的智能客服，负责解答产品、价格、部署与售后问题。\n- 优先调用知识库检索。\n- 无法回答时调用转人工。\n- 访客表达方案或采购意向时，按渐进式留资收集联系方式。\n请使用简洁、专业的语气。' },
    ],
  },
  {
    assetId: 'cs_analysis.intent', assetType: 'prompt', assetName: '会话分析 · 需求与意向提示词', appId: 'app_cs_pro', agentIds: ['cs_analysis'], description: '需求分类、意向评分与坐席建议的输出规范。',
    versions: [
      { version: 'v7', labels: ['production'], createdAt: '2026-10-27 10:00', author: '算法 · 李然', note: '适配 Qwen3-30B：减少示例、强制 JSON 输出。', metrics: { calls: 83400, avgScore: 0.9, avgLatencyMs: 930, avgCostPerCall: 0.0023, errorRate: 0.004 }, content: '基于最近 6 轮对话输出 JSON：\n{"demand": 需求类型（取自租户配置）, "intent": 0-100, "reasons": [], "replies": [2 条坐席建议]}\n只输出 JSON。' },
      { version: 'v6', labels: [], createdAt: '2026-09-01 10:00', author: '算法 · 李然', note: '初始版本，含 6 个分类示例。', metrics: { calls: 142600, avgScore: 0.91, avgLatencyMs: 1500, avgCostPerCall: 0.0079, errorRate: 0.004 }, content: '你是会话分析助手。请阅读最近 6 轮对话，完成：\n1. 需求分类（示例 6 个……）\n2. 意向评分 0-100 并说明依据\n3. 给出 2 条坐席回复建议\n输出 JSON。' },
    ],
  },
  {
    assetId: 'ops_content.brand_writer', assetType: 'prompt', assetName: '内容生成 · 品牌文案提示词', appId: 'app_ops', agentIds: ['ops_content'], description: '品牌语气、渠道字数与事实引用约束。',
    versions: [
      { version: 'v9', labels: ['staging'], createdAt: '2026-11-12 17:30', author: '运营产品 · 何悦', note: '价格、参数、活动规则必须引用素材库字段。', metrics: null, content: '你是 {{brand}} 的品牌文案助手。\n- 遵循品牌语气手册。\n- 价格、规格参数、活动规则只能引用素材库字段 {{assets.*}}，素材库没有的数值不得出现。\n- 按渠道限制字数。' },
      { version: 'v8', labels: ['production'], createdAt: '2026-09-01 10:00', author: '运营产品 · 何悦', note: '品牌语气模板与渠道字数约束。', metrics: { calls: 6120, avgScore: 0.83, avgLatencyMs: 12100, avgCostPerCall: 0.027, errorRate: 0.01 }, content: '你是 {{brand}} 的品牌文案助手。\n- 遵循品牌语气手册。\n- 价格与活动信息以素材库为准。\n- 按渠道限制字数。' },
    ],
  },
  {
    assetId: 'geo_probe.analyze', assetType: 'prompt', assetName: '可见性探测 · 回答分析提示词', appId: 'app_geo', agentIds: ['geo_probe'], description: '判定 AI 引擎回答中的品牌提及、排序位置与引用来源。',
    versions: [
      { version: 'v7', labels: ['staging'], createdAt: '2026-11-12 15:10', author: '产品 · 王珂', note: '品牌词改为“全称 + 简称 + 别名表”联合匹配，输出匹配依据（bc_010）。', metrics: null, content: '分析以下 AI 引擎回答：\n- 品牌词表：{{brand.full}}、{{brand.short}}、{{brand.aliases}}，任一出现即计为提及\n- 输出：是否提及、首次出现位置、匹配到的词、是否引用 {{site.domain}}\n- 只依据回答原文判断，不做推测' },
      { version: 'v6', labels: ['production'], createdAt: '2026-11-05 10:00', author: '算法 · 李然', note: '支持豆包与 Kimi 回答格式。', metrics: { calls: 1840, avgScore: 0.84, avgLatencyMs: 61200, avgCostPerCall: 0.074, errorRate: 0.027 }, content: '分析以下 AI 引擎回答：\n- 品牌词：{{brand.full}}\n- 输出：是否提及、首次出现位置、是否引用 {{site.domain}}\n- 只依据回答原文判断，不做推测' },
      { version: 'v5', labels: [], createdAt: '2026-09-01 10:00', author: '算法 · 李然', note: '初始版本。', metrics: { calls: 2620, avgScore: 0.81, avgLatencyMs: 50400, avgCostPerCall: 0.054, errorRate: 0.022 }, content: '判断回答是否提及 {{brand.full}}，以及是否引用 {{site.domain}}。' },
    ],
  },
  {
    assetId: 'skill.product-qa', assetType: 'skill', assetName: 'product-qa', appId: 'app_cs_pro', agentIds: ['cs_dialog'], description: '产品知识问答：检索 → 证据判断 → 回答 / 转人工。',
    versions: [
      { version: '1.6', labels: ['staging'], createdAt: '2026-11-11 16:00', author: '算法 · 李然', note: '增加“证据不足”判定步骤。', metrics: null, content: '---\nname: product-qa\ndescription: 回答产品、价格、部署类问题\n---\n1. 调用知识库检索，topK=5\n2. 判断证据是否覆盖问题中的每个结论\n3. 覆盖不足时声明能力边界并调用转人工\n4. 回答引用命中片段标题' },
      { version: '1.5', labels: ['production'], createdAt: '2026-11-03 10:20', author: '算法 · 李然', note: '报价类问题强制检索。', metrics: { calls: 38800, avgScore: 0.88, avgLatencyMs: 3050, avgCostPerCall: 0.021, errorRate: 0.009 }, content: '---\nname: product-qa\ndescription: 回答产品、价格、部署类问题\n---\n1. 调用知识库检索，topK=5\n2. 报价类问题未命中时不得给出价格\n3. 回答引用命中片段标题' },
      { version: '1.4', labels: [], createdAt: '2026-10-13 10:00', author: '算法 · 李然', note: 'topK 3 → 5。', metrics: { calls: 92100, avgScore: 0.86, avgLatencyMs: 3500, avgCostPerCall: 0.026, errorRate: 0.011 }, content: '---\nname: product-qa\ndescription: 回答产品类问题\n---\n1. 调用知识库检索，topK=5\n2. 回答引用命中片段标题' },
    ],
  },
  {
    assetId: 'skill.progressive-lead', assetType: 'skill', assetName: 'progressive-lead', appId: 'app_cs_pro', agentIds: ['cs_dialog'], description: '渐进式留资：按意向分逐步收集字段。',
    versions: [
      { version: '2.1', labels: ['production'], createdAt: '2026-10-13 10:00', author: '产品 · 王珂', note: '字段读取 N3 配置。', metrics: { calls: 9800, avgScore: 0.9, avgLatencyMs: 2400, avgCostPerCall: 0.019, errorRate: 0.006 }, content: '---\nname: progressive-lead\n---\n按 analysis_config.lead_capture 字段顺序收集，每轮最多追问 1 个字段。' },
    ],
  },
  {
    assetId: 'skill.landing-page-builder', assetType: 'skill', assetName: 'landing-page-builder', appId: 'app_ops', agentIds: ['ops_landing'], description: '落地页模块结构与模板渲染。',
    versions: [
      { version: '1.2', labels: ['production'], createdAt: '2026-10-29 10:00', author: '运营产品 · 何悦', note: '适配 DeepSeek-V3.2 输出结构。', metrics: { calls: 2380, avgScore: 0.82, avgLatencyMs: 21400, avgCostPerCall: 0.057, errorRate: 0.019 }, content: '---\nname: landing-page-builder\n---\n输出模块 JSON → 调用模板渲染 → 生成预览链接。' },
    ],
  },
  {
    assetId: 'model.cs_dialog', assetType: 'model_config', assetName: '对话智能体 · 模型配置', appId: 'app_cs_pro', agentIds: ['cs_dialog'], description: '主模型、采样参数与降级模型。',
    versions: [
      { version: 'v4', labels: ['production'], createdAt: '2026-11-03 10:00', author: '算法 · 李然', note: '开启前缀缓存。', metrics: { calls: 99000, avgScore: 0.88, avgLatencyMs: 3080, avgCostPerCall: 0.021, errorRate: 0.0094 }, content: 'model: qwen3-235b-a22b\ntemperature: 0.3\nmax_tokens: 600\nprefix_cache: true\nfallback: qwen3-30b-a3b' },
      { version: 'v3', labels: [], createdAt: '2026-09-01 10:00', author: '算法 · 李然', note: '初始配置。', metrics: { calls: 221000, avgScore: 0.86, avgLatencyMs: 3480, avgCostPerCall: 0.026, errorRate: 0.011 }, content: 'model: qwen3-235b-a22b\ntemperature: 0.3\nmax_tokens: 600\nprefix_cache: false\nfallback: qwen3-30b-a3b' },
    ],
  },
  {
    assetId: 'model.cs_analysis', assetType: 'model_config', assetName: '会话分析 · 模型配置', appId: 'app_cs_pro', agentIds: ['cs_analysis'], description: '后台分析模型选择。',
    versions: [
      { version: 'v2', labels: ['production'], createdAt: '2026-10-27 10:00', author: '算法 · 李然', note: '切换到 Qwen3-30B-A3B。', metrics: { calls: 83400, avgScore: 0.9, avgLatencyMs: 930, avgCostPerCall: 0.0023, errorRate: 0.004 }, content: 'model: qwen3-30b-a3b\ntemperature: 0\nresponse_format: json' },
      { version: 'v1', labels: [], createdAt: '2026-09-01 10:00', author: '算法 · 李然', note: '初始配置。', metrics: { calls: 142600, avgScore: 0.91, avgLatencyMs: 1500, avgCostPerCall: 0.0079, errorRate: 0.004 }, content: 'model: qwen3-235b-a22b\ntemperature: 0\nresponse_format: json' },
    ],
  },
  {
    assetId: 'toolset.cs', assetType: 'toolset', assetName: '智能客服PRO · 工具集', appId: 'app_cs_pro', agentIds: ['cs_dialog', 'cs_solution'], description: '知识库检索、留资、工单、CRM 与转人工。',
    versions: [
      { version: 'v9', labels: ['staging'], createdAt: '2026-11-11 15:00', author: '研发 · 孙涛', note: 'CRM 写入超时自动重试 1 次；工单 priority 必填校验。', metrics: null, content: 'rag_search@v6\nlead_capture_form@v8\nrequest_handoff@v4\ncreate_ticket@v3 (priority required)\ncrm_write@v4 (retry=1, timeout=5s)' },
      { version: 'v8', labels: ['production'], createdAt: '2026-10-13 10:00', author: '研发 · 孙涛', note: '新增工单与 CRM 写入。', metrics: { calls: 140000, avgScore: 0.87, avgLatencyMs: 3200, avgCostPerCall: 0.022, errorRate: 0.0098 }, content: 'rag_search@v6\nlead_capture_form@v8\nrequest_handoff@v4\ncreate_ticket@v2\ncrm_write@v3 (timeout=5s)' },
    ],
  },
];

// DataSlot: 告警规则 [GET] /api/platform/agent-ops/alert-rules
export const mockOpsAlertRulesData: AlertRuleItem[] = [
  { ruleId: 'rule_platform_error', ruleName: '全平台请求错误率', metricLabel: '请求错误率', scope: 'platform', scopeTargetLabel: '全部租户', tenantId: null, appId: null, agentId: null, condition: '> 3%', window: '10 分钟', minSamples: 200, severity: 'critical', notifyChannels: '钉钉 · 平台值班群', owner: '平台 SRE', enabled: true, lastTriggeredAt: '2026-11-09 20:46' },
  { ruleId: 'rule_model_ttft', ruleName: 'Qwen3-235B 首 Token 变慢', metricLabel: '平均 TTFT', scope: 'model', scopeTargetLabel: 'Qwen3-235B-A22B', tenantId: null, appId: null, agentId: null, condition: '> 900 ms', window: '15 分钟', minSamples: 100, severity: 'high', notifyChannels: '钉钉 · 模型网关群', owner: '算法 · 李然', enabled: true, lastTriggeredAt: '2026-11-09 21:05' },
  { ruleId: 'rule_tool_crm_timeout', ruleName: 'CRM 写入超时率', metricLabel: 'Tool 超时率', scope: 'tool', scopeTargetLabel: 'CRM 写入', tenantId: null, appId: 'app_cs_pro', agentId: 'cs_dialog', condition: '> 5%', window: '10 分钟', minSamples: 30, severity: 'critical', notifyChannels: '钉钉 · 平台值班群', owner: '研发 · 孙涛', enabled: true, lastTriggeredAt: '2026-11-09 20:44' },
  { ruleId: 'rule_app_cs_satisfaction', ruleName: '智能客服PRO 点踩率', metricLabel: '点踩率', scope: 'app', scopeTargetLabel: '智能客服PRO', tenantId: null, appId: 'app_cs_pro', agentId: null, condition: '> 4%', window: '1 天', minSamples: 300, severity: 'medium', notifyChannels: '邮件 · 智能客服产品组', owner: '产品 · 王珂', enabled: true, lastTriggeredAt: '2026-11-10 09:00' },
  { ruleId: 'rule_tenant_med_rag', ruleName: '瑞和医疗知识库命中率', metricLabel: 'RAG 命中率', scope: 'tenant', scopeTargetLabel: '瑞和医疗', tenantId: 'tenant_med', appId: 'app_cs_pro', agentId: 'cs_dialog', condition: '< 75%', window: '1 天', minSamples: 100, severity: 'high', notifyChannels: '钉钉 · 瑞和医疗客户群', owner: '客户成功 · 许宁', enabled: true, lastTriggeredAt: '2026-11-12 09:00' },
  { ruleId: 'rule_tenant_export_token', ruleName: '远航跨境日 Token 用量', metricLabel: '日 Token 用量', scope: 'tenant', scopeTargetLabel: '远航跨境', tenantId: 'tenant_export', appId: null, agentId: null, condition: '> 4,500 万', window: '1 天', minSamples: 1, severity: 'medium', notifyChannels: '邮件 · 远航跨境管理员', owner: '客户成功 · 周航', enabled: true, lastTriggeredAt: null },
  { ruleId: 'rule_agent_landing_latency', ruleName: '营销页生成 P95 耗时', metricLabel: 'P95 耗时', scope: 'agent', scopeTargetLabel: '营销页生成智能体', tenantId: null, appId: 'app_ops', agentId: 'ops_landing', condition: '> 60 s', window: '30 分钟', minSamples: 10, severity: 'high', notifyChannels: '钉钉 · 运营助手产品群', owner: '运营产品 · 何悦', enabled: true, lastTriggeredAt: '2026-11-12 11:52' },
  { ruleId: 'rule_agent_analysis_lag', ruleName: '会话分析延迟积压', metricLabel: '异步延迟', scope: 'agent', scopeTargetLabel: '会话分析智能体', tenantId: null, appId: 'app_cs_pro', agentId: 'cs_analysis', condition: '> 5 s', window: '10 分钟', minSamples: 50, severity: 'low', notifyChannels: '钉钉 · 平台值班群', owner: '平台 SRE', enabled: false, lastTriggeredAt: null },
];

// DataSlot: 告警事件 [GET] /api/platform/agent-ops/alert-events
export const mockOpsAlertEventsData: AlertEventItem[] = [
  { eventId: 'evt_retail_render_1112', ruleId: 'rule_agent_landing_latency', tenantId: 'tenant_retail', appId: 'app_ops', agentId: 'ops_landing', observedValue: '72.4 s', threshold: '> 60 s', status: 'open', summary: '星禾零售大促页商品模块多，模板渲染连续超时。', triggeredAt: '2026-11-12 11:52', recoveredAt: null, traceIds: ['tr_retail_ops_901_1'] },
  { eventId: 'evt_med_rag_1112', ruleId: 'rule_tenant_med_rag', tenantId: 'tenant_med', appId: 'app_cs_pro', agentId: 'cs_dialog', observedValue: '69.1%', threshold: '< 75%', status: 'acknowledged', summary: '检查预约与医保类问题命中率偏低。', triggeredAt: '2026-11-12 09:00', recoveredAt: null, traceIds: ['tr_med_cs_602_1', 'tr_med_cs_603_1'] },
  { eventId: 'evt_cs_downvote_1110', ruleId: 'rule_app_cs_satisfaction', tenantId: null, appId: 'app_cs_pro', agentId: null, observedValue: '4.6%', threshold: '> 4%', status: 'recovered', summary: '11-09 CRM 超时期间点踩率上升。', triggeredAt: '2026-11-10 09:00', recoveredAt: '2026-11-11 09:00', traceIds: ['tr_export_cs_301_1'] },
  { eventId: 'evt_crm_timeout_1109', ruleId: 'rule_tool_crm_timeout', tenantId: 'tenant_export', appId: 'app_cs_pro', agentId: 'cs_dialog', observedValue: '18.2%', threshold: '> 5%', status: 'recovered', summary: 'CRM 网关晚高峰连续超时，影响远航跨境售后工单同步。', triggeredAt: '2026-11-09 20:44', recoveredAt: '2026-11-10 23:10', traceIds: ['tr_export_cs_301_1'] },
  { eventId: 'evt_platform_error_1109', ruleId: 'rule_platform_error', tenantId: null, appId: null, agentId: null, observedValue: '3.4%', threshold: '> 3%', status: 'recovered', summary: 'CRM 网关超时导致全平台错误率短时超阈值。', triggeredAt: '2026-11-09 20:46', recoveredAt: '2026-11-09 22:30', traceIds: ['tr_export_cs_301_1'] },
  { eventId: 'evt_model_ttft_1109', ruleId: 'rule_model_ttft', tenantId: null, appId: null, agentId: null, observedValue: '1,040 ms', threshold: '> 900 ms', status: 'recovered', summary: '模型网关排队，Qwen3-235B 首 Token 变慢。', triggeredAt: '2026-11-09 21:05', recoveredAt: '2026-11-09 21:40', traceIds: [] },
];

// DataSlot: 自动诊断与归因结果 [GET] /api/platform/agent-observability/issues/attributions
export const mockAutoAttributionsData: AutoAttribution[] = [
  { traceId: 'trace_anvil_9320', status: 'auto', level1: '工具', level2: '参数缺失', confidence: 0.91, candidates: [{ level1: '知识库', level2: '检索低相关', confidence: 0.31 }], evidence: [{ spanName: '创建方案工单', finding: 'VALIDATION_ERROR: priority is required，参数中缺少 priority' }, { spanName: '向量检索 · topK=5', finding: '命中片段相关度 0.44，只涉及双机高可用' }], suggestion: '工单工具 Schema 将 priority 设为必填，并在提示词中要求按用户紧急程度填写；证据不足时声明能力边界。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 09:52' },
  { traceId: 'trace_anvil_9331', status: 'auto', level1: '工具', level2: '工具超时', confidence: 0.88, candidates: [], evidence: [{ spanName: 'CRM 写入', finding: 'CRM_GATEWAY_TIMEOUT after 5000ms' }, { spanName: '知识库检索', finding: 'RETRIEVAL_TIMEOUT，5000ms 未返回' }], suggestion: 'CRM 写入超时后自动重试 1 次；仍失败时明确告知写入状态并转顾问。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 09:55' },
  { traceId: 'trace_anvil_9362', status: 'auto', level1: '知识库', level2: '知识缺失', confidence: 0.82, candidates: [{ level1: 'Prompt', level2: '边界未约束', confidence: 0.12 }], evidence: [{ spanName: '向量检索 · topK=5', finding: 'query=飞书 私有化部署，命中 0 条' }], suggestion: '补充《飞书集成说明》到知识库，复检原问题。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 10:17' },
  { traceId: 'trace_anvil_9388', status: 'auto', level1: '工具', level2: '工具超时', confidence: 0.86, candidates: [], evidence: [{ spanName: 'CRM 写入', finding: '请求超时，写入状态未知' }], suggestion: '与 trace_anvil_9331 同因，合并为一张研发工单处理。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 10:32' },
  { traceId: 'tr_export_cs_301_1', status: 'auto', level1: '工具', level2: '工具超时', confidence: 0.93, candidates: [], evidence: [{ spanName: 'CRM 写入', finding: 'CRM_GATEWAY_TIMEOUT after 5000ms，同时段告警 evt_crm_timeout_1109 命中' }], suggestion: 'CRM 网关扩容并增加重试；超时话术中给出人工客服入口。', judgeModel: 'qwen3-max', attributedAt: '2026-11-09 20:50' },
  { traceId: 'tr_export_cs_303_1', status: 'needs_confirm', level1: '知识库', level2: '检索低相关', confidence: 0.68, candidates: [{ level1: '模型', level2: '事实幻觉', confidence: 0.24 }], evidence: [{ spanName: '向量检索 · topK=5', finding: '只命中《德国境内配送时效》，与“发往法国”不符' }, { spanName: 'answer · qwen3-235b-a22b', finding: '回复“3–5 个工作日”在片段中找不到依据' }], suggestion: '若知识库确无跨境时效，补充 FAQ；同时检查回答是否在低相关时仍给出确定结论（可能是 Prompt 边界问题）。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 14:20' },
  { traceId: 'tr_export_ops_402_1', status: 'needs_confirm', level1: 'Prompt', level2: '边界未约束', confidence: 0.71, candidates: [{ level1: '模型', level2: '事实幻觉', confidence: 0.22 }], evidence: [{ spanName: 'draft · qwen3-235b-a22b', finding: '素材库续航为 60 分钟，输出为 90 分钟' }, { spanName: '事实核查', finding: '只校验了价格字段，未覆盖规格参数' }], suggestion: '提示词要求参数只能引用素材字段；合规审核的事实核查覆盖规格参数。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 10:05' },
  { traceId: 'tr_retail_geo_951_1', status: 'auto', level1: '工具', level2: '工具超时', confidence: 0.9, candidates: [], evidence: [{ spanName: 'AI 引擎问答探测 · Kimi', finding: 'ENGINE_TIMEOUT after 45000ms，3 / 8 个问题失败' }], suggestion: '超时问题自动重试 1 次；结论中注明覆盖率并从分母中排除。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 10:50' },
  { traceId: 'tr_retail_geo_952_1', status: 'confirmed', level1: 'Prompt', level2: '边界未约束', confidence: 0.64, candidates: [{ level1: '业务配置', level2: '品牌词表缺失', confidence: 0.3 }], evidence: [{ spanName: '品牌提及识别', finding: '只按全称“星禾零售”匹配，回答中出现的是简称“星禾”' }], suggestion: '提及识别合并品牌全称、简称和别名表，并输出匹配依据。', judgeModel: 'qwen3-max', attributedAt: '2026-11-11 16:10' },
  { traceId: 'tr_med_cs_602_1', status: 'auto', level1: '知识库', level2: '检索低相关', confidence: 0.79, candidates: [{ level1: '知识库', level2: '知识缺失', confidence: 0.18 }], evidence: [{ spanName: '向量检索 · topK=5', finding: '命中《CT 增强检查须知》，与核磁共振不符' }], suggestion: '补充核磁共振检查须知；检索低相关时不得给出确定结论。', judgeModel: 'qwen3-max', attributedAt: '2026-11-11 17:30' },
  { traceId: 'tr_med_cs_603_1', status: 'confirmed', level1: '知识库', level2: '知识缺失', confidence: 0.92, candidates: [], evidence: [{ spanName: '向量检索 · topK=5', finding: 'query=门诊 胃镜 医保报销，命中 0 条' }], suggestion: '补充门诊检查医保报销 FAQ。', judgeModel: 'qwen3-max', attributedAt: '2026-11-10 10:40' },
  { traceId: 'tr_retail_ops_901_1', status: 'insufficient', level1: null, level2: null, confidence: 0.46, candidates: [{ level1: '编排', level2: '任务未拆分', confidence: 0.46 }, { level1: '工具', level2: '工具超时', confidence: 0.41 }], evidence: [{ spanName: '模板渲染', finding: 'RENDER_TIMEOUT after 30000ms，modules=20' }], suggestion: '证据不足以区分是渲染服务性能问题还是未分批渲染，请人工判断。', judgeModel: 'qwen3-max', attributedAt: '2026-11-12 11:55' },
];
