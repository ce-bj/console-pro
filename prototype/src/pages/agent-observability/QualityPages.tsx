// N13 质量闭环：问题样本 → 人工质检 / 归因 → Bad case 库 → 评测与实验
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  ATTRIBUTION_TAXONOMY, BAD_CASE_SOURCE_LABEL, BAD_CASE_STATUS_CONFIG, EVAL_RUN_STATUS_CONFIG, SERIES_COLORS, agentName, agentVersions,
  agentsOfApp, appName, findAgent, mockOpsAppsData, mockOpsTenantsData, tenantName,
} from './opsCatalog';
import { mockBadCasesData, mockEvalDatasetsData, mockEvaluationRunsData } from './opsQuality';
import { mockGateTemplatesData } from './opsConfig';
import { mockTraceRecordsData } from './opsTraces';
import {
  handleCreateBadCase, handleCreateEvalRun, handleFetchBadCases, handleFetchEvalRunDetail, handleFetchEvalRunList, handleFetchIssues,
  handleUpdateBadCase,
} from './opsActions';
import {
  handleCreateFaqEntry, handleRecheckKnowledgeGap, handleSubmitQualityReview, handleUpdateRiskSampleStatus, handleUploadKnowledgeDocument,
} from './actions';
import { RISK_CONFIG, RISK_REVIEW_STATUS_CONFIG, RISK_SOURCE_CONFIG, ROOT_CAUSE_LABEL } from './data';
import { KnowledgeGapResolutionDialog, KnowledgeGapStatusBadge, QualityReviewDialog } from './shared';
import { ShareBar } from './charts';
import {
  FeedbackTag, KpiGrid, KpiTile, OPS_BASE, PageHeader, SectionCard, fmtCny, fmtInt, fmtMs, fmtPct, fmtScore, tracePathV2,
} from './opsUi';
import { useViewer } from './viewer';
import type { AttributionL1, BadCaseItem, BadCaseStatus, EvalMetricResult, TraceRecord } from './opsTypes';
import type { KnowledgeGapResolution, RiskLevel, RiskReviewStatus, RiskSourceSignal, RootCause } from './types';
import { TenantPicker } from './opsPickers';

const ROOT_TO_ATTRIBUTION: Record<RootCause, AttributionL1> = {
  knowledge_base: '知识库', prompt: 'Prompt', model: '模型', tool: '工具', business_config: '业务配置', operator: '业务配置',
};

