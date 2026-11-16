// N13 问题样本：发现 → 质检 → 处置 → 验证 → 关闭（每种处置方式有明确的关闭条件与回写影响）
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ATTRIBUTION_TAXONOMY, BAD_CASE_STATUS_CONFIG, SERIES_COLORS, agentName, appName, mockOpsAppsData, mockOpsTenantsData, tenantName } from './opsCatalog';
import { ATTRIBUTION_DETAILS, AUTO_ATTRIBUTION_POLICY } from './opsConfig';
import { ShareBar } from './charts';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { mockAutoAttributionsData, mockBadCasesData } from './opsQuality';
import { mockTraceRecordsData as allTraces } from './opsTraces';
import { mockTraceRecordsData } from './opsTraces';
import { handleConfirmAttribution, handleFetchIssues, handleSubmitIssueDisposition, handleUpdateIssueStage } from './opsActions';
import {
  handleCreateFaqEntry, handleRecheckKnowledgeGap, handleSubmitQualityReview, handleUpdateRiskSampleStatus, handleUploadKnowledgeDocument,
} from './actions';
import { RISK_CONFIG, RISK_SOURCE_CONFIG } from './data';
import { KnowledgeGapResolutionDialog } from './shared';
import { BadCaseDialog } from './QualityPages';
import { FeedbackTag, OPS_BASE, PageHeader, SectionCard, tracePathV2 } from './opsUi';
import { useViewer } from './viewer';
import type { AttributionL1, AutoAttribution, AutoAttributionStatus, TraceRecord } from './opsTypes';
import type { KnowledgeGapResolution, RiskLevel, RiskSourceSignal, RootCause } from './types';

export type IssueStage = 'to_review' | 'to_dispose' | 'in_progress' | 'verifying' | 'closed';
export type DispositionType = 'knowledge' | 'badcase' | 'ticket' | 'tenant_config' | 'no_action';

interface Disposition { type: DispositionType; ref?: string; state: 'in_progress' | 'verifying' | 'done' }
interface LogEntry { time: string; text: string }

