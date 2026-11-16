// N13 会话与 Trace：全局列表（可按租户 / 应用 / 智能体 / 状态 / 质量 / 反馈筛选）
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { agentName, agentsOfApp, findAgent, appName, mockOpsAppsData, mockOpsTenantsData, tenantName } from './opsCatalog';
import { filterSessions, filterTraces, traceScore, type TraceFilter } from './opsSelectors';
import { handleFetchSessions, handleFetchTraces } from './opsActions';
import {
  FeedbackTag, PageHeader, SectionCard, SpanStatusBadge, fmtCny, fmtInt, fmtMs, fmtScore, fmtTokens, sessionPath, tracePathV2,
} from './opsUi';
import { useViewer } from './viewer';

const PAGE_SIZE = 20;

function scoreTone(score: number | null) {
  if (score === null) return 'text-slate-400';
  if (score >= 0.85) return 'text-emerald-700';
  if (score >= 0.7) return 'text-amber-700';
  return 'text-rose-700';
}

/** 可嵌入应用 / 智能体详情页的会话与 Trace 浏览器 */
export function TraceExplorer({ appId: fixedAppId, agentId: fixedAgentId, fixedTenantId }: { appId?: string; agentId?: string; fixedTenantId?: string }) {
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [view, setView] = useState<'sessions' | 'traces'>('traces');
  const [tenantId, setTenantId] = useState<string>(fixedTenantId ?? 'all');
  const [appId, setAppId] = useState<string>(fixedAppId ?? 'all');
  const [agentId, setAgentId] = useState<string>(fixedAgentId ?? 'all');
  const [status, setStatus] = useState<NonNullable<TraceFilter['status']>>('all');
  const [quality, setQuality] = useState<NonNullable<TraceFilter['quality']>>('all');
  const [feedback, setFeedback] = useState<NonNullable<TraceFilter['feedback']>>('all');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);

  const effectiveTenants = tenantScope ?? (tenantId === 'all' ? null : [tenantId]);
  const filter: TraceFilter = { tenantIds: effectiveTenants, appId: appId === 'all' ? undefined : appId, agentId: agentId === 'all' ? undefined : agentId, status, quality, feedback, keyword };
  const traces = useMemo(() => filterTraces(filter), [JSON.stringify(filter)]);
  const sessions = useMemo(() => filterSessions(filter), [JSON.stringify(filter)]);
  const appOptions = mockOpsAppsData.filter((app) => !tenantScope || mockOpsTenantsData.some((tenant) => tenantScope.includes(tenant.tenantId) && tenant.appIds.includes(app.appId)));
  const agentOptions = appId === 'all' ? [] : agentsOfApp(appId);
  const pageCount = Math.max(1, Math.ceil((view === 'traces' ? traces.length : sessions.length) / PAGE_SIZE));

  function refetch(next: Partial<{ view: 'sessions' | 'traces'; page: number }> = {}) {
    const params = { range: viewer.range, tenantId: effectiveTenants?.[0], appId: filter.appId, agentId: filter.agentId, status, feedback, quality, keyword: keyword || undefined, page: next.page ?? 1, pageSize: PAGE_SIZE };
    if ((next.view ?? view) === 'traces') handleFetchTraces(params);
    else handleFetchSessions(params);
  }

  function update<T>(setter: (value: T) => void) {
    return (value: string) => { setter(value as T); setPage(1); refetch(); };
  }

  return (
    <Tabs value={view} onValueChange={(value) => { setView(value as 'sessions' | 'traces'); setPage(1); refetch({ view: value as 'sessions' | 'traces' }); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList><TabsTrigger value="traces">Trace（{traces.length}）</TabsTrigger><TabsTrigger value="sessions">会话（{sessions.length}）</TabsTrigger></TabsList>
        <div className="flex flex-wrap items-center gap-2">
          {isPlatform && !fixedTenantId && <Select value={tenantId} onValueChange={update(setTenantId)}><SelectTrigger className="h-8 w-32 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部租户</SelectItem>{mockOpsTenantsData.map((tenant) => <SelectItem key={tenant.tenantId} value={tenant.tenantId}>{tenant.tenantName}</SelectItem>)}</SelectContent></Select>}
          {!fixedAppId && <Select value={appId} onValueChange={(value) => { setAppId(value); setAgentId('all'); setPage(1); refetch(); }}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部应用</SelectItem>{appOptions.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select>}
          {!fixedAgentId && agentOptions.length > 0 && <Select value={agentId} onValueChange={update(setAgentId)}><SelectTrigger className="h-8 w-40 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部智能体</SelectItem>{agentOptions.map((agent) => <SelectItem key={agent.agentId} value={agent.agentId}>{agent.agentName}</SelectItem>)}</SelectContent></Select>}
          <Select value={status} onValueChange={update(setStatus)}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部状态</SelectItem><SelectItem value="ok">成功</SelectItem><SelectItem value="error">异常</SelectItem><SelectItem value="timeout">超时</SelectItem><SelectItem value="risk">有风险</SelectItem></SelectContent></Select>
          <Select value={quality} onValueChange={update(setQuality)}><SelectTrigger className="h-8 w-32 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部质量分</SelectItem><SelectItem value="high">高（≥0.85）</SelectItem><SelectItem value="medium">中（0.70–0.84）</SelectItem><SelectItem value="low">低（&lt;0.70）</SelectItem></SelectContent></Select>
          <Select value={feedback} onValueChange={update(setFeedback)}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部反馈</SelectItem><SelectItem value="up">点赞</SelectItem><SelectItem value="down">点踩</SelectItem><SelectItem value="none">未反馈</SelectItem></SelectContent></Select>
          <Input className="h-8 w-52 bg-white text-xs" value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1); }} onKeyDown={(event) => event.key === 'Enter' && refetch()} placeholder="Trace / 会话 / 用户 / 内容" />
        </div>
      </div>

      <TabsContent value="traces">
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white"><Table className="min-w-[1440px]">
          <TableHeader><TableRow><TableHead className="w-36">开始时间</TableHead><TableHead>Trace / 会话</TableHead>{isPlatform && <TableHead>租户</TableHead>}<TableHead>应用</TableHead><TableHead className="min-w-[300px]">输入 / 输出</TableHead><TableHead>状态</TableHead><TableHead className="min-w-[240px]">参与智能体</TableHead><TableHead className="text-right">耗时 / 首响</TableHead><TableHead className="text-right">LLM / Tool</TableHead><TableHead className="text-right">Token</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}<TableHead className="text-right">质量</TableHead><TableHead>反馈</TableHead><TableHead className="sticky right-0 bg-slate-50 text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{traces.length === 0 ? <TableRow><TableCell colSpan={14} className="py-12 text-center text-slate-400">当前筛选条件下没有 Trace。</TableCell></TableRow> : traces.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((trace) => {
            const score = traceScore(trace);
            return <TableRow key={trace.traceId}>
              <TableCell className="whitespace-nowrap text-xs text-slate-600">{trace.startedAt}<div className="text-slate-400">第 {trace.turnSeq} 轮</div></TableCell>
              <TableCell className="font-mono text-[11px]"><Link to={tracePathV2(trace.traceId)} className="text-blue-600 hover:underline">{trace.traceId}</Link><div><Link to={sessionPath(trace.sessionId)} className="text-slate-400 hover:text-blue-600">{trace.sessionId}</Link></div></TableCell>
              {isPlatform && <TableCell className="whitespace-nowrap text-xs">{tenantName(trace.tenantId)}</TableCell>}
              <TableCell className="whitespace-nowrap text-xs">{appName(trace.appId)}</TableCell>
              <TableCell className="max-w-[360px]"><div className="line-clamp-1 text-sm text-slate-900">{trace.input}</div><div className="line-clamp-1 text-xs text-slate-500">{trace.output}</div></TableCell>
              <TableCell><div className="flex flex-col items-start gap-1"><SpanStatusBadge status={trace.status} />{trace.risk && <Badge className="border-rose-200 bg-white text-rose-700">风险</Badge>}</div></TableCell>
              <TableCell className="min-w-[240px]"><div className="space-y-1">{trace.agentIds.map((id) => { const role = findAgent(id)?.role; return <div key={id} className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-700"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${role === 'main' ? 'bg-blue-500' : role === 'background' ? 'bg-violet-500' : 'bg-cyan-500'}`} title={role === 'main' ? '主智能体' : role === 'background' ? '后台智能体' : '子智能体'} />{agentName(id)}</div>; })}</div></TableCell>
              <TableCell className="whitespace-nowrap text-right text-xs">{fmtMs(trace.durationMs)}<div className="text-slate-400">{fmtMs(trace.firstResponseMs)}</div></TableCell>
              <TableCell className="text-right text-xs">{trace.llmCalls} / {trace.toolCalls}{trace.toolErrors > 0 && <div className="text-rose-600">失败 {trace.toolErrors}</div>}</TableCell>
              <TableCell className="text-right text-xs">{fmtTokens(trace.inputTokens + trace.outputTokens)}</TableCell>
              {isPlatform && <TableCell className="text-right text-xs">{fmtCny(trace.cost)}</TableCell>}
              <TableCell className={`text-right font-semibold ${scoreTone(score)}`}>{fmtScore(score)}</TableCell>
              <TableCell><FeedbackTag value={trace.feedback} /></TableCell>
              <TableCell className="sticky right-0 bg-white text-right"><Button asChild size="sm" variant="outline"><Link to={tracePathV2(trace.traceId)}>查看</Link></Button></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table></div>
      </TabsContent>

      <TabsContent value="sessions">
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white"><Table className="min-w-[1200px]">
          <TableHeader><TableRow><TableHead>会话 ID</TableHead>{isPlatform && <TableHead>租户</TableHead>}<TableHead>应用 / 渠道</TableHead><TableHead>开始时间</TableHead><TableHead className="min-w-[260px]">会话摘要</TableHead><TableHead className="text-right">轮次</TableHead><TableHead className="text-right">耗时</TableHead><TableHead className="text-right">Token</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}<TableHead className="text-right">质量</TableHead><TableHead>反馈</TableHead><TableHead>状态</TableHead><TableHead className="sticky right-0 bg-slate-50 text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{sessions.length === 0 ? <TableRow><TableCell colSpan={13} className="py-12 text-center text-slate-400">当前筛选条件下没有会话。</TableCell></TableRow> : sessions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
            <TableRow key={item.session.sessionId}>
              <TableCell className="font-mono text-[11px]"><Link to={sessionPath(item.session.sessionId)} className="text-blue-600 hover:underline">{item.session.sessionId}</Link><div className="text-slate-400">{item.session.userId}</div></TableCell>
              {isPlatform && <TableCell className="whitespace-nowrap text-xs">{tenantName(item.session.tenantId)}</TableCell>}
              <TableCell className="whitespace-nowrap text-xs">{appName(item.session.appId)}<div className="text-slate-400">{item.session.channel}</div></TableCell>
              <TableCell className="whitespace-nowrap text-xs text-slate-600">{item.session.startedAt}</TableCell>
              <TableCell className="max-w-[320px]"><div className="line-clamp-2 text-sm text-slate-800">{item.session.summary}</div></TableCell>
              <TableCell className="text-right">{item.turns}</TableCell>
              <TableCell className="text-right text-xs">{fmtMs(item.durationMs)}</TableCell>
              <TableCell className="text-right text-xs">{fmtTokens(item.totalTokens)}</TableCell>
              {isPlatform && <TableCell className="text-right text-xs">{fmtCny(item.cost)}</TableCell>}
              <TableCell className={`text-right font-semibold ${scoreTone(item.avgScore)}`}>{fmtScore(item.avgScore)}</TableCell>
              <TableCell><FeedbackTag value={item.feedback} /></TableCell>
              <TableCell><div className="flex flex-col items-start gap-1"><SpanStatusBadge status={item.status} />{item.riskCount > 0 && <span className="text-[11px] text-rose-600">{item.riskCount} 条风险</span>}</div></TableCell>
              <TableCell className="sticky right-0 bg-white text-right"><Button asChild size="sm" variant="outline"><Link to={sessionPath(item.session.sessionId)}>查看</Link></Button></TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></div>
      </TabsContent>

      {pageCount > 1 && <div className="mt-3 flex items-center justify-end gap-2 text-xs text-slate-500"><span>第 {page} / {pageCount} 页</span><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => { setPage(page - 1); refetch({ page: page - 1 }); }}>上一页</Button><Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => { setPage(page + 1); refetch({ page: page + 1 }); }}>下一页</Button></div>}
      <p className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400"><span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />主智能体</span><span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-cyan-500" />子智能体</span><span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-violet-500" />后台智能体</span><span>原始会话与 Trace 保留 30 天；示例数据共 {fmtInt(traces.length)} 条 Trace。</span></p>
    </Tabs>
  );
}

export default function TraceExplorerPage() {
  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader title="会话与 Trace" description="一条 Trace 是应用处理的一轮请求，包含主智能体、子智能体、后台智能体的全部 LLM、工具、检索与 Skill 调用。" />
      <SectionCard title="浏览" description="可切换按 Trace 或按会话查看；点击进入调用链详情"><TraceExplorer /></SectionCard>
    </div>
  );
}
