import React, { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, Activity, Terminal, Key, RefreshCw, Search, XCircle, Copy, Check, LogOut } from 'lucide-react';
import { api } from './api';
import type { ApiKey, AnalyticsData, LogsData, RiskCheckLog, ToolCallLog } from './api';

type Tab = 'dashboard' | 'logs' | 'keys';

interface Props {
  token: string;
  email: string;
  onLogout: () => void;
}

function RiskBadge({ value }: { value: string }) {
  const map: Record<string, string> = { safe: 'badge-allow', low: 'badge-allow', low_risk: 'badge-allow', medium: 'badge-preview', medium_risk: 'badge-preview', high: 'badge-review', high_risk: 'badge-review' };
  return <span className={`badge ${map[value] ?? 'badge-allow'}`}>{value.replace('_', ' ')}</span>;
}

function DecisionBadge({ value }: { value: string }) {
  const cls = value === 'allow' ? 'badge-allow' : value === 'block' || value === 'denied' ? 'badge-review' : 'badge-preview';
  return <span className={`badge ${cls}`}>{value}</span>;
}

export default function Dashboard({ token, email, onLogout }: Props) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [logs, setLogs] = useState<LogsData>({ risk_checks: [], tool_calls: [] });
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyRaw, setNewKeyRaw] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [project, setProject] = useState('');
  const [session, setSession] = useState('');
  const [search, setSearch] = useState('');
  const [logType, setLogType] = useState<'all' | 'risk_checks' | 'tool_calls'>('all');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState('');
  const [keyLoading, setKeyLoading] = useState(false);
  const [keyError, setKeyError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [a, l] = await Promise.all([
        api.getAnalytics(token, project || undefined),
        api.getLogs(token, project || undefined, session || undefined),
      ]);
      setAnalytics(a);
      setLogs(l);
      setLastRefreshed(new Date().toLocaleTimeString());
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, [token, project, session]);

  const loadKeys = useCallback(async () => {
    try { setApiKeys(await api.listApiKeys(token)); }
    catch { /* silent */ }
  }, [token]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { if (tab === 'keys') loadKeys(); }, [tab, loadKeys]);

  const combined = [
    ...logs.risk_checks.map(r => ({ ...r, _type: 'risk' as const, decision: r.decision, risk_score: r.risk_score, risk_category: r.risk_category })),
    ...logs.tool_calls.map(t => ({ ...t, _type: 'call' as const, decision: t.governance_decision, risk_score: t.risk_score, risk_category: t.risk_category })),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const filtered = combined.filter(log => {
    if (logType === 'risk_checks' && log._type !== 'risk') return false;
    if (logType === 'tool_calls' && log._type !== 'call') return false;
    if (search) {
      const q = search.toLowerCase();
      return log.tool_name.toLowerCase().includes(q) || log.agent_name.toLowerCase().includes(q) || log.session_id.toLowerCase().includes(q);
    }
    return true;
  });

  const generateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    setKeyLoading(true); setKeyError('');
    try {
      const data = await api.createApiKey(newKeyName.trim(), token);
      setNewKeyRaw(data.api_key);
      setNewKeyName('');
      await loadKeys();
    } catch (e: any) { setKeyError(e.message); }
    finally { setKeyLoading(false); }
  };

  const copyKey = () => {
    navigator.clipboard.writeText(newKeyRaw);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const maxTools = analytics?.top_tools.length ? Math.max(...analytics.top_tools.map(t => Object.values(t)[0])) : 1;

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">🛡️</div>
          <span className="brand-text">Governance AI</span>
        </div>

        <nav className="nav-menu">
          {(['dashboard', 'logs', 'keys'] as Tab[]).map(t => (
            <div key={t} className={`nav-item ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t === 'dashboard' && <Activity size={18} />}
              {t === 'logs' && <Terminal size={18} />}
              {t === 'keys' && <Key size={18} />}
              {t === 'dashboard' ? 'Dashboard' : t === 'logs' ? 'Logs Explorer' : 'API Keys'}
            </div>
          ))}
        </nav>

        <div className="settings-card" style={{ marginTop: 'auto' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>Signed in as</div>
          <div style={{ fontSize: 14, wordBreak: 'break-all', marginBottom: 12 }}>{email}</div>
          <button onClick={onLogout} style={{ width: '100%', padding: '8px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 14 }}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="main-content">
        <header className="header-row">
          <div className="header-title">
            <h1>{tab === 'dashboard' ? 'Security Overview' : tab === 'logs' ? 'Logs Explorer' : 'API Key Management'}</h1>
            <p>{tab === 'dashboard' ? 'Real-time AI agent tool interception & risk metrics' : tab === 'logs' ? 'Browse and filter raw agent execution records' : 'Provision hashed credentials for your SDK integrations'}</p>
          </div>
          {tab !== 'keys' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {lastRefreshed && <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Refreshed {lastRefreshed}</span>}
              <button onClick={loadData} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>
          )}
        </header>

        {error && (
          <div style={{ background: 'var(--status-review-bg)', border: '1px solid var(--status-review)', borderRadius: 12, padding: 16, marginBottom: 24, fontSize: 14 }}>
            ⚠️ <strong>Error:</strong> {error}
          </div>
        )}

        {/* ── DASHBOARD TAB ── */}
        {tab === 'dashboard' && (
          <>
            <div style={{ marginBottom: 16, display: 'flex', gap: 12 }}>
              <select className="filter-select" style={{ flex: 1 }} value={project} onChange={e => setProject(e.target.value)}>
                <option value="">All Projects</option>
                {analytics?.projects.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            <div className="metrics-grid">
              {[
                { label: 'Risk Checks', value: analytics?.metrics.total_risk_checks ?? 0, icon: <ShieldAlert size={16} className="text-warning" /> },
                { label: 'Tool Executions', value: analytics?.metrics.total_tool_calls ?? 0, icon: <Activity size={16} className="text-success" /> },
                { label: 'Blocked Rate', value: `${analytics?.metrics.blocked_rate ?? 0}%`, icon: <XCircle size={16} className="text-danger" /> },
                { label: 'Avg Latency', value: `${analytics?.metrics.avg_latency_ms ?? 0} ms`, icon: <Activity size={16} style={{ color: 'var(--color-secondary)' }} /> },
              ].map(m => (
                <div key={m.label} className="card metric-card">
                  <div className="metric-header"><span className="metric-title">{m.label}</span>{m.icon}</div>
                  <span className="metric-value">{m.value}</span>
                </div>
              ))}
            </div>

            <div className="analytics-grid">
              <div className="card">
                <h3 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 600 }}>Top Executed Tools</h3>
                <div className="chart-container">
                  {!analytics?.top_tools.length
                    ? <div style={{ color: 'var(--text-muted)', margin: 'auto' }}>No tool logs recorded.</div>
                    : analytics.top_tools.map((item, i) => {
                      const name = Object.keys(item)[0], count = Object.values(item)[0];
                      return (
                        <div key={i} className="bar-row">
                          <span className="bar-label">{name}</span>
                          <div className="bar-track"><div className="bar-fill" style={{ width: `${maxTools > 0 ? (count / maxTools) * 100 : 0}%` }} /></div>
                          <span className="bar-value">{count}</span>
                        </div>
                      );
                    })}
                </div>
              </div>
              <div className="card">
                <h3 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 600 }}>Risk Distribution</h3>
                <div className="legend-grid">
                  {!analytics || !Object.keys(analytics.risk_distribution).length
                    ? <div style={{ color: 'var(--text-muted)' }}>No data yet.</div>
                    : Object.entries(analytics.risk_distribution).map(([cat, cnt]) => {
                      const color = cat.includes('safe') || cat.includes('low') ? 'var(--status-allow)' : cat.includes('medium') ? 'var(--status-preview)' : 'var(--status-review)';
                      return (
                        <div key={cat} className="legend-item">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="legend-color" style={{ backgroundColor: color }} /><span style={{ fontSize: 14, textTransform: 'capitalize' }}>{cat.replace(/_/g, ' ')}</span></div>
                          <span className="font-mono" style={{ fontWeight: 600 }}>{cnt}</span>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>

            <div className="card">
              <h3 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 600 }}>Recent Activity</h3>
              <div className="table-container">
                <table className="data-table">
                  <thead><tr><th>Time</th><th>Project</th><th>Agent</th><th>Tool</th><th>Type</th><th>Risk</th><th>Decision</th></tr></thead>
                  <tbody>
                    {combined.slice(0, 10).map((log, i) => (
                      <tr key={i}>
                        <td className="font-mono">{new Date(log.timestamp).toLocaleTimeString()}</td>
                        <td>{log.project_name}</td>
                        <td>{log.agent_name}</td>
                        <td className="font-mono" style={{ fontWeight: 600 }}>{log.tool_name}</td>
                        <td><span style={{ fontSize: 12, color: log._type === 'risk' ? 'var(--color-secondary)' : 'var(--color-primary)' }}>{log._type === 'risk' ? 'Pre-Check' : 'Execution'}</span></td>
                        <td><RiskBadge value={log.risk_category} /></td>
                        <td><DecisionBadge value={log.decision} /></td>
                      </tr>
                    ))}
                    {combined.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No logs yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ── LOGS TAB ── */}
        {tab === 'logs' && (
          <div className="card">
            <div className="filters-panel">
              <div className="filter-group">
                <span className="filter-label">Project</span>
                <select className="filter-select" value={project} onChange={e => setProject(e.target.value)}>
                  <option value="">All Projects</option>
                  {analytics?.projects.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div className="filter-group">
                <span className="filter-label">Session ID</span>
                <input className="filter-select" placeholder="Filter by session…" value={session} onChange={e => setSession(e.target.value)} />
              </div>
              <div className="filter-group">
                <span className="filter-label">Type</span>
                <select className="filter-select" value={logType} onChange={e => setLogType(e.target.value as any)}>
                  <option value="all">All Events</option>
                  <option value="risk_checks">Pre-Checks</option>
                  <option value="tool_calls">Executions</option>
                </select>
              </div>
              <div className="filter-group" style={{ flexGrow: 2 }}>
                <span className="filter-label">Search</span>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }} />
                  <input className="filter-select" style={{ paddingLeft: 36, width: '100%', boxSizing: 'border-box' }} placeholder="Tool, agent, session…" value={search} onChange={e => setSearch(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead><tr><th>Timestamp</th><th>Project</th><th>Agent</th><th>Tool</th><th>Type</th><th>Risk</th><th>Decision</th><th>Latency</th></tr></thead>
                <tbody>
                  {filtered.map((log, i) => (
                    <React.Fragment key={i}>
                      <tr style={{ cursor: 'pointer' }} onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}>
                        <td className="font-mono" style={{ fontSize: 13 }}>{new Date(log.timestamp).toLocaleString()}</td>
                        <td>{log.project_name}</td>
                        <td>{log.agent_name}</td>
                        <td className="font-mono" style={{ fontWeight: 600 }}>{log.tool_name}</td>
                        <td><span style={{ fontSize: 12, color: log._type === 'risk' ? 'var(--color-secondary)' : 'var(--color-primary)' }}>{log._type === 'risk' ? 'Pre-Check' : 'Execution'}</span></td>
                        <td><RiskBadge value={log.risk_category} /></td>
                        <td><DecisionBadge value={log.decision} /></td>
                        <td className="font-mono">{log._type === 'call' ? `${(log as ToolCallLog).duration_ms} ms` : '—'}</td>
                      </tr>
                      {expandedIdx === i && (
                        <tr>
                          <td colSpan={8} style={{ background: 'rgba(0,0,0,0.3)', padding: '16px 24px' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, fontSize: 13 }}>
                              <div>
                                <div style={{ color: 'var(--text-muted)', marginBottom: 6 }}>Arguments</div>
                                <pre style={{ margin: 0, padding: 12, background: '#12141c', border: '1px solid var(--border-subtle)', borderRadius: 6, overflow: 'auto', maxHeight: 180, fontFamily: 'var(--font-mono)', fontSize: 12 }}>{JSON.stringify(log.arguments, null, 2)}</pre>
                              </div>
                              <div>
                                <div style={{ color: 'var(--text-muted)', marginBottom: 6 }}>{log._type === 'risk' ? 'Reason' : 'Output / Error'}</div>
                                <pre style={{ margin: 0, padding: 12, background: '#12141c', border: '1px solid var(--border-subtle)', borderRadius: 6, overflow: 'auto', maxHeight: 180, fontFamily: 'var(--font-mono)', fontSize: 12, color: (log as any).error ? 'var(--status-review)' : 'var(--text-primary)' }}>
                                  {log._type === 'risk' ? (log as RiskCheckLog).reason : ((log as ToolCallLog).error || (log as ToolCallLog).output)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                  {filtered.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No matching logs.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── API KEYS TAB ── */}
        {tab === 'keys' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <div className="card">
              <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>Generate API Key</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 20 }}>Keys are stored as SHA-256 hashes. Copy the raw key now — it won't be shown again.</p>

              {keyError && <div style={{ background: 'var(--status-review-bg)', border: '1px solid var(--status-review)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 14 }}>{keyError}</div>}

              <form onSubmit={generateKey}>
                <div className="field">
                  <label>Key Name / Description</label>
                  <input value={newKeyName} onChange={e => setNewKeyName(e.target.value)} required placeholder="e.g. Production LangGraph Agent" />
                </div>
                <button type="submit" className="btn-primary" disabled={keyLoading}>{keyLoading ? 'Generating…' : 'Generate Key'}</button>
              </form>

              {newKeyRaw && (
                <div style={{ marginTop: 20, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 10, padding: 16 }}>
                  <div style={{ fontSize: 13, color: 'var(--status-allow)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>⚠️ Copy this now — it won't be shown again</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <code style={{ flex: 1, background: 'rgba(0,0,0,0.4)', padding: '10px 12px', borderRadius: 6, fontSize: 13, wordBreak: 'break-all' }}>{newKeyRaw}</code>
                    <button onClick={copyKey} style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid var(--border-subtle)', borderRadius: 6, color: copied ? 'var(--status-allow)' : 'var(--text-primary)', padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, whiteSpace: 'nowrap' }}>
                      {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0, fontSize: 18 }}>Active API Keys</h3>
                <button onClick={loadKeys} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><RefreshCw size={16} /></button>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead><tr><th>Name</th><th>Preview</th><th>Created</th></tr></thead>
                  <tbody>
                    {apiKeys.map(k => (
                      <tr key={k.id}>
                        <td style={{ fontWeight: 500 }}>{k.name}</td>
                        <td className="font-mono" style={{ fontSize: 13 }}>{k.key_preview}</td>
                        <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>{new Date(k.created_at).toLocaleDateString()}</td>
                      </tr>
                    ))}
                    {apiKeys.length === 0 && <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No keys yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
