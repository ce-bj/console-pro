// 字段状态：只有 ready 的内容（含手动维护）且所在分组已启用，才提供给智能体。
// 门户 X 的智能体读取：共用的 AI 总结 / 手动字段 + 门户 X 的直取字段。
export type ProfileFieldStatus = 'ready' | 'missing' | 'pending' | 'conflict' | 'error';
export interface ProfileConflictOption { value: string; source: string }
export interface ProfileField {
  id: string; group: string; label: string; value: string; sourceValue: string;
  maintenancePath: string; evidence: { assetId: string; chunkId?: string; recordIndex?: number; fields?: string[] }[]; manual: boolean;
  description: string; custom?: boolean; pendingRegeneration?: boolean;
  status?: ProfileFieldStatus;            // 未设置时按内容推断：有内容=ready，无内容=missing
  updatedAt?: string;                     // 该字段最近同步 / 生成 / 手动保存时间
  conflict?: ProfileConflictOption[];     // AI 总结时多份知识说法不一致的候选值，用户选择后解决
  errorReason?: string;                   // 读取失败原因（不等于企业没有该信息）
  listTotal?: number;                     // 列表类直取字段：后台列表总条数（资质证书只取前 10 条名称）
}

// 字段类型按字段决定：有固定位置的字段（公司名称、公司介绍、主营行业、资质证书按门户读后台；所属行业读知识资产目录的企业行业设置）为直取；
// 其他字段（含公司信息中的成立时间、联系方式与地址，以及自定义字段）为 AI 总结，在知识库中查找，找不到则置空。
// AI 总结字段被用户填写或修改后变为手动。直取字段只读，不能变为手动。
export type ProfileFieldKind = '直取' | 'AI总结' | '手动';
export const PROFILE_FIELD_KINDS: ProfileFieldKind[] = ['直取', 'AI总结', '手动'];
// 资质证书只有一栏（后台列表前 10 条名称），不能新增字段
export const FIXED_PROFILE_GROUPS = ['资质证书'];
export const PROFILE_FIELD_KIND_DESC: Record<ProfileFieldKind, string> = {
  直取: '有固定位置的字段：公司名称、公司介绍、主营行业（网站信息）、资质证书（荣誉资质）按门户读后台；所属行业读知识资产目录中企业选择的主行业。点击“全部后台同步”或“重新同步”获取最新数据。画像中只读，需在来源处修改。',
  AI总结: '没有固定后台位置的字段（含成立时间、联系电话、咨询邮箱、公司地址及自定义字段）：由 AI 在知识库中查找并总结，找不到则置空，各门户共用。可手动填写或修改，修改后变为手动。',
  手动: 'AI 总结字段被用户填写或修改过，视为人工确认；“全部重新生成”默认保留，选择覆盖时才恢复为 AI 总结。',
};
export const isFixedGroup = (title: string) => FIXED_PROFILE_GROUPS.includes(title);
export const isDirectField = (field: Pick<ProfileField, 'maintenancePath'>) => !!field.maintenancePath;
export const profileFieldKind = (field: ProfileField): ProfileFieldKind => isDirectField(field) ? '直取' : field.manual ? '手动' : 'AI总结';
export const profileFieldStatus = (field: ProfileField): ProfileFieldStatus => field.status ?? (field.value ? 'ready' : 'missing');
export const PROFILE_STATUS_LABEL: Record<ProfileFieldStatus, { label: string; cls: string }> = {
  ready: { label: '可用', cls: 'bg-green-50 text-green-700' },
  missing: { label: '资料不足', cls: 'bg-gray-100 text-gray-600' },
  pending: { label: '知识学习中', cls: 'bg-blue-50 text-blue-700' },
  conflict: { label: '来源冲突', cls: 'bg-red-50 text-red-600' },
  error: { label: '读取失败', cls: 'bg-red-50 text-red-600' },
};
// 所属行业：读取知识资产目录“行业知识使用范围”中企业选择的主行业（企业级，各门户相同）；未设置时为空，去知识资产目录设置
export const INDUSTRY_FIELD_ID = 'field_industry';
// 资质证书：读取后台荣誉资质列表页，按列表顺序返回前 10 条的名称
export const CERT_FIELD_ID = 'field_13';
export const CERT_LIST_LIMIT = 10;

