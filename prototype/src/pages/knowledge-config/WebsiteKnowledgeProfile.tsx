import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ProfileKnowledgeLinks from './ProfileKnowledgeLinks';
import ProfileSourceAction from './ProfileSourceAction';
import { resolveProfileEvidence } from './profileKnowledge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { createId } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { mockPortalSites, mockEnterpriseIndustryConfig, industryLabel } from './data';
import { mockKnowledgeProfileData, mockProfileDirectResultsData, mockProfileSummaryResultsData, PROFILE_GROUPS, buildProfilePromptContext, saveManualProfileField,
  addProfileGroup, editProfileGroup, removeProfileGroup, addProfileField, editProfileField, removeProfileField,
  profileFieldKind, profileFieldStatus, PROFILE_FIELD_KIND_DESC, PROFILE_FIELD_KINDS, PROFILE_STATUS_LABEL, isDirectField, isFixedGroup,
  resolveProfileConflict, applyProfileResults, applyDirectResults, profileFieldsForSite, directFieldIds, summaryFieldIds, setProfileGroupEnabled, isGroupEnabled, isProfileGenerated,
  CERT_FIELD_ID, CERT_LIST_LIMIT, INDUSTRY_FIELD_ID,
  type KnowledgeProfile, type ProfileField, type ProfileFieldResult, type ProfileFieldStatus, type ProfileGenerationScope, type ProfileFieldKind, type ProfileGroup } from './websiteProfile';

const KIND_CLS: Record<ProfileFieldKind, string> = { 直取: 'bg-sky-50 text-sky-700', AI总结: 'bg-violet-50 text-violet-700', 手动: 'bg-amber-50 text-amber-700' };
type StatusFilter = 'all' | ProfileFieldStatus;
const STATUS_FILTER_LABEL: Record<StatusFilter, string> = { all: '全部状态', ready: '可用', missing: '资料不足', pending: '知识学习中', conflict: '来源冲突', error: '读取失败' };
// 旧链接中的分组名映射到当前分组
const LEGACY_GROUPS: Record<string, string> = { 品牌信息: '品牌', 荣誉与资质: '资质证书', 案例与客户: '客户案例', 真实客户案例: '客户案例', 联系与咨询: '公司信息', 联系方式与地址: '公司信息' };

// DataSlot: 知识画像（各门户共用；直取字段按门户保存）。未生成时字段为空。
const mockProfileData = mockKnowledgeProfileData;
// DataSlot: 后台同步接口按门户返回的直取结果（原型示例）
const mockDirectResultsData = mockProfileDirectResultsData;
// DataSlot: AI 总结接口返回的结果（原型示例，各门户共用）
const mockSummaryResultsData = mockProfileSummaryResultsData;
// DataSlot: 企业行业配置（知识资产目录 → 行业知识使用范围），画像“所属行业”取主行业
const mockIndustryConfigData = mockEnterpriseIndustryConfig;
// DataSlot: 当前账号有权访问的门户（只用于切换查看直取字段）
const mockSitesData = mockPortalSites;
type Editor = { field: ProfileField; draft: string };
type ConfigEditor = { kind: 'group' | 'field'; id?: string; title: string; description: string };
type DeleteTarget = { kind: 'group' | 'field'; id: string; title: string };
const now = () => new Date().toLocaleString('zh-CN', { hour12: false });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// 直取结果：后台按门户返回的字段 + 企业级的所属行业（各门户相同）
function directResults(): Record<string, Record<string, ProfileFieldResult>> {
  const main = mockIndustryConfigData.main;
  return Object.fromEntries(mockSitesData.map(item => [item.id, { ...(mockDirectResultsData[item.id] || {}), [INDUSTRY_FIELD_ID]: { value: main ? industryLabel(main) : '' } }]));
}
// 原型：AI 总结只采用知识库中仍可用的依据；依据失效时该字段按资料不足处理。
function summaryResults(): Record<string, ProfileFieldResult> {
  return Object.fromEntries(Object.entries(mockSummaryResultsData).map(([id, result]) => {
    if (!result.value) return [id, result];
    const usable = !!result.evidence?.length && result.evidence.every(ref => resolveProfileEvidence(ref)?.eligible);
    return [id, usable ? result : { value: '' }];
  }));
}

