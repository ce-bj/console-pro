// N13 智能体运营：应用 / 智能体详情页复用的面板（模型统计、版本对比、问题样本）
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  GATE_STATUS_CONFIG, agentName, agentVersions, appName, findModel, mockAgentVersionsData, modelColor, modelName, tenantName,
} from './opsCatalog';
import { mockAgentAssetsData } from './opsQuality';
import { dailySeries, groupByVersion, rangeDates, type ModelUsageRow } from './opsSelectors';
import { TrendChart } from './charts';
import { RISK_CONFIG, RISK_REVIEW_STATUS_CONFIG } from './data';
import {
  OPS_BASE, SectionCard, VersionLabelBadge, fmtCny, fmtInt, fmtMs, fmtPct, fmtScore, fmtTokens, tracePathV2,
} from './opsUi';
import type { RangeKey, TraceRecord } from './opsTypes';

export function ModelUsageTable({ rows, isPlatform }: { rows: ModelUsageRow[]; isPlatform: boolean }) {
  return (
    <div className="overflow-x-auto"><Table className="min-w-[1100px]">
      <TableHeader><TableRow><TableHead>模型</TableHead><TableHead>使用的智能体</TableHead><TableHead className="text-right">调用量</TableHead><TableHead className="text-right">错误率</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">TTFT</TableHead><TableHead className="text-right">TPOT</TableHead><TableHead className="text-right">输入 Token</TableHead><TableHead className="text-right">输出 Token</TableHead><TableHead className="text-right">缓存命中</TableHead>{isPlatform && <TableHead className="text-right">成本</TableHead>}{isPlatform && <TableHead className="text-right">成本占比</TableHead>}</TableRow></TableHeader>
      <TableBody>{rows.length === 0 ? <TableRow><TableCell colSpan={12} className="py-8 text-center text-slate-400">暂无模型调用</TableCell></TableRow> : rows.map((row) => (
        <TableRow key={row.modelId}>
          <TableCell><span className="inline-flex items-center gap-2 font-medium"><span className="h-2 w-2 rounded-sm" style={{ background: modelColor(row.modelId) }} />{modelName(row.modelId)}</span><div className="text-[11px] text-slate-400">{findModel(row.modelId)?.provider}</div></TableCell>
          <TableCell className="max-w-[240px] text-xs text-slate-600">{row.agentIds.map(agentName).join('、')}</TableCell>
          <TableCell className="text-right">{fmtInt(row.calls)}</TableCell>
          <TableCell className="text-right">{fmtPct(row.errorRate, 2)}</TableCell>
          <TableCell className="text-right">{fmtMs(row.avgLatencyMs)}</TableCell>
          <TableCell className="text-right">{fmtMs(row.ttftMs)}</TableCell>
          <TableCell className="text-right">{fmtMs(row.tpotMs)}</TableCell>
          <TableCell className="text-right">{fmtTokens(row.inputTokens)}</TableCell>
          <TableCell className="text-right">{fmtTokens(row.outputTokens)}</TableCell>
          <TableCell className="text-right">{fmtPct(row.cacheHitRate)}</TableCell>
          {isPlatform && <TableCell className="text-right">{fmtCny(row.cost)}</TableCell>}
          {isPlatform && <TableCell className="text-right">{fmtPct(row.costShare)}</TableCell>}
        </TableRow>
      ))}</TableBody>
    </Table></div>
  );
}

