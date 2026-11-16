// N13 会话详情：顶部概览 + 左侧每轮 Trace（时间轴）+ 右侧会话消息
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { appName, agentName, tenantName } from './opsCatalog';
import { findSession } from './opsTraces';
import { summarizeSession, traceScore } from './opsSelectors';
import { handleFetchSessionDetail } from './opsActions';
import {
  FeedbackTag, OPS_BASE, PageHeader, SectionCard, SpanStatusBadge, fmtCny, fmtMs, fmtScore, fmtTokens, tracePathV2,
} from './opsUi';
import { useViewer } from './viewer';

export default function SessionDetailPage() {
  const { sessionId = '' } = useParams<{ sessionId: string }>();
  const { isPlatform, tenantScope } = useViewer();
  const [raw, setRaw] = useState(false);
  const session = findSession(sessionId);
  if (!session) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到会话：{sessionId}（原始会话保留 30 天）</CardContent></Card>;
  if (tenantScope && !tenantScope.includes(session.tenantId)) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">该会话不属于当前租户</CardContent></Card>;
  handleFetchSessionDetail(sessionId);
  const summary = summarizeSession(session);
  const maxDuration = Math.max(...summary.traces.map((trace) => trace.durationMs), 1);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader
        crumbs={[{ label: '会话与 Trace', to: `${OPS_BASE}/traces` }, { label: session.sessionId }]}
        title="会话详情"
        badges={<><SpanStatusBadge status={summary.status} /><FeedbackTag value={summary.feedback} /></>}
        description={session.summary}
      />
      <Card><CardContent className="grid gap-x-6 gap-y-3 p-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['会话 ID', <span key="s" className="font-mono">{session.sessionId}</span>],
          ['开始时间', session.startedAt],
          ['应用 / 渠道', `${appName(session.appId)} · ${session.channel}`],
          [isPlatform ? '租户' : '用户 ID', isPlatform ? tenantName(session.tenantId) : session.userId],
          ['轮次', `${summary.turns} 轮`],
          ['总耗时', fmtMs(summary.durationMs)],
          ['总 Token', fmtTokens(summary.totalTokens)],
          [isPlatform ? '成本' : '工具调用', isPlatform ? fmtCny(summary.cost) : `${summary.toolCalls} 次`],
          ['平均质量分', fmtScore(summary.avgScore)],
          ['参与智能体', summary.agentIds.map(agentName).join('、')],
          ['工具调用 / 失败', `${summary.toolCalls} / ${summary.toolErrors}`],
          ['风险轮次', `${summary.riskCount}`],
        ].map(([label, value]) => <div key={String(label)}><div className="text-slate-400">{label}</div><div className="mt-0.5 font-medium text-slate-800">{value}</div></div>)}
      </CardContent></Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(380px,1fr)_minmax(0,1.3fr)]">
        <SectionCard title="每轮 Trace" description="条形长度为本轮用户等待时间" bodyClassName="space-y-3">
          {summary.traces.map((trace) => {
            const score = traceScore(trace);
            return (
              <Link key={trace.traceId} to={tracePathV2(trace.traceId)} className={`block rounded-lg border p-3 hover:border-blue-300 ${trace.risk ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Badge className="border-slate-200 bg-white text-slate-600">第 {trace.turnSeq} 轮</Badge><span className="font-mono text-[11px] text-slate-400">{trace.traceId}</span></div><div className="flex items-center gap-1"><SpanStatusBadge status={trace.status} />{trace.risk && <Badge className="border-rose-200 bg-white text-rose-700">风险</Badge>}</div></div>
                <div className="mt-2 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${trace.status === 'ok' ? 'bg-blue-500' : 'bg-rose-500'}`} style={{ width: `${(trace.durationMs / maxDuration) * 100}%` }} /></div>
                <div className="mt-2 grid grid-cols-4 gap-2 text-[11px] text-slate-500"><span>耗时 <strong className="text-slate-800">{fmtMs(trace.durationMs)}</strong></span><span>首响 <strong className="text-slate-800">{fmtMs(trace.firstResponseMs)}</strong></span><span>Token <strong className="text-slate-800">{fmtTokens(trace.inputTokens + trace.outputTokens)}</strong></span><span>质量 <strong className="text-slate-800">{fmtScore(score)}</strong></span><span>LLM <strong className="text-slate-800">{trace.llmCalls}</strong></span><span>工具 <strong className="text-slate-800">{trace.toolCalls}</strong></span><span>工具失败 <strong className={trace.toolErrors ? 'text-rose-700' : 'text-slate-800'}>{trace.toolErrors}</strong></span><span>智能体 <strong className="text-slate-800">{trace.agentIds.length}</strong></span></div>
              </Link>
            );
          })}
        </SectionCard>

        <SectionCard title="会话消息" actions={<Button size="sm" variant="outline" onClick={() => setRaw(!raw)}>{raw ? '格式化' : '原始数据'}</Button>} bodyClassName="space-y-3">
          {raw ? <pre className="max-h-[640px] overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-3 text-[11px] leading-5 text-slate-100">{JSON.stringify(summary.traces.map((trace) => ({ traceId: trace.traceId, turnSeq: trace.turnSeq, startedAt: trace.startedAt, input: trace.input, output: trace.output, feedback: trace.feedback })), null, 2)}</pre>
            : summary.traces.map((trace) => (
              <div key={trace.traceId} className="space-y-2">
                <div className="ml-auto max-w-[80%] rounded-lg bg-blue-600 px-3 py-2 text-sm text-white"><div className="whitespace-pre-wrap">{trace.input}</div><div className="mt-1 text-right text-[10px] text-blue-100">{trace.startedAt}</div></div>
                <div className="max-w-[85%] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"><div className="whitespace-pre-wrap">{trace.output}</div><div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400"><span>{trace.agentIds.map(agentName).join(' → ')}</span><FeedbackTag value={trace.feedback} /></div></div>
              </div>
            ))}
        </SectionCard>
      </div>
    </div>
  );
}