export interface ProfileGroup { id: string; title: string; description: string; custom: boolean; enabled?: boolean }
// 直取字段按门户读取的值（公司信息、资质证书在各门户后台分别维护）
export type DirectFieldValue = Pick<ProfileField, 'value'> & Partial<Pick<ProfileField, 'status' | 'updatedAt' | 'errorReason' | 'listTotal'>>;
// 知识画像不分门户：分组、字段结构、AI 总结与手动内容各门户共用一份；只有直取字段按门户保存在 direct 中。
// updatedAt = 最近一次 AI 总结；syncedAt = 最近一次后台同步。两者都为空表示还没有生成过画像。
export interface KnowledgeProfile { updatedAt: string; syncedAt: string; groups: ProfileGroup[]; fields: ProfileField[]; direct: Record<string, Record<string, DirectFieldValue>> }
export const isProfileGenerated = (profile: KnowledgeProfile) => !!(profile.updatedAt || profile.syncedAt);
export const isGroupEnabled = (group?: Pick<ProfileGroup, 'enabled'>) => group?.enabled !== false;
// 同一原型会话中记录新增任务归属，不增加用户元数据字段。
export const profileSupplementAssets: Record<string, string[]> = {};
export function registerProfileSupplement(siteId: string, fieldId: string, assetIds: string[]) {
  const key = `${siteId}:${fieldId}`;
  profileSupplementAssets[key] = [...new Set([...(profileSupplementAssets[key] || []), ...assetIds])];
}
export const PROFILE_GROUPS = ['公司信息', '资质证书', '品牌', '主营业务', '产品与服务优势', '客户案例'];
// 页面展示给用户的简短说明，与 document/knowledge-base/knowledge-profile-dev/defaults.json 的 description 一致；
// 给智能体的详细要求（guide）只在 defaults.json 中维护，页面不展示
const GROUP_DESCRIPTIONS = [
  '企业的基本信息：名称、介绍、行业、成立时间、联系方式和地址。',
  '企业取得的资质、认证、专利和荣誉。',
  '企业自有品牌的名称、定位、口号和卖点。',
  '企业主要做什么：产品、服务和应用场景。',
  '产品和服务的优势、可定制的内容和服务覆盖的地区。',
  '已完成的客户项目和可以公开的合作客户。',
];
export const DEFAULT_PROFILE_GROUPS: ProfileGroup[] = PROFILE_GROUPS.map((title, index) => ({ id: `default_group_${index}`, title, description: GROUP_DESCRIPTIONS[index], custom: false, enabled: true }));
export const PROFILE_MAINTENANCE_PATHS: Record<string, string> = {
  公司名称: '网站管理 → 网站设置 → 网站信息',
  公司介绍: '网站管理 → 网站设置 → 网站信息',
  主营行业: '网站管理 → 网站设置 → 网站信息',
  所属行业: '知识库配置 → 知识资产目录 → 行业知识使用范围',
  资质证书: '网站管理 → 内容管理 → 荣誉资质',
};
export const FIELD_DEFINITIONS: Pick<ProfileField, 'id' | 'group' | 'label' | 'description'>[] = [
  { id: 'field_0', group: '公司信息', label: '公司名称', description: '后台“网站信息”中的企业正式名称。' },
  { id: 'field_1', group: '公司信息', label: '公司介绍', description: '后台“网站信息”中的公司介绍。' },
  { id: 'field_2', group: '公司信息', label: '主营行业', description: '后台“网站信息”中填写的主营行业。' },
  { id: INDUSTRY_FIELD_ID, group: '公司信息', label: '所属行业', description: '在知识资产目录中选择的企业行业，各门户相同。' },
  { id: 'field_3', group: '公司信息', label: '成立时间', description: '企业成立的年份或日期。' },
  { id: 'field_19', group: '公司信息', label: '联系电话', description: '对外公布的咨询或业务联系电话。' },
  { id: 'field_20', group: '公司信息', label: '咨询邮箱', description: '对外公布的咨询邮箱。' },
  { id: 'field_21', group: '公司信息', label: '公司地址', description: '总部及各网点、工厂的地址。' },
  { id: CERT_FIELD_ID, group: '资质证书', label: '资质证书', description: '后台荣誉资质列表中的前 10 条名称。' },
  { id: 'field_4', group: '品牌', label: '品牌名称', description: '企业自有的品牌名称。' },
  { id: 'field_5', group: '品牌', label: '品牌定位', description: '品牌面向哪些客户、提供什么价值。' },
  { id: 'field_6', group: '品牌', label: '品牌口号', description: '品牌正式使用的口号或标语。' },
  { id: 'field_brand_selling_points', group: '品牌', label: '核心卖点', description: '品牌区别于同行的主要卖点。' },
  { id: 'field_7', group: '主营业务', label: '主营产品', description: '企业主要生产或销售的产品品类。' },
  { id: 'field_8', group: '主营业务', label: '服务内容', description: '企业为客户提供的服务，如选型、安装、售后、质保。' },
  { id: 'field_9', group: '主营业务', label: '应用场景', description: '产品和服务适用的行业或使用场景。' },
  { id: 'field_10', group: '产品与服务优势', label: '核心优势', description: '产品和服务有依据的优势。' },
  { id: 'field_11', group: '产品与服务优势', label: '定制能力', description: '可以定制的内容和限制条件。' },
  { id: 'field_12', group: '产品与服务优势', label: '服务地区', description: '销售、交付或服务覆盖的地区。' },
  { id: 'field_17', group: '客户案例', label: '代表案例', description: '企业完成过的典型客户项目。' },
  { id: 'field_18', group: '客户案例', label: '合作客户', description: '有合作关系、可以公开的客户名称。' },
];
// DataSlot: 知识画像（首次进入时未生成：字段为空，点击“生成知识画像”后才有内容）
export const mockKnowledgeProfileData: KnowledgeProfile = {
  updatedAt: '', syncedAt: '',
  groups: DEFAULT_PROFILE_GROUPS.map(group => ({ ...group })),
  fields: FIELD_DEFINITIONS.map(({ id, group, label, description }) => ({
    id, group, label, description, maintenancePath: PROFILE_MAINTENANCE_PATHS[label] || '', manual: false,
    evidence: [],
    value: '', sourceValue: '',
  })),
  direct: {},
};
// 原型示例：生成 / 同步接口返回的字段结果。
export type ProfileFieldResult = Pick<ProfileField, 'value'> & Partial<Pick<ProfileField, 'evidence' | 'status' | 'conflict' | 'errorReason' | 'listTotal'>>;
const CERT_NAMES = ['ISO 9001 质量管理体系认证', 'ISO 14001 环境管理体系认证', 'ISO 45001 职业健康安全管理体系认证', 'CE 认证（KFR 系列空气滤清器）',
  '高新技术企业证书', '宁夏回族自治区专精特新中小企业', '实用新型专利：一种三层复合滤纸结构', '实用新型专利：快拆式滤芯安装座',
  'AAA 级信用企业', '2025 年度优秀供应商（银川星源机械）'];
