// N13 智能体运营模块外壳：视角切换（平台管理员 / 租户）+ 时间范围 + 二级导航
import { useState, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { mockOpsTenantsData, tenantName } from './opsCatalog';
import { mockOpsAlertEventsData } from './opsQuality';
import { mockTraceRecordsData } from './opsTraces';
import { RANGE_LABEL } from './opsSelectors';
import { TENANT_VIEW_RULES, ViewerProvider, useViewer } from './viewer';
import type { RangeKey } from './opsTypes';

interface NavItem { to: string; label: string; end?: boolean; platformOnly?: boolean; count?: (tenantScope: string[] | null) => number }

const NAV_GROUPS: Array<{ group: string; items: NavItem[] }> = [
  {
    group: '观测',
    items: [
      { to: '', label: '运营总览', end: true },
      { to: 'apps', label: '应用与智能体' },
      { to: 'tenants', label: '租户', platformOnly: true },
      { to: 'traces', label: '会话与 Trace' },
      { to: 'cost', label: '成本与模型' },
      { to: 'tools', label: '工具质量', platformOnly: true },
    ],
  },
  {
    group: '质量闭环',
    items: [
      { to: 'quality/issues', label: '问题样本', count: (scope) => mockTraceRecordsData.filter((trace) => trace.risk?.reviewStatus === 'pending' && (!scope || scope.includes(trace.tenantId))).length },
      { to: 'quality/badcases', label: 'Bad case 库' },
      { to: 'quality/evals', label: '评测与实验', platformOnly: true },
    ],
  },
  {
    group: '配置',
    items: [
      { to: 'assets', label: '资产与版本', platformOnly: true },
      { to: 'config/quality', label: '质量规则', platformOnly: true },
      { to: 'config/cost', label: '成本规则', platformOnly: true },
      { to: 'alerts', label: '告警与通知', count: (scope) => mockOpsAlertEventsData.filter((event) => event.status === 'open' && (!scope || (event.tenantId !== null && scope.includes(event.tenantId)))).length },
    ],
  },
];

function ViewerBar() {
  const { viewer, setViewer, isPlatform } = useViewer();
  const [rulesOpen, setRulesOpen] = useState(false);
  const viewerValue = isPlatform ? 'platform' : viewer.tenantId;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">查看视角</span>
        <Select value={viewerValue} onValueChange={(value) => setViewer(value === 'platform' ? { role: 'platform' } : { role: 'tenant', tenantId: value })}>
          <SelectTrigger className="h-8 w-48 bg-white text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="platform">平台管理员（全部租户）</SelectItem>
            {mockOpsTenantsData.map((tenant) => <SelectItem key={tenant.tenantId} value={tenant.tenantId}>租户视角 · {tenant.tenantName}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={viewer.range} onValueChange={(value) => setViewer({ range: value as RangeKey })}>
          <SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>{(Object.keys(RANGE_LABEL) as RangeKey[]).map((key) => <SelectItem key={key} value={key}>{RANGE_LABEL[key]}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setRulesOpen(true)}>租户可见范围</Button>
      </div>
      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>租户视角可见范围</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-500">租户使用与平台管理员相同的页面，只能看到自己公司的智能体。以下规则为固定定义，不提供配置。</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><div className="mb-2 text-xs font-semibold text-emerald-700">租户可见</div><ul className="space-y-1.5 text-sm text-slate-700">{TENANT_VIEW_RULES.visible.map((item) => <li key={item} className="flex gap-2"><span className="text-emerald-600">✓</span>{item}</li>)}</ul></div>
            <div><div className="mb-2 text-xs font-semibold text-rose-700">仅平台可见</div><ul className="space-y-1.5 text-sm text-slate-700">{TENANT_VIEW_RULES.hidden.map((item) => <li key={item} className="flex gap-2"><span className="text-rose-600">✕</span>{item}</li>)}</ul></div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function LayoutBody() {
  const { viewer, isPlatform, tenantScope, setViewer } = useViewer();
  return (
    <div className="flex h-full flex-col bg-slate-50">
      <div className="border-b bg-white px-6 pb-3 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-slate-950">智能体运营中心</h1>{isPlatform ? <Badge className="border-slate-900 bg-slate-900 text-white">平台管理员</Badge> : <Badge className="border-violet-200 bg-violet-50 text-violet-700">租户视角</Badge>}</div>
            <p className="mt-0.5 text-sm text-slate-500">按应用 → 智能体 → 会话 → Trace 观测运行、质量与成本，并把问题沉淀为 Bad case 反哺智能体。</p>
          </div>
          <ViewerBar />
        </div>
        {!isPlatform && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800">
            <span>正在以 <strong>{tenantName(viewer.tenantId)}</strong> 的视角预览：只显示该租户的应用与智能体，其他租户、成本金额、Prompt 正文和评测入口已隐藏。</span>
            <button type="button" className="font-medium text-violet-700 hover:underline" onClick={() => setViewer({ role: 'platform' })}>返回平台视角</button>
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-1">
        <nav className="w-44 shrink-0 overflow-y-auto border-r bg-white py-3">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter((item) => isPlatform || !item.platformOnly);
            if (items.length === 0) return null;
            return (
              <div key={group.group} className="mb-2">
                <div className="px-4 py-1 text-[11px] uppercase tracking-wider text-slate-400">{group.group}</div>
                {items.map((item) => {
                  const count = item.count?.(tenantScope) ?? 0;
                  return (
                    <NavLink key={item.to || 'index'} to={item.to} end={item.end} className={({ isActive }) => `flex items-center justify-between gap-2 px-4 py-2 text-sm transition-colors ${isActive ? 'border-r-2 border-blue-600 bg-blue-50 font-medium text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                      <span>{item.label}</span>
                      {count > 0 && <span className="rounded-full bg-rose-100 px-1.5 text-[10px] font-semibold text-rose-700">{count}</span>}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <main className="min-w-0 flex-1 overflow-y-auto p-6"><Outlet /></main>
      </div>
    </div>
  );
}

export default function ObservabilityLayout() {
  return <ViewerProvider><LayoutBody /></ViewerProvider>;
}

/** 平台专属页面：租户视角下给出明确的不可见说明 */
export function PlatformOnly({ children }: { children: ReactNode }) {
  const { isPlatform, setViewer } = useViewer();
  if (isPlatform) return <>{children}</>;
  return (
    <Card><CardContent className="py-14 text-center">
      <div className="text-sm font-medium text-slate-800">该栏目仅平台管理员可见</div>
      <p className="mt-1 text-xs text-slate-500">租户视角下不展示跨租户数据、评测与资产编辑入口。</p>
      <Button className="mt-4" size="sm" variant="outline" onClick={() => setViewer({ role: 'platform' })}>切回平台视角</Button>
    </CardContent></Card>
  );
}
