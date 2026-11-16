// N13 资产与版本（仅平台）：Prompt / Skill / 模型配置 / 工具集的版本、标签、Diff 与按版本指标
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { agentName, appName, mockOpsAppsData } from './opsCatalog';
import { mockAgentAssetsData } from './opsQuality';
import { handleCreateAssetDraft, handleFetchAssetDetail, handleFetchAssets, handleMoveAssetLabel } from './opsActions';
import { OPS_BASE, PageHeader, SectionCard, fmtCny, fmtInt, fmtMs, fmtPct, fmtScore } from './opsUi';
import type { AgentAsset, AssetType } from './opsTypes';

const ASSET_TYPE_LABEL: Record<AssetType, string> = { prompt: 'Prompt', skill: 'Skill', model_config: '模型配置', toolset: '工具集' };
const LABEL_CLS: Record<string, string> = { production: 'border-emerald-200 bg-emerald-50 text-emerald-700', staging: 'border-amber-200 bg-amber-50 text-amber-700' };

function labelBadge(label: string) {
  return <Badge key={label} className={LABEL_CLS[label] ?? 'border-slate-200 bg-slate-50 text-slate-600'}>{label}</Badge>;
}

/** 行级 Diff（LCS） */
function diffLines(before: string, after: string) {
  const a = before.split('\n');
  const b = after.split('\n');
  const table = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const result: Array<{ kind: 'same' | 'add' | 'remove'; text: string }> = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { result.push({ kind: 'same', text: a[i] }); i += 1; j += 1; } else if (table[i + 1][j] >= table[i][j + 1]) { result.push({ kind: 'remove', text: a[i] }); i += 1; } else { result.push({ kind: 'add', text: b[j] }); j += 1; }
  }
  while (i < a.length) { result.push({ kind: 'remove', text: a[i] }); i += 1; }
  while (j < b.length) { result.push({ kind: 'add', text: b[j] }); j += 1; }
  return result;
}

