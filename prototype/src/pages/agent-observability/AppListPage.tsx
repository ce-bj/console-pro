// N13 应用与智能体：应用卡片（智能体组成 + 核心指标）与应用实例（租户 × 应用）列表
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { agentsOfApp, appColor, mockOpsAppsData, mockOpsTenantsData, productionVersion, tenantName } from './opsCatalog';
import { aggregatePair, dailySeries, groupBy, healthOf, needsAttention } from './opsSelectors';
import { handleFetchApps } from './opsActions';
import { Sparkline } from './charts';
import {
  DeltaTag, HealthBadge, PageHeader, RoleBadge, SectionCard, agentPath, appPath, fmtCny, fmtInt, fmtMs, fmtPct, fmtScore, fmtTokens,
} from './opsUi';
import { useViewer } from './viewer';
import { filterTenants, usePaged } from './opsPickers';

export default function AppListPage() {
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [keyword, setKeyword] = useState('');
  const [params, setParams] = useSearchParams();
  const healthFilter = params.get('health') ?? 'all';
  const location = useLocation();
  useEffect(() => {
    if (location.hash === '#instances') document.getElementById('instances')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash]);
  const range = viewer.range;
  const apps = mockOpsAppsData.filter((app) => (!tenantScope || mockOpsTenantsData.some((tenant) => tenantScope.includes(tenant.tenantId) && tenant.appIds.includes(app.appId)))
    && (!keyword.trim() || app.appName.includes(keyword.trim()) || agentsOfApp(app.appId).some((agent) => agent.agentName.includes(keyword.trim()))));

  const instances = useMemo(() => groupBy({ tenantIds: tenantScope, range }, 'tenantId').flatMap((tenant) => groupBy({ tenantIds: [tenant.key], range }, 'appId').map((app) => ({ tenantId: tenant.key, appId: app.key, stats: app.stats, health: healthOf(app.stats) }))), [tenantScope, range]);
  const [tenantKeyword, setTenantKeyword] = useState('');
  const [instanceApp, setInstanceApp] = useState('all');
  // 应用实例 = 租户数 × 应用数，租户多时必须支持租户模糊搜索 + 分页
  const filteredInstances = useMemo(() => {
    const tenantRank = new Map(filterTenants(tenantKeyword).map((tenant, index) => [tenant.tenantId, index]));
    return instances
      .filter((item) => (healthFilter === 'all' || (healthFilter === 'attention' ? needsAttention(item.health.status) : item.health.status === healthFilter))
        && (instanceApp === 'all' || item.appId === instanceApp)
        && (!tenantKeyword.trim() || tenantRank.has(item.tenantId)))
      .sort((a, b) => (a.health.status === 'risk' ? -1 : 0) - (b.health.status === 'risk' ? -1 : 0) || b.stats.requests - a.stats.requests);
  }, [instances, healthFilter, instanceApp, tenantKeyword]);
  // PAGINATION: page,pageSize
  const { rows: pagedInstances, pager } = usePaged(filteredInstances, 10, `${healthFilter}-${instanceApp}-${tenantKeyword}-${range}`);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        title="应用与智能体"
        description="应用是平台产品（如智能客服PRO、AI 运营助手），由一个主智能体和若干子智能体、后台智能体组成；租户开通后形成应用实例。"
        actions={<Input className="h-8 w-56 bg-white text-xs" placeholder="搜索应用或智能体" value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && handleFetchApps({ range, tenantId: tenantScope?.[0], keyword })} />}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        {apps.map((app) => {
          const scope = { tenantIds: tenantScope, appId: app.appId, range };
          const { current, previous } = aggregatePair(scope);
          const health = healthOf(current);
          const daily = dailySeries(scope);
          const agents = agentsOfApp(app.appId);
          const tenantCount = mockOpsTenantsData.filter((tenant) => tenant.appIds.includes(app.appId)).length;
          return (
            <Card key={app.appId} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div><div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: appColor(app.appId) }} /><CardTitle className="text-base"><Link to={appPath(app.appId)} className="hover:text-blue-600">{app.appName}</Link></CardTitle><HealthBadge status={health.status} reasons={health.reasons} skipped={health.skipped} /></div><div className="mt-1 text-xs text-slate-500">{app.category} · 版本 {app.currentVersion}{isPlatform && ` · ${tenantCount} 个租户开通`}</div></div>
                  <Sparkline values={daily.map((point) => point.stats.requests)} color={appColor(app.appId)} />
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-500">{app.description}</p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <div className="space-y-1.5">{agents.map((agent) => (
                  <Link key={agent.agentId} to={agentPath(app.appId, agent.agentId)} className="flex items-center justify-between gap-2 rounded-md border border-slate-100 px-2.5 py-1.5 text-sm hover:border-blue-200 hover:bg-blue-50/40">
                    <span className="flex min-w-0 items-center gap-2"><span className="text-slate-300">{agent.role === 'main' ? '●' : '└'}</span><span className="truncate text-slate-800">{agent.agentName}</span></span>
                    <span className="flex shrink-0 items-center gap-2"><span className="font-mono text-[11px] text-slate-400">{productionVersion(agent.agentId)?.version}</span><RoleBadge role={agent.role} /></span>
                  </Link>
                ))}</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    ['会话', fmtInt(current.sessions), <DeltaTag key="d1" current={current.sessions} previous={previous.sessions} />],
                    ['成功率', fmtPct(current.successRate, 2), null],
                    ['P95', fmtMs(current.p95Ms), null],
                    ['满意率', fmtPct(current.satisfactionRate), null],
                    ['质量分', fmtScore(current.avgScore), null],
                    [isPlatform ? '单会话成本' : '单会话 Token', isPlatform ? fmtCny(current.costPerSession) : fmtTokens(current.sessions ? current.totalTokens / current.sessions : 0), null],
                  ].map(([label, value, delta]) => <div key={String(label)} className="rounded-md bg-slate-50 px-2.5 py-2"><div className="text-[11px] text-slate-400">{label}</div><div className="mt-0.5 font-semibold text-slate-900">{value}</div>{delta}</div>)}
                </div>
                <div className="mt-auto flex gap-2"><Button asChild size="sm"><Link to={appPath(app.appId)}>应用详情</Link></Button><Button asChild size="sm" variant="outline"><Link to={appPath(app.appId, 'topology')}>调用拓扑</Link></Button></div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div id="instances" />
      <SectionCard title={isPlatform ? `应用实例（租户 × 应用）· ${filteredInstances.length}` : '已开通的应用'} description="点击进入按租户过滤的应用详情；健康原因悬停徽标查看" actions={<div className="flex flex-wrap items-center gap-2">{isPlatform && <Input className="h-8 w-48 bg-white text-xs" placeholder="模糊搜索租户名称 / 编码 / 行业" value={tenantKeyword} onChange={(event) => setTenantKeyword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && handleFetchApps({ range, keyword: tenantKeyword || undefined })} />}<Select value={instanceApp} onValueChange={setInstanceApp}><SelectTrigger className="h-8 w-32 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部应用</SelectItem>{apps.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select><Select value={healthFilter} onValueChange={(value) => { const copy = new URLSearchParams(params); if (value === 'all') copy.delete('health'); else copy.set('health', value); setParams(copy, { replace: true }); }}><SelectTrigger className="h-8 w-32 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部状态</SelectItem><SelectItem value="attention">需要关注</SelectItem><SelectItem value="risk">风险</SelectItem><SelectItem value="warning">关注</SelectItem><SelectItem value="healthy">健康</SelectItem><SelectItem value="no_data">无数据</SelectItem></SelectContent></Select></div>} bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1100px]">
          <TableHeader><TableRow>{isPlatform && <TableHead>租户</TableHead>}<TableHead>应用</TableHead><TableHead>健康</TableHead><TableHead className="text-right">会话</TableHead><TableHead className="text-right">对话数</TableHead><TableHead className="text-right">成功率</TableHead><TableHead className="text-right">P95</TableHead><TableHead className="text-right">满意率</TableHead><TableHead className="text-right">质量分</TableHead><TableHead className="text-right">Token</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}<TableHead className="text-right">风险 Trace</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{pagedInstances.map((item) => (
            <TableRow key={`${item.tenantId}-${item.appId}`}>
              {isPlatform && <TableCell className="font-medium">{tenantName(item.tenantId)}</TableCell>}
              <TableCell><span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-sm" style={{ background: appColor(item.appId) }} />{mockOpsAppsData.find((app) => app.appId === item.appId)?.appName}</span></TableCell>
              <TableCell><HealthBadge status={item.health.status} reasons={item.health.reasons} skipped={item.health.skipped} />{item.health.reasons.length > 0 && <div className="mt-1 max-w-[220px] text-[11px] text-slate-500">{item.health.reasons.join('；')}</div>}</TableCell>
              <TableCell className="text-right">{fmtInt(item.stats.sessions)}</TableCell>
              <TableCell className="text-right">{fmtInt(item.stats.requests)}</TableCell>
              <TableCell className="text-right">{fmtPct(item.stats.successRate, 2)}</TableCell>
              <TableCell className="text-right">{fmtMs(item.stats.p95Ms)}</TableCell>
              <TableCell className="text-right">{fmtPct(item.stats.satisfactionRate)}</TableCell>
              <TableCell className="text-right">{fmtScore(item.stats.avgScore)}</TableCell>
              <TableCell className="text-right">{fmtTokens(item.stats.totalTokens)}</TableCell>
              {isPlatform && <TableCell className="text-right">{fmtCny(item.stats.cost)}</TableCell>}
              <TableCell className="text-right">{fmtInt(item.stats.riskTraces)}</TableCell>
              <TableCell className="text-right"><Button asChild size="sm" variant="outline"><Link to={`${appPath(item.appId)}${isPlatform ? `?tenant=${item.tenantId}` : ''}`}>查看</Link></Button></TableCell>
            </TableRow>
          ))}{pagedInstances.length === 0 && <TableRow><TableCell colSpan={13} className="py-8 text-center text-xs text-slate-400">没有匹配的应用实例</TableCell></TableRow>}</TableBody>
        </Table></div>
        {pager}
      </SectionCard>
      {apps.length === 0 && <Badge className="border-slate-200 bg-white text-slate-500">没有匹配的应用</Badge>}
    </div>
  );
}