// 直取：后台接口按门户返回（各门户的网站信息、企业网点、荣誉资质分别维护）
export const mockProfileDirectResultsData: Record<string, Record<string, ProfileFieldResult>> = {
  site_cn: {
    field_0: { value: 'Anvil 工业设备有限公司' },
    field_1: { value: '专注工业设备及配套产品，提供产品选型、应用支持与售后服务。' },
    field_2: { value: '制造业与工业' },
    // 后台共 12 条，按列表顺序只取前 10 条名称
    [CERT_FIELD_ID]: { value: CERT_NAMES.join('\n'), listTotal: 12 },
  },
  site_en: {
    field_0: { value: 'Anvil Industrial Equipment Co., Ltd.' },
    field_1: { value: 'Industrial equipment and accessories, with product selection, application support and after-sales service.' },
    field_2: { value: 'Manufacturing & Industry' },
    [CERT_FIELD_ID]: { value: ['ISO 9001 Quality Management System', 'ISO 14001 Environmental Management System', 'CE Certification (KFR air filters)'].join('\n'), listTotal: 3 },
  },
  // 法文站后台只填了公司名称；荣誉资质接口超时
  site_fr: {
    field_0: { value: 'Anvil Équipements Industriels' },
    [CERT_FIELD_ID]: { value: '', status: 'error', errorReason: '荣誉资质接口超时' },
  },
};
// AI 总结：画像智能体按知识库生成一份，各门户共用；依据指向知识资产的实际切片/记录，不能把摘要反写成证据。
export const mockProfileSummaryResultsData: Record<string, ProfileFieldResult> = {
  // 公司信息中没有固定后台位置的字段：在知识库中查找；成立时间找不到 → 置空（资料不足）
  field_3: { value: '' },
  field_19: { value: '客户咨询电话：400-000-0000（总部）。', evidence: [{ assetId: 'profile-store-cn', chunkId: 'profile-store-contact' }] },
  field_20: { value: 'service@anvil.example（总部）', evidence: [{ assetId: 'profile-store-cn', chunkId: 'profile-store-contact' }] },
  field_21: { value: '宁夏银川市金凤区工业园（总部）。', evidence: [{ assetId: 'profile-store-cn', chunkId: 'profile-store-contact' }] },
  field_4: { value: 'Anvil', evidence: [{ assetId: 'profile-site-cn', chunkId: 'profile-site-brand' }] },
  field_5: { value: '面向企业采购的工业设备品牌', evidence: [{ assetId: 'profile-site-cn', chunkId: 'profile-site-brand' }] },
  // 品牌口号：知识库里没有正式口号 → 资料不足，可手动填写（如“可核对的工业设备，长期可靠的服务伙伴。”）
  field_6: { value: '' },
  field_brand_selling_points: { value: '围绕工业设备选型提供可核对的技术资料、产品适配建议和持续服务支持。', evidence: [{ assetId: 'profile-site-cn', chunkId: 'profile-site-brand' }] },
  field_7: { value: 'KFR-35 空气滤清器；经典款与 2026 款包装产品。', evidence: [
    { assetId: 'k4', chunkId: 'k4c1' },
    { assetId: 'structured-platform', recordIndex: 0, fields: ['name', 'material'] },
    { assetId: 'structured-platform', recordIndex: 1, fields: ['name', 'material'] },
  ] },
  field_8: { value: '提供产品质保及退换货服务；各产品适用条款以对应知识为准。', evidence: [{ assetId: 'k1', chunkId: 'k1c2' }, { assetId: 'k2', chunkId: 'k2c1' }] },
  field_9: { value: '', status: 'pending' },
  field_10: { value: 'KFR-35 采用三层复合滤纸；包装产品提供不同材质与规格，具体参数按型号查询。', evidence: [{ assetId: 'k4', chunkId: 'k4c1' }, { assetId: 'structured-platform', recordIndex: 0, fields: ['name', 'material'] }, { assetId: 'structured-platform', recordIndex: 1, fields: ['name', 'material'] }] },
  field_11: { value: '', status: 'error', errorReason: '知识检索服务超时' },
  // 来源冲突只出现在 AI 总结字段：多份知识对同一事实说法不一致
  field_12: { value: '', status: 'conflict', conflict: [
    { value: '全国范围销售与交付。', source: '知识库 · 《Anvil 产品白皮书.pdf》p.3 · 服务网络' },
    { value: '主要服务西北五省。', source: '知识库 · 前台页面“关于我们 / 服务网络”' },
  ] },
  field_17: { value: '原型示例：为银川星源机械的车间过滤设备提供产品选型与安装支持。', evidence: [{ assetId: 'profile-case-cn', chunkId: 'profile-case-project' }] },
  field_18: { value: '原型示例合作客户：银川星源机械。', evidence: [{ assetId: 'profile-case-cn', chunkId: 'profile-case-project' }] },
};
const nowText = () => new Date().toLocaleString('zh-CN', { hour12: false });
// AI 总结：把接口结果写入指定字段。未返回结果的字段视为资料不足。
export function applyProfileResults(fields: ProfileField[], ids: Set<string>, results: Record<string, ProfileFieldResult>): ProfileField[] {
  const now = nowText();
  return fields.map(field => {
    if (!ids.has(field.id)) return field;
    const result = results[field.id] || { value: '' };
    return { ...field, value: result.value, sourceValue: result.value, evidence: result.evidence || [], manual: false, pendingRegeneration: false,
      status: result.status ?? (result.value ? 'ready' : 'missing'), conflict: result.conflict, errorReason: result.errorReason, updatedAt: now };
  });
}
// 后台同步：按门户写入直取字段的值（未返回 = 后台未填写，资料不足）
export function applyDirectResults(direct: KnowledgeProfile['direct'], siteIds: string[], fieldIds: string[], results: Record<string, Record<string, ProfileFieldResult>>): KnowledgeProfile['direct'] {
  const now = nowText();
  const next = { ...direct };
  for (const siteId of siteIds) {
    next[siteId] = { ...(next[siteId] || {}) };
    for (const id of fieldIds) {
      const result = results[siteId]?.[id] || { value: '' };
      next[siteId][id] = { value: result.value, status: result.status ?? (result.value ? 'ready' : 'missing'), errorReason: result.errorReason, listTotal: result.listTotal, updatedAt: now };
    }
  }
  return next;
}
// 某个门户看到的画像：共用字段 + 该门户的直取值
export function profileFieldsForSite(profile: KnowledgeProfile, siteId: string): ProfileField[] {
  return profile.fields.map(field => {
    if (!isDirectField(field)) return field;
    const value = profile.direct[siteId]?.[field.id];
    return { ...field, value: value?.value || '', sourceValue: value?.value || '', status: value?.status, updatedAt: value?.updatedAt, errorReason: value?.errorReason, listTotal: value?.listTotal };
  });
}
// 生成范围：首次生成 = 全部；全部后台同步 = 所有门户的直取字段；全部重新生成 = AI 总结字段（system 保留手动，all 覆盖手动）
export type ProfileGenerationScope = 'system' | 'all';
export const directFieldIds = (profile: KnowledgeProfile) => profile.fields.filter(isDirectField).map(field => field.id);
export const summaryFieldIds = (profile: KnowledgeProfile, scope: ProfileGenerationScope) => profile.fields.filter(field => !isDirectField(field) && (scope === 'all' || !field.manual)).map(field => field.id);
export function setProfileGroupEnabled(profile: KnowledgeProfile, id: string, enabled: boolean): KnowledgeProfile {
  return { ...profile, groups: profile.groups.map(group => group.id === id ? { ...group, enabled } : group) };
}
function requiredText(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`请填写${label}`);
  return normalized;
}
export function addProfileGroup(profile: KnowledgeProfile, id: string, title: string, description: string): KnowledgeProfile {
  const name = requiredText(title, '标题');
  const detail = requiredText(description, '描述');
  if (profile.groups.some(group => group.title === name)) throw new Error('该分组标题已存在');
  if (profile.groups.some(group => group.id === id)) throw new Error('分组标识已存在');
  return { ...profile, groups: [...profile.groups, { id, title: name, description: detail, custom: true, enabled: true }] };
}
export function editProfileGroup(profile: KnowledgeProfile, id: string, title: string, description: string): KnowledgeProfile {
  const target = profile.groups.find(group => group.id === id);
  if (!target?.custom) throw new Error('预设分组不可编辑');
  const name = requiredText(title, '标题');
  const detail = requiredText(description, '描述');
  if (profile.groups.some(group => group.id !== id && group.title === name)) throw new Error('该分组标题已存在');
  return { ...profile,
    groups: profile.groups.map(group => group.id === id ? { ...group, title: name, description: detail } : group),
    fields: profile.fields.map(field => field.group === target.title ? { ...field, group: name, pendingRegeneration: target.description !== detail || field.pendingRegeneration } : field),
  };
}
export function removeProfileGroup(profile: KnowledgeProfile, id: string): KnowledgeProfile {
  const target = profile.groups.find(group => group.id === id);
  if (!target?.custom) throw new Error('预设分组不可删除');
  return { ...profile, groups: profile.groups.filter(group => group.id !== id), fields: profile.fields.filter(field => field.group !== target.title) };
}
export function addProfileField(profile: KnowledgeProfile, id: string, group: string, title: string, description: string): KnowledgeProfile {
  if (!profile.groups.some(item => item.title === group)) throw new Error('画像分组不存在');
  if (isFixedGroup(group)) throw new Error('资质证书只有一栏，不能新增字段');
  const name = requiredText(title, '标题');
  const detail = requiredText(description, '描述');
  if (profile.fields.some(field => field.group === group && field.label === name)) throw new Error('该字段标题已存在');
  if (profile.fields.some(field => field.id === id)) throw new Error('字段标识已存在');
  return { ...profile, fields: [...profile.fields, { id, group, label: name, description: detail, custom: true, value: '', sourceValue: '', maintenancePath: '', evidence: [], manual: false }] };
}
export function editProfileField(profile: KnowledgeProfile, id: string, title: string, description: string): KnowledgeProfile {
  const target = profile.fields.find(field => field.id === id);
  if (!target?.custom) throw new Error('预设字段不可编辑');
  const name = requiredText(title, '标题');
  const detail = requiredText(description, '描述');
  if (profile.fields.some(field => field.id !== id && field.group === target.group && field.label === name)) throw new Error('该字段标题已存在');
  return { ...profile, fields: profile.fields.map(field => field.id === id ? { ...field, label: name, description: detail, pendingRegeneration: target.description !== detail || field.pendingRegeneration } : field) };
}
export function removeProfileField(profile: KnowledgeProfile, id: string): KnowledgeProfile {
  const target = profile.fields.find(field => field.id === id);
  if (!target?.custom) throw new Error('预设字段不可删除');
  return { ...profile, fields: profile.fields.filter(field => field.id !== id) };
}
// 组装知识画像 AI 总结任务（Skill：document/knowledge-base/knowledge-profile-skill，结构见 references/input.schema.json）。
// task.groups 只放本次要生成的 AI 总结字段：直取字段、本次不覆盖的手动字段、现有画像内容都不放入。
// 系统默认分组 / 字段由业务服务按 ID 从平台配置（knowledge-profile-dev/defaults.json）附加 guide（给智能体的详细要求，用户不可见）；自定义项没有 guide。
export function buildProfilePromptContext(profile: KnowledgeProfile, scope: ProfileGenerationScope, fieldId?: string, context?: { companyName?: string; companyAliases?: string[]; industry?: string }) {
  const targetFieldIds = summaryFieldIds(profile, scope).filter(id => !fieldId || id === fieldId);
  const targets = new Set(targetFieldIds);
  return {
    targetFieldIds,
    task: {
      language: 'zh-CN',
      ...(context ? { context } : {}),
      groups: profile.groups
        .map(group => ({ id: group.id, name: group.title, description: group.description,
          fields: profile.fields.filter(field => field.group === group.title && targets.has(field.id)).map(field => ({ id: field.id, name: field.label, description: field.description })) }))
        .filter(group => group.fields.length > 0),
    },
  };
}
export function saveManualProfileField(profile: KnowledgeProfile, id: string, value: string): KnowledgeProfile {
  const content = requiredText(value, '内容');
  const target = profile.fields.find(field => field.id === id);
  if (!target) throw new Error('画像字段不存在');
  if (isDirectField(target)) throw new Error('直取字段只能在后台修改');
  return { ...profile, fields: profile.fields.map(field => field.id === id ? { ...field, value: content, manual: true, pendingRegeneration: false, status: 'ready', conflict: undefined, errorReason: undefined, updatedAt: nowText() } : field) };
}
// 来源冲突：用户选择采用的候选值，冲突解决后仍为 AI 总结，下次重新生成时更新
export function resolveProfileConflict(profile: KnowledgeProfile, id: string, value: string): KnowledgeProfile {
  return { ...profile, fields: profile.fields.map(field => field.id === id ? { ...field, value, sourceValue: value, status: 'ready', conflict: undefined, updatedAt: nowText() } : field) };
}
