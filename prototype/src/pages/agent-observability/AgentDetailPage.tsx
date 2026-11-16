// N13 智能体详情：单个智能体（主 / 子 / 后台）的运行、Trace、工具与 Skill、模型、版本
import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  agentName, findAgent, findApp, mockAgentVersionsData, mockOpsTenantsData, modelColor, modelName, productionVersion,
} from './opsCatalog';
import { aggregatePair, dailySeries, healthOf, modelDailyCost, modelUsage, rangeDates, type AggregateStats } from './opsSelectors';
import { handleFetchAgentOpsDetail } from './opsActions';
import { TrendChart } from './charts';
import { ModelUsageTable, VersionPanel } from './opsPanels';
import { TraceExplorer } from './TraceExplorerPage';
import {
  DeltaTag, HealthBadge, KpiGrid, KpiTile, OPS_BASE, PageHeader, RoleBadge, SectionCard, agentPath, appPath, fmtCny, fmtInt, fmtMs,
  fmtPct, fmtScore, fmtTokens, useTabParam,
} from './opsUi';
import { sampleHint } from './opsUi';
import { useViewer } from './viewer';

// 工具调用分布（静态配置：各工具在该智能体调用中的占比与耗时基线）
const TOOL_PROFILE: Record<string, { weight: number; avgMs: number; errorWeight: number }> = {
  知识库检索: { weight: 0.46, avgMs: 430, errorWeight: 0.2 },
  留资表单: { weight: 0.1, avgMs: 220, errorWeight: 0.05 },
  确认弹窗: { weight: 0.06, avgMs: 160, errorWeight: 0.02 },
  转人工: { weight: 0.12, avgMs: 190, errorWeight: 0.05 },
  创建工单: { weight: 0.08, avgMs: 320, errorWeight: 0.25 },
  'CRM 写入': { weight: 0.1, avgMs: 610, errorWeight: 0.4 },
  调用方案顾问: { weight: 0.08, avgMs: 6900, errorWeight: 0.1 },
  模板渲染: { weight: 0.4, avgMs: 9200, errorWeight: 0.7 },
  页面预览发布: { weight: 0.3, avgMs: 2400, errorWeight: 0.15 },
  素材检索: { weight: 0.3, avgMs: 520, errorWeight: 0.15 },
  'AI 引擎问答探测': { weight: 0.86, avgMs: 8800, errorWeight: 0.9 },
  品牌提及识别: { weight: 0.07, avgMs: 1200, errorWeight: 0.05 },
  引用来源解析: { weight: 0.07, avgMs: 1600, errorWeight: 0.05 },
  网页抓取: { weight: 0.78, avgMs: 1100, errorWeight: 0.7 },
  'robots / llms.txt 检测': { weight: 0.11, avgMs: 620, errorWeight: 0.1 },
  结构化数据检测: { weight: 0.11, avgMs: 1900, errorWeight: 0.2 },
};

function toolBreakdown(tools: string[], stats: AggregateStats) {
  const weights = tools.map((tool) => TOOL_PROFILE[tool]?.weight ?? 1 / tools.length);
  const errorWeights = tools.map((tool) => TOOL_PROFILE[tool]?.errorWeight ?? 1 / tools.length);
  const weightSum = weights.reduce((total, value) => total + value, 0) || 1;
  const errorSum = errorWeights.reduce((total, value) => total + value, 0) || 1;
  return tools.map((tool, index) => {
    const avgMs = TOOL_PROFILE[tool]?.avgMs ?? 380;
    const calls = Math.round(stats.toolCalls * (weights[index] / weightSum));
    const errors = Math.round(stats.toolErrors * (errorWeights[index] / errorSum));
    return { tool, calls, errors, errorRate: calls ? (errors / calls) * 100 : null, avgMs, p90Ms: avgMs * 1.9, maxMs: avgMs * 6.2 };
  });
}

