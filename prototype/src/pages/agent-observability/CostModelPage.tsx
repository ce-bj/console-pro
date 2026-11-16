// N13 成本与模型：Token 消耗、模型选用、成本构成与优化线索
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  SERIES_COLORS, agentName, appColor, appName, findAgent, mockAgentVersionsData, mockModelCatalogData, mockOpsAgentsData, modelColor,
  modelName, productionVersion, tenantColor, tenantName,
} from './opsCatalog';
import { aggregatePair, dailySeries, groupBy, groupByVersion, modelDailyCost, modelUsage, rangeDates, type AggregateStats } from './opsSelectors';
import { handleExportCostReport, handleFetchCostAnalysis } from './opsActions';
import { RankBars, TrendChart } from './charts';
import { ModelUsageTable } from './opsPanels';
import {
  DeltaTag, KpiGrid, KpiTile, OPS_BASE, PageHeader, PlatformOnlyTag, RoleBadge, SectionCard, agentPath, fmtCny, fmtInt, fmtMs, fmtPct, fmtTokens,
} from './opsUi';
import { useViewer } from './viewer';
import { Input } from '@/components/ui/input';
import { fuzzyScore, usePaged } from './opsPickers';

type GroupKey = 'app' | 'tenant' | 'agent' | 'model';

