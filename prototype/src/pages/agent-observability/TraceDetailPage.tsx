// N13 Trace 详情：调用树 + 时间线（含异步后台智能体）、推理轨迹、链路分析、评分与风险
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SPAN_TYPE_CONFIG, agentName, appName, findAgent, modelName, tenantName } from './opsCatalog';
import { findTrace } from './opsTraces';
import { handleFetchTraceDetail } from './opsActions';
import { ShareBar } from './charts';
import { RISK_CONFIG, RISK_REVIEW_STATUS_CONFIG, RISK_SOURCE_CONFIG } from './data';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { findEvaluator, mockAgentEvaluatorSelectionsData } from './opsEvaluators';
import { mockAutoAttributionsData } from './opsQuality';
import { AttributionTag } from './IssuesPage';

/** 历史评分编码到评分标准库的映射 */
const SCORE_ALIAS: Record<string, string> = { action_alignment: 'tool_selection' };
import {
  FeedbackTag, KpiGrid, KpiTile, OPS_BASE, PageHeader, PlatformOnlyTag, RoleBadge, SectionCard, SpanStatusBadge, agentPath, appPath,
  fmtCny, fmtInt, fmtMs, fmtScore, fmtTokens, sessionPath, useTabParam,
} from './opsUi';
import { useViewer } from './viewer';
import type { TraceSpan } from './opsTypes';

interface TreeRow { span: TraceSpan; depth: number }

function buildTree(spans: TraceSpan[]): TreeRow[] {
  const children = new Map<string | null, TraceSpan[]>();
  spans.forEach((span) => children.set(span.parentSpanId, [...(children.get(span.parentSpanId) ?? []), span]));
  const rows: TreeRow[] = [];
  const walk = (parentId: string | null, depth: number) => {
    (children.get(parentId) ?? []).sort((a, b) => a.startMs - b.startMs).forEach((span) => { rows.push({ span, depth }); walk(span.spanId, depth + 1); });
  };
  walk(null, 0);
  return rows;
}

function spanSummary(span: TraceSpan, isPlatform: boolean) {
  if (span.spanType === 'LLM') return `${modelName(span.modelId)} · ${fmtTokens((span.inputTokens ?? 0) + (span.outputTokens ?? 0))} tok${isPlatform && span.cost ? ` · ${fmtCny(span.cost)}` : ''}`;
  if (span.spanType === 'RETRIEVER') return span.output ?? '';
  if (span.spanType === 'AGENT') return `${findAgent(span.agentId ?? '')?.role === 'background' ? '后台 · ' : ''}${span.output ?? ''}`;
  if (span.spanType === 'TOOL') return span.error ?? span.output ?? '';
  return '';
}