export const STAGE_CONFIG: Record<IssueStage, { label: string; cls: string; hint: string }> = {
  to_review: { label: '待质检', cls: 'border-amber-200 bg-amber-50 text-amber-700', hint: '确认是否真的有问题、打分并归因' },
  to_dispose: { label: '待处置', cls: 'border-orange-200 bg-orange-50 text-orange-700', hint: '已质检，选择处置方式' },
  in_progress: { label: '处置中', cls: 'border-blue-200 bg-blue-50 text-blue-700', hint: '知识补充 / 修复 / 工单 / 租户调整进行中' },
  verifying: { label: '待验证', cls: 'border-violet-200 bg-violet-50 text-violet-700', hint: '修复已完成，等待复检或指标恢复' },
  closed: { label: '已关闭', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', hint: '满足关闭条件或判定无需处理' },
};

export const DISPOSITION_CONFIG: Record<DispositionType, { label: string; tenantLabel: string; desc: string; closeRule: string; effect: string; defaultFor: AttributionL1[]; platformOnly?: boolean }> = {
  knowledge: { label: '补充知识库', tenantLabel: '补充知识库', desc: '创建 FAQ 或上传文档后发起复检', closeRule: '复检命中且 Groundedness ≥ 0.70，自动关闭', effect: '内容进入租户知识库，同类问题后续可检索命中', defaultFor: ['知识库'] },
  badcase: { label: '转 Bad case 修复', tenantLabel: '反馈给平台修复', desc: '带归因标签和期望输出进入 Bad case 库与评测数据集', closeRule: '修复版本回归通过并发布到生产，自动关闭', effect: '样本永久留在回归集，之后每次发布都必须通过', defaultFor: ['Prompt', '模型', '编排'] },
  ticket: { label: '提交研发工单', tenantLabel: '提交研发工单', desc: '工具超时 / 不可用等基础设施问题转研发处理', closeRule: '工单完成，且该工具近 24 小时错误率回到告警阈值内', effect: '工具稳定性恢复，关联告警同步恢复', defaultFor: ['工具'], platformOnly: true },
  tenant_config: { label: '通知租户调整配置', tenantLabel: '调整本租户配置', desc: '转人工规则、留资字段、品牌词表等业务配置问题', closeRule: '租户确认已调整后关闭', effect: '通知经企业微信 / 邮件发送给租户管理员并留痕', defaultFor: ['业务配置'] },
  no_action: { label: '无需处理（误报）', tenantLabel: '无需处理（误报）', desc: '风险判断不成立或用户问题超出服务范围', closeRule: '填写原因即关闭', effect: '从风险 Trace 统计中剔除，并作为评估器误报样本用于校准阈值', defaultFor: [] },
};

const STAGE_ORDER: IssueStage[] = ['to_review', 'to_dispose', 'in_progress', 'verifying', 'closed'];

export const ATTRIBUTION_STATUS_CONFIG: Record<AutoAttributionStatus, { label: string; cls: string }> = {
  auto: { label: '自动归因', cls: 'border-violet-200 bg-violet-50 text-violet-700' },
  needs_confirm: { label: '需确认', cls: 'border-amber-200 bg-amber-50 text-amber-700' },
  insufficient: { label: '证据不足', cls: 'border-slate-300 bg-slate-100 text-slate-600' },
  confirmed: { label: '已确认', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  modified: { label: '人工修改', cls: 'border-blue-200 bg-blue-50 text-blue-700' },
};

const ROOT_TO_L1: Record<RootCause, AttributionL1> = { knowledge_base: '知识库', prompt: 'Prompt', model: '模型', tool: '工具', business_config: '业务配置', operator: '业务配置' };
const L1_TO_ROOT: Record<AttributionL1, RootCause> = { 知识库: 'knowledge_base', Prompt: 'prompt', 模型: 'model', 工具: 'tool', 编排: 'prompt', 业务配置: 'business_config' };

/** 按二级标签取默认处置方式 */
function defaultDisposition(level1: AttributionL1, level2: string, isPlatform: boolean): DispositionType {
  const detail = ATTRIBUTION_DETAILS.find((item) => item.level1 === level1 && item.level2 === level2);
  const preset = (detail?.defaultDisposition ?? 'badcase') as DispositionType;
  return !isPlatform && DISPOSITION_CONFIG[preset].platformOnly ? 'badcase' : preset;
}

export function AttributionTag({ attribution }: { attribution: AutoAttribution | undefined }) {
  if (!attribution) return <span className="text-xs text-slate-400">归因中…</span>;
  const config = ATTRIBUTION_STATUS_CONFIG[attribution.status];
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5"><Badge className={`${config.cls} whitespace-nowrap`}>{config.label}</Badge>{attribution.status !== 'confirmed' && attribution.status !== 'modified' && <span className="text-[11px] text-slate-400">置信度 {(attribution.confidence * 100).toFixed(0)}%</span>}</div>
      <div className="text-xs font-medium text-slate-800">{attribution.level1 ? `${attribution.level1} / ${attribution.level2}` : (attribution.candidates[0] ? `候选：${attribution.candidates.map((item) => `${item.level1}/${item.level2}`).join('、')}` : '—')}</div>
    </div>
  );
}
const now = () => '刚刚';

function stageOf(trace: TraceRecord, disposition: Disposition | undefined): IssueStage {
  if (trace.risk?.reviewStatus === 'resolved' || disposition?.state === 'done') return 'closed';
  if (disposition) return disposition.state;
  return trace.risk?.reviewScore !== undefined ? 'to_dispose' : 'to_review';
}

function seedDispositions() {
  const map: Record<string, Disposition> = {};
  mockBadCasesData.forEach((item) => {
    map[item.traceId] = { type: 'badcase', ref: item.caseId, state: item.status === 'closed' ? 'done' : item.status === 'regression_passed' ? 'verifying' : 'in_progress' };
  });
  return map;
}

function seedLogs() {
  const map: Record<string, LogEntry[]> = {};
  mockTraceRecordsData.filter((trace) => trace.risk).forEach((trace) => {
    const entries: LogEntry[] = [{ time: trace.startedAt, text: `发现：${trace.risk?.sourceSignals.map((signal) => RISK_SOURCE_CONFIG[signal]).join('、')}；自动诊断为「${trace.risk?.issueType}」` }];
    const badCase = mockBadCasesData.find((item) => item.traceId === trace.traceId);
    if (badCase) {
      entries.push({ time: badCase.createdAt, text: `质检并转 Bad case ${badCase.caseId}（${badCase.tag.level1} / ${badCase.tag.level2}）` });
      if (badCase.fixVersion) entries.push({ time: badCase.createdAt, text: `关联修复：${badCase.fixVersion}` });
      if (badCase.lastRegression) entries.push({ time: '回归', text: `${badCase.lastRegression.runId} 回归${badCase.lastRegression.passed ? '通过' : '未通过'}（${badCase.lastRegression.score.toFixed(2)}）` });
      if (badCase.status === 'closed') entries.push({ time: '发布', text: '修复版本已发布到生产，问题样本自动关闭' });
    }
    map[trace.traceId] = entries;
  });
  return map;
}

// ── 质检 + 处置弹窗 ─────────────────────────────────────────────
function ReviewDisposeDialog({ trace, isPlatform, attribution, onClose, onSubmit }: {
  trace: TraceRecord | null;
  isPlatform: boolean;
  onClose: () => void;
  attribution: AutoAttribution | undefined;
  onSubmit: (traceId: string, review: { score: number; issueType: string; level1: AttributionL1; level2: string; comment: string }, disposition: { type: DispositionType; assignee: string; channels: string[]; reason: string }) => void;
}) {
  const [score, setScore] = useState('2');
  const [issueType, setIssueType] = useState('');
  const [level1, setLevel1] = useState<AttributionL1>('知识库');
  const [level2, setLevel2] = useState('知识缺失');
  const [comment, setComment] = useState('');
  const [type, setType] = useState<DispositionType>('knowledge');
  const [assignee, setAssignee] = useState('研发 · 工具平台组');
  const [channels, setChannels] = useState<string[]>(['企业微信']);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!trace?.risk) return;
    const fallbackL1 = ROOT_TO_L1[trace.risk.rootCause ?? 'knowledge_base'];
    const l1 = attribution?.level1 ?? fallbackL1;
    const l2 = attribution?.level2 ?? ATTRIBUTION_TAXONOMY[l1][0];
    setScore(String(trace.risk.reviewScore ?? 2));
    setIssueType(trace.risk.reviewIssueType ?? trace.risk.issueType);
    setLevel1(l1);
    setLevel2(l2);
    setComment(trace.risk.reviewComment ?? '');
    setType(defaultDisposition(l1, l2, isPlatform));
    setReason('');
  }, [trace?.traceId]);

  const options = (Object.keys(DISPOSITION_CONFIG) as DispositionType[]).filter((key) => isPlatform || !DISPOSITION_CONFIG[key].platformOnly);
  const valid = Number(score) >= 1 && Number(score) <= 5 && (type !== 'no_action' || reason.trim().length > 0);

  return (
    <Dialog open={trace !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>质检并选择处置</DialogTitle></DialogHeader>
        {trace?.risk && <div className="space-y-4">
          <div className="rounded-md border bg-slate-50 p-3 text-sm"><div className="text-xs text-slate-400">用户输入</div><div className="mt-1 text-slate-900">{trace.input}</div><div className="mt-2 text-xs text-slate-400">AI 回复</div><div className="mt-1 text-slate-700">{trace.output}</div><div className="mt-2 text-xs text-slate-400">自动诊断</div><div className="mt-1 text-slate-700">{trace.risk.diagnosis}</div></div>
          <div><div className="mb-2 text-xs font-semibold text-slate-700">① 质检结论</div>
            {attribution && <div className="mb-3 rounded-md border border-violet-200 bg-violet-50/40 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-violet-800">自动诊断与归因</span><Badge className={ATTRIBUTION_STATUS_CONFIG[attribution.status].cls}>{ATTRIBUTION_STATUS_CONFIG[attribution.status].label}</Badge><span className="text-slate-500">置信度 {(attribution.confidence * 100).toFixed(0)}% · {attribution.judgeModel} · {attribution.attributedAt}</span></div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2"><div><div className="text-slate-400">证据</div><ul className="mt-0.5 space-y-0.5 text-slate-700">{attribution.evidence.map((item) => <li key={item.spanName}>· <span className="font-medium">{item.spanName}</span>：{item.finding}</li>)}</ul></div><div><div className="text-slate-400">建议</div><div className="mt-0.5 text-slate-700">{attribution.suggestion}</div></div></div>
              {attribution.candidates.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5"><span className="text-slate-400">候选：</span>{attribution.candidates.map((item) => <button key={`${item.level1}-${item.level2}`} type="button" className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-700 hover:border-blue-300" onClick={() => { setLevel1(item.level1); setLevel2(item.level2); setType(defaultDisposition(item.level1, item.level2, isPlatform)); }}>{item.level1} / {item.level2}（{(item.confidence * 100).toFixed(0)}%）</button>)}</div>}
            </div>}
            <div className="grid gap-3 sm:grid-cols-4">
              <div><div className="mb-1 text-xs text-slate-500">人工评分（1–5）</div><Input type="number" min={1} max={5} value={score} onChange={(event) => setScore(event.target.value)} /></div>
              <div><div className="mb-1 text-xs text-slate-500">问题类型</div><Input value={issueType} onChange={(event) => setIssueType(event.target.value)} /></div>
              <div><div className="mb-1 text-xs text-slate-500">一级归因</div><Select value={level1} onValueChange={(value) => { const l1 = value as AttributionL1; const l2 = ATTRIBUTION_TAXONOMY[l1][0]; setLevel1(l1); setLevel2(l2); setType(defaultDisposition(l1, l2, isPlatform)); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(ATTRIBUTION_TAXONOMY) as AttributionL1[]).map((key) => <SelectItem key={key} value={key}>{key}</SelectItem>)}</SelectContent></Select></div>
              <div><div className="mb-1 text-xs text-slate-500">二级归因</div><Select value={level2} onValueChange={(value) => { setLevel2(value); setType(defaultDisposition(level1, value, isPlatform)); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ATTRIBUTION_TAXONOMY[level1].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{ATTRIBUTION_DETAILS.find((item) => item.level1 === level1 && item.level2 === level2)?.description}{attribution?.level1 && (attribution.level1 !== level1 || attribution.level2 !== level2) ? ' · 与自动归因不同，将记为“人工修改”并用于校准归因模型' : ''}</div>
            <Textarea className="mt-3" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="判断依据（会写入处理记录）" />
            <p className="mt-1 text-[11px] text-slate-400">人工评分按 (分数 − 1) / 4 归一到 0–1，覆盖该 Trace 的自动评分参与质量分统计。</p>
          </div>
          <div><div className="mb-2 text-xs font-semibold text-slate-700">② 处置方式（已按二级归因推荐）</div>
            <div className="grid gap-2 sm:grid-cols-2">{options.map((key) => {
              const config = DISPOSITION_CONFIG[key];
              return <button key={key} type="button" onClick={() => setType(key)} className={`rounded-md border p-3 text-left ${type === key ? 'border-blue-400 bg-blue-50/60 ring-1 ring-blue-200' : 'border-slate-200 hover:border-slate-300'}`}>
                <div className="text-sm font-medium text-slate-900">{isPlatform ? config.label : config.tenantLabel}</div>
                <div className="mt-0.5 text-xs text-slate-500">{config.desc}</div>
                <div className="mt-1 text-[11px] text-slate-400">关闭条件：{config.closeRule}</div>
              </button>;
            })}</div>
            {type === 'ticket' && <div className="mt-3"><div className="mb-1 text-xs text-slate-500">指派给</div><Select value={assignee} onValueChange={setAssignee}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['研发 · 工具平台组', '研发 · 模型网关组', '研发 · CRM 集成组'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>}
            {type === 'tenant_config' && isPlatform && <div className="mt-3 rounded-md border border-slate-200 p-3 text-xs"><div className="mb-2 text-slate-500">通知渠道（发送给 {tenantName(trace.tenantId)} 管理员）</div><div className="flex gap-4">{['企业微信', '邮件'].map((item) => <label key={item} className="flex items-center gap-1.5"><input type="checkbox" checked={channels.includes(item)} onChange={() => setChannels((current) => current.includes(item) ? current.filter((value) => value !== item) : [...current, item])} />{item}</label>)}</div><div className="mt-2 rounded bg-slate-50 p-2 text-slate-600">【智能体运营提醒】{appName(trace.appId)} 出现「{issueType}」，建议调整相关业务配置。问题详情：{trace.traceId}</div></div>}
            {type === 'no_action' && <Textarea className="mt-3" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="判定无需处理的原因（必填）" />}
            <div className="mt-2 text-[11px] text-slate-500">关闭后影响：{DISPOSITION_CONFIG[type].effect}</div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>取消</Button><Button disabled={!valid} onClick={() => trace && onSubmit(trace.traceId, { score: Number(score), issueType, level1, level2, comment }, { type, assignee, channels, reason })}>{type === 'badcase' ? '提交并填写 Bad case' : type === 'knowledge' ? '提交并补充知识' : '提交'}</Button></div>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

function RulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle>问题样本处置规则</DialogTitle></DialogHeader>
        <Table><TableHeader><TableRow><TableHead>处置方式</TableHead><TableHead>适用归因</TableHead><TableHead>关闭条件</TableHead><TableHead>关闭后影响</TableHead></TableRow></TableHeader>
          <TableBody>{(Object.keys(DISPOSITION_CONFIG) as DispositionType[]).map((key) => <TableRow key={key}><TableCell className="whitespace-nowrap font-medium">{DISPOSITION_CONFIG[key].label}</TableCell><TableCell className="text-xs">{DISPOSITION_CONFIG[key].defaultFor.join('、') || '—'}</TableCell><TableCell className="text-xs">{DISPOSITION_CONFIG[key].closeRule}</TableCell><TableCell className="text-xs">{DISPOSITION_CONFIG[key].effect}</TableCell></TableRow>)}</TableBody>
        </Table>
        <ul className="space-y-1 text-xs text-slate-600">
          <li>· 人工质检分覆盖该 Trace 的自动评分，参与应用 / 智能体质量分统计。</li>
          <li>· 待验证超过 7 天未关闭的样本回到“待处置”，并在总览“待处理问题样本”中置顶。</li>
          <li>· 同一智能体、同一问题类型在关闭后 30 天内再次出现，自动关联原记录并标记“复发”。</li>
          <li>· 完整规则见 document/N13智能体运营规则说明.md 第八章。</li>
        </ul>
      </DialogContent>
    </Dialog>
  );
}

// ── 归因分析：标签分布 + 异常对比（参考 AgentLoop 归因分析；差异度不代表因果）──────────
interface DimensionDef { key: string; label: string; values: (trace: TraceRecord) => string[] }

function retrieverState(trace: TraceRecord) {
  const retrievers = trace.spans.filter((span) => span.spanType === 'RETRIEVER');
  if (retrievers.length === 0) return '未检索';
  if (retrievers.some((span) => (span.hits?.length ?? 0) === 0)) return '检索未命中';
  if (retrievers.some((span) => span.output?.includes('低相关'))) return '检索低相关';
  return '检索命中';
}

function AttributionAnalysis({ riskTraces, attributions, tenantIds, appId, isPlatform }: { riskTraces: TraceRecord[]; attributions: Record<string, AutoAttribution>; tenantIds: string[] | null; appId: string | null; isPlatform: boolean }) {
  const baseline = allTraces.filter((trace) => !trace.risk && (!tenantIds || tenantIds.includes(trace.tenantId)) && (!appId || trace.appId === appId));
  const items = riskTraces.map((trace) => attributions[trace.traceId]).filter((item): item is AutoAttribution => Boolean(item));
  const tagged = items.filter((item) => item.level1);
  const reviewed = items.filter((item) => item.status === 'confirmed' || item.status === 'modified');
  const levels = Object.keys(ATTRIBUTION_TAXONOMY) as AttributionL1[];
  const apps = Array.from(new Set(riskTraces.map((trace) => trace.appId)));
  const dimensions: DimensionDef[] = [
    { key: 'app', label: '应用', values: (trace) => [appName(trace.appId)] },
    ...(isPlatform ? [{ key: 'tenant', label: '租户', values: (trace: TraceRecord) => [tenantName(trace.tenantId)] }] : []),
    { key: 'version', label: '入口智能体版本', values: (trace) => [`${agentName(trace.entryAgentId)} ${trace.agentVersions[trace.entryAgentId] ?? ''}`] },
    { key: 'model', label: '使用的模型', values: (trace) => Array.from(new Set(trace.spans.filter((span) => span.spanType === 'LLM').map((span) => span.modelId ?? ''))) },
    { key: 'tool_error', label: '工具调用', values: (trace) => [trace.toolErrors > 0 ? '存在工具失败 / 超时' : '工具全部成功'] },
    { key: 'retriever', label: '检索结果', values: (trace) => [retrieverState(trace)] },
    { key: 'delegation', label: '委派', values: (trace) => [trace.spans.some((span) => span.spanType === 'TOOL' && span.name.startsWith('调用 ·')) ? '委派了子智能体' : '未委派'] },
    { key: 'input_len', label: '问题长度', values: (trace) => [trace.input.length > 30 ? '长问题（> 30 字）' : '短问题'] },
    { key: 'latency', label: '用户等待', values: (trace) => [trace.durationMs > 10000 ? '> 10 秒' : '≤ 10 秒'] },
  ];
  const rows = dimensions.flatMap((dimension) => {
    const values = Array.from(new Set([...riskTraces, ...baseline].flatMap(dimension.values)));
    return values.map((value) => {
      const riskCount = riskTraces.filter((trace) => dimension.values(trace).includes(value)).length;
      const baseCount = baseline.filter((trace) => dimension.values(trace).includes(value)).length;
      const riskShare = riskTraces.length ? riskCount / riskTraces.length : 0;
      const baseShare = baseline.length ? baseCount / baseline.length : 0;
      return { dimension: dimension.label, value, riskCount, baseCount, riskShare, baseShare, diff: riskShare - baseShare };
    });
  }).filter((row) => row.diff > 0 && row.riskCount >= 2).sort((a, b) => b.diff - a.diff).slice(0, 8);

  return (
    <div className="space-y-5">
      <Card><CardContent className="grid grid-cols-2 gap-0 p-0 md:grid-cols-4">{[
        ['问题样本', `${riskTraces.length}`, '当前筛选范围'],
        ['自动归因覆盖率', riskTraces.length ? `${((tagged.length / riskTraces.length) * 100).toFixed(0)}%` : '—', `证据不足 ${items.filter((item) => item.status === 'insufficient').length} 条`],
        ['自动归因采纳率', reviewed.length ? `${((reviewed.filter((item) => item.status === 'confirmed').length / reviewed.length) * 100).toFixed(0)}%` : '—', `已质检 ${reviewed.length} 条 · 目标 ≥ 80%`],
        ['待人工归因', `${items.filter((item) => item.status === 'insufficient' || item.status === 'needs_confirm').length}`, `置信度 < ${AUTO_ATTRIBUTION_POLICY.prefillConfidence}`],
      ].map(([label, value, hint]) => <div key={label} className="border-b border-r border-slate-100 px-4 py-3"><div className="text-[11px] font-medium text-slate-500">{label}</div><div className="mt-1 text-xl font-semibold text-slate-950">{value}</div><div className="mt-1 text-[11px] text-slate-400">{hint}</div></div>)}</CardContent></Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard title="一级归因分布" description="已确认 / 人工修改的以人工为准，其余用自动归因；证据不足单列">
          <ShareBar items={[...levels.map((level, index) => ({ key: level, label: level, value: items.filter((item) => item.level1 === level).length, color: SERIES_COLORS[index] })), { key: 'none', label: '待人工归因', value: items.filter((item) => !item.level1).length, color: '#94a3b8' }]} format={(value) => `${value} 条`} />
        </SectionCard>
        <SectionCard title="二级归因 × 应用" bodyClassName="p-0">
          <Table><TableHeader><TableRow><TableHead>归因</TableHead>{apps.map((id) => <TableHead key={id} className="text-right">{appName(id)}</TableHead>)}<TableHead className="text-right">合计</TableHead></TableRow></TableHeader>
            <TableBody>{Array.from(new Set(tagged.map((item) => `${item.level1} / ${item.level2}`))).map((tag) => {
              const count = (id?: string) => riskTraces.filter((trace) => (!id || trace.appId === id) && attributions[trace.traceId] && `${attributions[trace.traceId].level1} / ${attributions[trace.traceId].level2}` === tag).length;
              return <TableRow key={tag}><TableCell className="whitespace-nowrap text-xs font-medium">{tag}</TableCell>{apps.map((id) => <TableCell key={id} className="text-right text-xs">{count(id) || '—'}</TableCell>)}<TableCell className="text-right text-xs font-semibold">{count()}</TableCell></TableRow>;
            })}</TableBody>
          </Table>
        </SectionCard>
      </div>

      <SectionCard title="异常对比：问题样本集中在哪" description={`问题样本（${riskTraces.length} 条）与同范围正常 Trace（${baseline.length} 条）对比各特征的覆盖比例，按差异度排序。差异度只提示排查方向，不代表因果。`} bodyClassName="p-0">
        <Table><TableHeader><TableRow><TableHead>维度</TableHead><TableHead>特征</TableHead><TableHead className="text-right">问题样本中占比</TableHead><TableHead className="text-right">正常 Trace 中占比</TableHead><TableHead className="min-w-[200px]">差异度</TableHead></TableRow></TableHeader>
          <TableBody>{rows.length === 0 ? <TableRow><TableCell colSpan={5} className="py-8 text-center text-slate-400">样本不足，无法对比</TableCell></TableRow> : rows.map((row) => <TableRow key={`${row.dimension}-${row.value}`}>
            <TableCell className="text-xs text-slate-500">{row.dimension}</TableCell>
            <TableCell className="text-sm font-medium">{row.value}</TableCell>
            <TableCell className="text-right text-xs">{(row.riskShare * 100).toFixed(0)}%<span className="ml-1 text-slate-400">（{row.riskCount}）</span></TableCell>
            <TableCell className="text-right text-xs">{(row.baseShare * 100).toFixed(0)}%<span className="ml-1 text-slate-400">（{row.baseCount}）</span></TableCell>
            <TableCell><div className="flex items-center gap-2"><div className="h-2 flex-1 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-rose-400" style={{ width: `${Math.min(100, row.diff * 100)}%` }} /></div><span className="w-12 text-right text-xs font-medium text-rose-700">+{(row.diff * 100).toFixed(0)} pt</span></div></TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </SectionCard>
    </div>
  );
}

export default function IssuesPage() {
  const { viewer, isPlatform, tenantScope } = useViewer();
  const [params] = useSearchParams();
  const [tenantId, setTenantId] = useState(params.get('tenant') ?? 'all');
  const [appId, setAppId] = useState(params.get('app') ?? 'all');
  const [riskLevel, setRiskLevel] = useState<RiskLevel | 'all'>('all');
  const [signal, setSignal] = useState<RiskSourceSignal | 'all'>('all');
  const [stage, setStage] = useState<IssueStage | 'open' | 'all'>('open');
  const [keyword, setKeyword] = useState('');
  const [traces, setTraces] = useState(() => mockTraceRecordsData.filter((trace) => trace.risk));
  const [dispositions, setDispositions] = useState<Record<string, Disposition>>(seedDispositions);
  const [logs, setLogs] = useState<Record<string, LogEntry[]>>(seedLogs);
  const [attributions, setAttributions] = useState<Record<string, AutoAttribution>>(() => Object.fromEntries(mockAutoAttributionsData.map((item) => [item.traceId, item])));
  const [view, setView] = useState('queue');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [gapId, setGapId] = useState<string | null>(null);
  const [badCaseId, setBadCaseId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const traceIdParam = params.get('traceId');
  const alertEventId = params.get('alertEventId');
  const tenantIds = tenantScope ?? (tenantId === 'all' ? null : [tenantId]);

  const scoped = traces.filter((trace) => !tenantIds || tenantIds.includes(trace.tenantId));
  const counts = useMemo(() => STAGE_ORDER.reduce<Record<IssueStage, number>>((acc, key) => ({ ...acc, [key]: scoped.filter((trace) => stageOf(trace, dispositions[trace.traceId]) === key).length }), { to_review: 0, to_dispose: 0, in_progress: 0, verifying: 0, closed: 0 }), [scoped, dispositions]);
  const rows = scoped.filter((trace) => {
    const risk = trace.risk;
    if (!risk) return false;
    const current = stageOf(trace, dispositions[trace.traceId]);
    const query = keyword.trim().toLowerCase();
    if (traceIdParam) return trace.traceId === traceIdParam;
    return (appId === 'all' || trace.appId === appId)
      && (riskLevel === 'all' || risk.riskLevel === riskLevel)
      && (signal === 'all' || risk.sourceSignals.includes(signal))
      && (stage === 'all' || (stage === 'open' ? current !== 'closed' : current === stage))
      && (!alertEventId || risk.matchedAlertEventIds.includes(alertEventId))
      && (!query || [trace.input, risk.diagnosis, risk.issueType, trace.traceId].some((value) => value.toLowerCase().includes(query)));
  });
  const find = (id: string | null) => traces.find((trace) => trace.traceId === id) ?? null;

  function refetch() {
    handleFetchIssues({ range: viewer.range, tenantId: tenantIds?.[0], appId: appId === 'all' ? undefined : appId, riskLevel, reviewStatus: stage, sourceSignal: signal, alertEventId: alertEventId ?? undefined, keyword: keyword || undefined });
  }
  function log(traceId: string, text: string) {
    setLogs((current) => ({ ...current, [traceId]: [...(current[traceId] ?? []), { time: now(), text }] }));
  }
  function patchRisk(traceId: string, patch: Partial<NonNullable<TraceRecord['risk']>>) {
    setTraces((current) => current.map((trace) => (trace.traceId === traceId && trace.risk ? { ...trace, risk: { ...trace.risk, ...patch } } : trace)));
  }
  function setDisposition(traceId: string, value: Disposition) {
    setDispositions((current) => ({ ...current, [traceId]: value }));
    if (value.state === 'done') { handleUpdateRiskSampleStatus({ traceId, status: 'resolved' }); patchRisk(traceId, { reviewStatus: 'resolved', reviewedAt: now() }); }
  }
  function moveStage(traceId: string, next: 'verifying' | 'closed' | 'to_dispose', text: string) {
    handleUpdateIssueStage({ traceId, stage: next });
    const current = dispositions[traceId];
    if (next === 'to_dispose') setDispositions((map) => { const copy = { ...map }; delete copy[traceId]; return copy; });
    else if (current) setDisposition(traceId, { ...current, state: next === 'closed' ? 'done' : 'verifying' });
    log(traceId, text);
  }

  function submitReview(traceId: string, review: { score: number; issueType: string; level1: AttributionL1; level2: string; comment: string }, disposition: { type: DispositionType; assignee: string; channels: string[]; reason: string }) {
    const rootCause = L1_TO_ROOT[review.level1];
    handleSubmitQualityReview({ traceId, score: review.score, issueType: review.issueType, rootCause, comment: review.comment });
    const auto = attributions[traceId];
    const accepted = auto?.level1 === review.level1 && auto?.level2 === review.level2;
    handleConfirmAttribution({ traceId, level1: review.level1, level2: review.level2, accepted });
    setAttributions((current) => ({ ...current, [traceId]: { ...(auto ?? { traceId, confidence: 1, candidates: [], evidence: [], suggestion: '', judgeModel: '人工', attributedAt: now() }), level1: review.level1, level2: review.level2, status: accepted ? 'confirmed' : 'modified' } }));
    handleSubmitIssueDisposition({ traceId, dispositionType: disposition.type, assignee: disposition.assignee, channels: disposition.channels, reason: disposition.reason || undefined });
    patchRisk(traceId, { reviewScore: review.score, reviewIssueType: review.issueType, rootCause, reviewComment: review.comment, reviewedAt: now() });
    log(traceId, `质检：${review.score} 分 · ${review.level1} / ${review.level2}（${accepted ? '采纳自动归因' : auto?.level1 ? '修改自动归因' : '人工归因'}）· ${review.issueType}${review.comment ? `（${review.comment}）` : ''}`);
    setReviewId(null);
    if (disposition.type === 'knowledge') { setDisposition(traceId, { type: 'knowledge', state: 'in_progress' }); log(traceId, '处置：补充知识库'); setGapId(traceId); }
    if (disposition.type === 'badcase') setBadCaseId(traceId);
    if (disposition.type === 'ticket') { const ref = `DEV-${2000 + Math.floor(Math.random() * 900)}`; setDisposition(traceId, { type: 'ticket', ref, state: 'in_progress' }); log(traceId, `处置：创建研发工单 ${ref}，指派 ${disposition.assignee}`); }
    if (disposition.type === 'tenant_config') { setDisposition(traceId, { type: 'tenant_config', ref: disposition.channels.join(' / '), state: 'in_progress' }); log(traceId, isPlatform ? `处置：已通过${disposition.channels.join('、')}通知租户管理员调整配置` : '处置：租户自行调整配置'); }
    if (disposition.type === 'no_action') { setDisposition(traceId, { type: 'no_action', state: 'done' }); log(traceId, `关闭：判定无需处理（${disposition.reason}），已从风险统计剔除`); }
  }

  function resolveGap(traceId: string, resolution: KnowledgeGapResolution) {
    const trace = find(traceId);
    if (!trace) return;
    if (resolution.status === 'uploaded' && resolution.method === 'faq') { handleCreateFaqEntry({ traceId, agentId: trace.entryAgentId, question: resolution.faqQuestion ?? '', answer: resolution.faqAnswer ?? '' }); log(traceId, `补充 FAQ：${resolution.faqQuestion}`); }
    if (resolution.status === 'uploaded' && resolution.method === 'document') { handleUploadKnowledgeDocument({ traceId, agentId: trace.entryAgentId, fileName: resolution.uploadedFileName ?? '' }); log(traceId, `上传文档：${resolution.uploadedFileName}`); }
    if (resolution.status === 'checking') { handleRecheckKnowledgeGap({ traceId, agentId: trace.entryAgentId }); setDisposition(traceId, { type: 'knowledge', state: 'verifying' }); log(traceId, '发起复检'); }
    if (resolution.status === 'resolved') { setDisposition(traceId, { type: 'knowledge', state: 'done' }); log(traceId, `复检通过（Groundedness ${resolution.recheckGroundednessScore?.toFixed(2) ?? '—'}），自动关闭`); }
    if (resolution.status === 'unresolved') { setDisposition(traceId, { type: 'knowledge', state: 'in_progress' }); log(traceId, '复检未通过，继续补充'); }
    patchRisk(traceId, { knowledgeGapResolution: resolution });
  }

  function nextAction(trace: TraceRecord) {
    const current = stageOf(trace, dispositions[trace.traceId]);
    const disposition = dispositions[trace.traceId];
    if (current === 'to_review') return <Button size="sm" onClick={() => setReviewId(trace.traceId)}>质检</Button>;
    if (current === 'to_dispose') return <Button size="sm" onClick={() => setReviewId(trace.traceId)}>选择处置</Button>;
    if (current === 'closed') return null;
    if (disposition?.type === 'knowledge') return <Button size="sm" variant="outline" onClick={() => setGapId(trace.traceId)}>{current === 'verifying' ? '查看复检' : '补充 / 复检'}</Button>;
    if (disposition?.type === 'badcase') {
      const badCase = mockBadCasesData.find((item) => item.caseId === disposition.ref);
      return <div className="flex flex-col items-end gap-1"><Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/quality/badcases`}>查看 {disposition.ref}</Link></Button>{isPlatform && current === 'verifying' && <Button size="sm" onClick={() => moveStage(trace.traceId, 'closed', '修复版本已发布到生产，关闭')}>确认已发布</Button>}{badCase && <span className="text-[11px] text-slate-400">{BAD_CASE_STATUS_CONFIG[badCase.status].label}</span>}</div>;
    }
    if (disposition?.type === 'ticket') return current === 'in_progress'
      ? <Button size="sm" variant="outline" onClick={() => moveStage(trace.traceId, 'verifying', `工单 ${disposition.ref} 已完成，进入 24 小时指标验证`)}>工单已完成</Button>
      : <div className="flex flex-col items-end gap-1"><Button size="sm" onClick={() => moveStage(trace.traceId, 'closed', '工具错误率已回到阈值内，验证通过关闭')}>验证通过</Button><Button size="sm" variant="ghost" onClick={() => moveStage(trace.traceId, 'to_dispose', '验证未通过，退回重新处置')}>验证未通过</Button></div>;
    if (disposition?.type === 'tenant_config') return <Button size="sm" variant="outline" onClick={() => moveStage(trace.traceId, 'closed', isPlatform ? '租户确认已调整配置，关闭' : '已调整配置，关闭')}>{isPlatform ? '租户已确认' : '已调整'}</Button>;
    return null;
  }

  const logTrace = find(logId);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader
        title="问题样本"
        description="带风险分析的 Trace（未回答、点踩、低分、工具 / 检索异常、超时、告警命中）。每条样本经过 质检 → 处置 → 验证 → 关闭，处置方式决定关闭条件。"
        badges={<>{traceIdParam && <Badge className="border-blue-200 bg-blue-50 text-blue-700">定位 {traceIdParam}</Badge>}{alertEventId && <Badge className="border-rose-200 bg-rose-50 text-rose-700">告警事件 {alertEventId}</Badge>}</>}
        actions={<Button size="sm" variant="outline" onClick={() => setRulesOpen(true)}>处置规则</Button>}
      />

      <Tabs value={view} onValueChange={setView}>
      <TabsList><TabsTrigger value="queue">处理队列</TabsTrigger><TabsTrigger value="analysis">归因分析</TabsTrigger></TabsList>
      <TabsContent value="queue" className="space-y-5">
      <Card><CardContent className="grid grid-cols-2 gap-0 p-0 md:grid-cols-5">{STAGE_ORDER.map((key, index) => (
        <button key={key} type="button" onClick={() => { setStage(key); refetch(); }} className={`relative border-b border-r border-slate-100 px-4 py-3 text-left transition-colors md:border-b-0 ${stage === key ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}>
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] text-slate-700">{index + 1}</span>{STAGE_CONFIG[key].label}</div>
          <div className="mt-1 text-xl font-semibold text-slate-950">{counts[key]}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">{STAGE_CONFIG[key].hint}</div>
          {index < STAGE_ORDER.length - 1 && <span className="absolute right-2 top-1/2 hidden -translate-y-1/2 text-slate-300 md:block">→</span>}
        </button>
      ))}</CardContent></Card>

      <SectionCard
        title={`问题 Trace（${rows.length}）`}
        actions={<>
          {isPlatform && <Select value={tenantId} onValueChange={(value) => { setTenantId(value); refetch(); }}><SelectTrigger className="h-8 w-32 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部租户</SelectItem>{mockOpsTenantsData.map((tenant) => <SelectItem key={tenant.tenantId} value={tenant.tenantId}>{tenant.tenantName}</SelectItem>)}</SelectContent></Select>}
          <Select value={appId} onValueChange={(value) => { setAppId(value); refetch(); }}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部应用</SelectItem>{mockOpsAppsData.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select>
          <Select value={stage} onValueChange={(value) => { setStage(value as IssueStage | 'open' | 'all'); refetch(); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="open">未关闭</SelectItem><SelectItem value="all">全部阶段</SelectItem>{STAGE_ORDER.map((key) => <SelectItem key={key} value={key}>{STAGE_CONFIG[key].label}</SelectItem>)}</SelectContent></Select>
          <Select value={riskLevel} onValueChange={(value) => { setRiskLevel(value as RiskLevel | 'all'); refetch(); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部风险</SelectItem>{(Object.keys(RISK_CONFIG) as RiskLevel[]).map((level) => <SelectItem key={level} value={level}>{RISK_CONFIG[level].label}</SelectItem>)}</SelectContent></Select>
          <Select value={signal} onValueChange={(value) => { setSignal(value as RiskSourceSignal | 'all'); refetch(); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部来源</SelectItem>{(Object.keys(RISK_SOURCE_CONFIG) as RiskSourceSignal[]).map((item) => <SelectItem key={item} value={item}>{RISK_SOURCE_CONFIG[item]}</SelectItem>)}</SelectContent></Select>
          <Input className="h-8 w-44 bg-white text-xs" value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && refetch()} placeholder="问题 / 诊断 / Trace" />
        </>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto"><Table className="min-w-[1400px]">
          <TableHeader><TableRow><TableHead>风险</TableHead>{isPlatform && <TableHead>租户</TableHead>}<TableHead>应用</TableHead><TableHead className="min-w-[260px]">用户问题 / Trace</TableHead><TableHead className="min-w-[260px]">诊断 / 质检</TableHead><TableHead className="min-w-[170px]">归因</TableHead><TableHead className="min-w-[240px]">处理进度</TableHead><TableHead>反馈</TableHead><TableHead className="sticky right-0 bg-slate-50 text-right">下一步</TableHead></TableRow></TableHeader>
          <TableBody>{rows.length === 0 ? <TableRow><TableCell colSpan={9} className="py-12 text-center text-slate-400">当前筛选条件下没有问题样本。</TableCell></TableRow> : rows.map((trace) => {
            const risk = trace.risk;
            if (!risk) return null;
            const current = stageOf(trace, dispositions[trace.traceId]);
            const disposition = dispositions[trace.traceId];
            const stepIndex = STAGE_ORDER.indexOf(current);
            return (
              <TableRow key={trace.traceId}>
                <TableCell className="whitespace-nowrap"><Badge className={RISK_CONFIG[risk.riskLevel].cls}>{RISK_CONFIG[risk.riskLevel].label}</Badge><div className="mt-1 flex max-w-[140px] flex-wrap gap-1">{risk.sourceSignals.slice(0, 3).map((item) => <span key={item} className="text-[10px] text-slate-500">{RISK_SOURCE_CONFIG[item]}</span>)}</div></TableCell>
                {isPlatform && <TableCell className="whitespace-nowrap text-xs">{tenantName(trace.tenantId)}</TableCell>}
                <TableCell className="whitespace-nowrap text-xs">{appName(trace.appId)}</TableCell>
                <TableCell className="max-w-[300px]"><div className="line-clamp-2 text-sm font-medium text-slate-900">{trace.input}</div><Link to={tracePathV2(trace.traceId)} className="mt-1 block font-mono text-[11px] text-blue-600 hover:underline">{trace.traceId}</Link><div className="text-[11px] text-slate-400">{trace.startedAt}</div></TableCell>
                <TableCell className="max-w-[320px] text-xs leading-5 text-slate-600"><div className="font-medium text-slate-800">{risk.issueType}</div>{risk.diagnosis}{risk.reviewScore !== undefined && <div className="mt-1 rounded bg-slate-50 px-2 py-1 text-slate-600">质检 {risk.reviewScore}/5{risk.reviewComment ? ` · ${risk.reviewComment}` : ''}</div>}</TableCell>
                <TableCell><AttributionTag attribution={attributions[trace.traceId]} /></TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">{STAGE_ORDER.map((key, index) => <span key={key} title={STAGE_CONFIG[key].label} className={`h-1.5 w-7 rounded-full ${index <= stepIndex ? (current === 'closed' ? 'bg-emerald-500' : 'bg-blue-500') : 'bg-slate-200'}`} />)}</div>
                  <div className="mt-1.5 flex items-center gap-2"><Badge className={`${STAGE_CONFIG[current].cls} whitespace-nowrap`}>{STAGE_CONFIG[current].label}</Badge>{disposition && <span className="text-xs text-slate-600">{isPlatform ? DISPOSITION_CONFIG[disposition.type].label : DISPOSITION_CONFIG[disposition.type].tenantLabel}{disposition.ref ? ` · ${disposition.ref}` : ''}</span>}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{current === 'closed' ? (disposition ? DISPOSITION_CONFIG[disposition.type].effect : '已解决') : disposition ? `关闭条件：${DISPOSITION_CONFIG[disposition.type].closeRule}` : STAGE_CONFIG[current].hint}</div>
                </TableCell>
                <TableCell><FeedbackTag value={trace.feedback} /></TableCell>
                <TableCell className="sticky right-0 bg-white text-right"><div className="flex flex-col items-end gap-1">{nextAction(trace)}<Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setLogId(trace.traceId)}>处理记录（{logs[trace.traceId]?.length ?? 0}）</Button></div></TableCell>
              </TableRow>
            );
          })}</TableBody>
        </Table></div>
      </SectionCard>

      </TabsContent>
      <TabsContent value="analysis"><AttributionAnalysis riskTraces={scoped.filter((trace) => appId === 'all' || trace.appId === appId)} attributions={attributions} tenantIds={tenantIds} appId={appId === 'all' ? null : appId} isPlatform={isPlatform} /></TabsContent>
      </Tabs>

      <ReviewDisposeDialog trace={find(reviewId)} isPlatform={isPlatform} attribution={reviewId ? attributions[reviewId] : undefined} onClose={() => setReviewId(null)} onSubmit={submitReview} />
      <KnowledgeGapResolutionDialog trace={find(gapId)} onClose={() => setGapId(null)} onResolve={resolveGap} />
      <BadCaseDialog trace={find(badCaseId)} initialTag={badCaseId ? { level1: attributions[badCaseId]?.level1 ?? null, level2: attributions[badCaseId]?.level2 ?? null } : undefined} submitLabel="保存并进入修复" onClose={() => setBadCaseId(null)} onCreated={(traceId, caseId) => { setDisposition(traceId, { type: 'badcase', ref: caseId, state: 'in_progress' }); log(traceId, `处置：转 Bad case ${caseId}，等待修复版本回归`); }} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <Dialog open={logTrace !== null} onOpenChange={(open) => !open && setLogId(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>处理记录</DialogTitle></DialogHeader>
          {logTrace && <div className="space-y-3"><div className="text-sm text-slate-700">{logTrace.input}</div><ol className="space-y-2 border-l-2 border-slate-200 pl-4">{(logs[logTrace.traceId] ?? []).map((entry, index) => <li key={index} className="relative text-sm"><span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-blue-500" /><div className="text-[11px] text-slate-400">{entry.time}</div><div className="text-slate-800">{entry.text}</div></li>)}</ol><div className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">当前阶段：{STAGE_CONFIG[stageOf(logTrace, dispositions[logTrace.traceId])].label}{dispositions[logTrace.traceId] ? `；关闭条件：${DISPOSITION_CONFIG[dispositions[logTrace.traceId].type].closeRule}` : ''}</div></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
