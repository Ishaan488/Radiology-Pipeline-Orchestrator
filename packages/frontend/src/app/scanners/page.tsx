'use client';

import { useState, useEffect } from 'react';
import { useSSE } from '../hooks/useSSE';

const API = 'http://localhost:4000';

export default function ScannersPage() {
  const [scanners, setScanners] = useState<any[]>([]);
  const { events } = useSSE(`${API}/api/stream/global`);

  useEffect(() => {
    fetchScanners();
    const interval = setInterval(fetchScanners, 10000);
    return () => clearInterval(interval);
  }, []);

  // Auto-refresh when scanner status changes via SSE
  useEffect(() => {
    const latest = events[events.length - 1];
    if (latest?.type === 'scanner_status_change') {
      fetchScanners();
    }
  }, [events]);

  async function fetchScanners() {
    try {
      const res = await fetch(`${API}/api/scanners`);
      const data = await res.json();
      setScanners(data.scanners || []);
    } catch (err) {
      console.error('Failed to fetch scanners:', err);
    }
  }

  const online = scanners.filter(s => s.status === 'online').length;
  const offline = scanners.filter(s => s.status === 'offline').length;

  return (
    <>
      <div className="page-header">
        <h2>Scanner Fleet</h2>
        <p>Real-time scanner status — {online} online, {offline} offline</p>
      </div>

      <div className="stats-grid" style={{ marginBottom: 'var(--space-lg)' }}>
        <div className="stat-card">
          <div className="stat-label">Online</div>
          <div className="stat-value" style={{ color: 'var(--status-online)' }}>{online}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Offline</div>
          <div className="stat-value" style={{ color: 'var(--status-offline)' }}>{offline}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Fleet</div>
          <div className="stat-value">{scanners.length}</div>
        </div>
      </div>

      <div className="scanner-grid">
        {scanners.map((s: any) => (
          <div key={s.id} className={`scanner-card ${s.status}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div className="scanner-name">{s.id}</div>
              <span className={`badge ${s.status}`}>{s.status}</span>
            </div>
            <div className="scanner-modality">{s.name}</div>
            <div className="scanner-location">{s.location}</div>
            <div style={{ marginTop: 12, fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              Modality: {s.modality}
            </div>
            {s.capabilities && (
              <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                Capabilities: {Array.isArray(s.capabilities) ? s.capabilities.join(', ') : String(s.capabilities)}
              </div>
            )}
            <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              Last heartbeat: {s.lastHeartbeat ? new Date(s.lastHeartbeat).toLocaleTimeString() : 'n/a'}
            </div>
          </div>
        ))}
      </div>

      {/* Scanner events from SSE */}
      {events.filter(e => e.type === 'scanner_status_change').length > 0 && (
        <div className="card mt-lg">
          <div className="card-header">
            <span className="card-title">Scanner Events</span>
          </div>
          <div className="feed">
            {events.filter(e => e.type === 'scanner_status_change').slice(-10).reverse().map((evt, i) => (
              <div key={i} className="feed-item">
                <span className="feed-time">
                  {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span className="feed-agent" style={{ color: evt.data.new_status === 'online' ? 'var(--status-online)' : 'var(--status-offline)' }}>
                  {evt.data.scanner_id}
                </span>
                <span className="feed-msg">
                  {evt.data.previous_status} → {evt.data.new_status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
