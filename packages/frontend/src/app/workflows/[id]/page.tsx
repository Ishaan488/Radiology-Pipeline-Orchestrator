'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useSSE } from '../../hooks/useSSE';

const API = 'http://localhost:4000';

export default function WorkflowDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [workflow, setWorkflow] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const { events } = useSSE(`${API}/api/workflows/${id}/stream`);

  useEffect(() => {
    fetchWorkflow();
    fetchAudit();
    const interval = setInterval(fetchWorkflow, 5000);
    return () => clearInterval(interval);
  }, [id]);

  async function fetchWorkflow() {
    try {
      const res = await fetch(`${API}/api/workflows/${id}`);
      const data = await res.json();
      setWorkflow(data.workflow);
      setTasks(data.tasks || []);
    } catch (err) {
      console.error('Failed to fetch workflow:', err);
    }
  }

  async function fetchAudit() {
    try {
      const res = await fetch(`${API}/api/audit/${id}`);
      const data = await res.json();
      setAuditLogs(data.logs || []);
    } catch (err) {
      console.error('Failed to fetch audit:', err);
    }
  }

  if (!workflow) {
    return <div style={{ padding: 32, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>Loading workflow {id?.slice(0, 8)}...</div>;
  }

  return (
    <>
      <div className="page-header">
        <h2>Workflow {id.slice(0, 8)}...</h2>
        <p>
          Type: {workflow.type} · Status: <span className={`badge ${workflow.status}`}>{workflow.status}</span>
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-lg)' }}>
        {/* Task Timeline */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Task Timeline</span>
          </div>
          <div className="timeline">
            {tasks.map((task: any) => (
              <div key={task.id} className={`timeline-item ${task.status}`}>
                <div className="tl-agent" style={{ color: getAgentColor(task.agent) }}>{task.agent}</div>
                <div className="tl-type">{task.type} · <span className={`badge ${task.status}`}>{task.status}</span></div>
                {task.output && (
                  <div className="tl-output">{JSON.stringify(task.output, null, 2)}</div>
                )}
              </div>
            ))}
            {tasks.length === 0 && (
              <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>No tasks yet</div>
            )}
          </div>
        </div>

        {/* Audit Log */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Audit Trail</span>
            <button className="btn" onClick={fetchAudit}>Refresh</button>
          </div>
          <div className="feed">
            {auditLogs.map((log: any, i: number) => (
              <div key={i} className="feed-item">
                <span className="feed-time">
                  {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span className="feed-agent" style={{ color: getAgentColor(log.agent) }}>{log.agent}</span>
                <span className="feed-msg">{log.action}</span>
              </div>
            ))}
            {auditLogs.length === 0 && (
              <div style={{ padding: 16, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 12, textAlign: 'center' }}>
                No audit logs yet
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live SSE Events */}
      {events.length > 0 && (
        <div className="card mt-lg">
          <div className="card-header">
            <span className="card-title">Live Events</span>
          </div>
          <div className="feed">
            {events.slice(-10).reverse().map((evt, i) => (
              <div key={i} className="feed-item">
                <span className="feed-time">
                  {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span className="feed-agent">{evt.type}</span>
                <span className="feed-msg">{JSON.stringify(evt.data).slice(0, 100)}</span>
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
