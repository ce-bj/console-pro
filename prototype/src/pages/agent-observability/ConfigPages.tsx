// N13 配置（仅平台）：成本规则、质量评分卡、发布门禁
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { agentName, appName, findAgent, mockModelCatalogData, mockOpsAgentsData, modelColor, modelName } from './opsCatalog';
import {
  ATTRIBUTION_DETAILS, ATTRIBUTION_PROMPT, AUTO_ATTRIBUTION_POLICY, GATE_COMPARATOR_LABEL, GATE_METRIC_OPTIONS, RISK_MERGE_POLICY, mockCostRuleData, mockGateTemplatesData,
  mockModelPriceVersionsData, mockRiskRulesData,
  type CostRuleConfig, type GateComparator, type GateRule, type GateTemplate, type ModelPriceVersion, type RiskRule,
} from './opsConfig';
import {
  EVALUATOR_CATEGORY_LABEL, findEvaluator, mockAgentEvaluatorSelectionsData, mockEvaluatorLibraryData,
  type AgentEvaluatorSelection, type EvaluatorCategory, type EvaluatorDefinition,
} from './opsEvaluators';
import { RISK_CONFIG } from './data';
import type { RiskLevel } from './types';
import { mockEvalDatasetsData } from './opsQuality';
import { scopedAgentRows, scopedModelRows } from './opsSelectors';
import {
  handlePreviewCostRules, handleSaveAgentEvaluators, handleSaveCostRules, handleSaveGateTemplate, handleSaveModelPrice, handleSaveRiskRules,
} from './opsActions';
import { MIN_SCORE_SAMPLES, PageHeader, SectionCard, fmtCny, fmtTokens, useTabParam } from './opsUi';
import { useViewer } from './viewer';

const numberValue = (value: string) => (value.trim() === '' || Number.isNaN(Number(value)) ? 0 : Number(value));

