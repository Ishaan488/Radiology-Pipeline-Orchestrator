'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

interface SSEEvent {
  type: string;
  data: any;
  timestamp: string;
}

export function useSSE(url: string) {
  const [events, setEvents] = useState<SSEEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  const connect = useCallback(() => {
    if (sourceRef.current) {
      sourceRef.current.close();
    }

    const source = new EventSource(url);
    sourceRef.current = source;

    source.onopen = () => setConnected(true);
    source.onerror = () => {
      setConnected(false);
      // Auto-reconnect after 3s
      setTimeout(() => connect(), 3000);
    };

    // Listen for all named events
    const eventTypes = [
      'connected',
      'workflow_created',
      'workflow_completed',
      'a2a_message',
      'agent_reasoning',
      'mcp_tool_call',
      'scanner_status_change',
      'approval_decision',
      'demo_started',
      'event_received',
    ];

    for (const eventType of eventTypes) {
      source.addEventListener(eventType, (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          setEvents(prev => [...prev.slice(-200), {
            type: eventType,
            data,
            timestamp: data.timestamp || new Date().toISOString(),
          }]);
        } catch {
          // Ignore parse failures
        }
      });
    }

    return source;
  }, [url]);

  useEffect(() => {
    const source = connect();
    return () => source.close();
  }, [connect]);

  const clearEvents = useCallback(() => setEvents([]), []);

  return { events, connected, clearEvents };
}
