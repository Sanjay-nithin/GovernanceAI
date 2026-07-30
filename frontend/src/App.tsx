import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  Activity, 
  Terminal, 
  RefreshCw, 
  Key, 
  Search, 
  XCircle
} from 'lucide-react';

interface MetricSummary {
  total_risk_checks: number;
  total_tool_calls: number;
  blocked_rate: number;
  avg_latency_ms: number;
}

interface AnalyticsData {
  metrics: MetricSummary;
  risk_distribution: Record<string, number>;
  top_tools: Array<Record<string, number>>;
  projects: string[];
}

interface RiskCheckLog {
  timestamp: string;
  project_name: string;
  tool_name: string;
  arguments: any;
  risk_score: number;
  risk_category: string;
  decision: string;
  reason: string;
  session_id: string;
  agent_name: string;
  caller: string;
}

interface ToolCallLog {
  timestamp: string;
  project_name: string;
  tool_name: string;
  arguments: any;
  output: string;
  error: string;
  status: string;
  duration_ms: number;
  risk_score: number;
  risk_category: string;
  governance_decision: string;
  session_id: string;
  agent_name: string;
  caller: string;
}

const BACKEND_URL = 'http://127.0.0.1:8000';

function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'logs'>('dashboard');
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gov_api_key') || '');
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
  const [logFilterType, setLogFilterType] = useState<'all' | 'risk_checks' | 'tool_calls'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLog, setExpandedLog] = useState<any | null>(null);

  const [logs, setLogs] = useState<{ risk_checks: RiskCheckLog[]; tool_calls: ToolCallLog[] }>({
    risk_checks: [],
    tool_calls: []
  });
  
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    metrics: { total_risk_checks: 0, total_tool_calls: 0, blocked_rate: 0.0, avg_latency_ms: 0.0 },
    risk_distribution: {},
    top_tools: [],
    projects: []
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>('');

  // Persist API Key
  const handleApiKeyChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setApiKey(val);
    localStorage.setItem('gov_api_key', val);
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (apiKey) {
        headers['Authorization'] = apiKey.startsWith('Bearer ') ? apiKey : `Bearer ${apiKey}`;
      }

      // 1. Fetch Logs
      let logsUrl = `${BACKEND_URL}/api/v1/logs?limit=150`;
      if (selectedProject) logsUrl += `&project_name=${encodeURIComponent(selectedProject)}`;
      if (selectedSession) logsUrl += `&session_id=${encodeURIComponent(selectedSession)}`;
      
      const logsResp = await fetch(logsUrl, { headers });
      if (!logsResp.ok) {
        throw new Error(logsResp.status === 403 ? 'Forbidden: Invalid API Key' : 'Failed to connect to Server');
      }
      const logsData = await logsResp.json();
      setLogs(logsData);

      // 2. Fetch Analytics
      let analyticsUrl = `${BACKEND_URL}/api/v1/analytics`;
      if (selectedProject) analyticsUrl += `?project_name=${encodeURIComponent(selectedProject)}`;
      
      const analyticsResp = await fetch(analyticsUrl, { headers });
      if (analyticsResp.ok) {
        const analyticsData = await analyticsResp.json();
        setAnalytics(analyticsData);
      }
      
      setLastRefreshed(new Date().toLocaleTimeString());
    } catch (err: any) {
      setError(err.message || 'Connection Error');
    } finally {
      setLoading(false);
    }
  };

  // Poll data
  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, [apiKey, selectedProject, selectedSession]);

  // Combine and sort logs for Recent Activity list
  const combinedLogs = [...logs.risk_checks.map(rc => ({ ...rc, log_type: 'risk_check' as const })), 
                        ...logs.tool_calls.map(tc => ({ ...tc, log_type: 'tool_call' as const }))]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Filtered logs for Logs Tab
  const filteredLogs = combinedLogs.filter(log => {
    if (logFilterType === 'risk_checks' && log.log_type !== 'risk_check') return false;
    if (logFilterType === 'tool_calls' && log.log_type !== 'tool_call') return false;
    
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const toolMatch = log.tool_name.toLowerCase().includes(q);
      const agentMatch = log.agent_name.toLowerCase().includes(q);
      const sessionMatch = log.session_id.toLowerCase().includes(q);
      return toolMatch || agentMatch || sessionMatch;
    }
    
    return true;
  });

  return (
    <div className="app-container">
      {/* Sidebar Panel */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">🛡️</div>
          <span className="brand-text">Governance AI</span>
        </div>

        <nav className="nav-menu">
          <div 
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <Activity size={18} />
            Dashboard
          </div>
          <div 
            className={`nav-item ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            <Terminal size={18} />
            Logs Explorer
          </div>
        </nav>

        {/* Global Settings Box */}
        <div className="settings-card">
          <div className="settings-title">
            <span className="flex items-center gap-2">
              <Key size={12} /> Server Key
            </span>
          </div>
          <input 
            type="password" 
            placeholder="GOVERNANCE_API_KEY" 
            value={apiKey}
            onChange={handleApiKeyChange}
            className="settings-input"
          />
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', margin: 0 }}>
            Saved to local storage. Leave empty if local auth is bypassed.
          </p>
        </div>
      </aside>

      {/* Main Console */}
      <main className="main-content">
        <header className="header-row">
          <div className="header-title">
            <h1>{activeTab === 'dashboard' ? 'Governance Dashboard' : 'Logs Explorer'}</h1>
            <p>Monitoring & Risk Management for Agentic AI Tool Calls</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            {lastRefreshed && (
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                Refreshed at: {lastRefreshed}
              </span>
            )}
            <button 
              onClick={fetchData} 
              style={{
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                padding: '8px 16px',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div style={{
            background: 'var(--status-review-bg)',
            border: '1px solid var(--status-review)',
            borderRadius: '12px',
            padding: '16px',
            color: 'var(--text-primary)',
            marginBottom: '24px',
            fontSize: '14px'
          }}>
            ⚠️  <strong>Connection Error:</strong> {error}. Please ensure FastAPI is running on port 8000.
          </div>
        )}

        {/* TAB 1: DASHBOARD VIEW */}
        {activeTab === 'dashboard' && (
          <>
            {/* Metric Summary Widgets */}
            <div className="metrics-grid">
              <div className="card metric-card">
                <div className="metric-header">
                  <span className="metric-title">Risk Checks</span>
                  <ShieldAlert size={16} className="text-warning" />
                </div>
                <span className="metric-value">{analytics.metrics.total_risk_checks}</span>
              </div>
              <div className="card metric-card">
                <div className="metric-header">
                  <span className="metric-title">Tool Executions</span>
                  <Activity size={16} className="text-success" />
                </div>
                <span className="metric-value">{analytics.metrics.total_tool_calls}</span>
              </div>
              <div className="card metric-card">
                <div className="metric-header">
                  <span className="metric-title">Blocked Execution Rate</span>
                  <XCircle size={16} className="text-danger" />
                </div>
                <span className="metric-value">{analytics.metrics.blocked_rate}%</span>
              </div>
              <div className="card metric-card">
                <div className="metric-header">
                  <span className="metric-title">Avg Latency</span>
                  <Activity size={16} style={{ color: 'var(--color-secondary)' }} />
                </div>
                <span className="metric-value">{analytics.metrics.avg_latency_ms} ms</span>
              </div>
            </div>

            {/* Custom SVG/CSS Charts */}
            <div className="analytics-grid">
              <div className="card">
                <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', fontWeight: 600 }}>Top Executed Tools</h3>
                <div className="chart-container">
                  {analytics.top_tools.length === 0 ? (
                    <div style={{ margin: 'auto', color: 'var(--text-muted)' }}>No tool logs recorded.</div>
                  ) : (
                    analytics.top_tools.map((item, idx) => {
                      const name = Object.keys(item)[0];
                      const count = Object.values(item)[0];
                      const maxCount = Math.max(...analytics.top_tools.map(t => Object.values(t)[0]));
                      const pct = maxCount > 0 ? (count / maxCount) * 100 : 0;
                      return (
                        <div key={idx} className="bar-row">
                          <span className="bar-label">{name}</span>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width: `${pct}%` }}></div>
                          </div>
                          <span className="bar-value">{count}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="card">
                <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', fontWeight: 600 }}>Risk Distribution</h3>
                <div className="legend-grid">
                  {Object.keys(analytics.risk_distribution).length === 0 ? (
                    <div style={{ margin: 'auto', color: 'var(--text-muted)' }}>No data available.</div>
                  ) : (
                    Object.entries(analytics.risk_distribution).map(([category, count]) => {
                      let color = '#ccc';
                      if (category === 'safe') color = 'var(--status-allow)';
                      if (category === 'low_risk') color = 'var(--color-secondary)';
                      if (category === 'medium_risk') color = 'var(--status-preview)';
                      if (category === 'high_risk') color = 'var(--status-review)';
                      
                      return (
                        <div key={category} className="legend-item">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div className="legend-color" style={{ backgroundColor: color }}></div>
                            <span style={{ fontSize: '14px', textTransform: 'capitalize' }}>
                              {category.replace('_', ' ')}
                            </span>
                          </div>
                          <span className="font-mono" style={{ fontWeight: 600 }}>{count}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Recent Activity Table */}
            <div className="card">
              <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', fontWeight: 600 }}>Recent Activity</h3>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Project</th>
                      <th>Agent</th>
                      <th>Tool</th>
                      <th>Type</th>
                      <th>Risk</th>
                      <th>Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {combinedLogs.slice(0, 10).map((log, idx) => {
                      const isRiskCheck = log.log_type === 'risk_check';
                      const decision = isRiskCheck ? (log as any).decision : (log as any).governance_decision;
                      let badgeClass = 'badge-allow';
                      if (decision === 'preview_and_confirmation') badgeClass = 'badge-preview';
                      if (decision === 'needs_full_review' || decision === 'denied') badgeClass = 'badge-review';
                      
                      return (
                        <tr key={idx} style={{ cursor: 'pointer' }} onClick={() => setExpandedLog(log)}>
                          <td className="font-mono">{new Date(log.timestamp).toLocaleTimeString()}</td>
                          <td>{log.project_name}</td>
                          <td>{log.agent_name}</td>
                          <td className="font-mono" style={{ fontWeight: 600 }}>{log.tool_name}</td>
                          <td>
                            <span style={{ 
                              color: isRiskCheck ? 'var(--color-secondary)' : 'var(--color-primary)',
                              fontSize: '12px',
                              fontWeight: 500
                            }}>
                              {isRiskCheck ? 'Pre-Check' : 'Execution'}
                            </span>
                          </td>
                          <td>
                            <span className="font-mono" style={{ 
                              color: log.risk_score >= 0.8 ? 'var(--status-review)' : log.risk_score >= 0.3 ? 'var(--status-preview)' : 'var(--status-allow)'
                            }}>
                              {log.risk_score}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${badgeClass}`}>
                              {decision}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {combinedLogs.length === 0 && (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                          No recent logs recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: DETAILED LOGS EXPLORER */}
        {activeTab === 'logs' && (
          <div className="card">
            {/* Filter Panel */}
            <div className="filters-panel">
              <div className="filter-group">
                <span className="filter-label">Project</span>
                <select 
                  className="filter-select"
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                >
                  <option value="">All Projects</option>
                  {analytics.projects.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div className="filter-group">
                <span className="filter-label">Session ID</span>
                <input 
                  type="text"
                  placeholder="Filter by Session ID..."
                  value={selectedSession}
                  onChange={(e) => setSelectedSession(e.target.value)}
                  className="filter-select"
                  style={{ boxSizing: 'border-box' }}
                />
              </div>

              <div className="filter-group">
                <span className="filter-label">Type</span>
                <select 
                  className="filter-select"
                  value={logFilterType}
                  onChange={(e: any) => setLogFilterType(e.target.value)}
                >
                  <option value="all">All Events</option>
                  <option value="risk_checks">Pre-Execution Checks</option>
                  <option value="tool_calls">Tool Executions</option>
                </select>
              </div>

              <div className="filter-group" style={{ flexGrow: 2 }}>
                <span className="filter-label">Search Query</span>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                  <input 
                    type="text"
                    placeholder="Search by tool, agent..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="filter-select"
                    style={{ paddingLeft: '36px', width: '100%', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            </div>

            {/* Large Logs Datatable */}
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Project</th>
                    <th>Agent</th>
                    <th>Tool</th>
                    <th>Type</th>
                    <th>Args</th>
                    <th>Status/Outcome</th>
                    <th>Decision</th>
                    <th>Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((log, idx) => {
                    const isRiskCheck = log.log_type === 'risk_check';
                    const decision = isRiskCheck ? (log as any).decision : (log as any).governance_decision;
                    let badgeClass = 'badge-allow';
                    if (decision === 'preview_and_confirmation') badgeClass = 'badge-preview';
                    if (decision === 'needs_full_review' || decision === 'denied') badgeClass = 'badge-review';
                    
                    const statusText = isRiskCheck 
                      ? (log as any).reason 
                      : (log as any).status === 'success' 
                        ? '✅ Success' 
                        : (log as any).status === 'blocked' 
                          ? '⛔ Blocked' 
                          : '❌ Failed';
                          
                    return (
                      <tr key={idx} style={{ cursor: 'pointer' }} onClick={() => setExpandedLog(log)}>
                        <td className="font-mono" style={{ fontSize: '13px' }}>
                          {new Date(log.timestamp).toLocaleDateString()} {new Date(log.timestamp).toLocaleTimeString()}
                        </td>
                        <td>{log.project_name}</td>
                        <td>{log.agent_name}</td>
                        <td className="font-mono" style={{ fontWeight: 600 }}>{log.tool_name}</td>
                        <td>
                          <span style={{ 
                            color: isRiskCheck ? 'var(--color-secondary)' : 'var(--color-primary)',
                            fontSize: '12px',
                            fontWeight: 500
                          }}>
                            {isRiskCheck ? 'Pre-Check' : 'Execution'}
                          </span>
                        </td>
                        <td className="font-mono" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {JSON.stringify(log.arguments).substring(0, 30)}...
                        </td>
                        <td style={{ 
                          fontSize: '13px',
                          color: !isRiskCheck && (log as any).status === 'blocked' ? 'var(--status-review)' : 'var(--text-primary)',
                          textOverflow: 'ellipsis',
                          overflow: 'hidden',
                          whiteSpace: 'nowrap',
                          maxWidth: '180px'
                        }}>
                          {statusText}
                        </td>
                        <td>
                          <span className={`badge ${badgeClass}`}>
                            {decision}
                          </span>
                        </td>
                        <td className="font-mono">
                          {isRiskCheck ? '-' : `${(log as any).duration_ms} ms`}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredLogs.length === 0 && (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No matching logs found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Expanded JSON Modal */}
      {expandedLog && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0,0,0,0.7)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div className="card" style={{ width: '650px', maxHeight: '80vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0 }}>Inspect Log Event Details</h3>
              <button 
                onClick={() => setExpandedLog(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  fontSize: '20px',
                  cursor: 'pointer'
                }}
              >
                &times;
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Event Type:</span>
                <strong style={{ color: expandedLog.log_type === 'risk_check' ? 'var(--color-secondary)' : 'var(--color-primary)' }}>
                  {expandedLog.log_type === 'risk_check' ? 'Pre-Execution Policy Check' : 'Post-Execution Audit Log'}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Project Name:</span>
                <span>{expandedLog.project_name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Agent Context:</span>
                <span>{expandedLog.agent_name} (Session: {expandedLog.session_id})</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Trigger Source:</span>
                <span className="font-mono" style={{ fontSize: '13px' }}>{expandedLog.caller}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Risk Score:</span>
                <span className="font-mono" style={{ 
                  color: expandedLog.risk_score >= 0.8 ? 'var(--status-review)' : expandedLog.risk_score >= 0.3 ? 'var(--status-preview)' : 'var(--status-allow)'
                }}>
                  {expandedLog.risk_score} ({expandedLog.risk_category})
                </span>
              </div>
              
              <div style={{ marginTop: '8px' }}>
                <span style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Tool:</span>
                <div style={{ padding: '8px 12px', background: '#12141c', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                  <div className="font-mono" style={{ fontWeight: 600, color: 'var(--color-secondary)' }}>{expandedLog.tool_name}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>{expandedLog.tool_description}</div>
                </div>
              </div>

              <div style={{ marginTop: '8px' }}>
                <span style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Arguments:</span>
                <pre style={{
                  margin: 0,
                  padding: '12px',
                  background: '#12141c',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '6px',
                  overflowX: 'auto',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px'
                }}>
                  {JSON.stringify(expandedLog.arguments, null, 2)}
                </pre>
              </div>

              {expandedLog.log_type === 'tool_call' && (
                <div style={{ marginTop: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Output:</span>
                  <pre style={{
                    margin: 0,
                    padding: '12px',
                    background: '#12141c',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '6px',
                    overflowX: 'auto',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '12px',
                    color: expandedLog.error ? 'var(--status-review)' : 'var(--text-primary)',
                    maxHeight: '150px',
                    overflowY: 'auto'
                  }}>
                    {expandedLog.error ? expandedLog.error : expandedLog.output}
                  </pre>
                </div>
              )}

              {expandedLog.log_type === 'risk_check' && (
                <div style={{ marginTop: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Reason:</span>
                  <div style={{ padding: '8px 12px', background: '#12141c', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '13px' }}>
                    {expandedLog.reason}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
