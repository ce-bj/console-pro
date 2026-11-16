// N13 租户（仅平台）：租户列表与租户详情
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { appColor, appName, findTenant, mockOpsTenantsData } from './opsCatalog';
import { mockOpsAlertEventsData } from './opsQuality';
import { mockTraceRecordsData } from './opsTraces';
import { aggregatePair, dailySeries, groupBy, healthOf, modelUsage, rangeDates } from './opsSelectors';
import { handleFetchOpsTenantDetail, handleFetchOpsTenants } from './opsActions';
import { ShareBar, TrendChart } from './charts';
import { IssueTable, ModelUsageTable } from './opsPanels';
import {
  DeltaTag, HealthBadge, KpiGrid, KpiTile, OPS_BASE, PageHeader, SectionCard, appPath, fmtCny, fmtInt, fmtMs, fmtPct, fmtScore, fmtTokens,
  tenantPath,
} from './opsUi';
import { useViewer } from './viewer';
import type { HealthStatus } from './opsTypes';
import { fuzzyScore, usePaged } from './opsPickers';

type SortKey = 'risk' | 'cost' | 'requests' | 'satisfaction';

export function TenantListPage() {
  const { viewer } = useViewer();
  const navigate = useNavigate();
  const range = viewer.range;
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<HealthStatus | 'all'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('risk');
  const rows = useMemo(() => mockOpsTenantsData.map((tenant) => {
    const { current, previous } = aggregatePair({ tenantIds: [tenant.tenantId], range });
    return { tenant, current, previous, health: healthOf(current), openAlerts: mockOpsAlertEventsData.filter((event) => event.tenantId === tenant.tenantId && event.status !== 'recovered').length };
  }), [range]);
  const filtered = rows
    .filter((row) => (status === 'all' || row.health.status === status) && fuzzyScore(keyword, { primary: row.tenant.tenantName, secondary: [row.tenant.tenantId, row.tenant.industry, row.tenant.customerOwner] }) > 0)
    .sort((a, b) => {
      if (sortKey === 'cost') return b.current.cost - a.current.cost;
      if (sortKey === 'requests') return b.current.requests - a.current.requests;
      if (sortKey === 'satisfaction') return (a.current.satisfactionRate ?? 0) - (b.current.satisfactionRate ?? 0);
      const rank: Record<HealthStatus, number> = { risk: 0, warning: 1, healthy: 2, no_data: 3 };
      return rank[a.health.status] - rank[b.health.status] || b.current.riskTraces - a.current.riskTraces;
    });

  // PAGINATION: page,pageSize
  const { rows: pagedRows, pager } = usePaged(filtered, 20, `${keyword}-${status}-${sortKey}-${range}`);

  function refetch(next: Partial<{ status: string; sortBy: string }> = {}) {
    handleFetchOpsTenants({ range, keyword: keyword || undefined, status: next.status ?? status, sortBy: next.sortBy ?? sortKey });
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader title="租户" description="按租户汇总已开通应用的运行、质量与成本；进入租户可切换到该租户视角预览。" actions={<>
        <Input className="h-8 w-60 bg-white text-xs" placeholder="模糊搜索租户名称 / 编码 / 行业 / 负责人" value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && refetch()} />
        <Select value={status} onValueChange={(value) => { setStatus(value as HealthStatus | 'all'); refetch({ status: value }); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部状态</SelectItem><SelectItem value="risk">风险</SelectItem><SelectItem value="warning">关注</SelectItem><SelectItem value="healthy">健康</SelectItem><SelectItem value="no_data">无数据</SelectItem></SelectContent></Select>
        <Select value={sortKey} onValueChange={(value) => { setSortKey(value as SortKey); refetch({ sortBy: value }); }}><SelectTrigger className="h-8 w-32 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="risk">按风险排序</SelectItem><SelectItem value="cost">按成本排序</SelectItem><SelectItem value="requests">按对话数排序</SelectItem><SelectItem value="satisfaction">按满意率升序</SelectItem></SelectContent></Select>
      </>} />
      <Card><CardContent className="p-0"><div className="overflow-x-auto"><Table className="min-w-[1280px]">
        <TableHeader><TableRow><TableHead>租户</TableHead><TableHead>已开通应用</TableHead><TableHead>健康</TableHead><TableHead className="text-right">会话</TableHead><TableHead className="text-right">对话数</TableHead><TableHead className="text-right">成功率</TableHead><TableHead className="text-right">满意率</TableHead><TableHead className="text-right">质量分</TableHead><TableHead className="text-right">Token</TableHead><TableHead className="text-right">成本</TableHead><TableHead className="text-right">单会话成本</TableHead><TableHead className="text-right">风险 / 告警</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
        <TableBody>{pagedRows.map((row) => (
          <TableRow key={row.tenant.tenantId}>
            <TableCell><Link to={tenantPath(row.tenant.tenantId)} className="font-medium text-slate-900 hover:text-blue-600">{row.tenant.tenantName}</Link><div className="text-xs text-slate-500">{row.tenant.industry} · {row.tenant.plan} · {row.tenant.customerOwner}</div></TableCell>
            <TableCell><div className="flex flex-wrap gap-1">{row.tenant.appIds.map((appId) => <Badge key={appId} className="border-slate-200 bg-white text-slate-600"><span className="mr-1 h-1.5 w-1.5 rounded-sm" style={{ background: appColor(appId) }} />{appName(appId)}</Badge>)}</div></TableCell>
            <TableCell><HealthBadge status={row.health.status} reasons={row.health.reasons} skipped={row.health.skipped} /></TableCell>
            <TableCell className="text-right">{fmtInt(row.current.sessions)}<div><DeltaTag current={row.current.sessions} previous={row.previous.sessions} /></div></TableCell>
            <TableCell className="text-right">{fmtInt(row.current.requests)}</TableCell>
            <TableCell className="text-right">{fmtPct(row.current.successRate, 2)}</TableCell>
            <TableCell className="text-right">{fmtPct(row.current.satisfactionRate)}</TableCell>
            <TableCell className="text-right">{fmtScore(row.current.avgScore)}</TableCell>
            <TableCell className="text-right">{fmtTokens(row.current.totalTokens)}</TableCell>
            <TableCell className="text-right">{fmtCny(row.current.cost)}<div><DeltaTag current={row.current.cost} previous={row.previous.cost} direction="lower_better" /></div></TableCell>
            <TableCell className="text-right">{fmtCny(row.current.costPerSession)}</TableCell>
            <TableCell className="text-right">{fmtInt(row.current.riskTraces)}{row.openAlerts > 0 && <div className="text-xs text-rose-600">{row.openAlerts} 条告警</div>}</TableCell>
            <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => navigate(tenantPath(row.tenant.tenantId))}>查看</Button></TableCell>
          </TableRow>
        ))}</TableBody>
      </Table></div>{pager}</CardContent></Card>
    </div>
  );
}

