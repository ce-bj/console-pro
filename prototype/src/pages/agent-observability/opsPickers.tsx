// N13 智能体运营 v3：大列表选择与分页（租户数量多，不用下拉全量展示）
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { mockOpsTenantsData } from './opsCatalog';
import { handleSearchTenants } from './opsActions';
import type { TenantInfo } from './opsTypes';

/** 候选最多展示条数；超出时提示继续输入缩小范围（与接口 limit 一致） */
export const PICKER_LIMIT = 20;
export const PAGE_SIZE_OPTIONS = [10, 20, 50];

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, '');

/** 子序列匹配：关键字的每个字符按顺序出现在文本中即命中（如“远跨”命中“远航跨境”） */
function isSubsequence(query: string, text: string) {
  let index = 0;
  for (const char of text) if (char === query[index]) index += 1;
  return index === query.length;
}

/**
 * 模糊匹配打分：名称前缀 > 名称包含 > 编码 / 行业 / 负责人包含 > 名称子序列；0 为不匹配。
 * 正式环境由搜索接口完成（另支持拼音全拼与首字母），前端仅做同样规则的本地过滤。
 */
export function fuzzyScore(keyword: string, fields: { primary: string; secondary?: (string | undefined)[] }) {
  const query = normalize(keyword);
  if (!query) return 1;
  const primary = normalize(fields.primary);
  if (primary.startsWith(query)) return 100;
  if (primary.includes(query)) return 80;
  if ((fields.secondary ?? []).some((item) => item && normalize(item).includes(query))) return 60;
  if (isSubsequence(query, primary)) return 40;
  return 0;
}

