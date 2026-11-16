// N13 运营总览：AgentLoop 式核心指标 + 趋势 + 应用 / 租户 / 智能体 / 模型调用统计
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  appColor, appName, findAgent, findModel, mockOpsAgentsData, mockOpsAppsData, modelColor, tenantColor, tenantName,
} from './opsCatalog';
import { mockOpsAlertEventsData } from './opsQuality';
import { mockTraceRecordsData } from './opsTraces';
import {
  aggregatePair, dailySeries, groupBy, healthOf, needsAttention, modelUsage, rangeDates, RANGE_LABEL, type AggregateStats,
} from './opsSelectors';
import { handleFetchOpsOverview } from './opsActions';
import { TrendChart, type ChartSeries } from './charts';
import {
  DeltaTag, HealthBadge, KpiGrid, KpiTile, OPS_BASE, PageHeader, RoleBadge, SectionCard, agentPath, appPath, fmtCny, fmtInt, fmtMs, fmtPct,
  fmtScore, fmtTokens, tenantPath, tracePathV2,
} from './opsUi';
import { sampleHint } from './opsUi';
import { useViewer } from './viewer';
import { usePaged } from './opsPickers';

type Dimension = 'app' | 'tenant';

/** 按租户拆分趋势图时最多单独展示的租户数 */
const TOP_SERIES = 8;