export function TenantDetailPage() {
  const { tenantId = '' } = useParams<{ tenantId: string }>();
  const navigate = useNavigate();
  const { viewer, setViewer } = useViewer();
  const tenant = findTenant(tenantId);
  const range = viewer.range;
  const scope = { tenantIds: [tenantId], range };
  const { current, previous } = useMemo(() => aggregatePair(scope), [tenantId, range]);
  const daily = useMemo(() => dailySeries(scope), [tenantId, range]);
  const apps = useMemo(() => groupBy(scope, 'appId'), [tenantId, range]);
  const appDaily = useMemo(() => apps.map((app) => ({ appId: app.key, points: dailySeries({ ...scope, appId: app.key }) })), [apps]);
  const models = useMemo(() => modelUsage(scope), [tenantId, range]);
  if (!tenant) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到租户：{tenantId}</CardContent></Card>;
  handleFetchOpsTenantDetail({ tenantId, range });
  const health = healthOf(current);
  const labels = rangeDates(range);
  const issues = mockTraceRecordsData.filter((trace) => trace.tenantId === tenantId && trace.risk);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        crumbs={[{ label: '租户', to: `${OPS_BASE}/tenants` }, { label: tenant.tenantName }]}
        title={tenant.tenantName}
        badges={<><HealthBadge status={health.status} reasons={health.reasons} skipped={health.skipped} /><Badge className="border-slate-900 bg-slate-900 text-white">{tenant.plan}</Badge></>}
        description={`${tenant.industry} · 客户成功 ${tenant.customerOwner} · 接入于 ${tenant.onboardedAt}`}
        actions={<Button size="sm" variant="outline" onClick={() => { setViewer({ role: 'tenant', tenantId }); navigate(OPS_BASE); }}>以该租户视角预览</Button>}
      />
      <KpiGrid>
        <KpiTile label="活跃会话数" value={fmtInt(current.sessions)} delta={<DeltaTag current={current.sessions} previous={previous.sessions} />} spark={daily.map((point) => point.stats.sessions)} />
        <KpiTile label="对话数" value={fmtInt(current.requests)} delta={<DeltaTag current={current.requests} previous={previous.requests} />} />
        <KpiTile label="请求成功率" value={fmtPct(current.successRate, 2)} delta={<DeltaTag current={current.successRate} previous={previous.successRate} direction="higher_better" mode="points" />} />
        <KpiTile label="用户满意率" value={fmtPct(current.satisfactionRate)} hint={`反馈覆盖 ${fmtPct(current.feedbackCoverage)}`} delta={<DeltaTag current={current.satisfactionRate} previous={previous.satisfactionRate} direction="higher_better" mode="points" />} />
        <KpiTile label="Token 消耗" value={fmtTokens(current.totalTokens)} delta={<DeltaTag current={current.totalTokens} previous={previous.totalTokens} />} />
        <KpiTile label="模型成本" value={fmtCny(current.cost)} hint={`单会话 ${fmtCny(current.costPerSession)}`} delta={<DeltaTag current={current.cost} previous={previous.cost} direction="lower_better" />} />
      </KpiGrid>
      <div className="grid gap-5 xl:grid-cols-3">{apps.map((app) => {
        const appHealth = healthOf(app.stats);
        return (
          <Card key={app.key}><CardContent className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2"><Link to={`${appPath(app.key)}?tenant=${tenantId}`} className="inline-flex items-center gap-2 font-semibold text-slate-900 hover:text-blue-600"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: appColor(app.key) }} />{appName(app.key)}</Link><HealthBadge status={appHealth.status} reasons={appHealth.reasons} skipped={appHealth.skipped} /></div>
            <div className="grid grid-cols-3 gap-2 text-xs">{[['会话', fmtInt(app.stats.sessions)], ['成功率', fmtPct(app.stats.successRate, 2)], ['P95', fmtMs(app.stats.p95Ms)], ['满意率', fmtPct(app.stats.satisfactionRate)], ['质量分', fmtScore(app.stats.avgScore)], ['成本', fmtCny(app.stats.cost)]].map(([label, value]) => <div key={label} className="rounded-md bg-slate-50 px-2.5 py-2"><div className="text-[11px] text-slate-400">{label}</div><div className="mt-0.5 font-semibold text-slate-900">{value}</div></div>)}</div>
            {appHealth.reasons.length > 0 && <div className="text-xs text-rose-700">{appHealth.reasons.join('；')}</div>}
          </CardContent></Card>
        );
      })}</div>
      <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard title="模型成本（按应用）"><TrendChart kind="stacked" labels={labels} series={appDaily.map((item) => ({ key: item.appId, name: appName(item.appId), color: appColor(item.appId), values: item.points.map((point) => point.stats.cost) }))} format={fmtCny} /></SectionCard>
        <SectionCard title="成本构成"><ShareBar items={apps.map((app) => ({ key: app.key, label: appName(app.key), value: app.stats.cost, color: appColor(app.key) }))} format={fmtCny} /></SectionCard>
      </div>
      <SectionCard title="模型调用统计" bodyClassName="p-0"><ModelUsageTable rows={models} isPlatform /></SectionCard>
      <SectionCard title={`问题样本（${issues.length}）`} actions={<Button size="sm" variant="outline" onClick={() => navigate(`${OPS_BASE}/quality/issues?tenant=${tenantId}`)}>去处理</Button>} bodyClassName="p-0"><IssueTable traces={issues} isPlatform={false} /></SectionCard>
    </div>
  );
}
