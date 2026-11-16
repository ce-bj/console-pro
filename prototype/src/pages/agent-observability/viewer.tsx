// N13 智能体运营：查看视角（平台管理员 / 租户）。租户视角使用同一套页面，按固定规则隐藏租户维度与平台内部字段。
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { RangeKey, ViewerRole } from './opsTypes';

export interface ViewerState {
  role: ViewerRole;
  tenantId: string;
  range: RangeKey;
}

interface ViewerContextValue {
  viewer: ViewerState;
  setViewer: (next: Partial<ViewerState>) => void;
  isPlatform: boolean;
  /** 数据范围：平台为 null（全部租户），租户视角为当前租户 */
  tenantScope: string[] | null;
}

/** 租户视角的固定可见规则（不提供配置） */
export const TENANT_VIEW_RULES = {
  visible: [
    '本租户已开通的应用及其全部智能体（主 / 子 / 后台）的运行、质量、Token 用量与模型',
    '本租户的会话、Trace 与调用链（平台系统提示词正文除外）',
    '本租户的问题样本：人工质检、补充知识库、反馈为 Bad case',
    '本租户 Bad case 的修复版本与回归结果',
    '应用和智能体的版本号、发布时间与变更说明',
    '本租户范围内的告警规则与事件',
  ],
  hidden: [
    '其他租户、租户列表、租户维度切换与跨租户排行',
    '成本金额与模型单价（以 Token 用量代替）',
    'Prompt / Skill 正文、版本 Diff 与资产编辑',
    '评测与实验、发布门禁明细',
    '仅平台可见的行业知识名称与正文',
    '全平台、模型级告警规则与事件',
  ],
};

const STORAGE_KEY = 'n13-viewer';
const DEFAULT_VIEWER: ViewerState = { role: 'platform', tenantId: 'tenant_anvil', range: '7d' };

function readStored(): ViewerState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VIEWER;
    const parsed = JSON.parse(raw) as Partial<ViewerState>;
    return {
      role: parsed.role === 'tenant' ? 'tenant' : 'platform',
      tenantId: typeof parsed.tenantId === 'string' ? parsed.tenantId : DEFAULT_VIEWER.tenantId,
      range: parsed.range === '30d' ? '30d' : '7d',
    };
  } catch {
    return DEFAULT_VIEWER;
  }
}

const ViewerContext = createContext<ViewerContextValue | null>(null);

export function ViewerProvider({ children }: { children: ReactNode }) {
  const [viewer, setState] = useState<ViewerState>(readStored);
  const value = useMemo<ViewerContextValue>(() => ({
    viewer,
    setViewer: (next) => setState((current) => {
      const merged = { ...current, ...next };
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(merged)); } catch { /* 存储不可用时仅保留内存状态 */ }
      return merged;
    }),
    isPlatform: viewer.role === 'platform',
    tenantScope: viewer.role === 'platform' ? null : [viewer.tenantId],
  }), [viewer]);
  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>;
}

export function useViewer() {
  const value = useContext(ViewerContext);
  if (!value) throw new Error('useViewer must be used inside ViewerProvider');
  return value;
}