export default function OverviewPage() {
  const navigate = useNavigate();
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [dimension, setDimension] = useState<Dimension>('app');
  const activeDimension: Dimension = isPlatform ? dimension : 'app';
  const range = viewer.range;
  const scope = { tenantIds: tenantScope, range };
  const { current, previous } = useMemo(() => aggregatePair(scope), [tenantScope, range]);
  const daily = useMemo(() => dailySeries(scope), [tenantScope, range]);
  const labels = rangeDates(range);

  const groups = useMemo(() => (activeDimension === 'app' ? groupBy(scope, 'appId') : groupBy(scope, 'tenantId')), [activeDimension, tenantScope, range]);
  // 按租户时只画对话数前 TOP_SERIES 名租户，其余合并为“其他租户”（比率类指标按合并后的分子分母重算）
  const groupSeries = useMemo(() => {
    const ranked = [...groups].sort((a, b) => b.stats.requests - a.stats.requests);
    const top = activeDimension === 'app' ? ranked : ranked.slice(0, TOP_SERIES);
    const rest = activeDimension === 'app' ? [] : ranked.slice(TOP_SERIES).map((group) => group.key);
    const series = top.map((group) => {
      const points = dailySeries(activeDimension === 'app' ? { ...scope, appId: group.key } : { ...scope, tenantIds: [group.key] });
      return { key: group.key, name: activeDimension === 'app' ? appName(group.key) : tenantName(group.key), color: activeDimension === 'app' ? appColor(group.key) : tenantColor(group.key), points };
    });
    if (rest.length > 0) series.push({ key: 'others', name: `其他 ${rest.length} 个租户`, color: '#94a3b8', points: dailySeries({ ...scope, tenantIds: rest }) });
    return series;
  }, [groups]);
  const sortedGroups = useMemo(() => [...groups].sort((a, b) => b.stats.requests - a.stats.requests), [groups]);
  // PAGINATION: page,pageSize
  const { rows: pagedGroups, pager: groupPager } = usePaged(sortedGroups, 10, `${activeDimension}-${range}`);
  const seriesOf = (pick: (stats: AggregateStats) => number | null): ChartSeries[] => groupSeries.map((group) => ({ key: group.key, name: group.name, color: group.color, values: group.points.map((point) => pick(point.stats)) }));

  const agentRows = useMemo(() => groupBy(scope, 'agentId').sort((a, b) => b.stats.invocations - a.stats.invocations), [tenantScope, range]);
  const models = useMemo(() => modelUsage(scope), [tenantScope, range]);

  // 需要关注：应用实例（租户 × 应用）健康异常
  const attention = useMemo(() => {
    const instances = groupBy(scope, 'tenantId').flatMap((tenant) => groupBy({ ...scope, tenantIds: [tenant.key] }, 'appId').map((app) => ({ tenantId: tenant.key, appId: app.key, stats: app.stats, health: healthOf(app.stats) })));
    return instances.filter((item) => needsAttention(item.health.status)).sort((a, b) => (a.health.status === b.health.status ? b.health.reasons.length - a.health.reasons.length : a.health.status === 'risk' ? -1 : 1));
  }, [tenantScope, range]);
  const openEvents = mockOpsAlertEventsData.filter((event) => event.status !== 'recovered' && (isPlatform || (event.tenantId !== null && tenantScope?.includes(event.tenantId))));
  const pendingIssues = mockTraceRecordsData.filter((trace) => trace.risk?.reviewStatus === 'pending' && (!tenantScope || tenantScope.includes(trace.tenantId)));

  const spark = (pick: (stats: AggregateStats) => number | null) => daily.map((point) => pick(point.stats) ?? 0);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        title="运营总览"
        description={`${RANGE_LABEL[range]}的运行、质量、Token 与成本。比率均按分子 / 分母重新计算；对话数指入口智能体处理的用户轮次。`}
      />

      <KpiGrid>
        <KpiTile label="活跃会话数" value={fmtInt(current.sessions)} delta={<DeltaTag current={current.sessions} previous={previous.sessions} />} spark={spark((stats) => stats.sessions)} />
        <KpiTile label="对话数" value={fmtInt(current.requests)} delta={<DeltaTag current={current.requests} previous={previous.requests} />} spark={spark((stats) => stats.requests)} />
        <KpiTile label="活跃智能体" value={fmtInt(current.activeAgents)} hint={`${current.activeApps} 个应用实例`} delta={<DeltaTag current={current.activeAgents} previous={previous.activeAgents} />} />
        <KpiTile label="Token 消耗" value={fmtTokens(current.totalTokens)} delta={<DeltaTag current={current.totalTokens} previous={previous.totalTokens} />} spark={spark((stats) => stats.totalTokens)} sparkColor="#eb6834" />
        {isPlatform
          ? <KpiTile label="模型成本" value={fmtCny(current.cost)} hint={`单会话 ${fmtCny(current.costPerSession)}`} delta={<DeltaTag current={current.cost} previous={previous.cost} direction="lower_better" />} spark={spark((stats) => stats.cost)} sparkColor="#eb6834" />
          : <KpiTile label="缓存命中率" value={fmtPct(current.cacheHitRate)} delta={<DeltaTag current={current.cacheHitRate} previous={previous.cacheHitRate} direction="higher_better" mode="points" />} />}
        <KpiTile label="平均 TTFT" value={fmtMs(current.ttftMs)} hint={`TPOT ${fmtMs(current.tpotMs)}`} delta={<DeltaTag current={current.ttftMs} previous={previous.ttftMs} direction="lower_better" />} />
        <KpiTile label="请求成功率" value={fmtPct(current.successRate, 2)} delta={<DeltaTag current={current.successRate} previous={previous.successRate} direction="higher_better" mode="points" />} tone={(current.successRate ?? 100) < 98.5 ? 'text-amber-600' : undefined} />
        <KpiTile label="P95 响应" value={fmtMs(current.p95Ms)} hint={`首响 ${fmtMs(current.firstResponseMs)}`} delta={<DeltaTag current={current.p95Ms} previous={previous.p95Ms} direction="lower_better" />} />
        <KpiTile label="用户满意率" value={fmtPct(current.satisfactionRate)} hint={`反馈覆盖 ${fmtPct(current.feedbackCoverage)}`} delta={<DeltaTag current={current.satisfactionRate} previous={previous.satisfactionRate} direction="higher_better" mode="points" />} />
        <KpiTile label="质量分" value={fmtScore(current.avgScore)} hint={sampleHint(current.evaluated)} delta={<DeltaTag current={current.avgScore} previous={previous.avgScore} direction="higher_better" mode="points" />} />
        <KpiTile label="Tool 成功率" value={fmtPct(current.toolSuccessRate)} hint={`${fmtInt(current.toolCalls)} 次`} delta={<DeltaTag current={current.toolSuccessRate} previous={previous.toolSuccessRate} direction="higher_better" mode="points" />} />
        <KpiTile label="风险 Trace" value={fmtInt(current.riskTraces)} delta={<DeltaTag current={current.riskTraces} previous={previous.riskTraces} direction="lower_better" />} tone="text-rose-700" />
      </KpiGrid>

      <div className="grid gap-5 xl:grid-cols-3">
        <SectionCard title={`需要关注的应用实例（${attention.length}）`} description="租户 × 应用维度的健康判定，悬停徽标查看原因" actions={<Button size="sm" variant="outline" onClick={() => navigate('apps?health=attention#instances')}>查看全部</Button>} bodyClassName="space-y-2">
          {attention.length === 0 ? <div className="py-6 text-center text-xs text-slate-400">所有应用实例运行正常</div> : attention.slice(0, 5).map((item) => (
            <button key={`${item.tenantId}-${item.appId}`} type="button" className="flex w-full items-start justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 text-left hover:border-blue-300 hover:bg-blue-50/40" onClick={() => navigate(`${appPath(item.appId)}${isPlatform ? `?tenant=${item.tenantId}` : ''}`)}>
              <div className="min-w-0"><div className="truncate text-sm font-medium text-slate-900">{isPlatform ? `${tenantName(item.tenantId)} · ` : ''}{appName(item.appId)}</div><div className="mt-0.5 truncate text-xs text-slate-500">{item.health.reasons.join('；')}</div></div>
              <HealthBadge status={item.health.status} reasons={item.health.reasons} skipped={item.health.skipped} />
            </button>
          ))}
        </SectionCard>
        <SectionCard title={`未恢复告警（${openEvents.length}）`} description="点击事件定位到告警详情" actions={<Button size="sm" variant="outline" onClick={() => navigate('alerts?eventStatus=unrecovered')}>查看全部</Button>} bodyClassName="space-y-2">
          {openEvents.length === 0 ? <div className="py-6 text-center text-xs text-slate-400">暂无未恢复告警</div> : openEvents.map((event) => (
            <button type="button" key={event.eventId} onClick={() => navigate(`alerts?event=${event.eventId}`)} className="block w-full rounded-md border border-slate-200 px-3 py-2 text-left hover:border-blue-300 hover:bg-blue-50/40"><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium text-slate-900">{event.summary}</span><Badge className={`shrink-0 whitespace-nowrap ${event.status === 'open' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>{event.status === 'open' ? '待处理' : '已确认'}</Badge></div><div className="mt-0.5 text-xs text-slate-500">实际 {event.observedValue} · 阈值 {event.threshold} · {event.triggeredAt}</div></button>
          ))}
        </SectionCard>
        <SectionCard title={`待处理问题样本（${pendingIssues.length}）`} description="点击进入问题样本处理" actions={<Button size="sm" variant="outline" onClick={() => navigate('quality/issues')}>查看全部</Button>} bodyClassName="space-y-2">
          {pendingIssues.slice(0, 4).map((trace) => (
            <Link key={trace.traceId} to={`${OPS_BASE}/quality/issues?traceId=${trace.traceId}`} className="block rounded-md border border-slate-200 px-3 py-2 hover:border-blue-300"><div className="truncate text-sm text-slate-900">{trace.input}</div><div className="mt-0.5 truncate text-xs text-slate-500">{isPlatform ? `${tenantName(trace.tenantId)} · ` : ''}{appName(trace.appId)} · {trace.risk?.issueType}</div></Link>
          ))}
        </SectionCard>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div><div className="text-sm font-semibold text-slate-900">分布对比</div><div className="text-xs text-slate-500">{isPlatform ? '切换后，下方 4 张趋势图与调用统计表按所选维度拆分；按租户时趋势图只单独展示对话数前 8 名，其余合并为“其他租户”。' : '按已开通应用拆分趋势与调用统计。'}</div></div>
        {isPlatform && <Tabs value={dimension} onValueChange={(value) => { setDimension(value as Dimension); handleFetchOpsOverview({ range, dimension: value as Dimension }); }}><TabsList><TabsTrigger value="app">按应用</TabsTrigger><TabsTrigger value="tenant">按租户</TabsTrigger></TabsList></Tabs>}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard title={`对话数（按${activeDimension === 'app' ? '应用' : '租户'}）`}><TrendChart kind="stacked" labels={labels} series={seriesOf((stats) => stats.requests)} format={(value) => fmtTokens(value)} /></SectionCard>
        <SectionCard title={isPlatform ? `模型成本（按${activeDimension === 'app' ? '应用' : '租户'}）` : 'Token 消耗（按应用）'}><TrendChart kind="stacked" labels={labels} series={seriesOf((stats) => (isPlatform ? stats.cost : stats.totalTokens))} format={(value) => (isPlatform ? fmtCny(value) : fmtTokens(value))} /></SectionCard>
        <SectionCard title="请求错误率"><TrendChart labels={labels} series={seriesOf((stats) => stats.errorRate)} format={(value) => `${value.toFixed(1)}%`} /></SectionCard>
        <SectionCard title="质量分"><TrendChart labels={labels} series={seriesOf((stats) => stats.avgScore)} format={(value) => value.toFixed(2)} /></SectionCard>
      </div>

      <SectionCard title={activeDimension === 'app' ? '应用调用统计' : '租户调用统计'} description="点击名称进入详情" bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1180px]">
          <TableHeader><TableRow><TableHead>{activeDimension === 'app' ? '应用' : '租户'}</TableHead><TableHead>健康</TableHead><TableHead className="text-right">会话</TableHead><TableHead className="text-right">对话数</TableHead><TableHead className="text-right">成功率</TableHead><TableHead className="text-right">P95</TableHead><TableHead className="text-right">TTFT</TableHead><TableHead className="text-right">输入 / 输出 Token</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}<TableHead className="text-right">满意率</TableHead><TableHead className="text-right">质量分</TableHead><TableHead className="text-right">风险 Trace</TableHead></TableRow></TableHeader>
          <TableBody>{pagedGroups.map((group) => {
            const health = healthOf(group.stats);
            const to = activeDimension === 'app' ? appPath(group.key) : tenantPath(group.key);
            return <TableRow key={group.key}><TableCell><Link to={to} className="inline-flex items-center gap-2 font-medium text-slate-900 hover:text-blue-600"><span className="h-2 w-2 rounded-sm" style={{ background: activeDimension === 'app' ? appColor(group.key) : tenantColor(group.key) }} />{activeDimension === 'app' ? appName(group.key) : tenantName(group.key)}</Link></TableCell><TableCell><HealthBadge status={health.status} reasons={health.reasons} skipped={health.skipped} /></TableCell><TableCell className="text-right">{fmtInt(group.stats.sessions)}</TableCell><TableCell className="text-right">{fmtInt(group.stats.requests)}</TableCell><TableCell className="text-right">{fmtPct(group.stats.successRate, 2)}</TableCell><TableCell className="text-right">{fmtMs(group.stats.p95Ms)}</TableCell><TableCell className="text-right">{fmtMs(group.stats.ttftMs)}</TableCell><TableCell className="text-right">{fmtTokens(group.stats.inputTokens)} / {fmtTokens(group.stats.outputTokens)}</TableCell>{isPlatform && <TableCell className="text-right">{fmtCny(group.stats.cost)}</TableCell>}<TableCell className="text-right">{fmtPct(group.stats.satisfactionRate)}</TableCell><TableCell className="text-right">{fmtScore(group.stats.avgScore)}</TableCell><TableCell className="text-right">{fmtInt(group.stats.riskTraces)}</TableCell></TableRow>;
          })}</TableBody>
        </Table></div>
        {groupPager}
      </SectionCard>

      <SectionCard title="智能体调用统计" description="同一智能体在多个租户的调用合并统计；子智能体与后台智能体按调用次数计" bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1220px]">
          <TableHeader><TableRow><TableHead>智能体</TableHead><TableHead>应用</TableHead><TableHead>角色</TableHead><TableHead className="text-right">调用次数</TableHead><TableHead className="text-right">LLM 调用</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">TTFT</TableHead><TableHead className="text-right">TPOT</TableHead><TableHead className="text-right">输入 / 输出 Token</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}<TableHead className="text-right">错误率</TableHead><TableHead className="text-right">质量分</TableHead></TableRow></TableHeader>
          <TableBody>{agentRows.map((row) => {
            const agent = findAgent(row.key);
            if (!agent) return null;
            return <TableRow key={row.key}><TableCell><Link to={agentPath(agent.appId, agent.agentId)} className="font-medium text-slate-900 hover:text-blue-600">{agent.agentName}</Link></TableCell><TableCell className="text-xs text-slate-600">{appName(agent.appId)}</TableCell><TableCell><RoleBadge role={agent.role} /></TableCell><TableCell className="text-right">{fmtInt(row.stats.invocations)}</TableCell><TableCell className="text-right">{fmtInt(row.stats.llmCalls)}</TableCell><TableCell className="text-right">{fmtMs(row.stats.avgLatencyMs)}</TableCell><TableCell className="text-right">{fmtMs(row.stats.ttftMs)}</TableCell><TableCell className="text-right">{fmtMs(row.stats.tpotMs)}</TableCell><TableCell className="text-right">{fmtTokens(row.stats.inputTokens)} / {fmtTokens(row.stats.outputTokens)}</TableCell>{isPlatform && <TableCell className="text-right">{fmtCny(row.stats.cost)}</TableCell>}<TableCell className="text-right">{fmtPct(row.stats.errorRate, 2)}</TableCell><TableCell className="text-right">{fmtScore(row.stats.avgScore)}</TableCell></TableRow>;
          })}</TableBody>
        </Table></div>
      </SectionCard>

      <SectionCard title="模型调用统计" actions={<Button size="sm" variant="outline" onClick={() => navigate('cost')}>成本与模型</Button>} bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1100px]">
          <TableHeader><TableRow><TableHead>模型</TableHead><TableHead>使用的智能体</TableHead><TableHead className="text-right">调用量</TableHead><TableHead className="text-right">错误数</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">平均 TTFT</TableHead><TableHead className="text-right">平均 TPOT</TableHead><TableHead className="text-right">输入 Token</TableHead><TableHead className="text-right">输出 Token</TableHead><TableHead className="text-right">缓存命中</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}</TableRow></TableHeader>
          <TableBody>{models.map((row) => <TableRow key={row.modelId}><TableCell><span className="inline-flex items-center gap-2 font-medium"><span className="h-2 w-2 rounded-sm" style={{ background: modelColor(row.modelId) }} />{findModel(row.modelId)?.modelName}</span><div className="text-[11px] text-slate-400">{findModel(row.modelId)?.provider}</div></TableCell><TableCell className="max-w-[260px] text-xs text-slate-600">{row.agentIds.map((id) => mockOpsAgentsData.find((agent) => agent.agentId === id)?.agentName).join('、')}</TableCell><TableCell className="text-right">{fmtInt(row.calls)}</TableCell><TableCell className="text-right">{fmtInt(row.errors)}</TableCell><TableCell className="text-right">{fmtMs(row.avgLatencyMs)}</TableCell><TableCell className="text-right">{fmtMs(row.ttftMs)}</TableCell><TableCell className="text-right">{fmtMs(row.tpotMs)}</TableCell><TableCell className="text-right">{fmtTokens(row.inputTokens)}</TableCell><TableCell className="text-right">{fmtTokens(row.outputTokens)}</TableCell><TableCell className="text-right">{fmtPct(row.cacheHitRate)}</TableCell>{isPlatform && <TableCell className="text-right">{fmtCny(row.cost)}</TableCell>}</TableRow>)}</TableBody>
        </Table></div>
      </SectionCard>
      <p className="text-[11px] text-slate-400">数据口径：{isPlatform ? `${current.activeTenants} 个租户、` : ''}{mockOpsAppsData.length} 个应用产品；原始 Trace 保留 30 天，聚合指标长期保留。</p>
    </div>
  );
}
