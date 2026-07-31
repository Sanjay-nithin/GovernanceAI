const apiBaseUrl = import.meta.env.VITE_API_URL || '';
const BASE = `${apiBaseUrl.replace(/\/$/, '')}/api/v1`;

export interface ApiKey {
  id: number;
  name: string;
  key_preview: string;
  created_at: string;
}

export interface AnalyticsData {
  metrics: { total_risk_checks: number; total_tool_calls: number; blocked_rate: number; avg_latency_ms: number };
  risk_distribution: Record<string, number>;
  top_tools: Array<Record<string, number>>;
  projects: string[];
}

export interface LogsData {
  risk_checks: RiskCheckLog[];
  tool_calls: ToolCallLog[];
}

export interface RiskCheckLog {
  timestamp: string; project_name: string; tool_name: string;
  arguments: any; risk_score: number; risk_category: string;
  decision: string; reason: string; session_id: string;
  agent_name: string; caller: string;
}

export interface ToolCallLog {
  timestamp: string; project_name: string; tool_name: string;
  arguments: any; output: string; error: string; status: string;
  duration_ms: number; risk_score: number; risk_category: string;
  governance_decision: string; session_id: string; agent_name: string; caller: string;
}

async function request<T>(path: string, opts: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers as any) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(BASE + path, { ...opts, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data as T;
}

export const api = {
  register: (email: string, password: string) =>
    request<any>('/register', { method: 'POST', body: JSON.stringify({ email, password }) }),

  login: (email: string, password: string) =>
    request<{ access_token: string; user?: any }>('/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  createApiKey: (name: string, token: string) =>
    request<{ id: number; api_key: string; name: string; key_preview: string }>('/api-keys', { method: 'POST', body: JSON.stringify({ name }) }, token),

  listApiKeys: (token: string) =>
    request<ApiKey[]>('/api-keys', {}, token),

  getLogs: (token: string, project?: string, session?: string, limit = 150) => {
    const p = new URLSearchParams({ limit: String(limit) });
    if (project) p.append('project_name', project);
    if (session) p.append('session_id', session);
    return request<LogsData>(`/logs?${p}`, {}, token);
  },

  getAnalytics: (token: string, project?: string) => {
    const p = project ? `?project_name=${encodeURIComponent(project)}` : '';
    return request<AnalyticsData>(`/analytics${p}`, {}, token);
  },
};
