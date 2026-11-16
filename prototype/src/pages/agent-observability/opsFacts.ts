// N13 智能体运营 v3：按天聚合的事实表（原型用确定性随机生成，正式版由聚合服务按天写入）
import {
  DATA_END_DATE, findAgent, findApp, mockOpsTenantsData, modelCost, versionOnDate,
} from './opsCatalog';
import type { AgentDailyStat, ModelDailyStat } from './opsTypes';

export const DATA_DAYS = 60;

// ── 确定性随机 ─────────────────────────────────────────────────
function hashSeed(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seeded(text: string) {
  let state = hashSeed(text);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export const ALL_DATES = Array.from({ length: DATA_DAYS }, (_, index) => shiftDate(DATA_END_DATE, index - (DATA_DAYS - 1)));

// ── 生成参数（仅原型使用）────────────────────────────────────────
interface AgentProfile {
  turnsPerSession?: number;
  callRate?: number;
  latencyMs: number;
  p95Factor: number;
  firstResponseMs: number;
  llmCallsPerInvocation: number;
  inputTokens: number;
  outputTokens: number;
  cacheRate: number;
  ttftMs: number;
  tpotMs: number;
  toolsPerInvocation: number;
  toolErrorRate: number;
  ragPerInvocation: number;
  ragHitRate: number;
  skillsPerInvocation: number;
  delegationsPerInvocation: number;
  errorRate: number;
  baseScore: number;
  evalRate: number;
}

const AGENT_PROFILES: Record<string, AgentProfile> = {
  cs_dialog: { turnsPerSession: 4.6, latencyMs: 3400, p95Factor: 2.3, firstResponseMs: 680, llmCallsPerInvocation: 2.4, inputTokens: 6800, outputTokens: 260, cacheRate: 0.32, ttftMs: 460, tpotMs: 32, toolsPerInvocation: 1.4, toolErrorRate: 0.014, ragPerInvocation: 0.64, ragHitRate: 0.86, skillsPerInvocation: 0.9, delegationsPerInvocation: 0.07, errorRate: 0.011, baseScore: 0.86, evalRate: 0.09 },
  cs_analysis: { callRate: 1, latencyMs: 1500, p95Factor: 1.9, firstResponseMs: 0, llmCallsPerInvocation: 1.2, inputTokens: 3200, outputTokens: 180, cacheRate: 0.4, ttftMs: 310, tpotMs: 18, toolsPerInvocation: 3, toolErrorRate: 0.004, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.004, baseScore: 0.9, evalRate: 0.05 },
  cs_solution: { callRate: 0.07, latencyMs: 7200, p95Factor: 2.1, firstResponseMs: 0, llmCallsPerInvocation: 2.1, inputTokens: 9200, outputTokens: 980, cacheRate: 0.18, ttftMs: 820, tpotMs: 41, toolsPerInvocation: 1.6, toolErrorRate: 0.03, ragPerInvocation: 1, ragHitRate: 0.78, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.022, baseScore: 0.8, evalRate: 0.2 },
  ops_planner: { turnsPerSession: 2.3, latencyMs: 31000, p95Factor: 1.9, firstResponseMs: 1200, llmCallsPerInvocation: 2.2, inputTokens: 5200, outputTokens: 520, cacheRate: 0.28, ttftMs: 520, tpotMs: 33, toolsPerInvocation: 2.1, toolErrorRate: 0.012, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 2.1, errorRate: 0.014, baseScore: 0.84, evalRate: 0.15 },
  ops_content: { callRate: 0.85, latencyMs: 12400, p95Factor: 1.8, firstResponseMs: 0, llmCallsPerInvocation: 1.6, inputTokens: 7400, outputTokens: 1650, cacheRate: 0.22, ttftMs: 540, tpotMs: 34, toolsPerInvocation: 1.5, toolErrorRate: 0.008, ragPerInvocation: 1, ragHitRate: 0.9, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.01, baseScore: 0.83, evalRate: 0.15 },
  ops_landing: { callRate: 0.42, latencyMs: 26000, p95Factor: 2, firstResponseMs: 0, llmCallsPerInvocation: 1.8, inputTokens: 9800, outputTokens: 4200, cacheRate: 0.2, ttftMs: 700, tpotMs: 28, toolsPerInvocation: 2.4, toolErrorRate: 0.02, ragPerInvocation: 0.6, ragHitRate: 0.92, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.018, baseScore: 0.81, evalRate: 0.15 },
  ops_review: { callRate: 0.9, latencyMs: 4300, p95Factor: 1.7, firstResponseMs: 0, llmCallsPerInvocation: 1.3, inputTokens: 4600, outputTokens: 240, cacheRate: 0.35, ttftMs: 290, tpotMs: 18, toolsPerInvocation: 2, toolErrorRate: 0.005, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.006, baseScore: 0.88, evalRate: 0.1 },
  geo_planner: { turnsPerSession: 1.6, latencyMs: 52000, p95Factor: 1.7, firstResponseMs: 1500, llmCallsPerInvocation: 2.2, inputTokens: 6200, outputTokens: 680, cacheRate: 0.3, ttftMs: 540, tpotMs: 33, toolsPerInvocation: 2.6, toolErrorRate: 0.01, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 1.8, errorRate: 0.02, baseScore: 0.83, evalRate: 0.3 },
  geo_crawler: { callRate: 0.9, latencyMs: 21000, p95Factor: 2.1, firstResponseMs: 0, llmCallsPerInvocation: 2.5, inputTokens: 14800, outputTokens: 900, cacheRate: 0.12, ttftMs: 330, tpotMs: 18, toolsPerInvocation: 9, toolErrorRate: 0.025, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.018, baseScore: 0.86, evalRate: 0.2 },
  geo_probe: { callRate: 0.95, latencyMs: 58000, p95Factor: 1.8, firstResponseMs: 0, llmCallsPerInvocation: 3, inputTokens: 18000, outputTokens: 1500, cacheRate: 0.2, ttftMs: 640, tpotMs: 27, toolsPerInvocation: 32, toolErrorRate: 0.035, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.025, baseScore: 0.82, evalRate: 0.2 },
  geo_advisor: { callRate: 0.85, latencyMs: 16000, p95Factor: 1.6, firstResponseMs: 0, llmCallsPerInvocation: 1.4, inputTokens: 9000, outputTokens: 2600, cacheRate: 0.25, ttftMs: 420, tpotMs: 24, toolsPerInvocation: 2, toolErrorRate: 0.005, ragPerInvocation: 0, ragHitRate: 0, skillsPerInvocation: 1, delegationsPerInvocation: 0, errorRate: 0.008, baseScore: 0.85, evalRate: 0.2 },
};

/** 每个租户应用实例的日均会话量 */
const BASE_SESSIONS: Record<string, number> = {
  'tenant_anvil:app_cs_pro': 340, 'tenant_anvil:app_ops': 38,
  'tenant_export:app_cs_pro': 820, 'tenant_export:app_ops': 92, 'tenant_export:app_geo': 38,
  'tenant_med:app_cs_pro': 210,
  'tenant_edu:app_cs_pro': 300, 'tenant_edu:app_ops': 24,
  'tenant_retail:app_ops': 120, 'tenant_retail:app_geo': 22,
};

interface TenantModifier { error: number; latency: number; ragHit: number; score: number; downvote: number }
const TENANT_MODIFIERS: Record<string, TenantModifier> = {
  tenant_anvil: { error: 1, latency: 1, ragHit: 0, score: 0, downvote: 1 },
  tenant_export: { error: 1.3, latency: 1.08, ragHit: -0.05, score: -0.02, downvote: 1.3 },
  tenant_med: { error: 2.6, latency: 1.25, ragHit: -0.17, score: -0.1, downvote: 2.5 },
  tenant_edu: { error: 0.8, latency: 0.95, ragHit: 0.03, score: 0.02, downvote: 0.8 },
  tenant_retail: { error: 1.1, latency: 1.15, ragHit: 0, score: -0.01, downvote: 1.1 },
};

/** 版本效果（相对基线的倍数 / 增量） */
const VERSION_EFFECTS: Record<string, { score: number; latency: number; tokens: number; cache: number; error: number }> = {
  'cs_dialog@v3.8.1': { score: 0.015, latency: 1.04, tokens: 1.06, cache: 0, error: 0.95 },
  'cs_dialog@v3.8.2': { score: 0.03, latency: 0.9, tokens: 0.86, cache: 0.18, error: 0.85 },
  'cs_analysis@v1.6.0': { score: -0.005, latency: 0.62, tokens: 1, cache: 0.05, error: 1 },
  'ops_landing@v1.9.0': { score: 0.01, latency: 0.82, tokens: 1.05, cache: 0, error: 0.9 },
  'geo_probe@v2.1.0': { score: 0.04, latency: 1.2, tokens: 1.35, cache: 0, error: 1.1 },
};

/** 事件：远航跨境 CRM 网关超时（11-09 ~ 11-10），瑞和医疗知识库下线一天（10-22） */
function incidentFactor(tenantId: string, agentId: string, date: string) {
  if (tenantId === 'tenant_export' && agentId === 'cs_dialog' && (date === '2026-11-09' || date === '2026-11-10')) return { error: 5.5, toolError: 7, latency: 1.6 };
  if (tenantId === 'tenant_med' && agentId === 'cs_dialog' && date === '2026-10-22') return { error: 2, toolError: 3, latency: 1.3 };
  if (tenantId === 'tenant_retail' && agentId === 'ops_landing' && date >= '2026-11-08') return { error: 1.8, toolError: 2.5, latency: 1.45 };
  if (agentId === 'geo_probe' && date >= '2026-11-11') return { error: 1.6, toolError: 2.2, latency: 1.15 };
  return { error: 1, toolError: 1, latency: 1 };
}

const OUTCOME_RATES: Record<string, Record<string, number>> = {
  app_cs_pro: { resolved: 0.72, handoff: 0.11, lead: 0.085 },
  app_ops: { adopted: 0.63, published: 0.47 },
  app_geo: { completed: 0.9, adopted: 0.42 },
};

function buildFacts() {
  const agentRows: AgentDailyStat[] = [];
  const modelRows: ModelDailyStat[] = [];

  for (const tenant of mockOpsTenantsData) {
    const modifier = TENANT_MODIFIERS[tenant.tenantId];
    for (const appId of tenant.appIds) {
      const app = findApp(appId);
      if (!app) continue;
      const baseSessions = BASE_SESSIONS[`${tenant.tenantId}:${appId}`] ?? 50;
      ALL_DATES.forEach((date, dayIndex) => {
        const random = seeded(`${tenant.tenantId}:${appId}:${date}`);
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
        const weekdayFactor = weekday === 0 || weekday === 6 ? 0.66 : 1;
        const growth = 0.88 + (0.22 * dayIndex) / (DATA_DAYS - 1);
        const sessions = Math.max(1, Math.round(baseSessions * weekdayFactor * growth * (0.9 + random() * 0.2)));
        const entryProfile = AGENT_PROFILES[app.entryAgentId];
        const entryInvocations = Math.round(sessions * (entryProfile.turnsPerSession ?? 1) * (0.94 + random() * 0.12));

        for (const agentId of app.agentIds) {
          const agent = findAgent(agentId);
          const profile = AGENT_PROFILES[agentId];
          if (!agent || !profile) continue;
          const version = versionOnDate(agentId, date);
          const effect = VERSION_EFFECTS[`${agentId}@${version.version}`] ?? { score: 0, latency: 1, tokens: 1, cache: 0, error: 1 };
          const incident = incidentFactor(tenant.tenantId, agentId, date);
          const isEntry = agent.role === 'main';
          const invocations = isEntry ? entryInvocations : Math.max(0, Math.round(entryInvocations * (profile.callRate ?? 0) * (0.9 + random() * 0.2)));
          if (invocations === 0) continue;

          const errors = Math.round(invocations * profile.errorRate * modifier.error * effect.error * incident.error * (0.8 + random() * 0.4));
          const latency = profile.latencyMs * modifier.latency * effect.latency * incident.latency * (0.93 + random() * 0.14);
          const toolCalls = Math.round(invocations * profile.toolsPerInvocation);
          const ragCalls = Math.round(invocations * profile.ragPerInvocation);
          const ragHitRate = Math.min(0.98, Math.max(0.4, profile.ragHitRate + (profile.ragPerInvocation > 0 ? modifier.ragHit : 0) + (random() - 0.5) * 0.04));
          const evaluated = Math.max(1, Math.round(invocations * profile.evalRate));
          const score = Math.min(0.98, Math.max(0.4, profile.baseScore + modifier.score + effect.score - (incident.error > 1 ? 0.06 : 0) + (random() - 0.5) * 0.03));
          const llmCalls = Math.round(invocations * profile.llmCallsPerInvocation);
          const delegations = Math.round(invocations * profile.delegationsPerInvocation);
          const outcomes: Record<string, number> = {};
          if (isEntry) {
            Object.entries(OUTCOME_RATES[appId] ?? {}).forEach(([key, rate]) => {
              const adjust = key === 'handoff' ? 1 / Math.max(0.6, 1 + modifier.score * 3) : 1 + modifier.score * 2;
              outcomes[key] = Math.round(sessions * rate * adjust * (0.94 + random() * 0.12));
            });
          }

          agentRows.push({
            date, tenantId: tenant.tenantId, appId, agentId, version: version.version,
            invocations,
            sessions: isEntry ? sessions : 0,
            users: isEntry ? Math.round(sessions * 0.84) : 0,
            errors,
            timeouts: Math.round(errors * 0.35 * (incident.error > 1 ? 1.8 : 1)),
            latencyMsSum: Math.round(latency * invocations),
            p95Ms: Math.round(latency * profile.p95Factor),
            firstResponseMsSum: Math.round(profile.firstResponseMs * modifier.latency * incident.latency * invocations),
            llmCalls,
            toolCalls,
            toolErrors: Math.round(toolCalls * profile.toolErrorRate * modifier.error * incident.toolError * (0.8 + random() * 0.4)),
            ragCalls,
            ragHits: Math.round(ragCalls * ragHitRate),
            skillLoads: Math.round(invocations * profile.skillsPerInvocation),
            delegations,
            delegationErrors: Math.round(delegations * 0.012 * modifier.error),
            upvotes: isEntry ? Math.round(sessions * 0.12 * (1 + modifier.score)) : 0,
            downvotes: isEntry ? Math.round(sessions * 0.021 * modifier.downvote * (incident.error > 1 ? 2.2 : 1)) : 0,
            evaluated,
            scoreSum: evaluated * score,
            riskTraces: Math.round(evaluated * Math.max(0.01, (0.9 - score) * 0.5) + errors * 0.25),
            outcomes,
          });

          const inputTokens = Math.round(invocations * profile.inputTokens * effect.tokens * (0.95 + random() * 0.1));
          const outputTokens = Math.round(invocations * profile.outputTokens * (0.94 + random() * 0.12));
          const cachedTokens = Math.round(inputTokens * Math.min(0.85, profile.cacheRate + effect.cache));
          const modelLatency = (latency / Math.max(1, profile.llmCallsPerInvocation)) * 0.7;
          modelRows.push({
            date, tenantId: tenant.tenantId, appId, agentId, modelId: version.modelId,
            calls: llmCalls,
            errors: Math.round(errors * 0.3),
            latencyMsSum: Math.round(modelLatency * llmCalls),
            ttftMsSum: Math.round(profile.ttftMs * incident.latency * llmCalls),
            tpotMsSum: Math.round(profile.tpotMs * llmCalls),
            inputTokens, outputTokens, cachedTokens,
            cost: modelCost(version.modelId, inputTokens, outputTokens, cachedTokens),
          });

          if (ragCalls > 0) {
            const embedTokens = ragCalls * 46;
            modelRows.push({
              date, tenantId: tenant.tenantId, appId, agentId, modelId: 'text-embedding-v4',
              calls: ragCalls, errors: 0, latencyMsSum: ragCalls * 62, ttftMsSum: 0, tpotMsSum: 0,
              inputTokens: embedTokens, outputTokens: 0, cachedTokens: 0,
              cost: modelCost('text-embedding-v4', embedTokens, 0, 0),
            });
          }
        }
      });
    }
  }
  return { agentRows, modelRows };
}

const facts = buildFacts();

// DataSlot: 智能体按天聚合指标 [GET] /api/platform/agent-ops/stats/agents/daily
export const mockAgentDailyStatsData: AgentDailyStat[] = facts.agentRows;

// DataSlot: 模型按天聚合用量与成本 [GET] /api/platform/agent-ops/stats/models/daily
export const mockModelDailyStatsData: ModelDailyStat[] = facts.modelRows;
