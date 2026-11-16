// N13 应用详情：应用级分析（主智能体 + 子智能体 + 后台智能体）
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ATTRIBUTION_TAXONOMY, BAD_CASE_STATUS_CONFIG, SERIES_COLORS, agentName, agentsOfApp, findAgent, findApp, mockOpsTenantsData,
  modelName, productionVersion,
} from './opsCatalog';
import { mockBadCasesData } from './opsQuality';
import { mockTraceRecordsData } from './opsTraces';
import { aggregatePair, dailySeries, groupBy, healthOf, modelUsage, rangeDates, type AggregateStats } from './opsSelectors';
import { handleFetchAppDetail } from './opsActions';
import { RankBars, ShareBar, TrendChart } from './charts';
import { IssueTable, ModelUsageTable, VersionPanel } from './opsPanels';
import { TraceExplorer } from './TraceExplorerPage';
import {
  DeltaTag, HealthBadge, KpiGrid, KpiTile, OPS_BASE, PageHeader, RoleBadge, SectionCard, agentPath, fmtCny, fmtInt, fmtMs, fmtPct, fmtScore,
  fmtTokens, useTabParam,
} from './opsUi';
import { sampleHint } from './opsUi';
import { useViewer } from './viewer';
import type { AgentInfo } from './opsTypes';

const agentColor = (agents: AgentInfo[], agentId: string) => SERIES_COLORS[Math.max(0, agents.findIndex((agent) => agent.agentId === agentId)) % SERIES_COLORS.length];

function TopologyNode({ agent, stats, appId, emphasize }: { agent: AgentInfo; stats: AggregateStats | undefined; appId: string; emphasize?: boolean }) {
  const health = stats ? healthOf(stats) : null;
  const border = health?.status === 'risk' ? 'border-rose-300' : health?.status === 'warning' ? 'border-amber-300' : 'border-slate-200';
  return (
    <Link to={agentPath(appId, agent.agentId)} className={`block w-72 rounded-lg border-2 ${border} bg-white p-3 shadow-sm hover:border-blue-400 ${emphasize ? 'ring-2 ring-blue-100' : ''}`}>
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-sm font-semibold text-slate-900">{agent.agentName}</div><div className="mt-0.5 font-mono text-[11px] text-slate-400">{productionVersion(agent.agentId)?.version} · {modelName(productionVersion(agent.agentId)?.modelId)}</div></div><RoleBadge role={agent.role} /></div>
      {stats && <div className="mt-2 grid grid-cols-3 gap-1 text-[11px]"><div><div className="text-slate-400">调用</div><div className="font-medium text-slate-800">{fmtInt(stats.invocations)}</div></div><div><div className="text-slate-400">成功率</div><div className="font-medium text-slate-800">{fmtPct(stats.successRate, 1)}</div></div><div><div className="text-slate-400">平均耗时</div><div className="font-medium text-slate-800">{fmtMs(stats.avgLatencyMs)}</div></div></div>}
      <div className="mt-2 flex flex-wrap gap-1">{agent.tools.map((tool) => <span key={tool} className="rounded border border-orange-100 bg-orange-50 px-1.5 py-0.5 text-[10px] text-orange-700">{tool}</span>)}</div>
      {health && health.status !== 'healthy' && <div className="mt-2 text-[11px] text-rose-700">{health.reasons.join('；')}</div>}
    </Link>
  );
}