// ── 成本规则 ───────────────────────────────────────────────────
export function CostRulesPage() {
  const { viewer } = useViewer();
  const [rules, setRules] = useState<CostRuleConfig>(mockCostRuleData);
  const [prices, setPrices] = useState<ModelPriceVersion[]>(mockModelPriceVersionsData);
  const [draftPrices, setDraftPrices] = useState<Record<string, { input: string; cached: string; output: string; effectiveFrom: string }>>({});
  const [saved, setSaved] = useState(false);

  const currentPrice = (modelId: string) => prices.filter((item) => item.modelId === modelId).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  const priceFor = (modelId: string) => {
    const base = currentPrice(modelId);
    const draft = draftPrices[modelId];
    const fx = base?.currency === 'USD' ? rules.fxRates.find((item) => item.currency === 'USD')?.rateToCny ?? 7.2 : 1;
    return {
      input: (draft ? numberValue(draft.input) : base?.inputPricePerM ?? 0) * fx,
      cached: (draft ? numberValue(draft.cached) : base?.cachedPricePerM ?? 0) * fx,
      output: (draft ? numberValue(draft.output) : base?.outputPricePerM ?? 0) * fx,
    };
  };

  // 试算：近 N 天 Token × 规则 → 成本
  const preview = useMemo(() => {
    const rows = scopedModelRows({ tenantIds: null, range: viewer.range });
    const agentRows = scopedAgentRows({ tenantIds: null, range: viewer.range });
    const byModel = mockModelCatalogData.map((model) => {
      const items = rows.filter((row) => row.modelId === model.modelId && (rules.embeddingIncluded || model.modelType !== 'embedding') && (rules.backgroundToApp || findAgent(row.agentId)?.role !== 'background'));
      const input = items.reduce((total, row) => total + row.inputTokens, 0);
      const cached = items.reduce((total, row) => total + row.cachedTokens, 0);
      const output = items.reduce((total, row) => total + row.outputTokens, 0);
      const price = priceFor(model.modelId);
      const cost = ((rules.cacheBilling ? input - cached : input) * price.input + (rules.cacheBilling ? cached * price.cached : 0) + output * price.output) / 1_000_000;
      const recorded = items.reduce((total, row) => total + row.cost, 0);
      return { modelId: model.modelId, input, cached, output, cost, recorded };
    }).filter((row) => row.input + row.output > 0);
    const probeCalls = agentRows.filter((row) => row.agentId === 'geo_probe').reduce((total, row) => total + row.toolCalls * 0.86, 0);
    const crawlPages = agentRows.filter((row) => row.agentId === 'geo_crawler').reduce((total, row) => total + row.toolCalls * 0.78 * 24, 0);
    const renders = agentRows.filter((row) => row.agentId === 'ops_landing').reduce((total, row) => total + row.invocations, 0);
    const usage: Record<string, number> = { fee_engine_probe: probeCalls, fee_web_crawl: crawlPages, fee_template_render: renders };
    const external = rules.externalFees.map((fee) => ({ ...fee, quantity: usage[fee.feeId] ?? 0, cost: (usage[fee.feeId] ?? 0) * fee.priceCny }));
    const modelTotal = byModel.reduce((total, row) => total + row.cost, 0);
    const recordedTotal = byModel.reduce((total, row) => total + row.recorded, 0);
    const externalTotal = external.reduce((total, row) => total + row.cost, 0);
    return { byModel, external, modelTotal, recordedTotal, externalTotal };
  }, [rules, prices, draftPrices, viewer.range]);

  function savePrice(modelId: string) {
    const draft = draftPrices[modelId];
    const base = currentPrice(modelId);
    if (!draft || !base) return;
    const next: ModelPriceVersion = { modelId, effectiveFrom: draft.effectiveFrom, currency: base.currency, inputPricePerM: numberValue(draft.input), cachedPricePerM: numberValue(draft.cached), outputPricePerM: numberValue(draft.output), sourceNote: '手动更新' };
    handleSaveModelPrice(next);
    setPrices((current) => [next, ...current]);
    setDraftPrices((current) => { const copy = { ...current }; delete copy[modelId]; return copy; });
  }

  const toggle = (key: 'cacheBilling' | 'embeddingIncluded' | 'backgroundToApp' | 'billFailedCalls', label: string, hint: string) => (
    <div className="flex items-start justify-between gap-4 rounded-md border border-slate-200 px-3 py-2.5"><div><div className="text-sm text-slate-800">{label}</div><div className="mt-0.5 text-xs text-slate-500">{hint}</div></div><Switch checked={rules[key]} onCheckedChange={(value) => { setRules({ ...rules, [key]: value }); setSaved(false); }} /></div>
  );

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader title="成本规则" description="成本按“模型单价 × Token 用量 + 外部调用费”计算，价格按生效日期版本化；修改后可先试算，保存后从生效日起重算日聚合成本。" actions={<><Button size="sm" variant="outline" onClick={() => handlePreviewCostRules({ range: viewer.range })}>按新规则试算</Button><Button size="sm" onClick={() => { handleSaveCostRules({ ...rules, externalFees: rules.externalFees.map((fee) => ({ feeId: fee.feeId, priceCny: fee.priceCny })), fxRates: rules.fxRates }); setSaved(true); }}>保存规则</Button></>} badges={saved ? <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">已保存</Badge> : undefined} />

      <SectionCard title="计算公式">
        <div className="rounded-md bg-slate-900 p-4 font-mono text-xs leading-7 text-slate-100">
          <div>单次模型调用成本 = (输入 Token {rules.cacheBilling ? '− 缓存命中 Token' : ''}) × 输入单价{rules.cacheBilling ? ' + 缓存命中 Token × 缓存单价' : ''} + 输出 Token × 输出单价</div>
          <div>外部调用成本 = Σ 外部工具调用量 × 单次费用</div>
          <div>智能体成本 = 该智能体全部模型调用成本{rules.embeddingIncluded ? '（含检索向量模型）' : '（不含向量模型）'} + 其工具产生的外部调用成本</div>
          <div>应用成本 = 主智能体 + 子智能体{rules.backgroundToApp ? ' + 后台智能体' : ''} 成本；单会话成本 = 应用成本 / 会话数</div>
          <div className="text-slate-400">单价单位：元 / 百万 Token；非人民币价格按汇率折算；{rules.billFailedCalls ? '失败与超时调用产生的 Token 同样计费' : '失败与超时调用不计费'}</div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {toggle('cacheBilling', '缓存命中按缓存单价计费', '关闭后缓存命中部分按普通输入单价计算')}
          {toggle('embeddingIncluded', '检索向量模型计入成本', '知识库检索、站点语义分析的 Embedding 调用')}
          {toggle('backgroundToApp', '后台智能体成本计入所属应用', '关闭后单列为“平台公共成本”，不进入应用和租户成本')}
          {toggle('billFailedCalls', '失败 / 超时调用计费', '模型已返回部分 Token 时，供应商仍会收费')}
        </div>
        <div className="mt-3 text-xs text-slate-500">子智能体成本始终计入发起调用的应用与租户；规则生效日期 <Input type="date" className="ml-1 inline-flex h-7 w-36 text-xs" value={rules.effectiveFrom} onChange={(event) => setRules({ ...rules, effectiveFrom: event.target.value })} /></div>
      </SectionCard>

      <SectionCard title="模型单价" description="修改后保存为新的价格版本，从生效日起使用；历史版本保留用于回溯" bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1100px]">
          <TableHeader><TableRow><TableHead>模型</TableHead><TableHead>币种</TableHead><TableHead className="text-right">输入 / 百万</TableHead><TableHead className="text-right">缓存输入 / 百万</TableHead><TableHead className="text-right">输出 / 百万</TableHead><TableHead>生效日期</TableHead><TableHead>历史版本</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{mockModelCatalogData.map((model) => {
            const base = currentPrice(model.modelId);
            const draft = draftPrices[model.modelId];
            const history = prices.filter((item) => item.modelId === model.modelId);
            const edit = (field: 'input' | 'cached' | 'output' | 'effectiveFrom', value: string) => setDraftPrices((current) => { const previous = current[model.modelId] ?? { input: String(base?.inputPricePerM ?? 0), cached: String(base?.cachedPricePerM ?? 0), output: String(base?.outputPricePerM ?? 0), effectiveFrom: '2026-11-15' }; return { ...current, [model.modelId]: { ...previous, [field]: value } }; });
            return <TableRow key={model.modelId}>
              <TableCell><span className="inline-flex items-center gap-2 font-medium"><span className="h-2 w-2 rounded-sm" style={{ background: modelColor(model.modelId) }} />{model.modelName}</span><div className="text-[11px] text-slate-400">{model.provider}</div></TableCell>
              <TableCell className="text-xs">{base?.currency}</TableCell>
              {(['input', 'cached', 'output'] as const).map((field) => <TableCell key={field} className="text-right"><Input className="ml-auto h-8 w-24 text-right text-xs" value={draft ? draft[field] : String(field === 'input' ? base?.inputPricePerM : field === 'cached' ? base?.cachedPricePerM : base?.outputPricePerM)} onChange={(event) => edit(field, event.target.value)} /></TableCell>)}
              <TableCell>{draft ? <Input type="date" className="h-8 w-36 text-xs" value={draft.effectiveFrom} onChange={(event) => edit('effectiveFrom', event.target.value)} /> : <span className="text-xs text-slate-600">{base?.effectiveFrom}</span>}</TableCell>
              <TableCell className="text-xs text-slate-500">{history.length} 个{history.length > 1 && <div className="text-[11px] text-slate-400">{history.slice(1).map((item) => `${item.effectiveFrom}：${item.inputPricePerM}/${item.cachedPricePerM}/${item.outputPricePerM}`).join('；')}</div>}</TableCell>
              <TableCell className="text-right">{draft ? <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setDraftPrices((current) => { const copy = { ...current }; delete copy[model.modelId]; return copy; })}>取消</Button><Button size="sm" onClick={() => savePrice(model.modelId)}>保存为新版本</Button></div> : <span className="text-[11px] text-slate-400">{base?.sourceNote}</span>}</TableCell>
            </TableRow>;
          })}</TableBody>
        </Table></div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">汇率：{rules.fxRates.map((fx, index) => <span key={fx.currency} className="inline-flex items-center gap-1">1 {fx.currency} = <Input className="h-7 w-20 text-xs" value={String(fx.rateToCny)} onChange={(event) => setRules({ ...rules, fxRates: rules.fxRates.map((item, i) => (i === index ? { ...item, rateToCny: numberValue(event.target.value) } : item)) })} /> CNY</span>)}</div>
      </SectionCard>

      <SectionCard title="外部调用费" description="非模型的第三方调用（AI 引擎探测、网页抓取、模板渲染）按次 / 页计费，计入对应智能体" bodyClassName="p-0">
        <Table><TableHeader><TableRow><TableHead>工具</TableHead><TableHead>单位</TableHead><TableHead className="text-right">单价（元）</TableHead><TableHead>说明</TableHead><TableHead className="text-right">近期用量</TableHead><TableHead className="text-right">试算费用</TableHead></TableRow></TableHeader>
          <TableBody>{preview.external.map((fee, index) => <TableRow key={fee.feeId}><TableCell className="font-medium">{fee.toolName}</TableCell><TableCell className="text-xs">{fee.unit}</TableCell><TableCell className="text-right"><Input className="ml-auto h-8 w-24 text-right text-xs" value={String(rules.externalFees[index].priceCny)} onChange={(event) => setRules({ ...rules, externalFees: rules.externalFees.map((item, i) => (i === index ? { ...item, priceCny: numberValue(event.target.value) } : item)) })} /></TableCell><TableCell className="text-xs text-slate-500">{fee.note}</TableCell><TableCell className="text-right text-xs">{fmtTokens(fee.quantity)} {fee.unit}</TableCell><TableCell className="text-right text-xs">{fmtCny(fee.cost)}</TableCell></TableRow>)}</TableBody>
        </Table>
      </SectionCard>

      <SectionCard title={`试算结果（${viewer.range === '7d' ? '近 7 天' : '近 30 天'}，全部租户）`} description="对比当前已入账成本，确认规则变更的影响后再保存" bodyClassName="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          {[['当前已入账模型成本', fmtCny(preview.recordedTotal)], ['新规则模型成本', fmtCny(preview.modelTotal)], ['外部调用成本', fmtCny(preview.externalTotal)], ['新规则总成本', fmtCny(preview.modelTotal + preview.externalTotal)]].map(([label, value]) => <div key={label} className="rounded-md bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500">{label}</div><div className="mt-0.5 text-lg font-semibold text-slate-900">{value}</div></div>)}
        </div>
        <Table><TableHeader><TableRow><TableHead>模型</TableHead><TableHead className="text-right">输入 Token</TableHead><TableHead className="text-right">缓存命中</TableHead><TableHead className="text-right">输出 Token</TableHead><TableHead className="text-right">当前成本</TableHead><TableHead className="text-right">新规则成本</TableHead><TableHead className="text-right">变化</TableHead></TableRow></TableHeader>
          <TableBody>{preview.byModel.map((row) => { const change = row.recorded ? ((row.cost - row.recorded) / row.recorded) * 100 : 0; return <TableRow key={row.modelId}><TableCell>{modelName(row.modelId)}</TableCell><TableCell className="text-right">{fmtTokens(row.input)}</TableCell><TableCell className="text-right">{fmtTokens(row.cached)}</TableCell><TableCell className="text-right">{fmtTokens(row.output)}</TableCell><TableCell className="text-right">{fmtCny(row.recorded)}</TableCell><TableCell className="text-right font-medium">{fmtCny(row.cost)}</TableCell><TableCell className={`text-right ${Math.abs(change) < 0.5 ? 'text-slate-400' : change > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{Math.abs(change) < 0.5 ? '持平' : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`}</TableCell></TableRow>; })}</TableBody>
        </Table>
      </SectionCard>
    </div>
  );
}