// ── 加入 Bad case 弹窗 ─────────────────────────────────────────
export function BadCaseDialog({ trace, onClose, onCreated, submitLabel = '保存', initialTag }: { trace: TraceRecord | null; onClose: () => void; onCreated: (traceId: string, caseId: string) => void; submitLabel?: string; initialTag?: { level1: AttributionL1 | null; level2: string | null } }) {
  const [level1, setLevel1] = useState<AttributionL1>('知识库');
  const [level2, setLevel2] = useState('');
  const [expected, setExpected] = useState('');
  const [datasetIds, setDatasetIds] = useState<string[]>([]);
  const [agentId, setAgentId] = useState('');
  const datasets = mockEvalDatasetsData.filter((item) => item.appId === trace?.appId);
  const agents = trace ? agentsOfApp(trace.appId).filter((agent) => trace.agentIds.includes(agent.agentId)) : [];

  useEffect(() => {
    if (!trace) return;
    const l1 = initialTag?.level1 ?? (trace.risk?.rootCause ? ROOT_TO_ATTRIBUTION[trace.risk.rootCause] : '知识库');
    setLevel1(l1);
    setLevel2(initialTag?.level2 && ATTRIBUTION_TAXONOMY[l1].includes(initialTag.level2) ? initialTag.level2 : ATTRIBUTION_TAXONOMY[l1][0]);
    setExpected(trace.risk?.expectedBehavior ?? '');
    setDatasetIds(mockEvalDatasetsData.filter((item) => item.appId === trace.appId).slice(0, 1).map((item) => item.datasetId));
    setAgentId(trace.entryAgentId);
  }, [trace?.traceId]);

  function submit() {
    if (!trace || !expected.trim()) return;
    handleCreateBadCase({ traceId: trace.traceId, agentId, tag: { level1, level2 }, expectedOutput: expected, datasetIds });
    onCreated(trace.traceId, `bc_${String(mockBadCasesData.length + Math.floor(Math.random() * 90) + 11).padStart(3, '0')}`);
    onClose();
  }

  return (
    <Dialog open={trace !== null} onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>加入 Bad case 库</DialogTitle></DialogHeader>
        {trace && <div className="space-y-4">
          <div className="rounded-md border bg-slate-50 p-3 text-sm"><div className="text-xs text-slate-400">用户输入</div><div className="mt-1 text-slate-900">{trace.input}</div><div className="mt-2 text-xs text-slate-400">实际输出</div><div className="mt-1 text-slate-700">{trace.output}</div></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><div className="mb-1 text-xs text-slate-500">归属智能体</div><Select value={agentId} onValueChange={setAgentId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{agents.map((agent) => <SelectItem key={agent.agentId} value={agent.agentId}>{agent.agentName}</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">一级归因</div><Select value={level1} onValueChange={(value) => { setLevel1(value as AttributionL1); setLevel2(ATTRIBUTION_TAXONOMY[value as AttributionL1][0]); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(ATTRIBUTION_TAXONOMY) as AttributionL1[]).map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">二级归因</div><Select value={level2} onValueChange={setLevel2}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ATTRIBUTION_TAXONOMY[level1].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
          </div>
          <div><div className="mb-1 text-xs text-slate-500">期望输出（作为评测参考答案）</div><Textarea value={expected} onChange={(event) => setExpected(event.target.value)} /></div>
          <div><div className="mb-1 text-xs text-slate-500">同步到评测数据集</div><div className="flex flex-wrap gap-3">{datasets.map((item) => <label key={item.datasetId} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={datasetIds.includes(item.datasetId)} onChange={() => setDatasetIds((current) => current.includes(item.datasetId) ? current.filter((id) => id !== item.datasetId) : [...current, item.datasetId])} />{item.datasetName}</label>)}{datasets.length === 0 && <span className="text-xs text-slate-400">该应用暂无数据集，仅保存到 Bad case 库</span>}</div></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>取消</Button><Button onClick={submit} disabled={!expected.trim()}>{submitLabel}</Button></div>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

// ── Bad case 库 ────────────────────────────────────────────────
export function BadCasePage() {
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [params] = useSearchParams();
  const [appId, setAppId] = useState(params.get('app') ?? 'all');
  const [status, setStatus] = useState<BadCaseStatus | 'all'>('all');
  const [tagLevel1, setTagLevel1] = useState<AttributionL1 | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [tenantFilter, setTenantFilter] = useState<string | null>(null);
  const [cases, setCases] = useState<BadCaseItem[]>(mockBadCasesData);
  const scoped = cases.filter((item) => !tenantScope || tenantScope.includes(item.tenantId));
  const rows = scoped.filter((item) => (!tenantFilter || item.tenantId === tenantFilter) && (appId === 'all' || item.appId === appId) && (status === 'all' || item.status === status) && (tagLevel1 === 'all' || item.tag.level1 === tagLevel1) && (!keyword.trim() || [item.input, item.expectedOutput, item.caseId].some((value) => value.includes(keyword.trim()))));

  function refetch() {
    handleFetchBadCases({ range: viewer.range, tenantId: tenantScope?.[0] ?? tenantFilter ?? undefined, appId: appId === 'all' ? undefined : appId, status, tagLevel1: tagLevel1 === 'all' ? undefined : tagLevel1, keyword: keyword || undefined });
  }

  function updateStatus(caseId: string, next: BadCaseStatus) {
    handleUpdateBadCase({ caseId, status: next });
    setCases((current) => current.map((item) => (item.caseId === caseId ? { ...item, status: next } : item)));
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader title="Bad case 库" description={isPlatform ? '从问题样本沉淀的坏例：带归因标签与期望输出，同步到评测数据集；修复版本发布前必须回归通过。' : '你反馈的问题与平台修复进度：修复版本与回归结果。'} />
      <KpiGrid columns="xl:grid-cols-5">
        <KpiTile label="Bad case" value={fmtInt(scoped.length)} />
        <KpiTile label="待修复" value={fmtInt(scoped.filter((item) => item.status === 'open').length)} tone="text-rose-700" />
        <KpiTile label="修复中" value={fmtInt(scoped.filter((item) => item.status === 'fixing').length)} tone="text-amber-700" />
        <KpiTile label="回归通过 / 已关闭" value={fmtInt(scoped.filter((item) => item.status === 'regression_passed' || item.status === 'closed').length)} tone="text-emerald-700" />
        <KpiTile label="回归未通过" value={fmtInt(scoped.filter((item) => item.status === 'regression_failed').length)} tone="text-rose-700" />
      </KpiGrid>
      <SectionCard title="归因分布" description="一级归因标签，帮助判断优先优化 Prompt、知识库、工具还是模型">
        <ShareBar items={(Object.keys(ATTRIBUTION_TAXONOMY) as AttributionL1[]).map((level, index) => ({ key: level, label: level, value: scoped.filter((item) => item.tag.level1 === level).length, color: SERIES_COLORS[index] }))} format={(value) => `${value} 条`} />
      </SectionCard>
      <SectionCard
        title={`Bad case（${rows.length}）`}
        actions={<>
          {isPlatform && <TenantPicker value={tenantFilter} className="w-44" onChange={(value) => { setTenantFilter(value); refetch(); }} />}
          <Select value={appId} onValueChange={(value) => { setAppId(value); refetch(); }}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部应用</SelectItem>{mockOpsAppsData.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select>
          <Select value={status} onValueChange={(value) => { setStatus(value as BadCaseStatus | 'all'); refetch(); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部状态</SelectItem>{(Object.keys(BAD_CASE_STATUS_CONFIG) as BadCaseStatus[]).map((item) => <SelectItem key={item} value={item}>{BAD_CASE_STATUS_CONFIG[item].label}</SelectItem>)}</SelectContent></Select>
          <Select value={tagLevel1} onValueChange={(value) => { setTagLevel1(value as AttributionL1 | 'all'); refetch(); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部归因</SelectItem>{(Object.keys(ATTRIBUTION_TAXONOMY) as AttributionL1[]).map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>
          <Input className="h-8 w-44 bg-white text-xs" value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && refetch()} placeholder="输入 / 期望输出" />
        </>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto"><Table className="min-w-[1400px]">
          <TableHeader><TableRow><TableHead>Case</TableHead>{isPlatform && <TableHead>租户</TableHead>}<TableHead>应用 / 智能体</TableHead><TableHead className="min-w-[240px]">用户输入</TableHead><TableHead className="min-w-[240px]">期望输出</TableHead><TableHead>归因</TableHead><TableHead>来源</TableHead><TableHead>修复版本</TableHead><TableHead>回归</TableHead><TableHead>状态</TableHead></TableRow></TableHeader>
          <TableBody>{rows.map((item) => (
            <TableRow key={item.caseId}>
              <TableCell className="font-mono text-xs">{item.caseId}<div><Link to={tracePathV2(item.traceId)} className="text-[11px] text-blue-600 hover:underline">来源 Trace</Link></div><div className="text-[11px] text-slate-400">{item.createdAt}</div></TableCell>
              {isPlatform && <TableCell className="whitespace-nowrap text-xs">{tenantName(item.tenantId)}</TableCell>}
              <TableCell className="text-xs">{appName(item.appId)}<div className="text-slate-500">{agentName(item.agentId)}</div></TableCell>
              <TableCell className="text-sm text-slate-900">{item.input}<div className="mt-1 line-clamp-2 text-xs text-slate-400">实际：{item.actualOutput}</div></TableCell>
              <TableCell className="text-xs leading-5 text-slate-700">{item.expectedOutput}</TableCell>
              <TableCell className="whitespace-nowrap"><Badge className="border-slate-200 bg-white text-slate-700">{item.tag.level1} / {item.tag.level2}</Badge><div className="mt-1"><Badge className={RISK_CONFIG[item.severity].cls}>{RISK_CONFIG[item.severity].label}</Badge></div></TableCell>
              <TableCell className="text-xs">{BAD_CASE_SOURCE_LABEL[item.source]}{isPlatform && item.datasetIds.length > 0 && <div className="text-[11px] text-slate-400">{item.datasetIds.length} 个数据集</div>}</TableCell>
              <TableCell className="font-mono text-xs">{item.fixVersion ?? '—'}</TableCell>
              <TableCell className="text-xs">{item.lastRegression ? <><span className={item.lastRegression.passed ? 'text-emerald-700' : 'text-rose-700'}>{item.lastRegression.passed ? '通过' : '未通过'} · {fmtScore(item.lastRegression.score)}</span>{isPlatform && <div><Link to={`${OPS_BASE}/quality/evals/${item.lastRegression.runId}`} className="text-blue-600 hover:underline">评测报告</Link></div>}</> : <span className="text-slate-400">未回归</span>}</TableCell>
              <TableCell>{isPlatform ? <Select value={item.status} onValueChange={(value) => updateStatus(item.caseId, value as BadCaseStatus)}><SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(BAD_CASE_STATUS_CONFIG) as BadCaseStatus[]).map((key) => <SelectItem key={key} value={key}>{BAD_CASE_STATUS_CONFIG[key].label}</SelectItem>)}</SelectContent></Select> : <Badge className={BAD_CASE_STATUS_CONFIG[item.status].cls}>{BAD_CASE_STATUS_CONFIG[item.status].label}</Badge>}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></div>
      </SectionCard>
    </div>
  );
}

// ── 评测与实验 ─────────────────────────────────────────────────
function metricValue(metric: EvalMetricResult, value: number) {
  if (metric.unit === 'ms') return fmtMs(value);
  if (metric.unit === 'cny') return fmtCny(value);
  if (metric.unit === 'percent') return fmtPct(value);
  if (metric.unit === 'count') return fmtInt(value);
  return value.toFixed(2);
}

export function EvaluationPage() {
  const [appId, setAppId] = useState('all');
  const [status, setStatus] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ agentId: 'cs_dialog', datasetId: 'ds_cs_regression', baselineVersion: 'v3.8.2', targetVersion: 'v3.9.0-rc1' });
  const runs = mockEvaluationRunsData.filter((run) => (appId === 'all' || run.appId === appId) && (status === 'all' || run.status === status)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const versionOptions = agentVersions(form.agentId);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader title="评测与实验" description="用数据集对比基线版本与目标版本，逐项门禁决定是否发布；Bad case 自动同步进对应数据集。" actions={<><Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/config/quality?tab=gate`}>门禁规则</Link></Button><Button size="sm" onClick={() => setCreateOpen(true)}>新建评测</Button></>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">{mockEvalDatasetsData.map((dataset) => (
        <Card key={dataset.datasetId}><CardContent className="p-4"><div className="text-sm font-medium text-slate-900">{dataset.datasetName}</div><div className="mt-1 text-xs text-slate-500">{agentName(dataset.agentId)}</div><div className="mt-3 flex items-end justify-between"><span className="text-2xl font-semibold text-slate-950">{dataset.itemCount}</span><span className="text-[11px] text-slate-400">{dataset.sourceLabel}<br />更新于 {dataset.updatedAt}</span></div></CardContent></Card>
      ))}</div>
      <SectionCard
        title="评测运行"
        actions={<>
          <Select value={appId} onValueChange={(value) => { setAppId(value); handleFetchEvalRunList({ appId: value === 'all' ? undefined : value, status }); }}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部应用</SelectItem>{mockOpsAppsData.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select>
          <Select value={status} onValueChange={(value) => { setStatus(value); handleFetchEvalRunList({ appId: appId === 'all' ? undefined : appId, status: value }); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部状态</SelectItem><SelectItem value="passed">通过</SelectItem><SelectItem value="blocked">阻塞发布</SelectItem><SelectItem value="running">运行中</SelectItem></SelectContent></Select>
        </>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto"><Table className="min-w-[1200px]">
          <TableHeader><TableRow><TableHead>评测</TableHead><TableHead>智能体</TableHead><TableHead>数据集</TableHead><TableHead>基线 → 目标</TableHead><TableHead>门禁</TableHead><TableHead>未通过项</TableHead><TableHead className="text-right">样本</TableHead><TableHead>开始时间</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{runs.map((run) => {
            const failed = run.metrics.filter((metric) => !metric.pass);
            return <TableRow key={run.runId}>
              <TableCell><Link to={`${OPS_BASE}/quality/evals/${run.runId}`} className="font-medium text-slate-900 hover:text-blue-600">{run.runName}</Link><div className="font-mono text-[11px] text-slate-400">{run.runId}</div></TableCell>
              <TableCell className="text-xs">{agentName(run.agentId)}<div className="text-slate-400">{appName(run.appId)}</div></TableCell>
              <TableCell className="text-xs">{mockEvalDatasetsData.find((item) => item.datasetId === run.datasetId)?.datasetName}</TableCell>
              <TableCell className="font-mono text-xs">{run.baselineVersion} → {run.targetVersion}</TableCell>
              <TableCell className="whitespace-nowrap"><Badge className={EVAL_RUN_STATUS_CONFIG[run.status].cls}>{EVAL_RUN_STATUS_CONFIG[run.status].label}</Badge></TableCell>
              <TableCell className="text-xs text-rose-700">{failed.length ? failed.map((metric) => metric.label).join('、') : <span className="text-slate-400">—</span>}</TableCell>
              <TableCell className="text-right">{run.sampleCount}</TableCell>
              <TableCell className="whitespace-nowrap text-xs text-slate-500">{run.startedAt}</TableCell>
              <TableCell className="text-right"><Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/quality/evals/${run.runId}`}>报告</Link></Button></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table></div>
      </SectionCard>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>新建评测</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><div className="mb-1 text-xs text-slate-500">智能体</div><Select value={form.agentId} onValueChange={(value) => { const versions = agentVersions(value); setForm({ agentId: value, datasetId: mockEvalDatasetsData.find((item) => item.agentId === value)?.datasetId ?? mockEvalDatasetsData[0].datasetId, baselineVersion: versions.find((item) => item.label === 'production')?.version ?? versions[0]?.version ?? '', targetVersion: versions[0]?.version ?? '' }); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{mockOpsAppsData.flatMap((app) => agentsOfApp(app.appId)).map((agent) => <SelectItem key={agent.agentId} value={agent.agentId}>{appName(agent.appId)} · {agent.agentName}</SelectItem>)}</SelectContent></Select></div>
            <div className="sm:col-span-2"><div className="mb-1 text-xs text-slate-500">数据集</div><Select value={form.datasetId} onValueChange={(value) => setForm({ ...form, datasetId: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{mockEvalDatasetsData.map((item) => <SelectItem key={item.datasetId} value={item.datasetId}>{item.datasetName}（{item.itemCount}）</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">基线版本</div><Select value={form.baselineVersion} onValueChange={(value) => setForm({ ...form, baselineVersion: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{versionOptions.map((item) => <SelectItem key={item.version} value={item.version}>{item.version}</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">目标版本</div><Select value={form.targetVersion} onValueChange={(value) => setForm({ ...form, targetVersion: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{versionOptions.map((item) => <SelectItem key={item.version} value={item.version}>{item.version}</SelectItem>)}</SelectContent></Select></div>
          </div>
          <p className="text-xs text-slate-500">门禁按「{mockGateTemplatesData.find((item) => item.appliesTo === form.agentId)?.templateName ?? '默认门禁（全部智能体）'}」判定：任一硬门槛失败即阻塞发布。<Link className="ml-1 text-blue-600 hover:underline" to={`${OPS_BASE}/config/quality`}>查看 / 修改门禁规则</Link></p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button><Button disabled={form.baselineVersion === form.targetVersion} onClick={() => { handleCreateEvalRun(form); setCreateOpen(false); }}>开始评测</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function EvaluationDetailPage() {
  const { runId = '' } = useParams<{ runId: string }>();
  const run = mockEvaluationRunsData.find((item) => item.runId === runId);
  const relatedCases = useMemo(() => mockBadCasesData.filter((item) => item.lastRegression?.runId === runId), [runId]);
  if (!run) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到评测：{runId}</CardContent></Card>;
  handleFetchEvalRunDetail(runId);
  const agent = findAgent(run.agentId);
  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader crumbs={[{ label: '评测与实验', to: `${OPS_BASE}/quality/evals` }, { label: run.runName }]} title={run.runName} badges={<Badge className={EVAL_RUN_STATUS_CONFIG[run.status].cls}>{EVAL_RUN_STATUS_CONFIG[run.status].label}</Badge>} description={`${appName(run.appId)} · ${agent?.agentName} · ${run.baselineVersion} → ${run.targetVersion} · ${run.sampleCount} 条样本 · 评估器：${run.evaluators.join('、')}`} />
      <Card className={run.status === 'blocked' ? 'border-rose-200 bg-rose-50/40' : run.status === 'passed' ? 'border-emerald-200 bg-emerald-50/40' : 'border-blue-200 bg-blue-50/40'}><CardContent className="p-4 text-sm leading-6 text-slate-800"><span className="font-semibold">结论：</span>{run.conclusion}</CardContent></Card>
      <SectionCard title="逐项门禁" description="不使用单一加权总分决定发布" bodyClassName="p-0">
        <Table><TableHeader><TableRow><TableHead>指标</TableHead><TableHead className="text-right">基线 {run.baselineVersion}</TableHead><TableHead className="text-right">目标 {run.targetVersion}</TableHead><TableHead className="text-right">变化</TableHead><TableHead>门槛</TableHead><TableHead>结果</TableHead></TableRow></TableHeader>
          <TableBody>{run.metrics.map((metric) => { const change = metric.baseline ? ((metric.target - metric.baseline) / Math.abs(metric.baseline)) * 100 : 0; const better = metric.direction === 'higher' ? change >= 0 : change <= 0; return <TableRow key={metric.key}><TableCell className="font-medium">{metric.label}</TableCell><TableCell className="text-right">{metricValue(metric, metric.baseline)}</TableCell><TableCell className="text-right font-semibold">{metricValue(metric, metric.target)}</TableCell><TableCell className={`text-right ${better ? 'text-emerald-700' : 'text-rose-700'}`}>{change > 0 ? '+' : ''}{change.toFixed(1)}%</TableCell><TableCell className="text-xs text-slate-500">{metric.threshold}</TableCell><TableCell>{metric.pass ? <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">通过</Badge> : <Badge className="border-rose-200 bg-rose-50 text-rose-700">未通过</Badge>}</TableCell></TableRow>; })}</TableBody>
        </Table>
      </SectionCard>
      <SectionCard title={`逐条样本对比（${run.samples.length}）`} description="并排查看基线与目标版本的输出和评分" bodyClassName="space-y-3">
        {run.samples.length === 0 ? <div className="py-6 text-center text-xs text-slate-400">本次评测未保留样本明细</div> : run.samples.map((sample, index) => (
          <div key={index} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="text-sm font-medium text-slate-900">{sample.input}</div><div className="flex items-center gap-2">{sample.caseId && <Badge className="border-slate-200 bg-white font-mono text-slate-600">{sample.caseId}</Badge>}<Badge className={sample.verdict === 'improved' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : sample.verdict === 'regressed' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-600'}>{sample.verdict === 'improved' ? '提升' : sample.verdict === 'regressed' ? '退化' : '持平'}</Badge></div></div>
            <div className="mt-1 text-xs text-slate-500">期望：{sample.expected}</div>
            <div className="mt-3 grid gap-3 md:grid-cols-2"><div className="rounded-md bg-slate-50 p-3 text-sm"><div className="mb-1 flex justify-between text-[11px] text-slate-500"><span>基线 {run.baselineVersion}</span><span>{fmtScore(sample.baselineScore)}</span></div>{sample.baselineOutput}</div><div className="rounded-md bg-blue-50/60 p-3 text-sm"><div className="mb-1 flex justify-between text-[11px] text-blue-700"><span>目标 {run.targetVersion}</span><span>{fmtScore(sample.targetScore)}</span></div>{sample.targetOutput}</div></div>
          </div>
        ))}
      </SectionCard>
      {relatedCases.length > 0 && <SectionCard title="本次回归覆盖的 Bad case" bodyClassName="space-y-2">{relatedCases.map((item) => <div key={item.caseId} className="flex items-center justify-between gap-3 rounded-md border border-slate-100 px-3 py-2 text-sm"><span className="truncate">{item.caseId} · {item.input}</span><Badge className={BAD_CASE_STATUS_CONFIG[item.status].cls}>{BAD_CASE_STATUS_CONFIG[item.status].label}</Badge></div>)}</SectionCard>}
    </div>
  );
}