export default function CostModelPage() {
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [group, setGroup] = useState<GroupKey>('app');
  const range = viewer.range;
  const scope = { tenantIds: tenantScope, range };
  const key = `${JSON.stringify(tenantScope)}-${range}`;
  const { current, previous } = useMemo(() => aggregatePair(scope), [key]);
  const daily = useMemo(() => dailySeries(scope), [key]);
  const models = useMemo(() => modelUsage(scope), [key]);
  const modelDaily = useMemo(() => modelDailyCost(scope), [key]);
  const labels = rangeDates(range);
  const metric = (stats: AggregateStats) => (isPlatform ? stats.cost : stats.totalTokens);
  const format = (value: number) => (isPlatform ? fmtCny(value) : fmtTokens(value));

  const groups = useMemo(() => {
    if (group === 'model') return models.map((row) => ({ key: row.modelId, label: modelName(row.modelId), color: modelColor(row.modelId), value: isPlatform ? row.cost : row.inputTokens + row.outputTokens, calls: row.calls, inputTokens: row.inputTokens, outputTokens: row.outputTokens, cacheHitRate: row.cacheHitRate, unit: row.calls ? (isPlatform ? row.cost : row.inputTokens + row.outputTokens) / row.calls : null }));
    const field = group === 'app' ? 'appId' : group === 'tenant' ? 'tenantId' : 'agentId';
    return groupBy(scope, field).map((item, index) => ({
      key: item.key,
      label: group === 'app' ? appName(item.key) : group === 'tenant' ? tenantName(item.key) : agentName(item.key),
      color: group === 'app' ? appColor(item.key) : group === 'tenant' ? tenantColor(item.key) : SERIES_COLORS[index % SERIES_COLORS.length],
      value: metric(item.stats),
      calls: item.stats.invocations,
      inputTokens: item.stats.inputTokens,
      outputTokens: item.stats.outputTokens,
      cacheHitRate: item.stats.cacheHitRate,
      unit: item.stats.invocations ? metric(item.stats) / item.stats.invocations : null,
    }));
  }, [group, key]).sort((a, b) => b.value - a.value);
  const total = groups.reduce((sum, item) => sum + item.value, 0);
  const [groupKeyword, setGroupKeyword] = useState('');
  const visibleGroups = group === 'tenant' && groupKeyword.trim() ? groups.filter((item) => fuzzyScore(groupKeyword, { primary: item.label, secondary: [item.key] }) > 0) : groups;
  // PAGINATION: page,pageSize
  const { rows: pagedGroups, pager: groupPager } = usePaged(visibleGroups, 10, `${group}-${groupKeyword}-${key}`);

  const groupSeries = useMemo(() => {
    if (group === 'model') return modelDaily.models.map((modelId) => ({ key: modelId, name: modelName(modelId), color: modelColor(modelId), values: modelDaily.points.map((point) => (isPlatform ? point.values[modelId]?.cost : point.values[modelId]?.tokens) ?? 0) }));
    const top = groups.slice(0, 8).map((item) => {
      const points = dailySeries(group === 'app' ? { ...scope, appId: item.key } : group === 'tenant' ? { ...scope, tenantIds: [item.key] } : { ...scope, agentId: item.key });
      return { key: item.key, name: item.label, color: item.color, values: points.map((point) => metric(point.stats)) };
    });
    // 租户超过 8 个时其余合并为“其他租户”，堆叠面积与总量保持一致
    const rest = group === 'tenant' ? groups.slice(8).map((item) => item.key) : [];
    if (rest.length > 0) top.push({ key: 'others', name: `其他 ${rest.length} 个租户`, color: '#94a3b8', values: dailySeries({ ...scope, tenantIds: rest }).map((point) => metric(point.stats)) });
    return top;
  }, [groups, group]);

  // 模型切换事件：版本之间模型发生变化
  const modelSwitches = mockAgentVersionsData.filter((version) => {
    const history = mockAgentVersionsData.filter((item) => item.agentId === version.agentId && item.label !== 'staging').sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
    const index = history.findIndex((item) => item.version === version.version);
    return index > 0 && history[index - 1].modelId !== version.modelId;
  }).map((version) => {
    const history = mockAgentVersionsData.filter((item) => item.agentId === version.agentId && item.label !== 'staging').sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
    const before = history[history.findIndex((item) => item.version === version.version) - 1];
    const stats = groupByVersion({ tenantIds: tenantScope, agentId: version.agentId, range: '30d' });
    const unit = (name: string) => { const item = stats.find((row) => row.version === name); return item && item.stats.invocations ? item.stats.cost / item.stats.invocations : null; };
    const beforeUnit = unit(before.version);
    const afterUnit = unit(version.version);
    return { version, before, change: beforeUnit && afterUnit ? ((afterUnit - beforeUnit) / beforeUnit) * 100 : null };
  });

  // 优化线索：高 Token 低缓存命中 / 高单次成本
  const agentStats = groupBy(scope, 'agentId');
  const suggestions = agentStats.flatMap((item) => {
    const tips: string[] = [];
    const perCall = item.stats.invocations ? item.stats.totalTokens / item.stats.invocations : 0;
    if ((item.stats.cacheHitRate ?? 100) < 30 && perCall > 5000) tips.push(`单次 ${fmtTokens(perCall)} Token、缓存命中仅 ${fmtPct(item.stats.cacheHitRate)}：建议固定系统提示词与工具描述前缀，提高前缀缓存命中`);
    if (item.stats.outputTokens / Math.max(1, item.stats.invocations) > 1500) tips.push(`单次输出 ${fmtTokens(item.stats.outputTokens / Math.max(1, item.stats.invocations))} Token：长输出场景可评估输出单价更低的模型`);
    return tips.map((tip) => ({ agentId: item.key, tip, cost: item.stats.cost }));
  }).sort((a, b) => b.cost - a.cost);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader
        title={isPlatform ? '成本与模型' : 'Token 与模型'}
        description={isPlatform ? '成本按各模型平台采购单价与 Token 用量计算（缓存命中部分按缓存单价）。' : '按租户可见口径展示 Token 用量与模型选用，不展示成本金额。'}
        actions={isPlatform ? <Button size="sm" variant="outline" onClick={() => handleExportCostReport({ range, groupBy: group })}>导出成本账单</Button> : undefined}
      />
      <KpiGrid columns="xl:grid-cols-4">
        {isPlatform ? <KpiTile label="模型成本" value={fmtCny(current.cost)} delta={<DeltaTag current={current.cost} previous={previous.cost} direction="lower_better" />} spark={daily.map((point) => point.stats.cost)} sparkColor="#eb6834" /> : <KpiTile label="Token 用量" value={fmtTokens(current.totalTokens)} delta={<DeltaTag current={current.totalTokens} previous={previous.totalTokens} />} spark={daily.map((point) => point.stats.totalTokens)} sparkColor="#eb6834" />}
        <KpiTile label="输入 / 输出 Token" value={`${fmtTokens(current.inputTokens)} / ${fmtTokens(current.outputTokens)}`} delta={<DeltaTag current={current.totalTokens} previous={previous.totalTokens} />} />
        <KpiTile label="缓存命中率" value={fmtPct(current.cacheHitRate)} hint={`${fmtTokens(current.cachedTokens)} Token 命中缓存`} delta={<DeltaTag current={current.cacheHitRate} previous={previous.cacheHitRate} direction="higher_better" mode="points" />} />
        <KpiTile label="模型调用次数" value={fmtInt(current.modelCalls)} hint={`错误 ${fmtInt(current.modelErrors)}`} delta={<DeltaTag current={current.modelCalls} previous={previous.modelCalls} />} />
        {isPlatform ? <KpiTile label="单次对话成本" value={fmtCny(current.costPerRequest)} delta={<DeltaTag current={current.costPerRequest} previous={previous.costPerRequest} direction="lower_better" />} /> : <KpiTile label="单次对话 Token" value={fmtTokens(current.requests ? current.totalTokens / current.requests : 0)} />}
        {isPlatform ? <KpiTile label="单会话成本" value={fmtCny(current.costPerSession)} delta={<DeltaTag current={current.costPerSession} previous={previous.costPerSession} direction="lower_better" />} /> : <KpiTile label="单会话 Token" value={fmtTokens(current.sessions ? current.totalTokens / current.sessions : 0)} />}
        <KpiTile label="平均 TTFT" value={fmtMs(current.ttftMs)} delta={<DeltaTag current={current.ttftMs} previous={previous.ttftMs} direction="lower_better" />} />
        <KpiTile label="平均 TPOT" value={fmtMs(current.tpotMs)} delta={<DeltaTag current={current.tpotMs} previous={previous.tpotMs} direction="lower_better" />} />
      </KpiGrid>

      <SectionCard
        title={`${isPlatform ? '成本' : 'Token'}构成`}
        actions={<Tabs value={group} onValueChange={(value) => { setGroup(value as GroupKey); handleFetchCostAnalysis({ range, tenantId: tenantScope?.[0], groupBy: value as GroupKey }); }}><TabsList><TabsTrigger value="app">按应用</TabsTrigger>{isPlatform && <TabsTrigger value="tenant">按租户</TabsTrigger>}<TabsTrigger value="agent">按智能体</TabsTrigger><TabsTrigger value="model">按模型</TabsTrigger></TabsList></Tabs>}
      >
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
          <TrendChart kind="stacked" labels={labels} series={groupSeries} format={format} height={240} />
          <div><div className="mb-2 text-xs font-medium text-slate-500">TOP {Math.min(8, groups.length)}</div><RankBars items={groups.slice(0, 8).map((item) => ({ key: item.key, label: item.label, value: item.value, display: format(item.value), sub: total ? `${((item.value / total) * 100).toFixed(1)}%` : undefined, color: item.color }))} /></div>
        </div>
        {group === 'tenant' && <div className="mt-5 flex justify-end"><Input className="h-8 w-56 bg-white text-xs" placeholder="模糊搜索租户名称 / 编码" value={groupKeyword} onChange={(event) => setGroupKeyword(event.target.value)} /></div>}
        <div className="mt-3 overflow-x-auto"><Table className="min-w-[900px]">
          <TableHeader><TableRow><TableHead>{group === 'app' ? '应用' : group === 'tenant' ? '租户' : group === 'agent' ? '智能体' : '模型'}</TableHead><TableHead className="text-right">调用次数</TableHead><TableHead className="text-right">输入 Token</TableHead><TableHead className="text-right">输出 Token</TableHead><TableHead className="text-right">缓存命中</TableHead><TableHead className="text-right">{isPlatform ? '成本' : 'Token'}</TableHead><TableHead className="text-right">占比</TableHead><TableHead className="text-right">{isPlatform ? '单次成本' : '单次 Token'}</TableHead></TableRow></TableHeader>
          <TableBody>{pagedGroups.map((item) => <TableRow key={item.key}><TableCell><span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-sm" style={{ background: item.color }} />{group === 'agent' && findAgent(item.key) ? <Link className="hover:text-blue-600" to={agentPath(findAgent(item.key)?.appId ?? '', item.key)}>{item.label}</Link> : item.label}</span></TableCell><TableCell className="text-right">{fmtInt(item.calls)}</TableCell><TableCell className="text-right">{fmtTokens(item.inputTokens)}</TableCell><TableCell className="text-right">{fmtTokens(item.outputTokens)}</TableCell><TableCell className="text-right">{fmtPct(item.cacheHitRate)}</TableCell><TableCell className="text-right">{format(item.value)}</TableCell><TableCell className="text-right">{total ? fmtPct((item.value / total) * 100) : '—'}</TableCell><TableCell className="text-right">{item.unit === null ? '—' : format(item.unit)}</TableCell></TableRow>)}</TableBody>
        </Table></div>
        {groupPager}
      </SectionCard>

      <SectionCard title="模型调用统计" bodyClassName="p-0"><ModelUsageTable rows={models} isPlatform={isPlatform} /></SectionCard>

      <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard title="模型选用" description="各智能体当前生产版本使用的模型" bodyClassName="p-0">
          <Table><TableHeader><TableRow><TableHead>智能体</TableHead><TableHead>角色</TableHead><TableHead>生产模型</TableHead><TableHead>版本</TableHead></TableRow></TableHeader>
            <TableBody>{mockOpsAgentsData.filter((agent) => agentStats.some((item) => item.key === agent.agentId)).map((agent) => { const version = productionVersion(agent.agentId); return <TableRow key={agent.agentId}><TableCell className="text-sm"><Link to={agentPath(agent.appId, agent.agentId)} className="hover:text-blue-600">{agent.agentName}</Link><div className="text-[11px] text-slate-400">{appName(agent.appId)}</div></TableCell><TableCell><RoleBadge role={agent.role} /></TableCell><TableCell className="text-xs"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: modelColor(version?.modelId ?? '') }} />{modelName(version?.modelId)}</span></TableCell><TableCell className="font-mono text-xs">{version?.version}</TableCell></TableRow>; })}</TableBody>
          </Table>
        </SectionCard>
        <div className="space-y-5">
          <SectionCard title="模型切换记录" description="版本发布时更换模型，对单次调用成本的影响（近 30 天线上数据）" bodyClassName="space-y-2">
            {modelSwitches.length === 0 ? <div className="py-4 text-center text-xs text-slate-400">暂无模型切换</div> : modelSwitches.map((item) => (
              <div key={`${item.version.agentId}-${item.version.version}`} className="rounded-md border border-slate-200 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium text-slate-900">{agentName(item.version.agentId)} · {item.version.version}</span><span className="text-xs text-slate-500">{item.version.publishedAt}</span></div>
                <div className="mt-1 text-xs text-slate-600">{modelName(item.before.modelId)} → {modelName(item.version.modelId)}{isPlatform && item.change !== null && <Badge className={`ml-2 ${item.change < 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>单次成本 {item.change > 0 ? '+' : ''}{item.change.toFixed(0)}%</Badge>}</div>
                <div className="mt-1 text-[11px] text-slate-400">{item.version.changeSummary}</div>
              </div>
            ))}
          </SectionCard>
          {isPlatform && (
            <SectionCard title="优化线索" description="按成本排序，基于 Token 结构自动生成" bodyClassName="space-y-2">
              {suggestions.length === 0 ? <div className="py-4 text-center text-xs text-slate-400">暂无</div> : suggestions.slice(0, 5).map((item) => <div key={`${item.agentId}-${item.tip}`} className="rounded-md border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs"><div className="font-medium text-slate-900">{agentName(item.agentId)} <span className="font-normal text-slate-500">· {fmtCny(item.cost)}</span></div><div className="mt-0.5 text-slate-700">{item.tip}</div></div>)}
            </SectionCard>
          )}
        </div>
      </div>

      {isPlatform && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="text-slate-600">成本 =（输入 − 缓存命中）× 输入单价 + 缓存命中 × 缓存单价 + 输出 × 输出单价 + 外部调用费。模型单价、缓存计费、分摊方式与外部调用费在「配置 › 成本规则」中维护。</span>
          <Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/config/cost`}>成本规则</Link></Button>
        </div>
      )}
    </div>
  );
}