// ── 质量规则：评分项清单 / 智能体选用 / 风险识别 / 归因标签 / 发布门禁 ──────────
const METHOD_CLS: Record<string, string> = {
  'LLM-as-a-Judge': 'border-violet-200 bg-violet-50 text-violet-700',
  决策模型: 'border-blue-200 bg-blue-50 text-blue-700',
  代码评估器: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  人工标注: 'border-amber-200 bg-amber-50 text-amber-700',
};
const methodCls = (method: string) => METHOD_CLS[method] ?? 'border-slate-200 bg-slate-50 text-slate-600';

function usedBy(code: string, selections: AgentEvaluatorSelection[]) {
  return selections.filter((item) => item.items.some((entry) => entry.code === code)).map((item) => item.agentId);
}

function EvaluatorDetailDialog({ evaluator, selections, onClose }: { evaluator: EvaluatorDefinition | null; selections: AgentEvaluatorSelection[]; onClose: () => void }) {
  return (
    <Dialog open={evaluator !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{evaluator?.name}（{evaluator?.code} · {evaluator?.version}）</DialogTitle></DialogHeader>
        {evaluator && <div className="space-y-4 text-sm">
          <p className="text-slate-600">{evaluator.description}</p>
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div><div className="text-slate-400">方法</div><Badge className={`mt-1 ${methodCls(evaluator.method)}`}>{evaluator.method}</Badge></div>
            <div><div className="text-slate-400">评估对象</div><div className="mt-1 text-slate-800">{evaluator.target}</div></div>
            <div><div className="text-slate-400">输出</div><div className="mt-1 text-slate-800">{evaluator.scoreType}{evaluator.passThreshold !== null ? ` · 合格线 ${evaluator.passThreshold}` : ''}</div></div>
            <div className="sm:col-span-3"><div className="text-slate-400">参考来源</div><div className="mt-1 text-slate-800">{evaluator.source}</div></div>
            <div className="sm:col-span-3"><div className="text-slate-400">变量</div><div className="mt-1 flex flex-wrap gap-1">{evaluator.variables.map((variable) => <code key={variable} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{`{{${variable}}}`}</code>)}</div></div>
            <div className="sm:col-span-3"><div className="text-slate-400">被选用</div><div className="mt-1 text-slate-800">{usedBy(evaluator.code, selections).map(agentName).join('、') || '暂无智能体选用'}</div></div>
          </div>
          <div><div className="mb-1 text-xs text-slate-400">{evaluator.prompt ? '评估提示词（落地为 Langfuse 评估器的 Prompt）' : '计算逻辑'}</div><pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-3 text-[11px] leading-5 text-slate-100">{evaluator.prompt ?? evaluator.logic}</pre></div>
          <p className="text-[11px] text-slate-400">完整清单与落地方式见 document/N13智能体运营产品需求文档（PRD）.md 附录 A。修改提示词会生成新版本，需在已人工质检样本上试跑、与人工分一致性达标（Cohen's Kappa ≥ 0.6）后发布。</p>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

function EvaluatorLibraryTab({ selections }: { selections: AgentEvaluatorSelection[] }) {
  const [category, setCategory] = useState<EvaluatorCategory | 'all'>('all');
  const [method, setMethod] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [detail, setDetail] = useState<EvaluatorDefinition | null>(null);
  const rows = mockEvaluatorLibraryData.filter((item) => (category === 'all' || item.category === category) && (method === 'all' || item.method.includes(method)) && (!keyword.trim() || [item.code, item.name, item.description].some((value) => value.includes(keyword.trim()))));
  return (
    <SectionCard
      title={`评分项清单（${rows.length} / ${mockEvaluatorLibraryData.length}）`}
      description="平台统一的评分标准库。智能体不单独写评分卡，而是在“智能体选用”中勾选这里的评分项并设置权重。"
      actions={<>
        <Select value={category} onValueChange={(value) => setCategory(value as EvaluatorCategory | 'all')}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部分类</SelectItem>{(Object.keys(EVALUATOR_CATEGORY_LABEL) as EvaluatorCategory[]).map((key) => <SelectItem key={key} value={key}>{EVALUATOR_CATEGORY_LABEL[key]}</SelectItem>)}</SelectContent></Select>
        <Select value={method} onValueChange={setMethod}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部方法</SelectItem>{['LLM-as-a-Judge', '决策模型', '代码评估器', '人工标注'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>
        <Input className="h-8 w-44 bg-white text-xs" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="编码 / 名称 / 说明" />
      </>}
      bodyClassName="p-0"
    >
      <div className="overflow-x-auto"><Table className="min-w-[1200px]">
        <TableHeader><TableRow><TableHead>评分项</TableHead><TableHead>分类</TableHead><TableHead>方法</TableHead><TableHead>评估对象</TableHead><TableHead>输出 / 合格线</TableHead><TableHead className="text-right">默认抽样</TableHead><TableHead className="min-w-[220px]">参考来源</TableHead><TableHead>被选用</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map((item) => {
          const agents = usedBy(item.code, selections);
          return <TableRow key={item.code}>
            <TableCell><div className="font-medium text-slate-900">{item.name}</div><div className="font-mono text-[11px] text-slate-400">{item.code} · {item.version}</div><div className="mt-0.5 max-w-[280px] text-xs text-slate-500">{item.description}</div></TableCell>
            <TableCell className="whitespace-nowrap text-xs">{EVALUATOR_CATEGORY_LABEL[item.category]}</TableCell>
            <TableCell className="whitespace-nowrap"><Badge className={methodCls(item.method)}>{item.method}</Badge></TableCell>
            <TableCell className="text-xs text-slate-600">{item.target}</TableCell>
            <TableCell className="whitespace-nowrap text-xs">{item.scoreType}<div className="text-slate-400">{item.passThreshold !== null ? `合格线 ${item.passThreshold}` : '—'}</div></TableCell>
            <TableCell className="text-right text-xs">{item.defaultSamplingRate}%</TableCell>
            <TableCell className="text-xs text-slate-600">{item.source}</TableCell>
            <TableCell className="text-xs">{agents.length ? `${agents.length} 个智能体` : <span className="text-slate-400">未选用</span>}</TableCell>
            <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setDetail(item)}>{item.prompt ? '查看提示词' : '查看逻辑'}</Button></TableCell>
          </TableRow>;
        })}</TableBody>
      </Table></div>
      <EvaluatorDetailDialog evaluator={detail} selections={selections} onClose={() => setDetail(null)} />
    </SectionCard>
  );
}

function AgentSelectionTab({ selections, setSelections }: { selections: AgentEvaluatorSelection[]; setSelections: (next: AgentEvaluatorSelection[]) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<AgentEvaluatorSelection['items']>([]);
  const [minSamples, setMinSamples] = useState(String(MIN_SCORE_SAMPLES));
  const weightSum = draft.reduce((total, item) => total + item.weight, 0);

  function open(agentId: string) {
    setEditing(agentId);
    setDraft(selections.find((item) => item.agentId === agentId)?.items ?? []);
  }
  function toggle(code: string) {
    setDraft((current) => (current.some((item) => item.code === code) ? current.filter((item) => item.code !== code) : [...current, { code, weight: 0, samplingRate: null }]));
  }
  function save() {
    if (!editing || weightSum !== 100) return;
    handleSaveAgentEvaluators({ agentId: editing, minSamples: numberValue(minSamples), items: draft });
    setSelections(selections.some((item) => item.agentId === editing) ? selections.map((item) => (item.agentId === editing ? { ...item, items: draft } : item)) : [...selections, { agentId: editing, items: draft }]);
    setEditing(null);
  }

  return (
    <div className="space-y-5">
      <SectionCard title="质量分如何计算" description="同一套口径用于智能体、应用、租户和平台四个层级">
        <div className="grid gap-3 text-sm lg:grid-cols-2">
          <div className="rounded-md border border-slate-200 p-3"><div className="font-medium text-slate-900">① 单条样本综合分</div><div className="mt-1 font-mono text-xs text-slate-600">综合分 = Σ(选用评分项的权重 × 分数) / Σ(本条有分数的权重)</div><div className="mt-1 text-xs text-slate-500">权重为 0 的评分项只监控、不计入综合分；评分项未评估时不进入分母；人工质检分 (1–5 → 0–1) 覆盖自动综合分。</div></div>
          <div className="rounded-md border border-slate-200 p-3"><div className="font-medium text-slate-900">② 汇总</div><div className="mt-1 text-xs text-slate-600">智能体质量分 = 该智能体已评测样本综合分的样本等权平均；应用 / 租户 / 平台只取主智能体的端到端样本汇总。</div></div>
          <div className="rounded-md border border-amber-200 bg-amber-50/50 p-3 lg:col-span-2"><div className="font-medium text-slate-900">③ 有的租户没有某个智能体</div><div className="mt-1 text-xs text-slate-600">未开通的应用、不存在的智能体不产生样本，<strong>不按 0 分计入</strong>，显示“—”。样本少于 <Input className="mx-1 inline-flex h-6 w-14 text-xs" value={minSamples} onChange={(event) => setMinSamples(event.target.value)} /> 条时标注“样本不足”，不参与健康判定和门禁。</div></div>
        </div>
      </SectionCard>
      <SectionCard title="智能体选用的评分项" description="从评分标准库勾选；权重合计 100%。同一评分项被多个智能体选用时，提示词与版本统一维护。" bodyClassName="p-0">
        <Table><TableHeader><TableRow><TableHead>应用 / 智能体</TableHead><TableHead className="min-w-[520px]">选用的评分项（权重）</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{mockOpsAgentsData.map((agent) => {
            const selection = selections.find((item) => item.agentId === agent.agentId);
            return <TableRow key={agent.agentId}>
              <TableCell><div className="font-medium">{agent.agentName}</div><div className="text-[11px] text-slate-400">{appName(agent.appId)}</div></TableCell>
              <TableCell><div className="flex flex-wrap gap-1.5">{(selection?.items ?? []).map((item) => <Badge key={item.code} className={item.weight ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-slate-50 text-slate-500'}>{findEvaluator(item.code)?.name ?? item.code} · {item.weight ? `${item.weight}%` : '仅监控'}</Badge>)}{!selection?.items.length && <span className="text-xs text-slate-400">未选用</span>}</div></TableCell>
              <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => open(agent.agentId)}>编辑</Button></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>
      </SectionCard>
      <Dialog open={editing !== null} onOpenChange={(value) => !value && setEditing(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>为「{agentName(editing)}」选用评分项</DialogTitle></DialogHeader>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-3">{(Object.keys(EVALUATOR_CATEGORY_LABEL) as EvaluatorCategory[]).map((key) => (
              <div key={key}><div className="mb-1.5 text-xs font-semibold text-slate-600">{EVALUATOR_CATEGORY_LABEL[key]}</div><div className="grid gap-1.5 sm:grid-cols-2">{mockEvaluatorLibraryData.filter((item) => item.category === key).map((item) => {
                const checked = draft.some((entry) => entry.code === item.code);
                return <label key={item.code} className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-xs ${checked ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200 hover:border-slate-300'}`}><input type="checkbox" className="mt-0.5" checked={checked} onChange={() => toggle(item.code)} /><span><span className="font-medium text-slate-900">{item.name}</span><span className="ml-1 text-slate-400">{item.method}</span><span className="mt-0.5 block text-slate-500">{item.target}</span></span></label>;
              })}</div></div>
            ))}</div>
            <div className="space-y-2 rounded-md border border-slate-200 p-3">
              <div className="text-xs font-semibold text-slate-700">已选 {draft.length} 项 · 权重合计 <span className={weightSum === 100 ? 'text-emerald-700' : 'text-rose-700'}>{weightSum}%</span></div>
              {draft.map((item, index) => <div key={item.code} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 truncate">{findEvaluator(item.code)?.name}</span><Input className="h-7 w-14 text-right text-xs" value={String(item.weight)} onChange={(event) => setDraft(draft.map((entry, i) => (i === index ? { ...entry, weight: numberValue(event.target.value) } : entry)))} /><span className="text-slate-400">%</span><Input className="h-7 w-14 text-right text-xs" placeholder={`${findEvaluator(item.code)?.defaultSamplingRate ?? ''}`} value={item.samplingRate === null ? '' : String(item.samplingRate)} onChange={(event) => setDraft(draft.map((entry, i) => (i === index ? { ...entry, samplingRate: event.target.value.trim() === '' ? null : numberValue(event.target.value) } : entry)))} /><span className="text-slate-400">抽样%</span></div>)}
              <p className="text-[11px] text-slate-400">权重 0 = 只监控（例如幻觉检测只用于触发风险样本）；抽样留空使用评分项默认值；风险样本 100% 评估。</p>
              <div className="font-mono text-[11px] text-slate-600">综合分 = {draft.filter((item) => item.weight).map((item) => `${(item.weight / 100).toFixed(2)}×${findEvaluator(item.code)?.name}`).join(' + ') || '—'}</div>
              <div className="flex justify-end gap-2 pt-2"><Button size="sm" variant="outline" onClick={() => setEditing(null)}>取消</Button><Button size="sm" disabled={weightSum !== 100} onClick={save}>保存</Button></div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RiskRulesTab() {
  const [rules, setRules] = useState<RiskRule[]>(mockRiskRulesData);
  return (
    <div className="space-y-5">
      <SectionCard title="风险识别规则" description="哪些 Trace 会成为问题样本。规则由 N13 评估 Worker 在评分写回后执行；风险等级取命中规则的最高级。" actions={<Button size="sm" onClick={() => handleSaveRiskRules({ rules: rules.map((rule) => ({ ruleId: rule.ruleId, level: rule.level, enabled: rule.enabled })) })}>保存规则</Button>} bodyClassName="p-0">
        <div className="overflow-x-auto"><Table className="min-w-[1000px]">
          <TableHeader><TableRow><TableHead>启用</TableHead><TableHead>信号</TableHead><TableHead className="min-w-[300px]">判定条件</TableHead><TableHead>风险等级</TableHead><TableHead>数据来源</TableHead></TableRow></TableHeader>
          <TableBody>{rules.map((rule) => <TableRow key={rule.ruleId}>
            <TableCell><Switch checked={rule.enabled} onCheckedChange={(value) => setRules(rules.map((item) => (item.ruleId === rule.ruleId ? { ...item, enabled: value } : item)))} /></TableCell>
            <TableCell className="whitespace-nowrap font-medium">{rule.signal}</TableCell>
            <TableCell className="text-xs text-slate-600">{rule.condition}</TableCell>
            <TableCell><Select value={rule.level} onValueChange={(value) => setRules(rules.map((item) => (item.ruleId === rule.ruleId ? { ...item, level: value as RiskLevel } : item)))}><SelectTrigger className="h-8 w-24 text-xs"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(RISK_CONFIG) as RiskLevel[]).map((level) => <SelectItem key={level} value={level}>{RISK_CONFIG[level].label}</SelectItem>)}</SelectContent></Select></TableCell>
            <TableCell className="text-xs text-slate-500">{rule.dataSource}</TableCell>
          </TableRow>)}</TableBody>
        </Table></div>
      </SectionCard>
      <SectionCard title="合并与去重" bodyClassName="space-y-1.5">{RISK_MERGE_POLICY.map((item) => <div key={item} className="text-sm text-slate-700">· {item}</div>)}</SectionCard>
      <SectionCard title="自动诊断与归因" description="风险样本评分完成后异步执行，结果预填到质检弹窗，人工确认或修改后回写">
        <div className="grid gap-4 text-sm lg:grid-cols-3">
          <div><div className="text-xs font-semibold text-slate-700">输入</div><ul className="mt-1 space-y-1 text-xs text-slate-600">{AUTO_ATTRIBUTION_POLICY.inputs.map((item) => <li key={item}>· {item}</li>)}</ul></div>
          <div><div className="text-xs font-semibold text-slate-700">输出</div><ul className="mt-1 space-y-1 text-xs text-slate-600"><li>· 问题类型、诊断、影响、期望行为</li><li>· 两级归因标签 + 候选标签</li><li>· 证据（Span 名称与发现）</li><li>· 优化建议、置信度</li></ul></div>
          <div><div className="text-xs font-semibold text-slate-700">置信度策略（模型 {AUTO_ATTRIBUTION_POLICY.judgeModel}）</div><ul className="mt-1 space-y-1 text-xs text-slate-600"><li>· ≥ {AUTO_ATTRIBUTION_POLICY.prefillConfidence}：自动归因，预填质检</li><li>· {AUTO_ATTRIBUTION_POLICY.showConfidence} – {AUTO_ATTRIBUTION_POLICY.prefillConfidence}：需确认，显示候选</li><li>· &lt; {AUTO_ATTRIBUTION_POLICY.showConfidence}：证据不足，不打标签，转人工归因</li><li>· 人工确认 / 修改率用于校准（目标采纳率 ≥ 80%）</li></ul></div>
        </div>
        <details className="mt-4 rounded-md border border-slate-200 p-3"><summary className="cursor-pointer text-xs font-medium text-slate-700">查看归因提示词</summary><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-3 text-[11px] leading-5 text-slate-100">{ATTRIBUTION_PROMPT}</pre></details>
      </SectionCard>
    </div>
  );
}

function AttributionTagsTab() {
  return (
    <SectionCard title="统一归因标签" description="质检、自动归因、Bad case、归因分析共用一套两级标签；二级标签决定默认处置方式。" bodyClassName="p-0">
      <div className="overflow-x-auto"><Table className="min-w-[1000px]">
        <TableHeader><TableRow><TableHead>一级</TableHead><TableHead>二级</TableHead><TableHead className="min-w-[220px]">含义</TableHead><TableHead className="min-w-[260px]">证据特征（自动归因依据）</TableHead><TableHead>默认处置</TableHead></TableRow></TableHeader>
        <TableBody>{ATTRIBUTION_DETAILS.map((item) => <TableRow key={`${item.level1}-${item.level2}`}>
          <TableCell className="whitespace-nowrap font-medium">{item.level1}</TableCell>
          <TableCell className="whitespace-nowrap">{item.level2}</TableCell>
          <TableCell className="text-xs text-slate-600">{item.description}</TableCell>
          <TableCell className="text-xs text-slate-500">{item.evidenceHint}</TableCell>
          <TableCell className="whitespace-nowrap text-xs">{DISPOSITION_LABEL[item.defaultDisposition]}</TableCell>
        </TableRow>)}</TableBody>
      </Table></div>
    </SectionCard>
  );
}

const DISPOSITION_LABEL: Record<string, string> = { knowledge: '补充知识库', badcase: '转 Bad case 修复', ticket: '提交研发工单', tenant_config: '通知租户调整配置' };

function GateTab() {
  const [templates, setTemplates] = useState<GateTemplate[]>(mockGateTemplatesData);
  const [templateId, setTemplateId] = useState('gate_default');
  const [saved, setSaved] = useState(false);
  const template = templates.find((item) => item.templateId === templateId) ?? templates[0];
  const covered = new Set(templates.map((item) => item.appliesTo).filter(Boolean));

  function patch(next: Partial<GateTemplate>) {
    setTemplates((current) => current.map((item) => (item.templateId === template.templateId ? { ...item, ...next } : item)));
    setSaved(false);
  }
  function patchRule(ruleId: string, next: Partial<GateRule>) {
    patch({ rules: template.rules.map((rule) => (rule.ruleId === ruleId ? { ...rule, ...next } : rule)) });
  }
  function addOverride(agentId: string) {
    const next: GateTemplate = { templateId: `gate_${agentId}`, templateName: agentName(agentId), appliesTo: agentId, datasetIds: mockEvalDatasetsData.filter((item) => item.agentId === agentId).map((item) => item.datasetId), keySamplePolicy: 'critical_high_must_pass', softFailPolicy: 'owner_approval', rules: templates[0].rules.map((rule) => ({ ...rule, ruleId: `${agentId}_${rule.ruleId}` })) };
    setTemplates((current) => [...current, next]);
    setTemplateId(next.templateId);
  }

  return (
    <div className="space-y-5">
      <SectionCard title="门禁如何生效" description="发起评测时按智能体选择模板：有专属模板用专属模板，否则用默认门禁">
        <ol className="grid gap-3 text-xs text-slate-600 md:grid-cols-4">
          {['目标版本在门禁指定的数据集上运行，并由评分卡评分', '逐条规则比较目标版本与基线版本（或绝对值）', '任一硬门槛未通过 → 阻塞发布；软门槛未通过 → 按策略审批或提示', '关键样本（高等级 Bad case）必须全部通过，否则视同硬门槛失败'].map((text, index) => <li key={text} className="rounded-md border border-slate-200 p-3"><span className="mr-1 font-semibold text-slate-900">{index + 1}.</span>{text}</li>)}
        </ol>
      </SectionCard>
      <SectionCard
        title={template.templateName}
        description={template.appliesTo ? `仅用于 ${agentName(template.appliesTo)}（${appName(findAgent(template.appliesTo)?.appId)}）` : '所有没有专属模板的智能体'}
        actions={<>
          <Select value={template.templateId} onValueChange={setTemplateId}><SelectTrigger className="h-8 w-56 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent>{templates.map((item) => <SelectItem key={item.templateId} value={item.templateId}>{item.templateName}</SelectItem>)}</SelectContent></Select>
          <Select value="" onValueChange={addOverride}><SelectTrigger className="h-8 w-44 bg-white text-xs"><SelectValue placeholder="为智能体新增专属模板" /></SelectTrigger><SelectContent>{mockOpsAgentsData.filter((agent) => !covered.has(agent.agentId)).map((agent) => <SelectItem key={agent.agentId} value={agent.agentId}>{agent.agentName}</SelectItem>)}</SelectContent></Select>
          <Button size="sm" onClick={() => { handleSaveGateTemplate({ templateId: template.templateId, datasetIds: template.datasetIds, keySamplePolicy: template.keySamplePolicy, softFailPolicy: template.softFailPolicy, rules: template.rules.map(({ ruleId, ...rest }) => rest) }); setSaved(true); }}>{saved ? '已保存' : '保存门禁'}</Button>
        </>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto"><Table className="min-w-[980px]">
          <TableHeader><TableRow><TableHead>启用</TableHead><TableHead>指标</TableHead><TableHead>比较方式</TableHead><TableHead>阈值 / 容差</TableHead><TableHead>类型</TableHead><TableHead className="text-right">最小样本</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{template.rules.map((rule) => {
            const needsValue = rule.comparator !== 'gte_baseline' && rule.comparator !== 'lte_baseline';
            return <TableRow key={rule.ruleId}>
              <TableCell><Switch checked={rule.enabled} onCheckedChange={(value) => patchRule(rule.ruleId, { enabled: value })} /></TableCell>
              <TableCell><Select value={rule.metric} onValueChange={(value) => patchRule(rule.ruleId, { metric: value })}><SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger><SelectContent>{GATE_METRIC_OPTIONS.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></TableCell>
              <TableCell><Select value={rule.comparator} onValueChange={(value) => patchRule(rule.ruleId, { comparator: value as GateComparator, value: value === 'gte_baseline' || value === 'lte_baseline' ? null : rule.value ?? 0 })}><SelectTrigger className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(GATE_COMPARATOR_LABEL) as GateComparator[]).map((key) => <SelectItem key={key} value={key}>{GATE_COMPARATOR_LABEL[key]}</SelectItem>)}</SelectContent></Select></TableCell>
              <TableCell>{needsValue ? <div className="flex items-center gap-1"><Input className="h-8 w-20 text-xs" value={String(rule.value ?? '')} onChange={(event) => patchRule(rule.ruleId, { value: numberValue(event.target.value) })} /><span className="text-xs text-slate-400">{rule.comparator === 'lte_baseline_plus_pct' ? '%' : ''}</span></div> : <span className="text-xs text-slate-400">—</span>}</TableCell>
              <TableCell><Select value={rule.hard ? 'hard' : 'soft'} onValueChange={(value) => patchRule(rule.ruleId, { hard: value === 'hard' })}><SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="hard">硬门槛</SelectItem><SelectItem value="soft">软门槛</SelectItem></SelectContent></Select></TableCell>
              <TableCell className="text-right"><Input className="ml-auto h-8 w-20 text-right text-xs" value={String(rule.minSamples)} onChange={(event) => patchRule(rule.ruleId, { minSamples: numberValue(event.target.value) })} /></TableCell>
              <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => patch({ rules: template.rules.filter((item) => item.ruleId !== rule.ruleId) })}>删除</Button></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table></div>
        <div className="space-y-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
          <Button size="sm" variant="outline" onClick={() => patch({ rules: [...template.rules, { ruleId: `r_${Date.now()}`, metric: GATE_METRIC_OPTIONS[0], comparator: 'gte_baseline', value: null, hard: true, minSamples: 30, enabled: true }] })}>新增规则</Button>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2">关键样本：<Select value={template.keySamplePolicy} onValueChange={(value) => patch({ keySamplePolicy: value as GateTemplate['keySamplePolicy'] })}><SelectTrigger className="h-8 w-56 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="critical_high_must_pass">严重 / 高等级 Bad case 必须全部通过</SelectItem><SelectItem value="critical_must_pass">严重等级 Bad case 必须全部通过</SelectItem><SelectItem value="none">不单独要求</SelectItem></SelectContent></Select></span>
            <span className="inline-flex items-center gap-2">软门槛未通过：<Select value={template.softFailPolicy} onValueChange={(value) => patch({ softFailPolicy: value as GateTemplate['softFailPolicy'] })}><SelectTrigger className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="owner_approval">需负责人审批放行</SelectItem><SelectItem value="warn_only">仅提示，不阻塞</SelectItem></SelectContent></Select></span>
          </div>
          <div className="flex flex-wrap items-center gap-3">评测数据集：{mockEvalDatasetsData.filter((item) => !template.appliesTo || item.agentId === template.appliesTo || findAgent(item.agentId)?.appId === findAgent(template.appliesTo)?.appId).map((item) => <label key={item.datasetId} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={template.datasetIds.includes(item.datasetId)} onChange={() => patch({ datasetIds: template.datasetIds.includes(item.datasetId) ? template.datasetIds.filter((id) => id !== item.datasetId) : [...template.datasetIds, item.datasetId] })} />{item.datasetName}</label>)}{!template.appliesTo && <span className="text-slate-400">默认模板使用智能体自己的回归集</span>}</div>
        </div>
      </SectionCard>
    </div>
  );
}

export function QualityRulesPage() {
  const [tab, setTab] = useTabParam('evaluators');
  const [selections, setSelections] = useState<AgentEvaluatorSelection[]>(mockAgentEvaluatorSelectionsData);
  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader title="质量规则" description="评分项清单决定“怎么评”，智能体选用决定“评哪些、各占多少”，风险识别与归因标签决定“哪些要处理、问题出在哪”，发布门禁决定“能不能发布”。" />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="evaluators">评分项清单</TabsTrigger><TabsTrigger value="selection">智能体选用</TabsTrigger><TabsTrigger value="risk">风险识别与自动归因</TabsTrigger><TabsTrigger value="attribution">归因标签</TabsTrigger><TabsTrigger value="gate">发布门禁</TabsTrigger></TabsList>
        <TabsContent value="evaluators"><EvaluatorLibraryTab selections={selections} /></TabsContent>
        <TabsContent value="selection"><AgentSelectionTab selections={selections} setSelections={setSelections} /></TabsContent>
        <TabsContent value="risk"><RiskRulesTab /></TabsContent>
        <TabsContent value="attribution"><AttributionTagsTab /></TabsContent>
        <TabsContent value="gate"><GateTab /></TabsContent>
      </Tabs>
      <p className="text-[11px] text-slate-400">规则见 document/N13智能体运营产品需求文档（PRD）.md；评分项提示词全文见该文档附录 A。</p>
    </div>
  );
}