export default function TraceDetailPage() {
  const { traceId = '' } = useParams<{ traceId: string }>();
  const navigate = useNavigate();
  const { isPlatform, tenantScope } = useViewer();
  const [tab, setTab] = useTabParam('tree');
  const trace = findTrace(traceId);
  const rows = useMemo(() => (trace ? buildTree(trace.spans) : []), [traceId]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [promptCode, setPromptCode] = useState<string | null>(null);
  const autoAttribution = mockAutoAttributionsData.find((item) => item.traceId === traceId);

  if (!trace) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到 Trace：{traceId}（原始 Trace 保留 30 天）</CardContent></Card>;
  if (tenantScope && !tenantScope.includes(trace.tenantId)) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">该 Trace 不属于当前租户</CardContent></Card>;
  handleFetchTraceDetail(traceId);

  const visible = (span: TraceSpan) => isPlatform || !span.platformOnly;
  const selected = trace.spans.find((span) => span.spanId === selectedId) ?? trace.spans.find((span) => span.spanType === 'AGENT') ?? trace.spans[0];
  const totalEnd = Math.max(...trace.spans.map((span) => span.startMs + span.durationMs));
  const llmSpans = trace.spans.filter((span) => span.spanType === 'LLM');
  const leafTools = trace.spans.filter((span) => span.spanType === 'TOOL' && !trace.spans.some((child) => child.parentSpanId === span.spanId && child.spanType === 'AGENT'));
  const agentSpans = trace.spans.filter((span) => span.spanType === 'AGENT');
  const descendants = (rootId: string) => { const ids = new Set([rootId]); let grew = true; while (grew) { grew = false; trace.spans.forEach((span) => { if (span.parentSpanId && ids.has(span.parentSpanId) && !ids.has(span.spanId)) { ids.add(span.spanId); grew = true; } }); } return trace.spans.filter((span) => ids.has(span.spanId)); };
  const ownSpans = (agentSpan: TraceSpan) => descendants(agentSpan.spanId).filter((span) => span.agentId === agentSpan.agentId);
  const sessionAgentOrder = Array.from(new Set(trace.spans.filter((span) => span.agentId).sort((a, b) => a.startMs - b.startMs).map((span) => span.agentId as string)));

  return (
    <div className="mx-auto max-w-[1700px] space-y-5">
      <PageHeader
        crumbs={[{ label: '会话与 Trace', to: `${OPS_BASE}/traces` }, { label: trace.sessionId, to: sessionPath(trace.sessionId) }, { label: trace.traceId }]}
        title="Trace 详情"
        badges={<><SpanStatusBadge status={trace.status} /><FeedbackTag value={trace.feedback} /></>}
        description={`${isPlatform ? `${tenantName(trace.tenantId)} · ` : ''}${appName(trace.appId)} · 第 ${trace.turnSeq} 轮 · 应用版本 ${trace.appVersion}`}
        actions={<><Button size="sm" variant="outline" onClick={() => navigate(-1)}>返回</Button><Button asChild size="sm" variant="outline"><Link to={sessionPath(trace.sessionId)}>所属会话</Link></Button>{trace.risk && <Button asChild size="sm"><Link to={`${OPS_BASE}/quality/issues?traceId=${trace.traceId}`}>处理问题样本</Link></Button>}</>}
      />

      <Card><CardContent className="grid gap-x-6 gap-y-3 p-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['Trace ID', <span key="t" className="font-mono">{trace.traceId}</span>],
          ['开始时间', trace.startedAt],
          ['总耗时（用户等待）', fmtMs(trace.durationMs)],
          ['首响', fmtMs(trace.firstResponseMs)],
          ['参与智能体', `${trace.agentIds.length} 个`],
          ['总 Token', `${fmtTokens(trace.inputTokens + trace.outputTokens)}（缓存 ${fmtTokens(trace.cachedTokens)}）`],
          ['会话 ID', <Link key="s" to={sessionPath(trace.sessionId)} className="font-mono text-blue-600 hover:underline">{trace.sessionId}</Link>],
          ['用户 ID', <span key="u" className="font-mono">{trace.userId}</span>],
          ['LLM 调用', `${trace.llmCalls} 次`],
          ['工具调用', `${trace.toolCalls} 次${trace.toolErrors ? `（失败 ${trace.toolErrors}）` : ''}`],
          ['Skill 加载', `${trace.skillLoads} 次`],
          [isPlatform ? '成本' : '应用', isPlatform ? fmtCny(trace.cost) : appName(trace.appId)],
        ].map(([label, value]) => <div key={String(label)}><div className="text-slate-400">{label}</div><div className="mt-0.5 font-medium text-slate-800">{value}</div></div>)}
      </CardContent></Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardContent className="p-4"><div className="text-xs text-slate-400">用户输入</div><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-900">{trace.input}</p></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-xs text-slate-400">最终回复</div><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{trace.output}</p></CardContent></Card>
      </div>

      {trace.risk && (
        <Card className="border-rose-200 bg-rose-50/40"><CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-rose-900">风险分析</span><Badge className={RISK_CONFIG[trace.risk.riskLevel].cls}>{RISK_CONFIG[trace.risk.riskLevel].label}</Badge><Badge className={RISK_REVIEW_STATUS_CONFIG[trace.risk.reviewStatus].cls}>{RISK_REVIEW_STATUS_CONFIG[trace.risk.reviewStatus].label}</Badge>{trace.risk.sourceSignals.map((signal) => <Badge key={signal} className="border-rose-100 bg-white text-rose-700">{RISK_SOURCE_CONFIG[signal]}</Badge>)}</div>
          {autoAttribution && <div className="flex flex-wrap items-start gap-4 rounded-md border border-violet-200 bg-white p-3 text-xs"><div className="min-w-[160px]"><div className="mb-1 text-slate-400">自动归因</div><AttributionTag attribution={autoAttribution} /></div><div className="min-w-0 flex-1"><div className="mb-1 text-slate-400">证据</div><ul className="space-y-0.5 text-slate-700">{autoAttribution.evidence.map((item) => <li key={item.spanName}>· <span className="font-medium">{item.spanName}</span>：{item.finding}</li>)}</ul></div><div className="min-w-0 flex-1"><div className="mb-1 text-slate-400">建议</div><div className="text-slate-700">{autoAttribution.suggestion}</div></div></div>}
          <div className="grid gap-4 text-xs lg:grid-cols-4"><div><div className="text-slate-400">问题类型</div><div className="mt-1 font-medium text-slate-800">{trace.risk.issueType}</div><div className="mt-1 text-slate-500">质检：{trace.risk.reviewScore !== undefined ? `${trace.risk.reviewScore}/5` : '待质检'}</div></div><div><div className="text-slate-400">诊断</div><p className="mt-1 leading-5 text-slate-700">{trace.risk.diagnosis}</p></div><div><div className="text-slate-400">影响</div><p className="mt-1 leading-5 text-slate-700">{trace.risk.customerImpact}</p></div><div><div className="text-slate-400">期望行为</div><p className="mt-1 leading-5 text-slate-700">{trace.risk.expectedBehavior}</p></div></div>
        </CardContent></Card>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="tree">调用树</TabsTrigger><TabsTrigger value="reasoning">推理轨迹</TabsTrigger><TabsTrigger value="analysis">链路分析</TabsTrigger><TabsTrigger value="scores">评分（{trace.scores.length}）</TabsTrigger></TabsList>

        <TabsContent value="tree">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(360px,1fr)]">
            <Card><CardContent className="p-0">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-[11px] text-slate-400"><span>Span（{trace.spans.length}）</span><span>时间线 0 – {fmtMs(totalEnd)} · 虚线框为异步后台智能体</span></div>
              <div className="max-h-[640px] overflow-y-auto">{rows.map(({ span, depth }) => {
                const config = SPAN_TYPE_CONFIG[span.spanType];
                const hidden = !visible(span);
                const left = (span.startMs / totalEnd) * 100;
                const width = Math.max(0.6, (span.durationMs / totalEnd) * 100);
                return (
                  <button key={span.spanId} type="button" onClick={() => setSelectedId(span.spanId)} className={`grid w-full grid-cols-[minmax(0,1fr)_minmax(150px,32%)] items-center gap-3 border-b border-slate-50 px-4 py-1.5 text-left hover:bg-slate-50 ${selected?.spanId === span.spanId ? 'bg-blue-50/60' : ''}`}>
                    <div className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: depth * 16 }}>
                      <Badge className={`${config.cls} shrink-0 px-1.5 py-0 text-[9px]`}>{config.label}</Badge>
                      <span className={`max-w-[65%] shrink-0 truncate text-xs ${span.status !== 'ok' ? 'font-medium text-rose-700' : 'text-slate-800'}`} title={hidden ? undefined : span.name}>{hidden ? '平台行业知识（已隐藏）' : span.name}</span>
                      {span.isAsync && span.spanType === 'AGENT' && <Badge className="shrink-0 border-violet-200 bg-violet-50 px-1.5 py-0 text-[9px] text-violet-700">异步</Badge>}
                      {!hidden && <span className="min-w-0 truncate text-[11px] text-slate-400">{spanSummary(span, isPlatform)}</span>}
                    </div>
                    <div className="flex items-center gap-2"><div className="relative h-3 flex-1 rounded bg-slate-50"><div className={`absolute top-0 h-3 rounded-sm ${span.isAsync ? 'border border-dashed border-violet-400 opacity-70' : ''}`} style={{ left: `${left}%`, width: `${width}%`, background: span.status === 'ok' ? config.bar : '#e34948' }} /></div><span className="w-14 shrink-0 text-right text-[11px] text-slate-500">{fmtMs(span.durationMs)}</span></div>
                  </button>
                );
              })}</div>
            </CardContent></Card>

            {selected && (
              <Card className="self-start"><CardContent className="space-y-4 p-4">
                <div className="flex flex-wrap items-center gap-2"><Badge className={SPAN_TYPE_CONFIG[selected.spanType].cls}>{selected.spanType}</Badge><span className="text-sm font-semibold text-slate-900">{visible(selected) ? selected.name : '平台行业知识（已隐藏）'}</span><SpanStatusBadge status={selected.status} />{selected.platformOnly && isPlatform && <PlatformOnlyTag />}</div>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div><dt className="text-slate-400">开始 / 耗时</dt><dd className="mt-0.5 text-slate-800">+{fmtMs(selected.startMs)} / {fmtMs(selected.durationMs)}</dd></div>
                  <div><dt className="text-slate-400">所属智能体</dt><dd className="mt-0.5 text-slate-800">{selected.agentId ? <Link className="text-blue-600 hover:underline" to={agentPath(trace.appId, selected.agentId)}>{agentName(selected.agentId)}</Link> : '—'} {selected.agentId && trace.agentVersions[selected.agentId] && <span className="font-mono text-slate-400">{trace.agentVersions[selected.agentId]}</span>}</dd></div>
                  {selected.modelId && <div><dt className="text-slate-400">模型</dt><dd className="mt-0.5 text-slate-800">{modelName(selected.modelId)}</dd></div>}
                  {selected.ttftMs !== undefined && <div><dt className="text-slate-400">TTFT</dt><dd className="mt-0.5 text-slate-800">{fmtMs(selected.ttftMs)}</dd></div>}
                  {selected.inputTokens !== undefined && <div><dt className="text-slate-400">输入 / 输出 Token</dt><dd className="mt-0.5 text-slate-800">{fmtInt(selected.inputTokens)} / {fmtInt(selected.outputTokens ?? 0)}（缓存 {fmtInt(selected.cachedTokens ?? 0)}）</dd></div>}
                  {isPlatform && selected.cost !== undefined && <div><dt className="text-slate-400">成本</dt><dd className="mt-0.5 text-slate-800">{fmtCny(selected.cost)}</dd></div>}
                </dl>
                {selected.systemPrompt && <div><div className="mb-1 flex items-center gap-2 text-xs text-slate-400">系统提示词{isPlatform && <PlatformOnlyTag />}</div>{isPlatform ? <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-3 text-[11px] leading-5 text-slate-100">{selected.systemPrompt}</pre> : <div className="rounded-md border border-dashed border-slate-200 p-3 text-xs text-slate-400">平台系统提示词，租户视角不可见</div>}</div>}
                {visible(selected) && selected.input && <div><div className="mb-1 text-xs text-slate-400">输入</div><pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-[11px] leading-5 text-slate-800">{selected.input}</pre></div>}
                {visible(selected) && selected.output && <div><div className="mb-1 text-xs text-slate-400">输出</div><pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-[11px] leading-5 text-slate-800">{selected.output}</pre></div>}
                {selected.error && <div className="rounded-md border border-rose-200 bg-rose-50 p-3 font-mono text-[11px] text-rose-700">{selected.error}</div>}
                {selected.hits && selected.hits.length > 0 && <div><div className="mb-1 text-xs text-slate-400">命中片段</div><div className="space-y-1.5">{selected.hits.map((hit) => <div key={`${hit.docId}-${hit.chunkId}`} className="rounded border border-slate-100 p-2 text-xs"><div className="font-medium text-slate-800">{hit.title}</div><div className="mt-0.5 font-mono text-[11px] text-slate-400">{hit.docId} / {hit.chunkId} · 相似度 {hit.score.toFixed(2)}</div></div>)}</div></div>}
                {visible(selected) && selected.attributes && <div><div className="mb-1 text-xs text-slate-400">Attributes</div><div className="rounded-md border border-slate-100">{Object.entries(selected.attributes).map(([key, value]) => <div key={key} className="flex justify-between gap-3 border-b border-slate-50 px-3 py-1.5 text-[11px] last:border-b-0"><span className="font-mono text-slate-500">{key}</span><span className="text-right text-slate-800">{String(value)}</span></div>)}</div></div>}
              </CardContent></Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="reasoning" className="space-y-4">
          {sessionAgentOrder.map((agentId) => {
            const agent = findAgent(agentId);
            const spans = trace.spans.filter((span) => span.agentId === agentId && (span.spanType === 'LLM' || span.spanType === 'TOOL') && visible(span)).sort((a, b) => a.startMs - b.startMs);
            return (
              <SectionCard key={agentId} title={<span className="inline-flex items-center gap-2">{agent?.agentName}{agent && <RoleBadge role={agent.role} />}</span>} bodyClassName="space-y-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"><div className="mb-1 font-medium text-slate-500">System</div>{isPlatform ? <pre className="whitespace-pre-wrap text-slate-700">{trace.spans.find((span) => span.agentId === agentId && span.systemPrompt)?.systemPrompt ?? '—'}</pre> : <span className="text-slate-400">平台系统提示词，租户视角不可见</span>}</div>
                {agent?.role === 'main' && <div className="ml-auto max-w-[80%] rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm"><div className="mb-1 text-[11px] font-medium text-blue-600">User</div>{trace.input}</div>}
                {spans.map((span) => span.spanType === 'LLM'
                  ? <div key={span.spanId} className="max-w-[85%] rounded-lg border border-violet-100 bg-violet-50/50 p-3 text-sm"><div className="mb-1 flex justify-between gap-3 text-[11px] text-violet-700"><span>Assistant · {modelName(span.modelId)}</span><span>{fmtMs(span.durationMs)}</span></div><div className="whitespace-pre-wrap text-slate-800">{span.output}</div></div>
                  : <div key={span.spanId} className="max-w-[85%] rounded-lg border border-orange-100 bg-orange-50/50 p-3 text-xs"><div className="mb-1 flex justify-between gap-3 text-[11px] text-orange-700"><span>Tool · {span.name}</span><span>{fmtMs(span.durationMs)}</span></div><div className="text-slate-600">{span.input}</div><div className={`mt-1 ${span.status === 'ok' ? 'text-slate-800' : 'text-rose-700'}`}>→ {span.error ?? span.output}</div></div>)}
              </SectionCard>
            );
          })}
        </TabsContent>

        <TabsContent value="analysis" className="space-y-5">
          <KpiGrid columns="xl:grid-cols-7">
            <KpiTile label="总耗时（含异步）" value={fmtMs(totalEnd)} hint={`用户等待 ${fmtMs(trace.durationMs)}`} />
            <KpiTile label="总 Token" value={fmtTokens(trace.inputTokens + trace.outputTokens)} hint={`输出 ${fmtTokens(trace.outputTokens)}`} />
            <KpiTile label="缓存命中" value={trace.inputTokens ? `${((trace.cachedTokens / trace.inputTokens) * 100).toFixed(0)}%` : '—'} />
            <KpiTile label="LLM 调用" value={`${trace.llmCalls}`} />
            <KpiTile label="工具调用" value={`${trace.toolCalls}`} hint={trace.toolErrors ? `失败 ${trace.toolErrors}` : undefined} />
            <KpiTile label="Skill 加载" value={`${trace.skillLoads}`} />
            {isPlatform ? <KpiTile label="成本" value={fmtCny(trace.cost)} /> : <KpiTile label="智能体" value={`${trace.agentIds.length}`} />}
          </KpiGrid>
          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title="耗时构成" description="LLM 与工具（不含委派包装）耗时之和；并行调用会使合计大于总耗时"><ShareBar items={[{ key: 'llm', label: 'LLM', value: llmSpans.reduce((total, span) => total + span.durationMs, 0), color: '#6250d6' }, { key: 'tool', label: '工具 / 检索', value: leafTools.reduce((total, span) => total + span.durationMs, 0), color: '#eb6834' }]} format={fmtMs} /></SectionCard>
            <SectionCard title="智能体分解" description="应用级视角：本轮各智能体的耗时、Token 与成本" bodyClassName="p-0">
              <Table><TableHeader><TableRow><TableHead>智能体</TableHead><TableHead className="text-right">耗时</TableHead><TableHead className="text-right">LLM</TableHead><TableHead className="text-right">Token</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}</TableRow></TableHeader>
                <TableBody>{agentSpans.map((span) => { const own = ownSpans(span); const tokenSpans = own.filter((item) => item.inputTokens !== undefined); return <TableRow key={span.spanId}><TableCell className="text-xs"><span className="font-medium">{agentName(span.agentId)}</span>{span.isAsync && <Badge className="ml-1 border-violet-200 bg-violet-50 px-1.5 py-0 text-[9px] text-violet-700">异步</Badge>}</TableCell><TableCell className="text-right text-xs">{fmtMs(span.durationMs)}</TableCell><TableCell className="text-right text-xs">{own.filter((item) => item.spanType === 'LLM').length}</TableCell><TableCell className="text-right text-xs">{fmtTokens(tokenSpans.reduce((total, item) => total + (item.inputTokens ?? 0) + (item.outputTokens ?? 0), 0))}</TableCell>{isPlatform && <TableCell className="text-right text-xs">{fmtCny(tokenSpans.reduce((total, item) => total + (item.cost ?? 0), 0))}</TableCell>}</TableRow>; })}</TableBody>
              </Table>
            </SectionCard>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title="LLM 调用耗时 TOP" bodyClassName="p-0"><Table><TableHeader><TableRow><TableHead>Span</TableHead><TableHead>智能体</TableHead><TableHead className="text-right">耗时</TableHead><TableHead className="text-right">TTFT</TableHead><TableHead className="text-right">输入 / 输出</TableHead></TableRow></TableHeader><TableBody>{[...llmSpans].sort((a, b) => b.durationMs - a.durationMs).slice(0, 6).map((span) => <TableRow key={span.spanId}><TableCell className="text-xs">{span.name}</TableCell><TableCell className="text-xs text-slate-500">{agentName(span.agentId)}</TableCell><TableCell className="text-right text-xs">{fmtMs(span.durationMs)}</TableCell><TableCell className="text-right text-xs">{fmtMs(span.ttftMs)}</TableCell><TableCell className="text-right text-xs">{fmtInt(span.inputTokens ?? 0)} / {fmtInt(span.outputTokens ?? 0)}</TableCell></TableRow>)}</TableBody></Table></SectionCard>
            <SectionCard title="工具调用耗时 TOP" bodyClassName="p-0"><Table><TableHeader><TableRow><TableHead>工具</TableHead><TableHead>智能体</TableHead><TableHead className="text-right">耗时</TableHead><TableHead>状态</TableHead></TableRow></TableHeader><TableBody>{[...leafTools].filter(visible).sort((a, b) => b.durationMs - a.durationMs).slice(0, 6).map((span) => <TableRow key={span.spanId}><TableCell className="text-xs">{span.name}</TableCell><TableCell className="text-xs text-slate-500">{agentName(span.agentId)}</TableCell><TableCell className="text-right text-xs">{fmtMs(span.durationMs)}</TableCell><TableCell><SpanStatusBadge status={span.status} /></TableCell></TableRow>)}</TableBody></Table></SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="scores" className="space-y-5">
          <SectionCard title={`评分详情（${trace.scores.length}）`} description="每个评分项来自平台评分标准库；分数归一化到 0–1，低于合格线标红。点击“提示词”查看评估方式。" bodyClassName="p-0">
            <div className="overflow-x-auto"><Table className="min-w-[1100px]"><TableHeader><TableRow><TableHead>评分项</TableHead><TableHead>方法</TableHead><TableHead>挂载位置</TableHead><TableHead className="text-right">分数</TableHead><TableHead className="text-right">合格线</TableHead><TableHead className="min-w-[320px]">评分理由</TableHead><TableHead>评估器</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
              <TableBody>{trace.scores.map((score, index) => {
                const evaluator = findEvaluator(SCORE_ALIAS[score.code] ?? score.code);
                const below = score.value !== null && evaluator?.passThreshold != null && score.value < evaluator.passThreshold;
                return <TableRow key={`${score.code}-${index}`}>
                  <TableCell><div className="font-medium">{evaluator?.name ?? score.name}</div><div className="font-mono text-[11px] text-slate-400">{score.code}{SCORE_ALIAS[score.code] ? ` → ${SCORE_ALIAS[score.code]}` : ''}</div></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{evaluator?.method ?? '—'}</TableCell>
                  <TableCell className="text-xs">{score.scope === 'trace' ? '应用根 Observation' : score.scope === 'tool_observation' ? 'TOOL Observation' : score.scope === 'retriever_observation' ? 'RETRIEVER Observation' : score.scope}</TableCell>
                  <TableCell className={`text-right font-semibold ${below ? 'text-rose-700' : ''}`}>{score.value === null ? '未评估' : fmtScore(score.value)}</TableCell>
                  <TableCell className="text-right text-xs text-slate-500">{evaluator?.passThreshold ?? '—'}</TableCell>
                  <TableCell className="text-xs leading-5 text-slate-600">{score.reason}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-slate-500">{evaluator?.version ?? score.graderVersion ?? '—'}{isPlatform && score.judgeModel ? ` · ${score.judgeModel}` : ''}</TableCell>
                  <TableCell className="text-right">{evaluator && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setPromptCode(evaluator.code)}>{evaluator.prompt ? '提示词' : '计算逻辑'}</Button>}</TableCell>
                </TableRow>;
              })}</TableBody>
            </Table></div>
          </SectionCard>
          <SectionCard title="本轮应评分项" description="参与本轮的智能体在“质量规则 › 智能体选用”中选用的评分项；未评分的为未抽中（抽样）或不适用（如检索未命中不评证据支持度）" bodyClassName="space-y-2">
            {trace.agentIds.map((agentId) => {
              const selection = mockAgentEvaluatorSelectionsData.find((item) => item.agentId === agentId);
              return <div key={agentId} className="flex flex-wrap items-center gap-1.5 text-xs"><span className="w-40 shrink-0 font-medium text-slate-700">{agentName(agentId)}</span>{(selection?.items ?? []).map((item) => { const scored = trace.scores.some((score) => (SCORE_ALIAS[score.code] ?? score.code) === item.code && score.value !== null); return <Badge key={item.code} className={scored ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'}>{findEvaluator(item.code)?.name} · {scored ? '已评' : '未抽中'}</Badge>; })}</div>;
            })}
          </SectionCard>
          <Dialog open={promptCode !== null} onOpenChange={(open) => !open && setPromptCode(null)}>
            <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
              <DialogHeader><DialogTitle>{findEvaluator(promptCode ?? '')?.name}</DialogTitle></DialogHeader>
              {promptCode && (() => { const evaluator = findEvaluator(promptCode); return evaluator && <div className="space-y-2 text-sm"><p className="text-slate-600">{evaluator.description}</p><div className="text-xs text-slate-500">{evaluator.method} · {evaluator.target} · {evaluator.scoreType} · 参考：{evaluator.source}</div>{isPlatform ? <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-3 text-[11px] leading-5 text-slate-100">{evaluator.prompt ?? evaluator.logic}</pre> : <div className="rounded-md border border-dashed border-slate-200 p-3 text-xs text-slate-400">评估提示词为平台资产，租户视角不展示正文</div>}</div>; })()}
            </DialogContent>
          </Dialog>
        </TabsContent>
      </Tabs>
      <p className="text-[11px] text-slate-400">应用：<Link to={appPath(trace.appId)} className="text-blue-600 hover:underline">{appName(trace.appId)}</Link>{isPlatform && <> · 租户：{tenantName(trace.tenantId)}</>} · 版本：{Object.entries(trace.agentVersions).map(([id, version]) => `${agentName(id)} ${version}`).join('，')}</p>
    </div>
  );
}