export default function WebsiteKnowledgeProfile() {
  const [params] = useSearchParams();
  const [profile, setProfile] = useState<KnowledgeProfile>(() => ({ ...mockProfileData }));
  const [siteId, setSiteId] = useState(mockSitesData.some(site => site.id === params.get('profileSite')) ? params.get('profileSite')! : mockSitesData[0].id);
  const [group, setGroup] = useState(() => { const name = params.get('profileGroup') || ''; return LEGACY_GROUPS[name] || name || PROFILE_GROUPS[0]; });
  const [kindFilter, setKindFilter] = useState<'all' | ProfileFieldKind>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [contentError, setContentError] = useState('');
  const [configEditor, setConfigEditor] = useState<ConfigEditor | null>(null);
  const [configError, setConfigError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const [generateTarget, setGenerateTarget] = useState<string | undefined>();
  const [generateScope, setGenerateScope] = useState<ProfileGenerationScope>('system');
  const [busy, setBusy] = useState<'' | 'generate' | 'sync' | 'regenerate'>('');
  const [notice, setNotice] = useState('');
  useEffect(() => { Object.assign(mockProfileData, profile); }, [profile]);
  const site = mockSitesData.find(item => item.id === siteId)!;
  const generated = isProfileGenerated(profile);
  // 当前门户看到的画像：共用字段 + 该门户的直取值
  const viewFields = profileFieldsForSite(profile, siteId);
  const groupOf = (title: string) => profile.groups.find(item => item.title === title);
  const enabledField = (field: ProfileField) => isGroupEnabled(groupOf(field.group));
  const available = viewFields.filter(field => enabledField(field) && profileFieldStatus(field) === 'ready').length;
  const manualCount = profile.fields.filter(field => field.manual).length;
  const summaryCount = summaryFieldIds(profile, 'all').length;
  const disabledGroups = profile.groups.filter(item => !isGroupEnabled(item)).length;
  const countStatus = (status: ProfileFieldStatus) => viewFields.filter(field => profileFieldStatus(field) === status).length;
  // 筛选放在顶部，对所有分组生效：只显示有匹配字段的分组
  const filtering = kindFilter !== 'all' || statusFilter !== 'all';
  const matchField = (field: ProfileField) => (kindFilter === 'all' || profileFieldKind(field) === kindFilter) && (statusFilter === 'all' || profileFieldStatus(field) === statusFilter);
  const visibleGroups = filtering ? profile.groups.filter(item => viewFields.some(field => field.group === item.title && matchField(field))) : profile.groups;
  const activeGroup = visibleGroups.find(item => item.title === group) || visibleGroups[0];
  const fields = activeGroup ? viewFields.filter(field => field.group === activeGroup.title && matchField(field)) : [];
  const updateProfile = (next: KnowledgeProfile) => setProfile(next);

  // ACTION: 切换门户，读取该门户的直取字段 [GET] /api/kb/knowledge-profile/direct
  function handleSwitchPortal(id: string) {
    setSiteId(id); setEditor(null); setNotice('');
  }
  // ACTION: 首次生成知识画像（所有门户后台同步 + AI 总结一份）[POST] /api/kb/knowledge-profile/generate
  async function handleGenerateProfile() {
    if (busy) return;
    const task = buildProfilePromptContext(profile, 'all');
    setBusy('generate'); setNotice('正在读取各门户后台信息，并由 AI 总结知识库内容…');
    await wait(800);
    const time = now();
    setProfile(current => ({ ...current, updatedAt: time, syncedAt: time,
      direct: applyDirectResults(current.direct, mockSitesData.map(item => item.id), directFieldIds(current), directResults()),
      fields: applyProfileResults(current.fields, new Set(summaryFieldIds(current, 'all')), summaryResults()) }));
    setBusy(''); setNotice(`知识画像已生成：后台同步 ${mockSitesData.length} 个门户的直取字段，AI 总结 ${task.targetFieldIds.length} 项。`);
  }
  // ACTION: 后台同步直取字段（全部 = 所有门户；单字段 = 当前门户）[POST] /api/kb/knowledge-profile/sync
  async function handleSyncDirect(fieldId?: string) {
    if (busy) return;
    // 所属行业是企业级设置，单字段同步也更新所有门户
    const siteIds = fieldId && fieldId !== INDUSTRY_FIELD_ID ? [siteId] : mockSitesData.map(item => item.id);
    const ids = directFieldIds(profile).filter(id => !fieldId || id === fieldId);
    setBusy('sync'); setNotice('正在通过后台接口同步…');
    await wait(500);
    setProfile(current => ({ ...current, syncedAt: fieldId ? current.syncedAt : now(), direct: applyDirectResults(current.direct, siteIds, ids, directResults()) }));
    setBusy(''); setNotice(fieldId ? fieldId === INDUSTRY_FIELD_ID ? '已重新读取所属行业（各门户相同）。' : `已重新同步${site.name}的该字段。` : `已通过后台接口同步 ${siteIds.length} 个门户的直取字段（公司名称、公司介绍、主营行业、所属行业、资质证书）。`);
  }
  // ACTION: 重新生成 AI 总结（各门户共用）[POST] /api/kb/knowledge-profile/regenerate
  async function handleRegenerate(fieldId?: string, scope: ProfileGenerationScope = 'system') {
    if (busy) return;
    const task = buildProfilePromptContext(profile, scope, fieldId);
    const ids = new Set(task.targetFieldIds);
    setConfirmGenerate(false);
    if (ids.size === 0) { setNotice('没有需要重新生成的 AI 总结字段。'); return; }
    setBusy('regenerate'); setNotice('正在由 AI 总结知识库内容…');
    await wait(600);
    // 原型复用可追溯示例结果，正式服务接收 task 中的动态标题、描述后取数生成。
    setProfile(current => ({ ...current, updatedAt: fieldId ? current.updatedAt : now(), fields: applyProfileResults(current.fields, ids, summaryResults()) }));
    setBusy(''); setNotice(fieldId ? '已重新生成，缺少依据时留空。' : scope === 'system' ? `已重新生成 ${ids.size} 项 AI 总结，手动内容已保留。` : `已重新生成 ${ids.size} 项 AI 总结（含手动内容），缺少依据的字段为空。`);
  }
  // ACTION: 启用 / 禁用整个分组 [PATCH] /api/kb/knowledge-profile/groups/{id}/enabled
  function handleToggleGroup(item: ProfileGroup, enabled: boolean) {
    updateProfile(setProfileGroupEnabled(profile, item.id, enabled));
    setNotice(enabled ? `「${item.title}」已启用，组内可用内容提供给智能体。` : `「${item.title}」已禁用，组内内容保留，但不再提供给智能体。`);
  }
  // ACTION: 解决来源冲突（采用所选候选值）[PATCH] /api/kb/knowledge-profile/fields/{id}/conflict
  function handleResolveConflict(field: ProfileField, value: string) {
    updateProfile(resolveProfileConflict(profile, field.id, value));
    setNotice(`「${field.label}」已采用所选内容，冲突已解决。`);
  }
  function openContentEditor(field: ProfileField) {
    setEditor({ field, draft: field.value }); setContentError('');
  }
  // ACTION: 手动保存画像内容 [PATCH] /api/kb/knowledge-profile/fields/{id}/content
  function handleSaveProfileContent() {
    if (!editor) return;
    try {
      updateProfile(saveManualProfileField(profile, editor.field.id, editor.draft));
      setEditor(null); setNotice('内容已保存，标记为手动维护。');
    } catch (error) {
      setContentError(error instanceof Error ? error.message : '保存失败，请重试');
    }
  }
  function requestFieldUpdate(field: ProfileField) {
    if (isDirectField(field)) { void handleSyncDirect(field.id); return; }
    if (!field.manual) { void handleRegenerate(field.id, 'all'); return; }
    setGenerateTarget(field.id); setGenerateScope('all'); setConfirmGenerate(true);
  }
  function requestRegenerateAll() {
    setGenerateTarget(undefined); setGenerateScope('system'); setConfirmGenerate(true);
  }
  function openConfig(kind: ConfigEditor['kind'], id?: string) {
    const item = kind === 'group' ? profile.groups.find(group => group.id === id) : profile.fields.find(field => field.id === id);
    setConfigEditor({ kind, id, title: item ? ('title' in item ? item.title : item.label) : '', description: item?.description || '' });
    setConfigError('');
  }
  function saveConfig(operation: 'create' | 'edit') {
    if (!configEditor || !activeGroup && configEditor.kind === 'field') return;
    const { kind, id, title, description } = configEditor;
    try {
      const next = kind === 'group'
        ? operation === 'create' ? addProfileGroup(profile, createId('group'), title, description) : editProfileGroup(profile, id!, title, description)
        : operation === 'create' ? addProfileField(profile, createId('field'), activeGroup!.title, title, description) : editProfileField(profile, id!, title, description);
      updateProfile(next);
      if (kind === 'group') { setGroup(title.trim()); setKindFilter('all'); setStatusFilter('all'); }
      setConfigEditor(null);
      setConfigError('');
      setNotice(`画像${kind === 'group' ? '分组' : '字段'}已${operation === 'create' ? '新增' : '更新'}。`);
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : '保存失败，请重试');
    }
  }
  // ACTION: 新增画像分组 [POST] /api/kb/knowledge-profile/groups
  function handleCreateProfileGroup() {
    saveConfig('create');
  }
  // ACTION: 编辑画像分组 [PATCH] /api/kb/knowledge-profile/groups/{id}
  function handleUpdateProfileGroup() {
    saveConfig('edit');
  }
  // ACTION: 删除画像分组 [DELETE] /api/kb/knowledge-profile/groups/{id}
  function handleDeleteProfileGroup() {
    if (!deleteTarget) return;
    updateProfile(removeProfileGroup(profile, deleteTarget.id));
    setGroup(PROFILE_GROUPS[0]); setDeleteTarget(null); setNotice('自定义分组及组内字段已删除。');
  }
  // ACTION: 新增画像字段 [POST] /api/kb/knowledge-profile/fields
  function handleCreateProfileField() {
    saveConfig('create');
  }
  // ACTION: 编辑画像字段 [PATCH] /api/kb/knowledge-profile/fields/{id}
  function handleUpdateProfileField() {
    saveConfig('edit');
  }
  // ACTION: 删除画像字段 [DELETE] /api/kb/knowledge-profile/fields/{id}
  function handleDeleteProfileField() {
    if (!deleteTarget) return;
    updateProfile(removeProfileField(profile, deleteTarget.id));
    setDeleteTarget(null); setNotice('自定义字段已删除。');
  }

  const kindTag = (kind: ProfileFieldKind, small = false) => <span title={PROFILE_FIELD_KIND_DESC[kind]} className={`shrink-0 rounded px-1.5 ${small ? 'py-0 text-[10px]' : 'py-0.5'} ${KIND_CLS[kind]}`}>{kind}</span>;
  // 分组内有直取字段（公司信息、资质证书）时才显示门户切换
  const activeHasDirect = !!activeGroup && profile.fields.some(field => field.group === activeGroup.title && isDirectField(field));
  const activeEnabled = isGroupEnabled(activeGroup);

  return <Card>
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><CardTitle className="text-base">知识画像</CardTitle><p className="mt-1 text-xs text-gray-500">供智能体使用的企业事实卡。公司名称、公司介绍、主营行业和资质证书从各门户后台直取，按门户区分；所属行业直取知识资产目录中的企业行业；其他字段由 AI 在知识库中查找总结，找不到则置空，各门户共用一份。只提供已启用分组中“可用”的内容。</p></div>
        <div className="flex flex-wrap gap-2">
          {generated && <>
            <Button variant="outline" size="sm" disabled={!!busy} title="通过后台接口重新读取所有门户的公司名称、公司介绍、主营行业、所属行业和资质证书" onClick={() => handleSyncDirect()}>{busy === 'sync' ? '正在同步…' : '全部后台同步'}</Button>
            <Button variant="outline" size="sm" disabled={!!busy} title="重新生成 AI 总结的字段" onClick={requestRegenerateAll}>{busy === 'regenerate' ? '正在生成…' : '全部重新生成'}</Button>
          </>}
        </div>
      </div>
      {generated && <div className="flex flex-wrap gap-x-5 gap-y-1 pt-2 text-xs text-gray-500">
        <span title="AI 总结字段 + 当前门户的直取字段">可用 <strong className="text-gray-800">{available}</strong> / {viewFields.length} 项（直取按{site.name}）</span>
        <span>资料不足 <strong className="text-amber-700">{countStatus('missing')}</strong> 项</span>
        <span>手动维护 <strong className="text-gray-800">{manualCount}</strong> 项</span>
        {countStatus('conflict') > 0 && <span>来源冲突 <strong className="text-red-600">{countStatus('conflict')}</strong> 项</span>}
        {countStatus('error') > 0 && <span>读取失败 <strong className="text-red-600">{countStatus('error')}</strong> 项</span>}
        {disabledGroups > 0 && <span>已禁用 <strong className="text-gray-800">{disabledGroups}</strong> 组</span>}
        <span>后台同步于 {profile.syncedAt || '—'}</span><span>AI 总结于 {profile.updatedAt || '—'}</span>
      </div>}
    </CardHeader>
    <CardContent>
      {!generated ? <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center">
        <p className="text-sm font-medium text-gray-800">还没有生成知识画像</p>
        <p className="max-w-xl text-xs leading-5 text-gray-500">生成时将通过后台接口读取各门户的公司名称、公司介绍、主营行业和资质证书，并读取知识资产目录中的所属行业；其他字段由 AI 在知识库中已启用的知识里查找总结，找不到则置空（各门户共用一份）。生成后可随时“全部后台同步”或“全部重新生成”。</p>
        <Button size="sm" disabled={!!busy} onClick={handleGenerateProfile}>{busy === 'generate' ? '正在生成…' : '生成知识画像'}</Button>
      </div> : <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select value={kindFilter} onValueChange={value => setKindFilter(value as 'all' | ProfileFieldKind)}><SelectTrigger className="h-8 w-28 text-xs" aria-label="按字段类型筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部类型</SelectItem>{PROFILE_FIELD_KINDS.map(kind => <SelectItem key={kind} value={kind}>{kind}</SelectItem>)}</SelectContent></Select>
        <Select value={statusFilter} onValueChange={value => setStatusFilter(value as StatusFilter)}><SelectTrigger className="h-8 w-28 text-xs" aria-label="按状态筛选"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(STATUS_FILTER_LABEL) as StatusFilter[]).map(key => <SelectItem key={key} value={key}>{STATUS_FILTER_LABEL[key]}</SelectItem>)}</SelectContent></Select>
        {filtering && <><span className="text-xs text-gray-500">匹配 {profile.fields.filter(matchField).length} 项，分布在 {visibleGroups.length} 个分组</span><Button variant="link" className="h-auto p-0 text-xs" onClick={() => { setKindFilter('all'); setStatusFilter('all'); }}>清除筛选</Button></>}
      </div>
      {/* 限定高度：左侧分组与右侧字段各自在框内滚动 */}
      <div className="border rounded-lg overflow-hidden flex flex-col md:flex-row md:h-[560px]">
        <nav aria-label="画像信息分组" className="md:w-64 shrink-0 bg-gray-50 border-b md:border-b-0 md:border-r p-2 flex md:flex-col flex-wrap md:flex-nowrap gap-1 md:overflow-y-auto">
          {visibleGroups.length === 0 && <p className="px-2 py-4 text-xs text-gray-500">没有符合筛选条件的分组</p>}
          {visibleGroups.map(item => {
            const name = item.title;
            const members = viewFields.filter(field => field.group === name);
            const enabled = isGroupEnabled(item);
            const active = activeGroup?.id === item.id;
            return <div key={item.id} className={`flex items-center gap-1 rounded-md pr-1 ${active ? 'bg-blue-50' : ''}`}>
              <Button variant="ghost" size="sm" aria-pressed={active} className={`flex-1 min-w-0 justify-between gap-1 px-2 text-xs ${active ? 'text-blue-700' : enabled ? 'text-gray-600' : 'text-gray-400'}`} onClick={() => setGroup(name)}>
                <span className="truncate">{name}</span>
                <span className="flex shrink-0 items-center gap-1 text-gray-500">{members.some(field => ['conflict', 'error'].includes(profileFieldStatus(field))) && <span className="h-1.5 w-1.5 rounded-full bg-red-500" title="有待处理的冲突或读取失败" />}{filtering ? `${members.filter(matchField).length} 项` : `${members.filter(field => profileFieldStatus(field) === 'ready').length}/${members.length}`}</span>
              </Button>
              <Switch checked={enabled} disabled={!!busy} onCheckedChange={value => handleToggleGroup(item, value)} className="scale-75" aria-label={`${enabled ? '禁用' : '启用'}分组${name}`} />
            </div>;
          })}
          <Button variant="outline" size="sm" disabled={!!busy} className="mt-2 w-full text-xs" onClick={() => openConfig('group')}>+ 新增分组</Button>
        </nav>
        <div key={activeGroup?.id} className="flex-1 min-w-0 p-4 max-h-[560px] md:max-h-none overflow-y-auto" aria-busy={!!busy}>
          {activeGroup && <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
            <div>
              <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">{activeGroup.title}<span className={`rounded px-1.5 py-0.5 text-xs font-normal ${activeEnabled ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{activeEnabled ? '已启用' : '已禁用'}</span>
                {activeGroup.custom && <><Button variant="link" disabled={!!busy} className="h-auto p-0 text-xs font-normal" onClick={() => openConfig('group', activeGroup.id)}>编辑分组</Button><Button variant="link" disabled={!!busy} className="h-auto p-0 text-xs font-normal text-red-600" onClick={() => setDeleteTarget({ kind: 'group', id: activeGroup.id, title: activeGroup.title })}>删除分组</Button></>}
              </h3>
              <p className="mt-1 text-xs text-gray-500">{activeGroup.description}{activeHasDirect ? ` 直取字段当前显示：${site.name}（${site.domain}）。` : ''}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeHasDirect && <div className="flex items-center gap-2 text-xs text-gray-500"><span>直取字段门户</span><Select value={siteId} onValueChange={handleSwitchPortal} disabled={!!busy}><SelectTrigger className="h-7 w-28 text-xs" aria-label="直取字段所属门户"><SelectValue /></SelectTrigger><SelectContent>{mockSitesData.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>}
              {!isFixedGroup(activeGroup.title) && <Button variant="outline" size="sm" disabled={!!busy} className="text-xs h-7" onClick={() => openConfig('field')}>+ 新增字段</Button>}
            </div>
          </div>}
          {activeGroup && !activeEnabled && <p className="mb-2 rounded bg-gray-50 px-3 py-2 text-xs text-gray-600">本组已禁用：组内内容保留，但不提供给智能体；重新启用后恢复提供。</p>}
          {activeGroup && fields.length === 0 && <p className="py-10 text-sm text-gray-500 text-center">{profile.fields.some(field => field.group === activeGroup.title) ? '本组没有符合筛选条件的字段。' : '本组还没有画像字段，点击“新增字段”开始配置。'}</p>}
          <dl className={`divide-y ${activeEnabled ? '' : 'opacity-60'}`}>{fields.map(field => {
            const kind = profileFieldKind(field);
            const status = profileFieldStatus(field);
            const direct = isDirectField(field);
            const certList = field.id === CERT_FIELD_ID && field.value ? field.value.split('\n').filter(Boolean) : null;
            return <div key={field.id} className="py-4 space-y-2">
            <dt className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <span className="flex flex-wrap items-center gap-2">{field.label}
                {kindTag(kind)}
                {status !== 'ready' && <span className={`rounded px-1.5 py-0.5 ${PROFILE_STATUS_LABEL[status].cls}`}>{PROFILE_STATUS_LABEL[status].label}</span>}
                {!field.manual && field.pendingRegeneration && <span className="text-amber-700">待重新生成</span>}
              </span>
              <span className="flex items-center gap-3">{field.updatedAt && <span className="text-gray-400">{kind === '直取' ? '同步于' : kind === '手动' ? '保存于' : '生成于'} {field.updatedAt}</span>}{field.custom && <><Button variant="link" disabled={!!busy} className="h-auto p-0 text-xs" onClick={() => openConfig('field', field.id)}>编辑字段</Button><Button variant="link" disabled={!!busy} className="h-auto p-0 text-xs text-red-600" onClick={() => setDeleteTarget({ kind: 'field', id: field.id, title: field.label })}>删除字段</Button></>}</span>
            </dt>
            {field.description && <dd className="text-xs text-gray-500">{field.description}</dd>}
            {status === 'conflict' && field.conflict ? <dd className="space-y-2 rounded border border-red-100 bg-red-50/40 p-3">
              <p className="text-xs text-red-700">多份知识对同一事实说法不一致，确认前不提供给智能体。请选择采用哪一个：</p>
              {field.conflict.map(option => <div key={option.source} className="flex items-start justify-between gap-3 rounded border bg-white p-2"><div><p className="text-sm text-gray-800">{option.value}</p><p className="mt-1 text-xs text-gray-500">{option.source}</p></div><Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" disabled={!!busy} onClick={() => handleResolveConflict(field, option.value)}>采用</Button></div>)}
            </dd> : certList ? <dd className="space-y-2">
              <ol className="flex flex-wrap gap-2">{certList.map((name, index) => <li key={name} className="rounded border bg-white px-2 py-1 text-sm text-gray-800"><span className="mr-1 text-xs text-gray-400">{index + 1}.</span>{name}</li>)}</ol>
              {field.listTotal !== undefined && <p className="text-xs text-gray-500">后台共 {field.listTotal} 条，按列表顺序取前 {Math.min(field.listTotal, CERT_LIST_LIMIT)} 条名称。</p>}
            </dd> : <dd className="text-sm text-gray-800 whitespace-pre-line leading-6">{field.value || <span className="text-gray-400">{status === 'pending' ? '相关知识正在学习，学习完成后点击“重新生成”。' : status === 'error' ? `读取失败（${field.errorReason || '服务异常'}），不代表企业没有该信息，可重试。` : direct ? field.id === INDUSTRY_FIELD_ID ? '尚未设置所属行业，请在知识资产目录的“行业知识使用范围”中选择行业，设置后点击“重新同步”。' : '后台未填写，请去后台编辑，保存后点击“重新同步”。' : '知识库中没有找到依据，可手动填写，或补充知识后重新生成。'}</span>}</dd>}
            {status === 'error' && field.value && <dd className="text-xs text-red-600">最近一次读取失败（{field.errorReason || '服务异常'}），已保留原内容。</dd>}
            {direct && <dd className="text-xs text-gray-500">{field.id === INDUSTRY_FIELD_ID ? `来源：${field.maintenancePath}（企业级设置，各门户相同，画像中只读）` : `后台来源：${field.maintenancePath}（通过后台接口读取，画像中只读）`}</dd>}
            {!direct && !field.manual && field.value && field.evidence.length > 0 && status !== 'conflict' && <dd><details className="rounded border bg-gray-50 p-3"><summary className="cursor-pointer text-xs text-blue-600">知识库依据 · {field.evidence.length} 条</summary><div className="mt-3"><ProfileKnowledgeLinks field={field} siteId={siteId} /></div></details></dd>}
            <dd className="flex flex-wrap items-center justify-end gap-2">
              <div className="flex gap-3">
                {/* 直取字段只读：在后台修改，画像只提供去后台编辑与重新同步 */}
                {field.id === INDUSTRY_FIELD_ID
                  ? <Button asChild size="sm" variant="outline" className="h-7 text-xs"><Link title={field.maintenancePath} to={`/knowledge-config/catalog?configureIndustry=1&profileSite=${siteId}&profileLabel=${encodeURIComponent(field.label)}&returnTo=${encodeURIComponent(`/knowledge-config?profileSite=${siteId}&profileGroup=${encodeURIComponent(field.group)}`)}`}>去知识资产目录设置</Link></Button>
                  : <ProfileSourceAction siteId={siteId} sourceId={field.id} location={field.maintenancePath} />}
                {!direct && <Button variant="link" className="h-auto p-0 text-xs" disabled={!!busy} onClick={() => openContentEditor(field)}>{field.value ? '编辑内容' : '手动填写'}</Button>}
                <Button variant="link" className="h-auto p-0 text-xs" disabled={!!busy} onClick={() => requestFieldUpdate(field)}>{status === 'error' ? '重试' : direct ? field.id === INDUSTRY_FIELD_ID ? '重新同步' : `重新同步（${site.name}）` : '重新生成'}</Button>
              </div>
            </dd>
          </div>; })}</dl>
        </div>
      </div>
      </>}
      {notice && <p role="status" className="text-xs text-gray-500 mt-3">{notice}</p>}
    </CardContent>
    <Dialog open={confirmGenerate} onOpenChange={setConfirmGenerate}><DialogContent><DialogHeader><DialogTitle>{generateTarget ? `重新生成「${profile.fields.find(field => field.id === generateTarget)?.label}」` : '全部重新生成 AI 总结'}</DialogTitle><DialogDescription>{generateTarget ? '将覆盖该项手动内容并恢复 AI 总结；未找到依据时将留空。' : `只重新生成 AI 总结的字段（${summaryCount} 项，各门户共用）；公司信息、资质证书请使用“全部后台同步”。`}</DialogDescription></DialogHeader>
      {!generateTarget && <fieldset className="space-y-3"><legend className="sr-only">重新生成范围</legend>
        <label className={`flex items-start gap-3 rounded border p-3 cursor-pointer ${generateScope === 'system' ? 'border-blue-500 bg-blue-50' : ''}`}><input className="mt-1" type="radio" name="profile-generate-scope" value="system" checked={generateScope === 'system'} onChange={() => setGenerateScope('system')} /><span><span className="block text-sm font-medium">保留手动内容（重新生成 {summaryCount - manualCount} 项）</span><span className="mt-1 block text-xs text-gray-500">保留 {manualCount} 项手动内容，包含未手动填写的自定义字段。</span></span></label>
        <label className={`flex items-start gap-3 rounded border p-3 cursor-pointer ${generateScope === 'all' ? 'border-blue-500 bg-blue-50' : ''}`}><input className="mt-1" type="radio" name="profile-generate-scope" value="all" checked={generateScope === 'all'} onChange={() => setGenerateScope('all')} /><span><span className="block text-sm font-medium">覆盖手动内容（重新生成 {summaryCount} 项）</span><span className="mt-1 block text-xs text-gray-500">手动内容恢复为 AI 总结；未找到依据的字段将留空。</span></span></label>
      </fieldset>}
      <DialogFooter><Button variant="outline" onClick={() => setConfirmGenerate(false)}>取消</Button><Button onClick={() => handleRegenerate(generateTarget, generateScope)}>确认重新生成</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!configEditor} onOpenChange={open => { if (!open) { setConfigEditor(null); setConfigError(''); } }}><DialogContent><DialogHeader><DialogTitle>{configEditor?.id ? '编辑' : '新增'}画像{configEditor?.kind === 'group' ? '分组' : '字段'}</DialogTitle><DialogDescription>{configEditor?.kind === 'field' ? `归属分组：${activeGroup?.title}（AI 总结）` : `知识画像各门户共用；自定义分组由 AI 总结。`}</DialogDescription></DialogHeader>
      {configEditor && <div className="space-y-4"><div className="space-y-1"><label htmlFor="profile-config-title" className="text-sm font-medium">标题 <span className="text-red-600">*</span></label><Input id="profile-config-title" value={configEditor.title} onChange={event => { setConfigEditor({ ...configEditor, title: event.target.value }); setConfigError(''); }} placeholder={configEditor.kind === 'group' ? '如：服务政策' : '如：质保范围'} required /></div><div className="space-y-1"><label htmlFor="profile-config-description" className="text-sm font-medium">描述 <span className="text-red-600">*</span></label><Textarea id="profile-config-description" value={configEditor.description} onChange={event => { setConfigEditor({ ...configEditor, description: event.target.value }); setConfigError(''); }} placeholder="说明希望从知识库总结哪些内容" required /></div>{configError && <p role="alert" className="text-sm text-red-600">{configError}</p>}</div>}
      <DialogFooter><Button variant="outline" onClick={() => setConfigEditor(null)}>取消</Button><Button onClick={configEditor?.kind === 'group' ? configEditor.id ? handleUpdateProfileGroup : handleCreateProfileGroup : configEditor?.id ? handleUpdateProfileField : handleCreateProfileField}>保存</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}><DialogContent><DialogHeader><DialogTitle>删除{deleteTarget?.title}？</DialogTitle><DialogDescription>{deleteTarget?.kind === 'group' ? `将同时删除该分组下的 ${profile.fields.filter(field => field.group === deleteTarget.title).length} 个画像字段及其总结。` : '该字段的画像总结与知识依据展示将一并移除，原知识资产不会被删除。'}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setDeleteTarget(null)}>取消</Button><Button variant="destructive" onClick={deleteTarget?.kind === 'group' ? handleDeleteProfileGroup : handleDeleteProfileField}>删除</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={!!editor} onOpenChange={open => !open && setEditor(null)}><DialogContent><DialogHeader><DialogTitle>{editor?.field.value ? '编辑' : '填写'} · {editor?.field.label}</DialogTitle><DialogDescription>{editor?.field.description}</DialogDescription></DialogHeader>
      {editor && <div className="space-y-2"><label htmlFor="profile-manual-content" className="text-sm font-medium">内容 <span className="text-red-600">*</span></label><Textarea id="profile-manual-content" rows={5} value={editor.draft} onChange={event => { setEditor({ ...editor, draft: event.target.value }); setContentError(''); }} placeholder={editor.field.id === 'field_6' ? '如：可核对的工业设备，长期可靠的服务伙伴。' : '填写该项内容'} required />{contentError && <p role="alert" className="text-sm text-red-600">{contentError}</p>}<p className="text-xs text-gray-500">保存后标记为手动维护，“全部重新生成”默认不覆盖。</p></div>}
      <DialogFooter><Button variant="outline" onClick={() => setEditor(null)}>取消</Button><Button onClick={handleSaveProfileContent}>保存</Button></DialogFooter>
    </DialogContent></Dialog>
  </Card>;
}
