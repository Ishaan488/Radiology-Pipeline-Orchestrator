'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSSE } from '../hooks/useSSE';

const API = 'http://localhost:4000';

interface Scenario {
  id: string;
  name: string;
  description: string;
  icon: string;
}

export default function DemoPage() {
  const router = useRouter();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const { events } = useSSE(`${API}/api/stream/global`);

  useEffect(() => {
    fetch(`${API}/api/demo/scenarios`).then(r => r.json()).then(d => setScenarios(d.scenarios || []));
  }, []);

  async function triggerScenario(scenarioId: string) {
    setRunning(scenarioId);
    setResult(null);
    setError(null);

    try {
      const res = await fetch(`${API}/api/demo/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: scenarioId }),
      });

      const data = await res.json();

      if (data.success) {
        setResult(data);
      } else {
        setError(data.error || 'Unknown error');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(null);
    }
  }

  return (
    <>
      <div className="page-header">
        <h2>Demo Scenarios</h2>
        <p>Trigger pre-built radiology pipeline demonstrations</p>
      </div>

      <div className="demo-grid">
        {scenarios.map((s) => (
          <div
            key={s.id}
            className={`demo-card ${running === s.id ? 'running' : ''}`}
            onClick={() => !running && triggerScenario(s.id)}
          >
            <div className="demo-icon">{s.icon}</div>
            <div className="demo-title">{s.name}</div>
            <div className="demo-desc">{s.description}</div>
            {running === s.id && (
              <div style={{ marginTop: 12, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--signal-amber)' }}>
                ⏳ Running...
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Result */}
      {result && (
        <div className="card mt-lg">
          <div className="card-header">
            <span className="card-title">Result</span>
            {result.result?.workflowId && (
              <button className="btn btn-primary" onClick={() => router.push(`/workflows/${result.result.workflowId}`)}>
                View Workflow →
              </button>
            )}
          </div>
          <pre style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
            color: 'var(--text-secondary)',
            background: 'var(--bg-secondary)',
            padding: 16,
            borderRadius: 'var(--radius-md)',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
          }}>
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card mt-lg" style={{ borderColor: 'var(--signal-crimson)' }}>
          <div className="card-header">
            <span className="card-title" style={{ color: 'var(--signal-crimson)' }}>Error</span>
          </div>
          <p style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--signal-crimson)' }}>{error}</p>
        </div>
      )}

      {/* Live Feed */}
      {events.length > 0 && (
        <div className="card mt-lg">
          <div className="card-header">
            <span className="card-title">Live Activity</span>
          </div>
          <div className="feed">
            {events.slice(-15).reverse().map((evt, i) => (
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
      )}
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