export function filterTenants(keyword: string, tenants: TenantInfo[] = mockOpsTenantsData) {
  return tenants
    .map((tenant) => ({ tenant, score: fuzzyScore(keyword, { primary: tenant.tenantName, secondary: [tenant.tenantId, tenant.industry, tenant.customerOwner] }) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.tenant.tenantName.localeCompare(b.tenant.tenantName, 'zh-CN'))
    .map((item) => item.tenant);
}

function Highlight({ text, keyword }: { text: string; keyword: string }) {
  const index = keyword.trim() ? text.toLowerCase().indexOf(keyword.trim().toLowerCase()) : -1;
  if (index < 0) return <>{text}</>;
  const end = index + keyword.trim().length;
  return <>{text.slice(0, index)}<mark className="rounded-sm bg-amber-100 px-0 text-inherit">{text.slice(index, end)}</mark>{text.slice(end)}</>;
}

/**
 * 租户选择器：输入关键字模糊搜索（名称 / 编码 / 行业 / 客户成功负责人），键盘上下选择、回车确认、Esc 关闭。
 * value 为空表示“全部租户”；allowAll=false 时必须选择一个租户（如告警规则表单）。
 */
export function TenantPicker({ value, onChange, tenants, allowAll = true, allLabel = '全部租户', optionPrefix = '', placeholder = '搜索租户名称 / 编码 / 行业', className = 'w-52', extraOption, showAllCount = true }: {
  value: string | null | undefined;
  onChange: (tenantId: string | null) => void;
  /** 候选范围，默认全部租户；应用 / 智能体详情传入已开通该应用的租户 */
  tenants?: TenantInfo[];
  allowAll?: boolean;
  allLabel?: string;
  optionPrefix?: string;
  placeholder?: string;
  className?: string;
  /** 置顶的额外选项（如查看视角中的“平台管理员”），value 固定为 null */
  extraOption?: ReactNode;
  /** “全部”选项后是否显示租户数 */
  showAllCount?: boolean;
}) {
  const pool = tenants ?? mockOpsTenantsData;
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [active, setActive] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const matched = useMemo(() => filterTenants(keyword, pool), [keyword, pool]);
  const shown = matched.slice(0, PICKER_LIMIT);
  const showAll = allowAll && !keyword.trim();
  const options: (string | null)[] = [...(showAll ? [null] : []), ...shown.map((tenant) => tenant.tenantId)];
  const selected = value ? pool.find((tenant) => tenant.tenantId === value) ?? mockOpsTenantsData.find((tenant) => tenant.tenantId === value) : undefined;

  useEffect(() => {
    if (!open) return undefined;
    const place = () => triggerRef.current && setRect(triggerRef.current.getBoundingClientRect());
    place();
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);

  // 面板在拿到触发器位置后才渲染，此时再聚焦搜索框
  useEffect(() => { if (open && rect) inputRef.current?.focus(); }, [open, rect !== null]);

  function search(next: string) {
    setKeyword(next);
    setActive(0);
    if (next.trim()) handleSearchTenants({ keyword: next.trim(), appId: undefined, limit: PICKER_LIMIT });
  }

  function choose(tenantId: string | null) {
    onChange(tenantId);
    setOpen(false);
    setKeyword('');
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive((index) => Math.min(options.length - 1, index + 1)); }
    if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(0, index - 1)); }
    if (event.key === 'Enter' && options[active] !== undefined) { event.preventDefault(); choose(options[active]); }
    if (event.key === 'Escape') setOpen(false);
  }

  const width = Math.max(rect?.width ?? 0, 280);
  const left = rect ? Math.min(rect.left, window.innerWidth - width - 8) : 0;
  const below = rect ? window.innerHeight - rect.bottom > 340 : true;

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setOpen((current) => !current)} className={`flex h-8 items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 text-left text-xs text-slate-800 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-200 ${className}`} aria-haspopup="listbox" aria-expanded={open}>
        <span className="truncate">{selected ? `${optionPrefix}${selected.tenantName}` : (allowAll ? allLabel : <span className="text-slate-400">选择租户</span>)}</span>
        <span className="flex shrink-0 items-center gap-1">
          {selected && allowAll && <span role="button" tabIndex={-1} className="px-0.5 text-sm leading-none text-slate-400 hover:text-slate-700" onClick={(event) => { event.stopPropagation(); choose(null); }} aria-label="清除租户筛选">×</span>}
          <span className="text-[10px] text-slate-400">▾</span>
        </span>
      </button>
      {open && rect && createPortal(
        <div ref={panelRef} role="listbox" className="fixed z-[80] rounded-md border border-slate-200 bg-white shadow-lg" style={{ left, width, ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }) }} onKeyDown={onKeyDown}>
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
            <span className="text-xs text-slate-400">⌕</span>
            <input ref={inputRef} autoFocus value={keyword} onChange={(event) => search(event.target.value)} placeholder={placeholder} className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400" />
          </div>
          {extraOption && !keyword.trim() && <div className="border-b border-slate-100 p-1">{extraOption}</div>}
          <div className="max-h-72 overflow-y-auto p-1">
            {options.length === 0 && <div className="px-3 py-6 text-center text-xs text-slate-400">没有匹配“{keyword}”的租户</div>}
            {options.map((tenantId, index) => {
              const tenant = tenantId ? pool.find((item) => item.tenantId === tenantId) : undefined;
              const isSelected = (tenantId ?? null) === (value ?? null);
              return (
                <button key={tenantId ?? 'all'} type="button" role="option" aria-selected={isSelected} onMouseEnter={() => setActive(index)} onClick={() => choose(tenantId)} className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs ${index === active ? 'bg-blue-50' : ''}`}>
                  <span className={`w-3.5 shrink-0 text-center ${isSelected ? 'text-blue-600' : 'text-transparent'}`}>✓</span>
                  {tenant ? (
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800">{optionPrefix}<Highlight text={tenant.tenantName} keyword={keyword} /></span>
                      <span className="block truncate text-[11px] text-slate-400"><Highlight text={tenant.tenantId} keyword={keyword} /> · <Highlight text={tenant.industry} keyword={keyword} /> · {tenant.customerOwner}</span>
                    </span>
                  ) : <span className="font-medium text-slate-800">{allLabel}{showAllCount ? `（${pool.length}）` : ''}</span>}
                </button>
              );
            })}
          </div>
          <div className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-400">
            {matched.length > PICKER_LIMIT ? `匹配 ${matched.length} 个，仅显示前 ${PICKER_LIMIT} 个，请继续输入缩小范围` : `${keyword.trim() ? '匹配' : '共'} ${matched.length} 个租户 · ↑↓ 选择，回车确认`}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

/** 前端分页（原型）；正式环境由接口分页，参数 page / pageSize */
export function usePaged<T>(rows: T[], initialSize = 10, resetKey = '') {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialSize);
  useEffect(() => setPage(1), [resetKey, pageSize]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount);
  return {
    rows: rows.slice((current - 1) * pageSize, current * pageSize),
    pager: <Pager total={rows.length} page={current} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize} />,
  };
}

export function Pager({ total, page, pageSize, onPage, onPageSize }: { total: number; page: number; pageSize: number; onPage: (page: number) => void; onPageSize: (size: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  if (total <= PAGE_SIZE_OPTIONS[0]) return <div className="border-t border-slate-100 px-4 py-2 text-right text-[11px] text-slate-400">共 {total} 条</div>;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
      <span>共 {total} 条</span>
      <select value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))} className="h-7 rounded border border-slate-200 bg-white px-1 text-xs">{PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size} 条/页</option>)}</select>
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</Button>
      <span>{page} / {pageCount}</span>
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>下一页</Button>
    </div>
  );
}