/** 版本时间线 + 按版本对比线上指标 + 发布标注的趋势 */
export function VersionPanel({ agentId, tenantIds, range, isPlatform }: { agentId: string; tenantIds: string[] | null; range: RangeKey; isPlatform: boolean }) {
  const versions = agentVersions(agentId);
  const compareRange: RangeKey = '30d';
  const byVersion = groupByVersion({ tenantIds, agentId, range: compareRange }).sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  const labels = rangeDates(compareRange);
  const daily = dailySeries({ tenantIds, agentId, range: compareRange });
  const annotations = mockAgentVersionsData
    .filter((item) => item.agentId === agentId && item.label !== 'staging')
    .map((item) => ({ label: item.version, index: labels.indexOf(item.publishedAt) }))
    .filter((item) => item.index >= 0);
  const promptAsset = mockAgentAssetsData.find((asset) => asset.assetType === 'prompt' && asset.agentIds.includes(agentId));
  return (
    <div className="space-y-5">
      <SectionCard title={`${agentName(agentId)} · 版本记录`} description="版本是 Prompt、Skill、模型与工具集的组合快照；预发版本需通过评测门禁才能发布" bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1080px]">
          <TableHeader><TableRow><TableHead>版本</TableHead><TableHead>发布时间</TableHead><TableHead>模型</TableHead><TableHead>Prompt / Skill / 工具集</TableHead><TableHead className="min-w-[280px]">变更说明</TableHead><TableHead>门禁</TableHead></TableRow></TableHeader>
          <TableBody>{versions.map((version) => (
            <TableRow key={version.version}>
              <TableCell className="whitespace-nowrap"><div className="flex items-center gap-2"><span className="font-mono text-sm font-medium">{version.version}</span><VersionLabelBadge label={version.label} /></div></TableCell>
              <TableCell className="text-xs text-slate-600">{version.publishedAt}</TableCell>
              <TableCell className="text-xs"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: modelColor(version.modelId) }} />{modelName(version.modelId)}</span></TableCell>
              <TableCell className="text-xs text-slate-600"><div className="font-mono">{version.promptVersion}</div><div className="font-mono text-slate-400">{version.skillVersions.join(' · ')}</div><div className="font-mono text-slate-400">{version.toolsetVersion}</div>{isPlatform && promptAsset && <Link to={`${OPS_BASE}/assets/${promptAsset.assetId}`} className="text-blue-600 hover:underline">查看 Prompt 与 Diff</Link>}</TableCell>
              <TableCell className="text-xs leading-5 text-slate-700">{version.changeSummary}</TableCell>
              <TableCell className="whitespace-nowrap"><Badge className={GATE_STATUS_CONFIG[version.gate].cls}>{GATE_STATUS_CONFIG[version.gate].label}</Badge>{isPlatform && version.evalRunId && <div className="mt-1"><Link to={`${OPS_BASE}/quality/evals/${version.evalRunId}`} className="text-xs text-blue-600 hover:underline">评测报告</Link></div>}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></div>
      </SectionCard>

      <SectionCard title="按版本对比线上表现（近 30 天）" description="同一智能体不同版本承接线上流量期间的指标；预发版本不承接线上流量" bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[980px]">
          <TableHeader><TableRow><TableHead>版本</TableHead><TableHead className="text-right">生效天数</TableHead><TableHead className="text-right">调用次数</TableHead><TableHead className="text-right">质量分</TableHead><TableHead className="text-right">成功率</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">P95</TableHead><TableHead className="text-right">Token / 次</TableHead><TableHead className="text-right">缓存命中</TableHead>{isPlatform && <TableHead className="text-right">成本 / 次</TableHead>}</TableRow></TableHeader>
          <TableBody>{byVersion.map((item) => (
            <TableRow key={item.version}>
              <TableCell className="font-mono font-medium">{item.version}</TableCell>
              <TableCell className="text-right">{item.days}</TableCell>
              <TableCell className="text-right">{fmtInt(item.stats.invocations)}</TableCell>
              <TableCell className="text-right">{fmtScore(item.stats.avgScore)}</TableCell>
              <TableCell className="text-right">{fmtPct(item.stats.successRate, 2)}</TableCell>
              <TableCell className="text-right">{fmtMs(item.stats.avgLatencyMs)}</TableCell>
              <TableCell className="text-right">{fmtMs(item.stats.p95Ms)}</TableCell>
              <TableCell className="text-right">{fmtTokens(item.stats.invocations ? item.stats.totalTokens / item.stats.invocations : 0)}</TableCell>
              <TableCell className="text-right">{fmtPct(item.stats.cacheHitRate)}</TableCell>
              {isPlatform && <TableCell className="text-right">{fmtCny(item.stats.invocations ? item.stats.cost / item.stats.invocations : null)}</TableCell>}
            </TableRow>
          ))}</TableBody>
        </Table></div>
      </SectionCard>

      <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard title="质量分（虚线为版本发布）"><TrendChart labels={labels} series={[{ key: 'score', name: '质量分', color: '#2a78d6', values: daily.map((point) => point.stats.avgScore) }]} format={(value) => value.toFixed(2)} annotations={annotations} /></SectionCard>
        <SectionCard title={isPlatform ? '单次调用成本（虚线为版本发布）' : '单次调用 Token（虚线为版本发布）'}><TrendChart labels={labels} series={[{ key: 'unit', name: isPlatform ? '成本 / 次' : 'Token / 次', color: '#eb6834', values: daily.map((point) => (point.stats.invocations ? (isPlatform ? point.stats.cost : point.stats.totalTokens) / point.stats.invocations : null)) }]} format={(value) => (isPlatform ? fmtCny(value) : fmtTokens(value))} annotations={annotations} /></SectionCard>
      </div>
      {range !== compareRange && <p className="text-[11px] text-slate-400">版本对比固定使用近 30 天数据，以覆盖多个版本的线上周期。</p>}
    </div>
  );
}

export function IssueTable({ traces, isPlatform }: { traces: TraceRecord[]; isPlatform: boolean }) {
  return (
    <div className="overflow-x-auto"><Table className="min-w-[960px]">
      <TableHeader><TableRow><TableHead>风险 / 状态</TableHead>{isPlatform && <TableHead>租户</TableHead>}<TableHead>应用</TableHead><TableHead className="min-w-[280px]">用户问题</TableHead><TableHead className="min-w-[260px]">诊断</TableHead><TableHead>发生时间</TableHead></TableRow></TableHeader>
      <TableBody>{traces.length === 0 ? <TableRow><TableCell colSpan={6} className="py-8 text-center text-slate-400">暂无问题样本</TableCell></TableRow> : traces.map((trace) => trace.risk && (
        <TableRow key={trace.traceId}>
          <TableCell className="whitespace-nowrap"><Badge className={RISK_CONFIG[trace.risk.riskLevel].cls}>{RISK_CONFIG[trace.risk.riskLevel].label}</Badge><div className="mt-1"><Badge className={RISK_REVIEW_STATUS_CONFIG[trace.risk.reviewStatus].cls}>{RISK_REVIEW_STATUS_CONFIG[trace.risk.reviewStatus].label}</Badge></div></TableCell>
          {isPlatform && <TableCell className="text-xs">{tenantName(trace.tenantId)}</TableCell>}
          <TableCell className="text-xs">{appName(trace.appId)}</TableCell>
          <TableCell><Link to={tracePathV2(trace.traceId)} className="line-clamp-2 text-sm text-slate-900 hover:text-blue-600">{trace.input}</Link><div className="mt-0.5 text-xs text-slate-400">{trace.risk.issueType}</div></TableCell>
          <TableCell className="text-xs leading-5 text-slate-600">{trace.risk.diagnosis}</TableCell>
          <TableCell className="whitespace-nowrap text-xs text-slate-500">{trace.startedAt}</TableCell>
        </TableRow>
      ))}</TableBody>
    </Table></div>
  );
}