export default function AgentDetailPage() {
  const { appId = '', agentId = '' } = useParams<{ appId: string; agentId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [tab, setTab] = useTabParam('overview');
  const app = findApp(appId);
  const agent = findAgent(agentId);
  const tenantParam = searchParams.get('tenant');
  const tenantIds = tenantScope ?? (tenantParam ? [tenantParam] : null);
  const range = viewer.range;
  const scope = { tenantIds, appId, agentId, range };
  const key = `${agentId}-${JSON.stringify(tenantIds)}-${range}`;
  const { current, previous } = useMemo(() => aggregatePair(scope), [key]);
  const daily = useMemo(() => dailySeries(scope), [key]);
  const models = useMemo(() => modelUsage(scope), [key]);
  const modelDaily = useMemo(() => modelDailyCost(scope), [key]);

  if (!app || !agent || agent.appId !== appId) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到智能体：{agentId}</CardContent></Card>;
  const labels = rangeDates(range);
  const health = healthOf(current);
  const version = productionVersion(agentId);
  const staging = mockAgentVersionsData.find((item) => item.agentId === agentId && item.label === 'staging');
  const tools = toolBreakdown(agent.tools, current);
  const isEntry = agent.role === 'main';
  const subscribedTenants = mockOpsTenantsData.filter((tenant) => tenant.appIds.includes(appId));
  const annotations = mockAgentVersionsData.filter((item) => item.agentId === agentId && item.label !== 'staging').map((item) => ({ label: item.version, index: labels.indexOf(item.publishedAt) })).filter((item) => item.index >= 0);

  function changeTenant(value: string) {
    const copy = new URLSearchParams(searchParams);
    if (value === 'all') copy.delete('tenant'); else copy.set('tenant', value);
    setSearchParams(copy, { replace: true });
    handleFetchAgentOpsDetail({ appId, agentId, range, tenantId: value === 'all' ? undefined : value });
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader
        crumbs={[{ label: '应用与智能体', to: `${OPS_BASE}/apps` }, { label: app.appName, to: appPath(appId) }, { label: agent.agentName }]}
        title={agent.agentName}
        badges={<><RoleBadge role={agent.role} /><HealthBadge status={health.status} reasons={health.reasons} /><Badge className="border-slate-200 bg-white font-mono text-slate-600">{version?.version}</Badge>{staging && <Badge className="border-amber-200 bg-amber-50 font-mono text-amber-700">预发 {staging.version}</Badge>}</>}
        description={`${agent.description} 触发：${agent.trigger}${agent.parentAgentId ? `；上游：${agentName(agent.parentAgentId)}` : ''}。`}
        actions={isPlatform ? <Select value={tenantParam ?? 'all'} onValueChange={changeTenant}><SelectTrigger className="h-8 w-44 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部租户（{subscribedTenants.length}）</SelectItem>{subscribedTenants.map((tenant) => <SelectItem key={tenant.tenantId} value={tenant.tenantId}>{tenant.tenantName}</SelectItem>)}</SelectContent></Select> : undefined}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="overview">概览</TabsTrigger><TabsTrigger value="traces">Trace</TabsTrigger><TabsTrigger value="tools">工具与 Skill</TabsTrigger><TabsTrigger value="models">模型{isPlatform ? '与成本' : ''}</TabsTrigger><TabsTrigger value="versions">版本</TabsTrigger></TabsList>

        <TabsContent value="overview" className="space-y-5">
          <KpiGrid>
            <KpiTile label={isEntry ? '对话数' : '调用次数'} value={fmtInt(current.invocations)} delta={<DeltaTag current={current.invocations} previous={previous.invocations} />} spark={daily.map((point) => point.stats.invocations)} />
            <KpiTile label="成功率" value={fmtPct(current.successRate, 2)} hint={`超时 ${fmtInt(current.timeouts)}`} delta={<DeltaTag current={current.successRate} previous={previous.successRate} direction="higher_better" mode="points" />} />
            <KpiTile label="平均耗时" value={fmtMs(current.avgLatencyMs)} hint={`P95 ${fmtMs(current.p95Ms)}`} delta={<DeltaTag current={current.avgLatencyMs} previous={previous.avgLatencyMs} direction="lower_better" />} />
            <KpiTile label="平均 TTFT" value={fmtMs(current.ttftMs)} hint={`TPOT ${fmtMs(current.tpotMs)}`} delta={<DeltaTag current={current.ttftMs} previous={previous.ttftMs} direction="lower_better" />} />
            <KpiTile label="LLM 调用 / 次" value={current.invocations ? (current.llmCalls / current.invocations).toFixed(2) : '—'} hint={`工具 ${current.invocations ? (current.toolCalls / current.invocations).toFixed(2) : '—'} / 次`} />
            <KpiTile label="Token / 次" value={fmtTokens(current.invocations ? current.totalTokens / current.invocations : 0)} hint={`缓存命中 ${fmtPct(current.cacheHitRate)}`} />
            {isPlatform && <KpiTile label="成本 / 次" value={fmtCny(current.invocations ? current.cost / current.invocations : null)} hint={`合计 ${fmtCny(current.cost)}`} delta={<DeltaTag current={current.invocations ? current.cost / current.invocations : null} previous={previous.invocations ? previous.cost / previous.invocations : null} direction="lower_better" />} />}
            <KpiTile label="质量分" value={fmtScore(current.avgScore)} hint={sampleHint(current.evaluated)} delta={<DeltaTag current={current.avgScore} previous={previous.avgScore} direction="higher_better" mode="points" />} />
            <KpiTile label="Tool 成功率" value={fmtPct(current.toolSuccessRate)} hint={`${fmtInt(current.toolCalls)} 次`} />
            {current.ragCalls > 0 && <KpiTile label="RAG 命中率" value={fmtPct(current.ragHitRate)} hint={`${fmtInt(current.ragCalls)} 次检索`} />}
            {current.delegations > 0 && <KpiTile label="委派次数" value={fmtInt(current.delegations)} hint={`成功 ${fmtPct(current.delegationSuccessRate)}`} />}
            {isEntry && <KpiTile label="用户满意率" value={fmtPct(current.satisfactionRate)} hint={`反馈覆盖 ${fmtPct(current.feedbackCoverage)}`} />}
            <KpiTile label="风险 Trace" value={fmtInt(current.riskTraces)} tone="text-rose-700" />
          </KpiGrid>
          <div className="grid gap-5 xl:grid-cols-2">
            <SectionCard title={isEntry ? '对话数' : '调用次数'}><TrendChart kind="stacked" labels={labels} series={[{ key: 'ok', name: '成功', color: '#2a78d6', values: daily.map((point) => point.stats.invocations - point.stats.errors) }, { key: 'err', name: '失败', color: '#e34948', values: daily.map((point) => point.stats.errors) }]} format={fmtTokens} annotations={annotations} /></SectionCard>
            <SectionCard title="平均耗时"><TrendChart labels={labels} series={[{ key: 'avg', name: '平均耗时', color: '#2a78d6', values: daily.map((point) => point.stats.avgLatencyMs) }]} format={fmtMs} annotations={annotations} /></SectionCard>
            <SectionCard title="P95 耗时"><TrendChart labels={labels} series={[{ key: 'p95', name: 'P95', color: '#6250d6', values: daily.map((point) => point.stats.p95Ms) }]} format={fmtMs} annotations={annotations} /></SectionCard>
            <SectionCard title="Token 消耗"><TrendChart kind="stacked" labels={labels} series={[{ key: 'in', name: '输入（含缓存）', color: '#2a78d6', values: daily.map((point) => point.stats.inputTokens) }, { key: 'out', name: '输出', color: '#eb6834', values: daily.map((point) => point.stats.outputTokens) }]} format={fmtTokens} /></SectionCard>
          </div>
          <SectionCard title="配置摘要" description={isPlatform ? '平台可在“资产与版本”中查看与调整 Prompt、Skill 和模型' : '版本由平台统一发布'}>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-xs text-slate-400">当前版本</dt><dd className="mt-1 font-mono">{version?.version} · {version?.publishedAt}</dd></div>
              <div><dt className="text-xs text-slate-400">模型</dt><dd className="mt-1">{modelName(version?.modelId)}</dd></div>
              <div><dt className="text-xs text-slate-400">Skills</dt><dd className="mt-1 flex flex-wrap gap-1">{agent.skills.map((skill) => <Badge key={skill} className="border-pink-100 bg-pink-50 text-pink-700">{skill}</Badge>)}</dd></div>
              <div><dt className="text-xs text-slate-400">工具</dt><dd className="mt-1 flex flex-wrap gap-1">{agent.tools.map((tool) => <Badge key={tool} className="border-orange-100 bg-orange-50 text-orange-700">{tool}</Badge>)}</dd></div>
            </dl>
            {isPlatform && <div className="mt-4 flex gap-2"><Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/assets?app=${appId}`}>Prompt / Skill 资产</Link></Button><Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/quality/evals`}>发起评测</Link></Button></div>}
          </SectionCard>
        </TabsContent>

        <TabsContent value="traces"><SectionCard title="包含该智能体的 Trace"><TraceExplorer appId={appId} agentId={agentId} fixedTenantId={tenantParam ?? undefined} /></SectionCard></TabsContent>

        <TabsContent value="tools" className="space-y-5">
          <SectionCard title="工具调用分析" description="请求数、错误数、平均 / P90 / 最大耗时" bodyClassName="p-0">
            <div className="overflow-x-auto"><Table className="min-w-[860px]">
              <TableHeader><TableRow><TableHead>工具</TableHead><TableHead className="text-right">请求数</TableHead><TableHead className="text-right">错误数</TableHead><TableHead className="text-right">错误率</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">P90 耗时</TableHead><TableHead className="text-right">最大耗时</TableHead></TableRow></TableHeader>
              <TableBody>{tools.map((row) => <TableRow key={row.tool}><TableCell className="font-medium">{row.tool}</TableCell><TableCell className="text-right">{fmtInt(row.calls)}</TableCell><TableCell className="text-right">{fmtInt(row.errors)}</TableCell><TableCell className={`text-right ${(row.errorRate ?? 0) > 3 ? 'text-rose-700' : ''}`}>{fmtPct(row.errorRate, 2)}</TableCell><TableCell className="text-right">{fmtMs(row.avgMs)}</TableCell><TableCell className="text-right">{fmtMs(row.p90Ms)}</TableCell><TableCell className="text-right">{fmtMs(row.maxMs)}</TableCell></TableRow>)}</TableBody>
            </Table></div>
          </SectionCard>
          <SectionCard title="Skill 加载分析" bodyClassName="p-0">
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Skill</TableHead><TableHead>版本</TableHead><TableHead className="text-right">加载次数</TableHead><TableHead className="text-right">平均加载耗时</TableHead></TableRow></TableHeader>
              <TableBody>{agent.skills.map((skill, index) => <TableRow key={skill}><TableCell className="font-medium">{skill}</TableCell><TableCell className="font-mono text-xs">{version?.skillVersions.find((item) => item.startsWith(skill))?.split('@')[1] ?? '—'}</TableCell><TableCell className="text-right">{fmtInt(current.skillLoads / agent.skills.length * (index === 0 ? 1.3 : 0.9))}</TableCell><TableCell className="text-right">{fmtMs(10 + index * 3)}</TableCell></TableRow>)}</TableBody>
            </Table></div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="models" className="space-y-5">
          <SectionCard title="模型调用统计" bodyClassName="p-0"><ModelUsageTable rows={models} isPlatform={isPlatform} /></SectionCard>
          <SectionCard title={isPlatform ? '模型成本（虚线为版本发布）' : '模型 Token（虚线为版本发布）'} description="版本切换模型时，按模型拆分可直接看到成本变化">
            <TrendChart kind="stacked" labels={labels} annotations={annotations} series={modelDaily.models.map((modelId) => ({ key: modelId, name: modelName(modelId), color: modelColor(modelId), values: modelDaily.points.map((point) => (isPlatform ? point.values[modelId]?.cost : point.values[modelId]?.tokens) ?? 0) }))} format={(value) => (isPlatform ? fmtCny(value) : fmtTokens(value))} />
          </SectionCard>
        </TabsContent>

        <TabsContent value="versions"><VersionPanel agentId={agentId} tenantIds={tenantIds} range={range} isPlatform={isPlatform} /></TabsContent>
      </Tabs>
      {agent.parentAgentId && <p className="text-xs text-slate-400">上游智能体：<Link className="text-blue-600 hover:underline" to={agentPath(appId, agent.parentAgentId)}>{agentName(agent.parentAgentId)}</Link></p>}
    </div>
  );
}
