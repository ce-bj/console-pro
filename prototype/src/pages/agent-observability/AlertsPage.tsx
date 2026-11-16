// N13 告警与通知：告警事件、告警规则（P1–P4 级别）、通知策略（级别 × 企业微信 / 邮件 × 发送时机）
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ALERT_SCOPE_CONFIG, agentName, agentsOfApp, appName, mockOpsAppsData, mockOpsTenantsData, tenantName } from './opsCatalog';
import { mockOpsAlertEventsData, mockOpsAlertRulesData } from './opsQuality';
import {
  ALERT_LEVEL_CONFIG, NOTIFY_TIMING_LABEL, QUIET_HOURS, mockNotifyChannelsData, mockNotifyPoliciesData,
  type NotifyChannel, type NotifyPolicy, type NotifyTiming,
} from './opsConfig';
import {
  handleCreateOpsAlertRule, handleFetchOpsAlerts, handleSaveNotifyChannel, handleSaveNotifyPolicies, handleTestNotifyChannel,
} from './opsActions';
import { handleToggleAlertRule, handleUpdateAlertEvent } from './actions';
import { KpiGrid, KpiTile, OPS_BASE, PageHeader, SectionCard, useTabParam } from './opsUi';
import { useViewer } from './viewer';
import type { AlertEventItem, AlertEventState, AlertRuleItem, AlertScopeKind } from './opsTypes';
import type { RiskLevel } from './types';
import { TenantPicker, usePaged } from './opsPickers';