export function AssetsPage() {
  const [params] = useSearchParams();
  const [assetType, setAssetType] = useState<AssetType>('prompt');
  const [appId, setAppId] = useState(params.get('app') ?? 'all');
  const [keyword, setKeyword] = useState('');
  const assets = mockAgentAssetsData.filter((asset) => asset.assetType === assetType && (appId === 'all' || asset.appId === appId) && (!keyword.trim() || asset.assetName.includes(keyword.trim()) || asset.assetId.includes(keyword.trim())));

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader title="资产与版本" description="智能体的行为由 Prompt、Skill、模型配置和工具集组成；每次修改生成新版本，通过标签（production / staging）发布或回滚，发布前需评测门禁通过。" />
      <Tabs value={assetType} onValueChange={(value) => { setAssetType(value as AssetType); handleFetchAssets({ assetType: value, appId: appId === 'all' ? undefined : appId, keyword }); }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>{(Object.keys(ASSET_TYPE_LABEL) as AssetType[]).map((type) => <TabsTrigger key={type} value={type}>{ASSET_TYPE_LABEL[type]}（{mockAgentAssetsData.filter((asset) => asset.assetType === type).length}）</TabsTrigger>)}</TabsList>
          <div className="flex items-center gap-2">
            <Select value={appId} onValueChange={(value) => { setAppId(value); handleFetchAssets({ assetType, appId: value === 'all' ? undefined : value, keyword }); }}><SelectTrigger className="h-8 w-36 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部应用</SelectItem>{mockOpsAppsData.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select>
            <Input className="h-8 w-48 bg-white text-xs" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索资产" />
          </div>
        </div>
        <TabsContent value={assetType}>
          <Card className="mt-3"><CardContent className="p-0"><Table>
            <TableHeader><TableRow><TableHead>资产</TableHead><TableHead>应用 / 使用的智能体</TableHead><TableHead>生产版本</TableHead><TableHead>预发版本</TableHead><TableHead className="text-right">版本数</TableHead><TableHead className="min-w-[260px]">最近变更</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
            <TableBody>{assets.length === 0 ? <TableRow><TableCell colSpan={7} className="py-10 text-center text-slate-400">没有匹配的资产</TableCell></TableRow> : assets.map((asset) => {
              const prod = asset.versions.find((version) => version.labels.includes('production'));
              const staging = asset.versions.find((version) => version.labels.includes('staging'));
              const latest = asset.versions[0];
              return <TableRow key={asset.assetId}>
                <TableCell><Link to={`${OPS_BASE}/assets/${asset.assetId}`} className="font-medium text-slate-900 hover:text-blue-600">{asset.assetName}</Link><div className="font-mono text-[11px] text-slate-400">{asset.assetId}</div></TableCell>
                <TableCell className="text-xs">{appName(asset.appId)}<div className="text-slate-500">{asset.agentIds.map(agentName).join('、')}</div></TableCell>
                <TableCell className="font-mono text-xs">{prod?.version ?? '—'}</TableCell>
                <TableCell className="font-mono text-xs">{staging ? <span className="text-amber-700">{staging.version}</span> : '—'}</TableCell>
                <TableCell className="text-right">{asset.versions.length}</TableCell>
                <TableCell className="text-xs text-slate-600">{latest?.note}<div className="text-slate-400">{latest?.author} · {latest?.createdAt}</div></TableCell>
                <TableCell className="text-right"><Button asChild size="sm" variant="outline"><Link to={`${OPS_BASE}/assets/${asset.assetId}`}>版本与 Diff</Link></Button></TableCell>
              </TableRow>;
            })}</TableBody>
          </Table></CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function AssetDetailPage() {
  const { assetId = '' } = useParams<{ assetId: string }>();
  const initial = mockAgentAssetsData.find((item) => item.assetId === assetId);
  const [asset, setAsset] = useState<AgentAsset | undefined>(initial);
  const [selected, setSelected] = useState(initial?.versions[0]?.version ?? '');
  const [compareFrom, setCompareFrom] = useState(initial?.versions.find((version) => version.labels.includes('production'))?.version ?? initial?.versions[1]?.version ?? '');
  const [compareTo, setCompareTo] = useState(initial?.versions[0]?.version ?? '');
  const [draftOpen, setDraftOpen] = useState(false);
  const [draft, setDraft] = useState({ content: '', note: '' });
  const diff = useMemo(() => {
    const from = asset?.versions.find((version) => version.version === compareFrom);
    const to = asset?.versions.find((version) => version.version === compareTo);
    return from && to ? diffLines(from.content, to.content) : [];
  }, [asset, compareFrom, compareTo]);

  if (!asset) return <Card><CardContent className="py-10 text-center text-sm text-slate-600">未找到资产：{assetId}</CardContent></Card>;
  handleFetchAssetDetail(assetId);
  const current = asset.versions.find((version) => version.version === selected) ?? asset.versions[0];
  const measured = asset.versions.filter((version) => version.metrics);

  function moveLabel(label: string, version: string) {
    handleMoveAssetLabel({ assetId, label, version });
    setAsset((value) => value && ({ ...value, versions: value.versions.map((item) => ({ ...item, labels: item.version === version ? Array.from(new Set([...item.labels, label])) : item.labels.filter((existing) => existing !== label) })) }));
  }

  function createDraft() {
    if (!draft.content.trim()) return;
    const nextVersion = asset ? `${asset.versions[0].version}-draft` : 'draft';
    handleCreateAssetDraft({ assetId, fromVersion: current.version, content: draft.content, note: draft.note });
    setAsset((value) => value && ({ ...value, versions: [{ version: nextVersion, labels: [], createdAt: '刚刚', author: '我', note: draft.note || '草稿', content: draft.content, metrics: null }, ...value.versions] }));
    setSelected(nextVersion);
    setCompareTo(nextVersion);
    setCompareFrom(current.version);
    setDraftOpen(false);
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader crumbs={[{ label: '资产与版本', to: `${OPS_BASE}/assets` }, { label: asset.assetName }]} title={asset.assetName} badges={<Badge className="border-slate-200 bg-white text-slate-600">{ASSET_TYPE_LABEL[asset.assetType]}</Badge>} description={`${asset.description} 应用：${appName(asset.appId)}；使用的智能体：${asset.agentIds.map(agentName).join('、')}。`} actions={<Button size="sm" onClick={() => { setDraft({ content: current.content, note: '' }); setDraftOpen(true); }}>基于 {current.version} 创建草稿</Button>} />

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <SectionCard title="版本" bodyClassName="space-y-2">
          {asset.versions.map((version) => (
            <button key={version.version} type="button" onClick={() => setSelected(version.version)} className={`w-full rounded-md border px-3 py-2 text-left ${version.version === current.version ? 'border-blue-300 bg-blue-50/50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center justify-between gap-2"><span className="font-mono text-sm font-medium">{version.version}</span><span className="flex gap-1">{version.labels.map(labelBadge)}</span></div>
              <div className="mt-1 line-clamp-2 text-xs text-slate-500">{version.note}</div>
              <div className="mt-1 text-[11px] text-slate-400">{version.author} · {version.createdAt}</div>
            </button>
          ))}
        </SectionCard>
        <div className="space-y-5">
          <SectionCard title={`内容 · ${current.version}`} actions={<><Button size="sm" variant="outline" disabled={current.labels.includes('staging')} onClick={() => moveLabel('staging', current.version)}>设为预发</Button><Button size="sm" disabled={current.labels.includes('production')} onClick={() => moveLabel('production', current.version)}>{asset.versions.findIndex((version) => version.version === current.version) > asset.versions.findIndex((version) => version.labels.includes('production')) ? '回滚到此版本' : '发布到生产'}</Button></>}>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-4 text-xs leading-6 text-slate-100">{current.content}</pre>
            <p className="mt-2 text-[11px] text-slate-400">移动 production 标签即发布或回滚，运行中的智能体按标签拉取，无需重新部署；发布前请确认对应智能体版本的评测门禁已通过。</p>
          </SectionCard>
          <SectionCard title="版本 Diff" actions={<><Select value={compareFrom} onValueChange={setCompareFrom}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent>{asset.versions.map((version) => <SelectItem key={version.version} value={version.version}>{version.version}</SelectItem>)}</SelectContent></Select><span className="text-xs text-slate-400">→</span><Select value={compareTo} onValueChange={setCompareTo}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent>{asset.versions.map((version) => <SelectItem key={version.version} value={version.version}>{version.version}</SelectItem>)}</SelectContent></Select></>}>
            <div className="overflow-hidden rounded-md border border-slate-200 font-mono text-xs">{diff.map((line, index) => <div key={index} className={`flex gap-3 px-3 py-0.5 ${line.kind === 'add' ? 'bg-emerald-50 text-emerald-800' : line.kind === 'remove' ? 'bg-rose-50 text-rose-800' : 'text-slate-600'}`}><span className="w-3 shrink-0 select-none">{line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : ' '}</span><span className="whitespace-pre-wrap">{line.text || ' '}</span></div>)}</div>
            <div className="mt-2 text-[11px] text-slate-400">新增 {diff.filter((line) => line.kind === 'add').length} 行 · 删除 {diff.filter((line) => line.kind === 'remove').length} 行</div>
          </SectionCard>
          <SectionCard title="按版本对比线上指标" description="该资产各版本承接线上流量期间的表现；未发布的草稿 / 预发版本无线上数据" bodyClassName="p-0">
            <Table><TableHeader><TableRow><TableHead>版本</TableHead><TableHead>标签</TableHead><TableHead className="text-right">调用次数</TableHead><TableHead className="text-right">质量分</TableHead><TableHead className="text-right">平均耗时</TableHead><TableHead className="text-right">单次成本</TableHead><TableHead className="text-right">错误率</TableHead></TableRow></TableHeader>
              <TableBody>{measured.map((version) => version.metrics && <TableRow key={version.version}><TableCell className="font-mono">{version.version}</TableCell><TableCell><span className="flex gap-1">{version.labels.map(labelBadge)}</span></TableCell><TableCell className="text-right">{fmtInt(version.metrics.calls)}</TableCell><TableCell className="text-right">{fmtScore(version.metrics.avgScore)}</TableCell><TableCell className="text-right">{fmtMs(version.metrics.avgLatencyMs)}</TableCell><TableCell className="text-right">{fmtCny(version.metrics.avgCostPerCall)}</TableCell><TableCell className="text-right">{fmtPct(version.metrics.errorRate * 100, 2)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </SectionCard>
        </div>
      </div>

      <Dialog open={draftOpen} onOpenChange={setDraftOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>基于 {current.version} 创建草稿</DialogTitle></DialogHeader>
          <Textarea className="min-h-64 font-mono text-xs" value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} />
          <Input value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="变更说明（关联 Bad case 编号，如 bc_001）" />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDraftOpen(false)}>取消</Button><Button onClick={createDraft}>保存草稿</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
