'use client';

import { useState, useEffect } from 'react';
import { useSSE } from './hooks/useSSE';

const API = 'http://localhost:4000';

export default function Dashboard() {
  const [stats, setStats] = useState<any>({});
  const [scanners, setScanners] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [workflows, setWorkflows] = useState<any[]>([]);
  const { events, connected } = useSSE(`${API}/api/stream/global`);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 10000);
    return () => clearInterval(interval);
  }, []);

  async function fetchAll() {
    try {
      const [healthRes, scannersRes, agentsRes, workflowsRes] = await Promise.all([
        fetch(`${API}/health`).then(r => r.json()),
        fetch(`${API}/api/scanners`).then(r => r.json()),
        fetch(`${API}/api/a2a/agents`).then(r => r.json()),
        fetch(`${API}/api/workflows`).then(r => r.json()),
      ]);
      setStats(healthRes);
      setScanners(scannersRes.scanners || []);
      setAgents(agentsRes.agents || []);
      setWorkflows(workflowsRes.workflows || []);
    } catch (err) {
      console.error('Failed to fetch:', err);
    }
  }

  const activeWorkflows = workflows.filter((w: any) => w.status === 'in_progress').length;
  const completedWorkflows = workflows.filter((w: any) => w.status === 'completed').length;
  const onlineScanners = scanners.filter((s: any) => s.status === 'online').length;
  const recentEvents = events.slice(-20).reverse();

  return (
    <>
      <div className="page-header">
        <h2>Operations Dashboard</h2>
        <p>Real-time radiology pipeline status — {connected ? '🟢 Live' : '🔴 Disconnected'}</p>
      </div>

      {/* Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Active Workflows</div>
          <div className="stat-value" style={{ color: 'var(--signal-cobalt)' }}>{activeWorkflows}</div>
          <div className="stat-detail">{completedWorkflows} completed total</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Scanners Online</div>
          <div className="stat-value" style={{ color: 'var(--status-online)' }}>{onlineScanners}</div>
          <div className="stat-detail">{scanners.length} total in fleet</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active Agents</div>
          <div className="stat-value" style={{ color: 'var(--signal-violet)' }}>{agents.length}</div>
          <div className="stat-detail">All agents operational</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Uptime</div>
          <div className="stat-value" style={{ color: 'var(--signal-emerald)' }}>{stats.uptime ? Math.floor(stats.uptime) + 's' : '—'}</div>
          <div className="stat-detail">Server health: {stats.status || '—'}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-lg)' }}>
        {/* Scanner Fleet */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Scanner Fleet</span>
          </div>
          <div className="scanner-grid" style={{ gridTemplateColumns: '1fr' }}>
            {scanners.map((s: any) => (
              <div key={s.id} className={`scanner-card ${s.status}`} style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div className="scanner-name">{s.id}</div>
                    <div className="scanner-modality">{s.name}</div>
                  </div>
                  <span className={`badge ${s.status}`}>{s.status}</span>
                </div>
                <div className="scanner-location">{s.location}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Live Agent Feed */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Live Agent Feed</span>
            <span className="badge" style={{ background: connected ? '#dcfce7' : '#fee2e2', color: connected ? '#166534' : '#991b1b' }}>
              {connected ? 'LIVE' : 'OFFLINE'}
            </span>
          </div>
          <div className="feed">
            {recentEvents.length === 0 && (
              <div style={{ padding: 16, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 12, textAlign: 'center' }}>
                Waiting for events... Trigger a demo scenario to see activity.
              </div>
            )}
            {recentEvents.map((evt, i) => (
              <div key={i} className="feed-item">
                <span className="feed-time">
                  {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span className="feed-agent" style={{ color: getAgentColor(evt.data?.agent || evt.type) }}>
                  {evt.data?.agent || evt.type}
                </span>
                <span className="feed-msg">
                  {evt.data?.message || evt.data?.phase || evt.data?.status || JSON.stringify(evt.data).slice(0, 80)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function getAgentColor(agent: string): string {
  const colors: Record<string, string> = {
    IntakeAgent: '#3b82f6',
    SchedulingAgent: '#8b5cf6',
    ScannerAgent: '#06b6d4',
    TriageAgent: '#ef4444',
    WorklistAgent: '#f59e0b',
    ExceptionAgent: '#dc2626',
    OrchestratorAgent: '#10b981',
  };
  return colors[agent] || '#6b7280';
}