const EVENT_STATE_CONFIG: Record<AlertEventState, { label: string; cls: string }> = {
  open: { label: '待处理', cls: 'border-rose-200 bg-rose-50 text-rose-700' },
  acknowledged: { label: '已确认', cls: 'border-blue-200 bg-blue-50 text-blue-700' },
  recovered: { label: '已恢复', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
};
const LEVELS: RiskLevel[] = ['critical', 'high', 'medium', 'low'];
const METRIC_OPTIONS = ['请求错误率', '点踩率', '质量分', 'RAG 命中率', 'Tool 超时率', 'P95 耗时', '平均 TTFT', '日 Token 用量', '日模型成本', '探测覆盖率'];

function LevelBadge({ level }: { level: RiskLevel }) {
  return <Badge className={`${ALERT_LEVEL_CONFIG[level].cls} whitespace-nowrap`} title={ALERT_LEVEL_CONFIG[level].meaning}>{ALERT_LEVEL_CONFIG[level].label}</Badge>;
}

/** 按通知策略推导某条规则 / 事件会发到哪里 */
function notifyTargets(level: RiskLevel, tenantId: string | null, policies: NotifyPolicy[], channels: NotifyChannel[]) {
  const policy = policies.find((item) => item.level === level);
  if (!policy || policy.timing === 'none' || (!policy.wecom && !policy.email)) return { policy, targets: [] as NotifyChannel[] };
  const pick = (type: 'wecom' | 'email') => [
    ...channels.filter((channel) => channel.enabled && channel.channelType === type && channel.tenantId === null).slice(0, 1),
    ...channels.filter((channel) => channel.enabled && channel.channelType === type && tenantId !== null && channel.tenantId === tenantId),
  ];
  return { policy, targets: [...(policy.wecom ? pick('wecom') : []), ...(policy.email ? pick('email') : [])] };
}

function notifySummary(level: RiskLevel, tenantId: string | null, policies: NotifyPolicy[], channels: NotifyChannel[], tenantView: boolean) {
  const { policy, targets } = notifyTargets(level, tenantId, policies, channels);
  const visible = tenantView ? targets.filter((item) => item.tenantId !== null) : targets;
  if (!policy || policy.timing === 'none' || visible.length === 0) return { text: '不通知（仅站内记录）', detail: '' };
  return { text: visible.map((item) => item.channelName).join('、'), detail: `${NOTIFY_TIMING_LABEL[policy.timing]}${policy.repeatMinutes ? ` · 未确认每 ${policy.repeatMinutes} 分钟重复` : ''}${policy.escalateMinutes ? ` · ${policy.escalateMinutes} 分钟未确认升级负责人` : ''}` };
}

export default function AlertsPage() {
  const { isPlatform, tenantScope } = useViewer();
  const [params] = useSearchParams();
  const [tab, setTab] = useTabParam('events');
  const [rules, setRules] = useState<AlertRuleItem[]>(mockOpsAlertRulesData);
  const [events, setEvents] = useState<AlertEventItem[]>(mockOpsAlertEventsData);
  const [policies, setPolicies] = useState<NotifyPolicy[]>(mockNotifyPoliciesData);
  const [channels, setChannels] = useState<NotifyChannel[]>(mockNotifyChannelsData);
  const [scopeFilter, setScopeFilter] = useState<AlertScopeKind | 'all'>('all');
  const [levelFilter, setLevelFilter] = useState<RiskLevel | 'all'>('all');
  const [eventFilter, setEventFilter] = useState<AlertEventState | 'unrecovered' | 'all'>(params.get('eventStatus') === 'unrecovered' ? 'unrecovered' : 'all');
  const [ruleDialog, setRuleDialog] = useState(false);
  const [channelDialog, setChannelDialog] = useState(false);
  const [policySaved, setPolicySaved] = useState(false);
  const focusEvent = params.get('event');
  const defaultTenant = tenantScope?.[0] ?? null;
  const emptyForm = { ruleName: '', metricLabel: METRIC_OPTIONS[0], scope: (isPlatform ? 'app' : 'tenant') as AlertScopeKind, tenantId: defaultTenant, appId: 'app_cs_pro' as string | null, agentId: null as string | null, condition: '', window: '10 分钟', severity: 'high' as RiskLevel };
  const [form, setForm] = useState(emptyForm);
  const [channelForm, setChannelForm] = useState({ channelType: 'wecom' as 'wecom' | 'email', channelName: '', target: '' });

  useEffect(() => {
    if (focusEvent) document.getElementById(`event-${focusEvent}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusEvent]);

  const [eventTenant, setEventTenant] = useState<string | null>(null);
  const ruleLevel = (ruleId: string) => rules.find((rule) => rule.ruleId === ruleId)?.severity ?? 'medium';
  const visibleRules = rules.filter((rule) => (isPlatform || (rule.tenantId !== null && tenantScope?.includes(rule.tenantId))) && (scopeFilter === 'all' || rule.scope === scopeFilter) && (levelFilter === 'all' || rule.severity === levelFilter));
  const visibleEvents = events.filter((event) => (isPlatform || (event.tenantId !== null && tenantScope?.includes(event.tenantId)))
    && (!eventTenant || event.tenantId === eventTenant)
    && (eventFilter === 'all' || (eventFilter === 'unrecovered' ? event.status !== 'recovered' : event.status === eventFilter))
    && (levelFilter === 'all' || ruleLevel(event.ruleId) === levelFilter));
  const visibleChannels = channels.filter((channel) => isPlatform || (channel.tenantId !== null && tenantScope?.includes(channel.tenantId)));
  // 平台视角渠道按归属筛选：全部 / 仅平台渠道 / 某租户的渠道
  const [channelOwner, setChannelOwner] = useState<string | null>(null);
  const listedChannels = channelOwner === null ? visibleChannels : visibleChannels.filter((channel) => (channelOwner === 'platform' ? channel.tenantId === null : channel.tenantId === channelOwner));
  // PAGINATION: page,pageSize
  const { rows: pagedChannels, pager: channelPager } = usePaged(listedChannels, 10, channelOwner ?? 'all');
  const scopeOptions: AlertScopeKind[] = isPlatform ? ['platform', 'tenant', 'app', 'agent', 'tool', 'model'] : ['tenant', 'app', 'agent'];
  const tenantApps = mockOpsAppsData.filter((app) => !tenantScope || mockOpsTenantsData.some((tenant) => tenantScope.includes(tenant.tenantId) && tenant.appIds.includes(app.appId)));
  const preview = notifySummary(form.severity, isPlatform ? (form.scope === 'tenant' ? form.tenantId : null) : defaultTenant, policies, channels, !isPlatform);

  function updateEvent(eventId: string, status: 'acknowledged' | 'recovered') {
    handleUpdateAlertEvent({ eventId, status });
    setEvents((current) => current.map((event) => (event.eventId === eventId ? { ...event, status, recoveredAt: status === 'recovered' ? '刚刚' : event.recoveredAt } : event)));
  }

  function saveRule() {
    if (!form.ruleName.trim() || !form.condition.trim()) return;
    handleCreateOpsAlertRule({ ...form, notifyChannels: preview.text });
    const target = form.scope === 'tenant' ? tenantName(form.tenantId) : form.scope === 'agent' ? agentName(form.agentId) : form.scope === 'app' ? appName(form.appId) : form.scope === 'platform' ? '全部租户' : form.ruleName;
    setRules((current) => [{ ruleId: `rule_new_${current.length}`, ruleName: form.ruleName, metricLabel: form.metricLabel, scope: form.scope, scopeTargetLabel: isPlatform ? target : `${tenantName(defaultTenant)} · ${target}`, tenantId: isPlatform ? (form.scope === 'tenant' ? form.tenantId : null) : defaultTenant, appId: form.appId, agentId: form.agentId, condition: form.condition, window: form.window, minSamples: 30, severity: form.severity, notifyChannels: preview.text, owner: isPlatform ? '平台运营' : '租户管理员', enabled: true, lastTriggeredAt: null }, ...current]);
    setRuleDialog(false);
    setForm(emptyForm);
  }

  function patchPolicy(level: RiskLevel, patch: Partial<NotifyPolicy>) {
    setPolicies((current) => current.map((item) => (item.level === level ? { ...item, ...patch } : item)));
    setPolicySaved(false);
  }

  function saveChannel() {
    if (!channelForm.channelName.trim() || !channelForm.target.trim()) return;
    const next: NotifyChannel = { channelId: `ch_new_${channels.length}`, channelType: channelForm.channelType, channelName: `${channelForm.channelType === 'wecom' ? '企业微信' : '邮件'} · ${channelForm.channelName}`, target: channelForm.target, tenantId: isPlatform ? null : defaultTenant, enabled: true };
    handleSaveNotifyChannel({ channelType: next.channelType, channelName: next.channelName, target: next.target, tenantId: next.tenantId });
    setChannels((current) => [...current, next]);
    setChannelDialog(false);
    setChannelForm({ channelType: 'wecom', channelName: '', target: '' });
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader title="告警与通知" description={isPlatform ? '规则按级别（P1–P4）决定通知方式：P1 / P2 立即推送企业微信，P3 进入邮件日报，P4 只在站内记录。事件命中的 Trace 自动进入问题样本。' : '本租户范围内的告警规则、事件与接收渠道。'} actions={<Button size="sm" onClick={() => setRuleDialog(true)}>新建规则</Button>} />
      <KpiGrid columns="xl:grid-cols-4">
        <KpiTile label="P1 / P2 未恢复" value={`${visibleEvents.filter((event) => event.status !== 'recovered' && ['critical', 'high'].includes(ruleLevel(event.ruleId))).length}`} tone="text-rose-700" hint="需要立即处理" />
        <KpiTile label="待确认事件" value={`${visibleEvents.filter((event) => event.status === 'open').length}`} hint="未确认会按策略重复提醒" />
        <KpiTile label="启用规则" value={`${visibleRules.filter((rule) => rule.enabled).length}`} hint={`共 ${visibleRules.length} 条`} />
        <KpiTile label="接收渠道" value={`${visibleChannels.filter((channel) => channel.enabled).length}`} hint="企业微信群机器人 / 邮件" />
      </KpiGrid>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList><TabsTrigger value="events">告警事件</TabsTrigger><TabsTrigger value="rules">告警规则</TabsTrigger><TabsTrigger value="notify">通知策略与渠道</TabsTrigger></TabsList>
          {tab !== 'notify' && <Select value={levelFilter} onValueChange={(value) => setLevelFilter(value as RiskLevel | 'all')}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部级别</SelectItem>{LEVELS.map((level) => <SelectItem key={level} value={level}>{ALERT_LEVEL_CONFIG[level].label}</SelectItem>)}</SelectContent></Select>}
        </div>

        <TabsContent value="events">
          <SectionCard title={`告警事件（${visibleEvents.length}）`} actions={<div className="flex flex-wrap items-center gap-2">{isPlatform && <TenantPicker value={eventTenant} className="w-44" onChange={(value) => { setEventTenant(value); handleFetchOpsAlerts({ tenantId: value ?? undefined, scope: scopeFilter, eventStatus: eventFilter }); }} />}<Select value={eventFilter} onValueChange={(value) => { setEventFilter(value as AlertEventState | 'unrecovered' | 'all'); handleFetchOpsAlerts({ tenantId: defaultTenant ?? undefined, scope: scopeFilter, eventStatus: value }); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部事件</SelectItem><SelectItem value="unrecovered">未恢复</SelectItem>{(Object.keys(EVENT_STATE_CONFIG) as AlertEventState[]).map((state) => <SelectItem key={state} value={state}>{EVENT_STATE_CONFIG[state].label}</SelectItem>)}</SelectContent></Select></div>} bodyClassName="p-0">
            <div className="overflow-x-auto"><Table className="min-w-[1280px]">
              <TableHeader><TableRow><TableHead>级别 / 状态</TableHead><TableHead>规则 / 事件</TableHead><TableHead>范围</TableHead><TableHead>实际值 / 阈值</TableHead><TableHead className="min-w-[240px]">通知记录</TableHead><TableHead>触发 / 恢复</TableHead><TableHead className="text-right">命中 Trace</TableHead><TableHead className="text-right">处理</TableHead></TableRow></TableHeader>
              <TableBody>{visibleEvents.length === 0 ? <TableRow><TableCell colSpan={8} className="py-10 text-center text-slate-400">暂无告警事件</TableCell></TableRow> : visibleEvents.map((event) => {
                const rule = rules.find((item) => item.ruleId === event.ruleId);
                const level = ruleLevel(event.ruleId);
                const notify = notifySummary(level, event.tenantId, policies, channels, !isPlatform);
                return <TableRow key={event.eventId} id={`event-${event.eventId}`} className={focusEvent === event.eventId ? 'bg-blue-50/60' : undefined}>
                  <TableCell className="whitespace-nowrap"><LevelBadge level={level} /><div className="mt-1"><Badge className={EVENT_STATE_CONFIG[event.status].cls}>{EVENT_STATE_CONFIG[event.status].label}</Badge></div></TableCell>
                  <TableCell><div className="font-medium text-slate-900">{rule?.ruleName}</div><div className="max-w-[300px] text-xs text-slate-500">{event.summary}</div></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{rule && <Badge className={ALERT_SCOPE_CONFIG[rule.scope].cls}>{ALERT_SCOPE_CONFIG[rule.scope].label}</Badge>}<div className="mt-1 text-slate-500">{[event.tenantId ? tenantName(event.tenantId) : null, event.appId ? appName(event.appId) : null, event.agentId ? agentName(event.agentId) : null].filter(Boolean).join(' · ') || '全平台'}</div></TableCell>
                  <TableCell className="text-xs"><span className="font-semibold text-rose-700">{event.observedValue}</span><div className="text-slate-400">阈值 {event.threshold}</div></TableCell>
                  <TableCell className="text-xs">{notify.text === '不通知（仅站内记录）' ? <span className="text-slate-400">{notify.text}</span> : <><div className="text-slate-800">{notify.text}</div><div className="text-[11px] text-slate-400">{notify.detail}{event.status === 'open' && level === 'critical' ? ' · 已重复提醒 2 次' : ''}</div></>}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{event.triggeredAt}<div className="text-slate-400">{event.recoveredAt ? `恢复 ${event.recoveredAt}` : '未恢复'}</div></TableCell>
                  <TableCell className="text-right">{event.traceIds.length ? <Link to={`${OPS_BASE}/quality/issues?alertEventId=${event.eventId}`} className="text-blue-600 hover:underline">{event.traceIds.length} 条</Link> : <span className="text-slate-400">—</span>}</TableCell>
                  <TableCell className="text-right"><div className="flex justify-end gap-1">{event.status === 'open' && <Button size="sm" variant="outline" onClick={() => updateEvent(event.eventId, 'acknowledged')}>确认</Button>}{event.status !== 'recovered' && <Button size="sm" variant="outline" onClick={() => updateEvent(event.eventId, 'recovered')}>标记恢复</Button>}</div></TableCell>
                </TableRow>;
              })}</TableBody>
            </Table></div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="rules">
          <SectionCard title={`告警规则（${visibleRules.length}）`} actions={<Select value={scopeFilter} onValueChange={(value) => { setScopeFilter(value as AlertScopeKind | 'all'); handleFetchOpsAlerts({ tenantId: defaultTenant ?? undefined, scope: value as AlertScopeKind | 'all', eventStatus: eventFilter }); }}><SelectTrigger className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部范围</SelectItem>{scopeOptions.map((scope) => <SelectItem key={scope} value={scope}>{ALERT_SCOPE_CONFIG[scope].label}</SelectItem>)}</SelectContent></Select>} bodyClassName="p-0">
            <div className="overflow-x-auto"><Table className="min-w-[1240px]">
              <TableHeader><TableRow><TableHead>启用</TableHead><TableHead>级别</TableHead><TableHead>规则</TableHead><TableHead>范围 / 对象</TableHead><TableHead>指标与条件</TableHead><TableHead>窗口 / 最小样本</TableHead><TableHead className="min-w-[220px]">通知（按级别策略）</TableHead><TableHead>负责人</TableHead><TableHead>最近触发</TableHead></TableRow></TableHeader>
              <TableBody>{visibleRules.length === 0 ? <TableRow><TableCell colSpan={9} className="py-10 text-center text-slate-400">暂无规则</TableCell></TableRow> : visibleRules.map((rule) => {
                const notify = notifySummary(rule.severity, rule.tenantId, policies, channels, !isPlatform);
                return <TableRow key={rule.ruleId}>
                  <TableCell><Switch checked={rule.enabled} onCheckedChange={() => { handleToggleAlertRule(rule.ruleId); setRules((current) => current.map((item) => (item.ruleId === rule.ruleId ? { ...item, enabled: !item.enabled } : item))); }} /></TableCell>
                  <TableCell><Select value={rule.severity} onValueChange={(value) => setRules((current) => current.map((item) => (item.ruleId === rule.ruleId ? { ...item, severity: value as RiskLevel } : item)))}><SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger><SelectContent>{LEVELS.map((level) => <SelectItem key={level} value={level}>{ALERT_LEVEL_CONFIG[level].label}</SelectItem>)}</SelectContent></Select></TableCell>
                  <TableCell className="font-medium text-slate-900">{rule.ruleName}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs"><Badge className={ALERT_SCOPE_CONFIG[rule.scope].cls}>{ALERT_SCOPE_CONFIG[rule.scope].label}</Badge><div className="mt-1 text-slate-500">{rule.scopeTargetLabel}</div></TableCell>
                  <TableCell className="text-xs">{rule.metricLabel} <span className="font-semibold text-rose-700">{rule.condition}</span></TableCell>
                  <TableCell className="text-xs">{rule.window}<div className="text-slate-400">≥ {rule.minSamples} 样本</div></TableCell>
                  <TableCell className="text-xs"><div className={notify.detail ? 'text-slate-800' : 'text-slate-400'}>{notify.text}</div>{notify.detail && <div className="text-[11px] text-slate-400">{notify.detail}</div>}</TableCell>
                  <TableCell className="text-xs">{rule.owner}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-slate-500">{rule.lastTriggeredAt ?? '未触发'}</TableCell>
                </TableRow>;
              })}</TableBody>
            </Table></div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="notify" className="space-y-5">
          <SectionCard title="级别通知策略" description={isPlatform ? `规则只需选择级别，通知方式由下表统一决定。免打扰时段 ${QUIET_HOURS}：勾选“遵守免打扰”的级别顺延到 08:00 发送。` : '通知策略由平台统一设置；你可以在下方维护本租户的接收渠道。'} actions={isPlatform ? <Button size="sm" onClick={() => { handleSaveNotifyPolicies({ policies }); setPolicySaved(true); }}>{policySaved ? '已保存' : '保存策略'}</Button> : undefined} bodyClassName="p-0">
            <div className="overflow-x-auto"><Table className="min-w-[1080px]">
              <TableHeader><TableRow><TableHead>级别</TableHead><TableHead>含义</TableHead><TableHead className="text-center">企业微信</TableHead><TableHead className="text-center">邮件</TableHead><TableHead>发送时机</TableHead><TableHead>未确认重复提醒</TableHead><TableHead>升级</TableHead><TableHead className="text-center">遵守免打扰</TableHead></TableRow></TableHeader>
              <TableBody>{policies.map((policy) => <TableRow key={policy.level}>
                <TableCell><LevelBadge level={policy.level} /></TableCell>
                <TableCell className="max-w-[220px] text-xs text-slate-600">{ALERT_LEVEL_CONFIG[policy.level].meaning}</TableCell>
                <TableCell className="text-center"><Switch checked={policy.wecom} disabled={!isPlatform} onCheckedChange={(value) => patchPolicy(policy.level, { wecom: value })} /></TableCell>
                <TableCell className="text-center"><Switch checked={policy.email} disabled={!isPlatform} onCheckedChange={(value) => patchPolicy(policy.level, { email: value })} /></TableCell>
                <TableCell><Select value={policy.timing} disabled={!isPlatform} onValueChange={(value) => patchPolicy(policy.level, { timing: value as NotifyTiming })}><SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(NOTIFY_TIMING_LABEL) as NotifyTiming[]).map((key) => <SelectItem key={key} value={key}>{NOTIFY_TIMING_LABEL[key]}</SelectItem>)}</SelectContent></Select></TableCell>
                <TableCell><Select value={String(policy.repeatMinutes ?? 0)} disabled={!isPlatform} onValueChange={(value) => patchPolicy(policy.level, { repeatMinutes: value === '0' ? null : Number(value) })}><SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="0">不重复</SelectItem><SelectItem value="15">每 15 分钟</SelectItem><SelectItem value="30">每 30 分钟</SelectItem><SelectItem value="60">每 1 小时</SelectItem></SelectContent></Select></TableCell>
                <TableCell><Select value={String(policy.escalateMinutes ?? 0)} disabled={!isPlatform} onValueChange={(value) => patchPolicy(policy.level, { escalateMinutes: value === '0' ? null : Number(value) })}><SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="0">不升级</SelectItem><SelectItem value="30">30 分钟未确认升级</SelectItem><SelectItem value="60">60 分钟未确认升级</SelectItem></SelectContent></Select></TableCell>
                <TableCell className="text-center"><Switch checked={policy.respectQuietHours} disabled={!isPlatform} onCheckedChange={(value) => patchPolicy(policy.level, { respectQuietHours: value })} /></TableCell>
              </TableRow>)}</TableBody>
            </Table></div>
            <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">同一规则 10 分钟内重复触发合并为一条事件；事件恢复时向原渠道发送恢复通知；租户范围的事件同时发送给该租户自己的接收渠道。</div>
          </SectionCard>
          <SectionCard title="接收渠道" description="企业微信使用群机器人 Webhook；邮件支持个人地址或邮件组" actions={<div className="flex flex-wrap items-center gap-2">{isPlatform && <TenantPicker value={channelOwner === 'platform' ? null : channelOwner} allLabel="全部归属" className="w-44" onChange={setChannelOwner} />}{isPlatform && <Button size="sm" variant={channelOwner === 'platform' ? 'default' : 'outline'} className="h-8 text-xs" onClick={() => setChannelOwner(channelOwner === 'platform' ? null : 'platform')}>仅平台渠道</Button>}<Button size="sm" variant="outline" onClick={() => setChannelDialog(true)}>新增渠道</Button></div>} bodyClassName="p-0">
            <Table><TableHeader><TableRow><TableHead>启用</TableHead><TableHead>渠道</TableHead><TableHead>地址</TableHead>{isPlatform && <TableHead>归属</TableHead>}<TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
              <TableBody>{pagedChannels.map((channel) => <TableRow key={channel.channelId}>
                <TableCell><Switch checked={channel.enabled} onCheckedChange={(value) => setChannels((current) => current.map((item) => (item.channelId === channel.channelId ? { ...item, enabled: value } : item)))} /></TableCell>
                <TableCell className="font-medium">{channel.channelName}</TableCell>
                <TableCell className="max-w-[360px] truncate font-mono text-xs text-slate-500">{channel.target}</TableCell>
                {isPlatform && <TableCell className="text-xs">{channel.tenantId ? `租户 · ${tenantName(channel.tenantId)}` : '平台'}</TableCell>}
                <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => handleTestNotifyChannel(channel.channelId)}>发送测试</Button></TableCell>
              </TableRow>)}</TableBody>
            </Table>{channelPager}
          </SectionCard>
        </TabsContent>
      </Tabs>

      <Dialog open={ruleDialog} onOpenChange={setRuleDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>新建告警规则</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><div className="mb-1 text-xs text-slate-500">规则名称</div><Input value={form.ruleName} onChange={(event) => setForm({ ...form, ruleName: event.target.value })} placeholder="如：智能客服PRO 点踩率" /></div>
            <div><div className="mb-1 text-xs text-slate-500">作用范围</div><Select value={form.scope} onValueChange={(value) => setForm({ ...form, scope: value as AlertScopeKind })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{scopeOptions.map((scope) => <SelectItem key={scope} value={scope}>{ALERT_SCOPE_CONFIG[scope].label}</SelectItem>)}</SelectContent></Select></div>
            {isPlatform && form.scope === 'tenant' && <div><div className="mb-1 text-xs text-slate-500">租户</div><TenantPicker value={form.tenantId} allowAll={false} className="w-full h-9" onChange={(value) => setForm({ ...form, tenantId: value })} /></div>}
            {(form.scope === 'app' || form.scope === 'agent' || form.scope === 'tool') && <div><div className="mb-1 text-xs text-slate-500">应用</div><Select value={form.appId ?? ''} onValueChange={(value) => setForm({ ...form, appId: value, agentId: null })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{tenantApps.map((app) => <SelectItem key={app.appId} value={app.appId}>{app.appName}</SelectItem>)}</SelectContent></Select></div>}
            {(form.scope === 'agent' || form.scope === 'tool') && form.appId && <div><div className="mb-1 text-xs text-slate-500">智能体</div><Select value={form.agentId ?? ''} onValueChange={(value) => setForm({ ...form, agentId: value })}><SelectTrigger><SelectValue placeholder="选择智能体" /></SelectTrigger><SelectContent>{agentsOfApp(form.appId).map((agent) => <SelectItem key={agent.agentId} value={agent.agentId}>{agent.agentName}</SelectItem>)}</SelectContent></Select></div>}
            <div><div className="mb-1 text-xs text-slate-500">监控指标</div><Select value={form.metricLabel} onValueChange={(value) => setForm({ ...form, metricLabel: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{METRIC_OPTIONS.filter((item) => isPlatform || item !== '日模型成本').map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">触发条件</div><Input value={form.condition} onChange={(event) => setForm({ ...form, condition: event.target.value })} placeholder="如：> 4%" /></div>
            <div><div className="mb-1 text-xs text-slate-500">统计窗口</div><Select value={form.window} onValueChange={(value) => setForm({ ...form, window: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['10 分钟', '30 分钟', '1 小时', '1 天'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">级别</div><Select value={form.severity} onValueChange={(value) => setForm({ ...form, severity: value as RiskLevel })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{LEVELS.map((level) => <SelectItem key={level} value={level}>{ALERT_LEVEL_CONFIG[level].label} · {ALERT_LEVEL_CONFIG[level].meaning}</SelectItem>)}</SelectContent></Select></div>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs"><span className="text-slate-500">按通知策略，该规则触发后：</span><span className="font-medium text-slate-800">{preview.text}</span>{preview.detail && <div className="mt-1 text-slate-500">{preview.detail}</div>}</div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setRuleDialog(false)}>取消</Button><Button disabled={!form.ruleName.trim() || !form.condition.trim()} onClick={saveRule}>保存规则</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={channelDialog} onOpenChange={setChannelDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>新增接收渠道</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><div className="mb-1 text-xs text-slate-500">类型</div><Select value={channelForm.channelType} onValueChange={(value) => setChannelForm({ ...channelForm, channelType: value as 'wecom' | 'email' })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="wecom">企业微信群机器人</SelectItem><SelectItem value="email">邮件</SelectItem></SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-slate-500">名称</div><Input value={channelForm.channelName} onChange={(event) => setChannelForm({ ...channelForm, channelName: event.target.value })} placeholder={channelForm.channelType === 'wecom' ? '如：客服主管群' : '如：运营负责人'} /></div>
            <div><div className="mb-1 text-xs text-slate-500">{channelForm.channelType === 'wecom' ? 'Webhook 地址' : '邮箱地址'}</div><Input value={channelForm.target} onChange={(event) => setChannelForm({ ...channelForm, target: event.target.value })} placeholder={channelForm.channelType === 'wecom' ? 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…' : 'name@example.com'} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setChannelDialog(false)}>取消</Button><Button disabled={!channelForm.channelName.trim() || !channelForm.target.trim()} onClick={saveChannel}>保存</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
