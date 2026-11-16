// 旧版 N13 深链（/tenants/:tenantId/agents/:agentId/...）重定向到 v3 路由
import { Navigate, useParams } from 'react-router-dom';
import { OPS_BASE } from './opsUi';

const LEGACY_AGENT_MAP: Record<string, { appId: string; agentId: string }> = {
  agent_anvil_cs_cn: { appId: 'app_cs_pro', agentId: 'cs_dialog' },
  agent_anvil_solution: { appId: 'app_cs_pro', agentId: 'cs_solution' },
  agent_anvil_ops: { appId: 'app_ops', agentId: 'ops_planner' },
  agent_export_cs_eu: { appId: 'app_cs_pro', agentId: 'cs_dialog' },
  agent_med_triage: { appId: 'app_cs_pro', agentId: 'cs_dialog' },
  agent_edu_admission: { appId: 'app_cs_pro', agentId: 'cs_dialog' },
};

export default function LegacyRedirect({ target }: { target: 'agent' | 'session' | 'trace' | 'issues' | 'alerts' }) {
  const { tenantId = '', agentId = '', sessionId = '', traceId = '' } = useParams();
  if (target === 'trace') return <Navigate to={`${OPS_BASE}/traces/${traceId}`} replace />;
  if (target === 'session') return <Navigate to={`${OPS_BASE}/sessions/${sessionId}`} replace />;
  if (target === 'issues') return <Navigate to={`${OPS_BASE}/quality/issues?tenant=${tenantId}`} replace />;
  if (target === 'alerts') return <Navigate to={`${OPS_BASE}/alerts`} replace />;
  const mapped = LEGACY_AGENT_MAP[agentId];
  return <Navigate to={mapped ? `${OPS_BASE}/apps/${mapped.appId}/agents/${mapped.agentId}?tenant=${tenantId}` : `${OPS_BASE}/tenants/${tenantId}`} replace />;
}