export default function AppDetailPage() {
  const { appId = '' } = useParams<{ appId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [tab, setTab] = useTabParam('overview');
  const [versionAgentId, setVersionAgentId] = useState<string>('');
  const app = findApp(appId);
  const tenantParam = searchParams.get('tenant');
  const tenantIds = tenantScope ?? (tenantParam ? [tenantParam] : null);
  const range = viewer.range;
  const scope = { tenantIds, appId, range };

  const pair = useMemo(() => aggregatePair(scope), [appId, JSON.stringify(tenantIds), range]);
  const daily = useMemo(() => dailySeries(scope), [appId, JSON.stringify(tenantIds), range]);
  const agentStats = useMemo(() => new Map(groupBy(scope, 'agentId').map((item) => [item.key, item.stats])), [appId, JSON.stringify(tenantIds), range]);
  const agentDaily = useMemo(() => new Map(agentsOfApp(appId).map((agent) => [agent.agentId, dailySeries({ ...scope, agentId: agent.agentId })])), [appId, JSON.stringify(tenantIds), range]);
  const models = useMemo(() => modelUsage(scope), [appId, JSON.stringify(tenantIds), range]);

  if (!app) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到应用：{appId}</CardContent></Card>;
  const subscribed = tenantScope ? mockOpsTenantsData.some((tenant) => tenantScope.includes(tenant.tenantId) && tenant.appIds.includes(appId)) : true;
  if (!subscribed) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">当前租户未开通「{app.appName}」</CardContent></Card>;

  const agents = agentsOfApp(appId);
  const entry = findAgent(app.entryAgentId);
  const { current, previous } = pair;
  const health = healthOf(current);
  const labels = rangeDates(range);
  const entryStats = agentStats.get(app.entryAgentId);
  const subscribedTenants = mockOpsTenantsData.filter((tenant) => tenant.appIds.includes(appId));
  const issues = mockTraceRecordsData.filter((trace) => trace.appId === appId && trace.risk && (!tenantIds || tenantIds.includes(trace.tenantId)));
  const badCases = mockBadCasesData.filter((item) => item.appId === appId && (!tenantIds || tenantIds.includes(item.tenantId)));
  const selectedVersionAgent = versionAgentId || app.entryAgentId;
  const children = agents.filter((agent) => agent.role !== 'main');

  function changeTenant(value: string) {
    const copy = new URLSearchParams(searchParams);
    if (value === 'all') copy.delete('tenant'); else copy.set('tenant', value);
    setSearchParams(copy, { replace: true });
    handleFetchAppDetail({ appId, range, tenantId: value === 'all' ? undefined : value });
  }

  const agentSeries = (pick: (stats: AggregateStats) => number | null) => agents.map((agent) => ({ key: agent.agentId, name: agent.agentName, color: agentColor(agents, agent.agentId), values: (agentDaily.get(agent.agentId) ?? []).map((point) => pick(point.stats)) }));

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader
        crumbs={[{ label: '应用与智能体', to: `${OPS_BASE}/apps` }, { label: app.appName }]}
        title={app.appName}
        badges={<><HealthBadge status={health.status} reasons={health.reasons} /><Badge className="border-slate-200 bg-white font-mono text-slate-600">{app.currentVersion}</Badge></>}
        description={app.description}
        actions={isPlatform ? <Select value={tenantParam ?? 'all'} onValueChange={changeTenant}><SelectTrigger className="h-8 w-44 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部租户（{subscribedTenants.length}）</SelectItem>{subscribedTenants.map((tenant) => <SelectItem key={tenant.tenantId} value={tenant.tenantId}>{tenant.tenantName}</SelectItem>)}</SelectContent></Select> : undefined}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="overview">概览</TabsTrigger><TabsTrigger value="agents">智能体（{agents.length}）</TabsTrigger><TabsTrigger value="topology">调用拓扑</TabsTrigger><TabsTrigger value="traces">会话与 Trace</TabsTrigger><TabsTrigger value="quality">质量</TabsTrigger><TabsTrigger value="cost">{isPlatform ? '成本与模型' : 'Token 与模型'}</TabsTrigger><TabsTrigger value="versions">版本</TabsTrigger></TabsList>

        <TabsContent value="overview" className="space-y-5">
          <KpiGrid>
            <KpiTile label="活跃会话数" value={fmtInt(current.sessions)} delta={<DeltaTag current={current.sessions} previous={previous.sessions} />} spark={daily.map((point) => point.stats.sessions)} />
            <KpiTile label="对话数" value={fmtInt(current.requests)} hint={`智能体调用 ${fmtInt(current.invocations)}`} delta={<DeltaTag current={current.requests} previous={previous.requests} />} />
            <KpiTile label="请求成功率" value={fmtPct(current.successRate, 2)} delta={<DeltaTag current={current.successRate} previous={previous.successRate} direction="higher_better" mode="points" />} />
            <KpiTile label="P95 响应" value={fmtMs(current.p95Ms)} hint={`首响 ${fmtMs(current.firstResponseMs)}`} delta={<DeltaTag current={current.p95Ms} previous={previous.p95Ms} direction="lower_better" />} />
            <KpiTile label="平均 TTFT / TPOT" value={fmtMs(current.ttftMs)} hint={`TPOT ${fmtMs(current.tpotMs)}`} delta={<DeltaTag current={current.ttftMs} previous={previous.ttftMs} direction="lower_better" />} />
            <KpiTile label="Token 消耗" value={fmtTokens(current.totalTokens)} hint={`缓存命中 ${fmtPct(current.cacheHitRate)}`} delta={<DeltaTag current={current.totalTokens} previous={previous.totalTokens} />} />
            {isPlatform ? <KpiTile label="模型成本" value={fmtCny(current.cost)} hint={`单会话 ${fmtCny(current.costPerSession)}`} delta={<DeltaTag current={current.cost} previous={previous.cost} direction="lower_better" />} /> : <KpiTile label="单会话 Token" value={fmtTokens(current.sessions ? current.totalTokens / current.sessions : 0)} />}
            <KpiTile label="用户满意率" value={fmtPct(current.satisfactionRate)} hint={`反馈覆盖 ${fmtPct(current.feedbackCoverage)}`} delta={<DeltaTag current={current.satisfactionRate} previous={previous.satisfactionRate} direction="higher_better" mode="points" />} />
            <KpiTile label="质量分" value={fmtScore(current.avgScore)} hint={sampleHint(current.evaluated)} delta={<DeltaTag current={current.avgScore} previous={previous.avgScore} direction="higher_better" mode="points" />} />
            <KpiTile label="Tool 成功率" value={fmtPct(current.toolSuccessRate)} hint={`${fmtInt(current.toolCalls)} 次`} />
            <KpiTile label="RAG 命中率" value={fmtPct(current.ragHitRate)} hint={`${fmtInt(current.ragCalls)} 次检索`} delta={<DeltaTag current={current.ragHitRate} previous={previous.ragHitRate} direction="higher_better" mode="points" />} />
            <KpiTile label="委派成功率" value={fmtPct(current.delegationSuccessRate)} hint={`${fmtInt(current.delegations)} 次委派`} />
          </KpiGrid>

          <SectionCard title="业务结果" description="按会话计算，分母为入口智能体会话数">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{app.outcomeMetrics.map((metric) => {
              const value = current.sessions ? ((current.outcomes[metric.key] ?? 0) / current.sessions) * 100 : null;
              const prev = previous.sessions ? ((previous.outcomes[metric.key] ?? 0) / previous.sessions) * 100 : null;
              return <div key={metric.key} className="rounded-lg border border-slate-200 px-4 py-3"><div className="text-xs text-slate-500">{metric.label}</div><div className="mt-1 text-xl font-semibold text-slate-950">{fmtPct(value)}</div><div className="mt-1 flex items-center gap-2"><DeltaTag current={value} previous={prev} direction={metric.key === 'handoff' ? 'lower_better' : 'higher_better'} mode="points" /><span className="text-[11px] text-slate-400">{fmtInt(current.outcomes[metric.key] ?? 0)} 次</span></div></div>;
            })}</div>
          </SectionCard>

          <div className="grid gap-5 xl:grid-cols-2">
            <SectionCard title="智能体调用次数"><TrendChart kind="stacked" labels={labels} series={agentSeries((stats) => stats.invocations)} format={fmtTokens} /></SectionCard>
            <SectionCard title={isPlatform ? '模型成本（按智能体）' : 'Token 消耗（按智能体）'}><TrendChart kind="stacked" labels={labels} series={agentSeries((stats) => (isPlatform ? stats.cost : stats.totalTokens))} format={(value) => (isPlatform ? fmtCny(value) : fmtTokens(value))} /></SectionCard>
            <SectionCard title="请求成功率（入口智能体）"><TrendChart labels={labels} series={[{ key: 'success', name: '成功率', color: '#1baf7a', values: daily.map((point) => point.stats.successRate) }]} format={(value) => `${value.toFixed(1)}%`} /></SectionCard>
            <SectionCard title="质量分（按智能体）"><TrendChart labels={labels} series={agentSeries((stats) => stats.avgScore)} format={(value) => value.toFixed(2)} /></SectionCard>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title={isPlatform ? '成本构成（按智能体）' : 'Token 构成（按智能体）'}><ShareBar items={agents.map((agent) => ({ key: agent.agentId, label: agent.agentName, value: (isPlatform ? agentStats.get(agent.agentId)?.cost : agentStats.get(agent.agentId)?.totalTokens) ?? 0, color: agentColor(agents, agent.agentId) }))} format={(value) => (isPlatform ? fmtCny(value) : fmtTokens(value))} /></SectionCard>
            <SectionCard title="平均耗时（按智能体）" description="子智能体耗时包含在主智能体耗时内；后台智能体异步执行"><RankBars items={agents.map((agent) => ({ key: agent.agentId, label: agent.agentName, value: agentStats.get(agent.agentId)?.avgLatencyMs ?? 0, display: fmtMs(agentStats.get(agent.agentId)?.avgLatencyMs), sub: agent.role === 'background' ? '异步' : undefined, color: agentColor(agents, agent.agentId) }))} /></SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="agents">
          <SectionCard title="智能体组成" description="委派率 = 子智能体调用次数 / 主智能体调用次数" bodyClassName="p-0">
            <div className="overflow-x-auto"><Table className="min-w-[1300px]">
              <TableHeader><TableRow><TableHead>智能体</TableHead><TableHead>角色 / 触发</TableHead><TableHead>版本 / 模型</TableHead><TableHead className="text-right">调用次数</TableHead><TableHead className="text-right">委派率</TableHead><TableHead className="text-right">成功率</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">P95</TableHead><TableHead className="text-right">Token / 次</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}<TableHead className="text-right">质量分</TableHead><TableHead>健康</TableHead></TableRow></TableHeader>
              <TableBody>{agents.map((agent) => {
                const stats = agentStats.get(agent.agentId);
                const agentHealth = stats ? healthOf(stats) : null;
                return <TableRow key={agent.agentId}>
                  <TableCell><Link to={agentPath(appId, agent.agentId)} className="font-medium text-slate-900 hover:text-blue-600">{agent.agentName}</Link><div className="max-w-[260px] text-xs text-slate-500">{agent.description}</div></TableCell>
                  <TableCell><RoleBadge role={agent.role} /><div className="mt-1 text-xs text-slate-500">{agent.trigger}</div></TableCell>
                  <TableCell className="text-xs"><div className="font-mono">{productionVersion(agent.agentId)?.version}</div><div className="text-slate-500">{modelName(productionVersion(agent.agentId)?.modelId)}</div></TableCell>
                  <TableCell className="text-right">{fmtInt(stats?.invocations ?? 0)}</TableCell>
                  <TableCell className="text-right">{agent.role === 'main' ? '—' : fmtPct(entryStats?.invocations ? ((stats?.invocations ?? 0) / entryStats.invocations) * 100 : null)}</TableCell>
                  <TableCell className="text-right">{fmtPct(stats?.successRate, 2)}</TableCell>
                  <TableCell className="text-right">{fmtMs(stats?.avgLatencyMs)}</TableCell>
                  <TableCell className="text-right">{fmtMs(stats?.p95Ms)}</TableCell>
                  <TableCell className="text-right">{fmtTokens(stats?.invocations ? stats.totalTokens / stats.invocations : 0)}</TableCell>
                  {isPlatform && <TableCell className="text-right">{fmtCny(stats?.cost)}</TableCell>}
                  <TableCell className="text-right">{fmtScore(stats?.avgScore)}</TableCell>
                  <TableCell>{agentHealth && <HealthBadge status={agentHealth.status} reasons={agentHealth.reasons} />}</TableCell>
                </TableRow>;
              })}</TableBody>
            </Table></div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="topology" className="space-y-5">
          <SectionCard title="调用拓扑" description="入口 → 主智能体 → 子智能体（同步委派）/ 后台智能体（异步）；节点边框颜色表示健康状态，点击节点进入智能体详情">
            <div className="overflow-x-auto pb-2">
              <div className="flex min-w-max items-center gap-0">
                <div className="w-44 rounded-lg border-2 border-slate-300 bg-slate-50 p-3"><div className="text-[11px] text-slate-400">应用入口</div><div className="text-sm font-semibold text-slate-900">{app.appName}</div><div className="mt-2 text-[11px] text-slate-500">{fmtInt(current.requests)} 次请求</div><div className="text-[11px] text-slate-500">成功率 {fmtPct(current.successRate, 1)}</div></div>
                <div className="flex w-20 flex-col items-center text-[10px] text-slate-400"><span>request</span><div className="h-px w-full bg-slate-400" /><span>▶</span></div>
                {entry && <TopologyNode agent={entry} stats={entryStats} appId={appId} emphasize />}
                {children.length > 0 && (
                  <div className="ml-0 flex items-stretch">
                    <div className="w-8 self-center"><div className="h-px w-full bg-slate-400" /></div>
                    <div className="flex flex-col gap-4 border-l-2 border-slate-300 py-2">
                      {children.map((agent) => {
                        const stats = agentStats.get(agent.agentId);
                        const isAsync = agent.role === 'background';
                        return (
                          <div key={agent.agentId} className="flex items-center">
                            <div className="flex w-44 flex-col items-center px-2 text-center text-[10px]">
                              <span className={isAsync ? 'text-violet-600' : 'text-cyan-700'}>{isAsync ? '异步 · ' + agent.trigger : `委派 ${fmtInt(stats?.invocations ?? 0)} 次`}</span>
                              <div className={`my-0.5 h-0 w-full border-t-2 ${isAsync ? 'border-dashed border-violet-300' : 'border-slate-400'}`} />
                              <span className="text-slate-500">{isAsync ? `${fmtInt(stats?.invocations ?? 0)} 次 · 不阻塞回复` : `成功 ${fmtPct(stats?.successRate, 1)} · ${fmtMs(stats?.avgLatencyMs)}`}</span>
                            </div>
                            <TopologyNode agent={agent} stats={stats} appId={appId} />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </SectionCard>
          <SectionCard title="健康视图" description="健康判定：错误率 > 3% / 满意率 < 78% / 质量分 < 0.75 / RAG 命中 < 75% 为风险；更宽松阈值为关注">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{agents.map((agent) => {
              const stats = agentStats.get(agent.agentId);
              const agentHealth = stats ? healthOf(stats) : null;
              return <Link key={agent.agentId} to={agentPath(appId, agent.agentId)} className="rounded-lg border border-slate-200 p-3 hover:border-blue-300"><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{agent.agentName}</span>{agentHealth && <HealthBadge status={agentHealth.status} reasons={agentHealth.reasons} />}</div><div className="mt-1 text-xs text-slate-500">{agentHealth?.reasons.join('；') || '各项指标在阈值内'}</div></Link>;
            })}</div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="traces"><SectionCard title="会话与 Trace" description="应用级 Trace：一轮请求内的全部智能体调用"><TraceExplorer appId={appId} fixedTenantId={tenantParam ?? undefined} /></SectionCard></TabsContent>

        <TabsContent value="quality" className="space-y-5">
          <KpiGrid>
            <KpiTile label="质量分" value={fmtScore(current.avgScore)} delta={<DeltaTag current={current.avgScore} previous={previous.avgScore} direction="higher_better" mode="points" />} />
            <KpiTile label="评测覆盖率" value={fmtPct(current.invocations ? (current.evaluated / current.invocations) * 100 : null)} hint={`${fmtInt(current.evaluated)} 次在线评测`} />
            <KpiTile label="用户满意率" value={fmtPct(current.satisfactionRate)} hint={`点踩 ${fmtInt(current.downvotes)}`} />
            <KpiTile label="风险 Trace" value={fmtInt(current.riskTraces)} delta={<DeltaTag current={current.riskTraces} previous={previous.riskTraces} direction="lower_better" />} />
            <KpiTile label="待处理问题样本" value={fmtInt(issues.filter((trace) => trace.risk?.reviewStatus === 'pending').length)} hint="带风险分析的 Trace" />
            <KpiTile label="Bad case" value={fmtInt(badCases.length)} hint={`${badCases.filter((item) => item.status === 'open' || item.status === 'regression_failed').length} 条待修复`} />
          </KpiGrid>
          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title="Bad case 归因分布" description="一级归因标签"><ShareBar items={(Object.keys(ATTRIBUTION_TAXONOMY) as Array<keyof typeof ATTRIBUTION_TAXONOMY>).map((level, index) => ({ key: level, label: level, value: badCases.filter((item) => item.tag.level1 === level).length, color: SERIES_COLORS[index] }))} format={(value) => `${value} 条`} /></SectionCard>
            <SectionCard title="Bad case" actions={<Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/quality/badcases?app=${appId}`}>Bad case 库</Link></Button>} bodyClassName="space-y-2">
              {badCases.slice(0, 5).map((item) => <div key={item.caseId} className="flex items-start justify-between gap-3 rounded-md border border-slate-100 px-3 py-2"><div className="min-w-0"><div className="truncate text-sm text-slate-900">{item.input}</div><div className="text-xs text-slate-500">{agentName(item.agentId)} · {item.tag.level1} / {item.tag.level2}{item.fixVersion ? ` · 修复于 ${item.fixVersion}` : ''}</div></div><Badge className={BAD_CASE_STATUS_CONFIG[item.status].cls}>{BAD_CASE_STATUS_CONFIG[item.status].label}</Badge></div>)}
              {badCases.length === 0 && <div className="py-6 text-center text-xs text-slate-400">暂无 Bad case</div>}
            </SectionCard>
          </div>
          <SectionCard title="问题样本" actions={<Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/quality/issues?app=${appId}`}>去处理</Link></Button>} bodyClassName="p-0"><IssueTable traces={issues} isPlatform={isPlatform} /></SectionCard>
        </TabsContent>

        <TabsContent value="cost" className="space-y-5">
          <KpiGrid>
            {isPlatform && <KpiTile label="模型成本" value={fmtCny(current.cost)} delta={<DeltaTag current={current.cost} previous={previous.cost} direction="lower_better" />} />}
            {isPlatform && <KpiTile label="单会话成本" value={fmtCny(current.costPerSession)} delta={<DeltaTag current={current.costPerSession} previous={previous.costPerSession} direction="lower_better" />} />}
            <KpiTile label="输入 Token" value={fmtTokens(current.inputTokens)} delta={<DeltaTag current={current.inputTokens} previous={previous.inputTokens} />} />
            <KpiTile label="输出 Token" value={fmtTokens(current.outputTokens)} delta={<DeltaTag current={current.outputTokens} previous={previous.outputTokens} />} />
            <KpiTile label="缓存命中率" value={fmtPct(current.cacheHitRate)} delta={<DeltaTag current={current.cacheHitRate} previous={previous.cacheHitRate} direction="higher_better" mode="points" />} />
            <KpiTile label="单会话 Token" value={fmtTokens(current.sessions ? current.totalTokens / current.sessions : 0)} />
          </KpiGrid>
          <SectionCard title="模型调用统计" description="同一应用内不同智能体可选用不同模型" bodyClassName="p-0"><ModelUsageTable rows={models} isPlatform={isPlatform} /></SectionCard>
          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title={isPlatform ? '单会话成本趋势' : '单会话 Token 趋势'}><TrendChart labels={labels} series={[{ key: 'unit', name: isPlatform ? '单会话成本' : '单会话 Token', color: '#eb6834', values: daily.map((point) => (point.stats.sessions ? (isPlatform ? point.stats.cost : point.stats.totalTokens) / point.stats.sessions : null)) }]} format={(value) => (isPlatform ? fmtCny(value) : fmtTokens(value))} /></SectionCard>
            <SectionCard title="缓存命中率"><TrendChart labels={labels} series={[{ key: 'cache', name: '缓存命中率', color: '#1baf7a', values: daily.map((point) => point.stats.cacheHitRate) }]} format={(value) => `${value.toFixed(0)}%`} /></SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="versions" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-500">选择智能体</span><Select value={selectedVersionAgent} onValueChange={setVersionAgentId}><SelectTrigger className="h-8 w-56 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent>{agents.map((agent) => <SelectItem key={agent.agentId} value={agent.agentId}>{agent.agentName}</SelectItem>)}</SelectContent></Select></div>
          <VersionPanel agentId={selectedVersionAgent} tenantIds={tenantIds} range={range} isPlatform={isPlatform} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
