'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

const API = 'http://localhost:4000';

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<any[]>([]);

  useEffect(() => {
    fetch(`${API}/api/workflows`).then(r => r.json()).then(d => setWorkflows(d.workflows || []));
  }, []);

  return (
    <>
      <div className="page-header">
        <h2>Workflows</h2>
        <p>View all orchestrated radiology pipeline workflows</p>
      </div>

      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Type</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {workflows.length === 0 && (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No workflows yet. Trigger a demo scenario.</td></tr>
            )}
            {workflows.map((wf: any) => (
              <tr key={wf.id}>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{wf.id.slice(0, 8)}...</td>
                <td>{wf.type}</td>
                <td><span className={`badge ${wf.status}`}>{wf.status}</span></td>
                <td>{new Date(wf.createdAt).toLocaleString()}</td>
                <td><Link href={`/workflows/${wf.id}`}>View →</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
