# Autonomous Radiology Pipeline Orchestrator — Architecture & Build Plan

## 1. Idea Analysis & Assessment

### What This System Is
An **agent-based orchestration platform** that sits above existing radiology infrastructure (PACS, RIS, scanners, AI models) and coordinates the **entire imaging pipeline** — from scan request to final report and follow-up — using autonomous agents that communicate, negotiate, and adapt in real time.

### What Makes It Different From Your Hospital-Workflow-Orchestrator
| Dimension | Hospital Admin Orchestrator | Radiology Pipeline Orchestrator |
|---|---|---|
| **Domain** | Admin workflows (intake, billing, discharge) | Clinical imaging pipeline (scan → report) |
| **Latency needs** | Minutes to hours | Seconds to minutes (emergency cases) |
| **Resource optimization** | Beds, staff schedules | Scanners, radiologists, AI models |
| **Exception type** | Missing docs, insurer delays | Scanner failures, emergency arrivals |
| **AI integration** | Optional (risk scoring) | Core (triage, auto-detection, prioritization) |
| **Agent negotiation** | Sequential handoffs | Real-time multi-party negotiation (scheduling + scanner + triage) |

### Core Strengths of This Idea
1. **Full-pipeline scope** — not just one step, the entire scan-to-report chain
2. **Dynamic replanning** — self-healing when scanners fail or emergencies arrive
3. **Multi-agent negotiation** — scheduling, scanner, and triage agents negotiate collaboratively
4. **AI-native** — triage agent deeply integrated, not bolted on
5. **Multi-site aware** — cross-location workload balancing

### Key Risks & Mitigations

> [!WARNING]
> **Risk: Real PACS/RIS/Scanner integration is extremely complex** (DICOM, HL7/FHIR, vendor-specific APIs).
> **Mitigation:** Build simulated MCP servers for POC. Design interfaces so real adapters can replace simulators later.

> [!WARNING]
> **Risk: Agent negotiation can deadlock or oscillate** (two agents endlessly renegotiating).
> **Mitigation:** Implement negotiation timeouts, fallback-to-orchestrator escalation, and convergence limits.

> [!IMPORTANT]
> **Decision: POC vs Production.** Like the Hospital project, this should be built as a **demonstrable POC first**, with simulated external systems and seeded data. Real integrations come later.

---

## 2. High-Level Architecture

```mermaid
flowchart TD
    subgraph EventSources["🏥 Radiology Event Sources"]
        ES1["RIS Orders"]
        ES2["Scanner Status Feeds"]
        ES3["PACS Image Events"]
        ES4["AI Model Results"]
        ES5["Staff Shift Changes"]
        ES6["Emergency Dept Alerts"]
    end

    subgraph Ingestion["📥 Event Ingestion Layer"]
        EI["Event Normalizer & Router"]
    end

    subgraph Orchestration["🧠 Orchestration Layer"]
        WO["Workflow Orchestrator Agent"]
        WS[("Workflow State Store")]
        AS[("Audit & Trace Store")]
    end

    subgraph Agents["🤖 Agent Layer (A2A Connected)"]
        A1["Intake / Order\nValidation Agent"]
        A2["Scheduling &\nSlotting Agent"]
        A3["Scanner Capability\nAgent"]
        A4["Technologist\nSupport Agent"]
        A5["AI Triage\nAgent"]
        A6["Reading Worklist\nAgent"]
        A7["Exception /\nRecovery Agent"]
        A8["Follow-up\nCoordination Agent"]
    end

    subgraph A2ALayer["📡 A2A Communication Bus"]
        A2AB["Message Broker\n(Negotiation / Delegation / Status)"]
    end

    subgraph MCPLayer["🔧 MCP Tool Layer"]
        M1["PACS MCP"]
        M2["RIS MCP"]
        M3["Scanner MCP"]
        M4["AI Inference MCP"]
        M5["Scheduling MCP"]
        M6["Reporting MCP"]
        M7["Staff Directory MCP"]
        M8["Notification MCP"]
        M9["Audit MCP"]
    end

    subgraph Console["🖥️ Operations Console"]
        OC["Dashboard & HITL Controls"]
        AN["Analytics & Insights"]
    end

    ES1 & ES2 & ES3 & ES4 & ES5 & ES6 --> EI
    EI --> WO
    WO <--> A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8
    A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 <--> A2AB
    A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 --> MCPLayer
    WO --> WS
    WO --> AS
    WO --> OC
    OC --> AN
    AS --> AN
```

---

## 3. Internal Service Architecture

```mermaid
flowchart LR
    subgraph Frontend["Frontend (Next.js)"]
        F1["Ops Dashboard"]
        F2["Workflow Viewer"]
        F3["Agent Activity Feed"]
        F4["Approval Console"]
        F5["Analytics Panel"]
    end

    subgraph API["API Layer (Express + tRPC)"]
        GW["API Gateway"]
        WS_API["WebSocket Server\n(Real-time events)"]
    end

    subgraph Core["Core Services"]
        ORCH["Orchestrator Service\n(Gemini-powered)"]
        EVT["Event Ingestion Service"]
        APPR["Approval Service"]
        ANLYT["Analytics Service"]
    end

    subgraph AgentServices["Agent Services"]
        AS1["Intake Agent"]
        AS2["Scheduling Agent"]
        AS3["Scanner Agent"]
        AS4["Technologist Agent"]
        AS5["AI Triage Agent"]
        AS6["Worklist Agent"]
        AS7["Exception Agent"]
        AS8["Follow-up Agent"]
    end

    subgraph MCP["MCP Gateway"]
        MG["MCP Router"]
        MC1["PACS MCP Server"]
        MC2["RIS MCP Server"]
        MC3["Scanner MCP Server"]
        MC4["AI Inference MCP Server"]
        MC5["Scheduling MCP Server"]
        MC6["Reporting MCP Server"]
        MC7["Notification MCP Server"]
    end

    subgraph Data["Data Layer"]
        DB[("PostgreSQL\nWorkflow & State")]
        CACHE[("Redis\nReal-time Queues\n& Scanner Status")]
    end

    F1 & F2 & F3 & F4 & F5 --> GW
    F1 & F3 --> WS_API
    GW --> ORCH & EVT & APPR & ANLYT
    ORCH <--> AS1 & AS2 & AS3 & AS4 & AS5 & AS6 & AS7 & AS8
    AS1 & AS2 & AS3 & AS4 & AS5 & AS6 & AS7 & AS8 --> MG
    MG --> MC1 & MC2 & MC3 & MC4 & MC5 & MC6 & MC7
    ORCH --> DB
    ORCH --> CACHE
    EVT --> ORCH
    ANLYT --> DB
```

---

## 4. Agent Communication Flow

```mermaid
sequenceDiagram
    participant RIS as RIS (Order Entry)
    participant EVT as Event Ingestion
    participant ORCH as Orchestrator
    participant INTAKE as Intake Agent
    participant SCHED as Scheduling Agent
    participant SCANNER as Scanner Agent
    participant AI as AI Triage Agent
    participant WORKLIST as Worklist Agent
    participant EXCEPT as Exception Agent

    RIS->>EVT: imaging_order_placed
    EVT->>ORCH: normalized event
    ORCH->>INTAKE: validate order

    alt Order Valid
        INTAKE-->>ORCH: order_validated ✅
        ORCH->>SCHED: plan scan slot
        SCHED->>SCANNER: check scanner capability
        SCANNER-->>SCHED: scanner_available(CT-3)
        SCHED->>AI: triage needed?
        AI-->>SCHED: yes, flag for priority
        SCHED-->>ORCH: scan_planned(slot, scanner, priority)
    else Order Invalid
        INTAKE-->>ORCH: order_rejected ❌ (missing contrast info)
        ORCH->>EXCEPT: handle_rejection
        EXCEPT-->>ORCH: notification_sent_to_ordering_physician
    end

    Note over ORCH: Scan executes...

    ORCH->>AI: run_triage_on_study
    AI-->>ORCH: urgent_finding_detected 🚨
    ORCH->>WORKLIST: reprioritize(study, STAT)
    WORKLIST-->>ORCH: radiologist_assigned(Dr. Smith)
```

---

## 5. Data Model (Core Entities)

```mermaid
erDiagram
    IMAGING_ORDER {
        uuid id PK
        string patient_id
        string ordering_physician
        string modality
        string body_part
        string clinical_indication
        string priority
        string status
        timestamp created_at
    }

    WORKFLOW_INSTANCE {
        uuid id PK
        uuid order_id FK
        string current_stage
        jsonb context
        string status
        timestamp created_at
        timestamp updated_at
    }

    SCAN_SLOT {
        uuid id PK
        uuid order_id FK
        string scanner_id
        string technologist_id
        timestamp scheduled_time
        integer duration_minutes
        string status
    }

    SCANNER {
        string id PK
        string name
        string modality
        string location
        string status
        jsonb capabilities
        timestamp last_heartbeat
    }

    AI_TRIAGE_RESULT {
        uuid id PK
        uuid order_id FK
        string model_name
        string finding
        float confidence
        string urgency_level
        timestamp created_at
    }

    RADIOLOGIST_WORKLIST {
        uuid id PK
        uuid order_id FK
        string radiologist_id
        integer priority_score
        string status
        timestamp assigned_at
    }

    AGENT_ACTION {
        uuid id PK
        uuid workflow_id FK
        string agent_name
        string action_type
        jsonb payload
        jsonb result
        timestamp executed_at
    }

    A2A_MESSAGE {
        uuid id PK
        uuid workflow_id FK
        string from_agent
        string to_agent
        string message_type
        jsonb content
        string status
        timestamp sent_at
    }

    IMAGING_ORDER ||--|| WORKFLOW_INSTANCE : has
    IMAGING_ORDER ||--o| SCAN_SLOT : scheduled_as
    IMAGING_ORDER ||--o{ AI_TRIAGE_RESULT : triaged_by
    IMAGING_ORDER ||--o| RADIOLOGIST_WORKLIST : assigned_in
    WORKFLOW_INSTANCE ||--o{ AGENT_ACTION : produces
    WORKFLOW_INSTANCE ||--o{ A2A_MESSAGE : generates
    SCAN_SLOT }o--|| SCANNER : uses
```

---

## 6. Technology Stack

| Layer | Technology | Rationale |
|---|---|---|
| **Monorepo** | npm workspaces | Consistent with Hospital project |
| **Backend Runtime** | Node.js + TypeScript | Your established stack |
| **API Framework** | Express + tRPC | Type-safe API layer |
| **LLM Integration** | Google Gemini API (`@google/genai`) | Agent reasoning, orchestration planning |
| **Database** | PostgreSQL (via Drizzle ORM) | Workflow state, audit trails |
| **Real-time Cache** | Redis | Scanner status, queue state, pub/sub for events |
| **WebSocket** | Socket.IO | Real-time dashboard updates |
| **Frontend** | Next.js 15 (App Router) | Ops console, dashboards |
| **Containerization** | Docker Compose | Local dev environment |
| **A2A Protocol** | Custom message bus over Redis pub/sub | Agent-to-agent negotiation |
| **MCP Servers** | `@modelcontextprotocol/sdk` | Standardized tool interfaces |

---

## 7. MCP Server Specifications (POC)

All MCP servers are **simulated** for the POC — they return realistic fake data and maintain in-memory or Redis-backed state.

### 7.1 RIS MCP Server
```
Tools:
  - get_imaging_order(order_id) → order details
  - list_pending_orders(filters) → order queue
  - update_order_status(order_id, status) → confirmation
  - get_patient_imaging_history(patient_id) → prior studies
```

### 7.2 PACS MCP Server
```
Tools:
  - store_study(study_data) → study_id
  - get_study(study_id) → study metadata
  - get_study_status(study_id) → availability status
```

### 7.3 Scanner MCP Server
```
Tools:
  - list_scanners(modality?, location?) → scanner list
  - get_scanner_status(scanner_id) → status + queue
  - reserve_scanner_slot(scanner_id, time, duration) → reservation
  - release_scanner_slot(reservation_id) → confirmation
  - report_scanner_event(scanner_id, event) → ack
```

### 7.4 AI Inference MCP Server
```
Tools:
  - run_triage(study_id, model_name?) → findings + urgency
  - list_available_models(modality) → model catalog
  - get_triage_result(triage_id) → detailed result
```

### 7.5 Scheduling MCP Server
```
Tools:
  - get_available_slots(modality, date_range) → slots
  - book_slot(slot_id, order_id) → confirmation
  - cancel_slot(slot_id) → confirmation
  - reschedule_slot(slot_id, new_time) → confirmation
```

### 7.6 Reporting MCP Server
```
Tools:
  - assign_study_to_radiologist(study_id, radiologist_id) → assignment
  - get_radiologist_worklist(radiologist_id) → worklist
  - submit_report(study_id, report_data) → confirmation
  - get_report_status(study_id) → status
```

### 7.7 Notification MCP Server
```
Tools:
  - send_alert(recipient, channel, message) → delivery_status
  - send_escalation(target_role, workflow_id, reason) → ack
```

---

## 8. A2A Message Contract

```typescript
interface A2AMessage {
  id: string;
  workflowId: string;
  fromAgent: AgentType;
  toAgent: AgentType;
  type: 'REQUEST' | 'RESPONSE' | 'NEGOTIATE' | 'INFORM' | 'ESCALATE';
  intent: string;        // e.g. "check_scanner_capability", "reprioritize_worklist"
  payload: Record<string, any>;
  constraints?: {
    deadline?: string;   // ISO timestamp
    priority?: 'ROUTINE' | 'URGENT' | 'STAT';
    maxNegotiationRounds?: number;
  };
  correlationId?: string;  // links request-response pairs
  timestamp: string;
}
```

---

## 9. Phased Build Plan

> [!IMPORTANT]
> Each phase is designed to be **independently demoable**. You can show progress after every phase.

---

### Phase 1: Project Foundation & Infrastructure
**Duration: ~2–3 hours**

| # | Task | Details |
|---|---|---|
| 1.1 | Initialize monorepo | `npm init`, workspaces config for `packages/backend` and `packages/frontend` |
| 1.2 | Backend scaffold | Express + TypeScript, tsconfig, dev scripts |
| 1.3 | Database setup | Docker Compose with PostgreSQL + Redis |
| 1.4 | Drizzle ORM config | Connection, migration setup |
| 1.5 | Core DB schema | `imaging_orders`, `workflow_instances`, `scanners`, `scan_slots` tables |
| 1.6 | Seed data script | Sample orders, scanner fleet, radiologist roster |
| 1.7 | Health check API | `GET /health` returning system status |

**Deliverable:** Running backend with database, seeded data, health endpoint.

---

### Phase 2: MCP Server Layer (Simulated)
**Duration: ~3–4 hours**

| # | Task | Details |
|---|---|---|
| 2.1 | MCP SDK setup | Install `@modelcontextprotocol/sdk`, create base MCP server class |
| 2.2 | RIS MCP server | `get_imaging_order`, `list_pending_orders`, `update_order_status` |
| 2.3 | Scanner MCP server | `list_scanners`, `get_scanner_status`, `reserve_scanner_slot`, `release_scanner_slot` |
| 2.4 | Scheduling MCP server | `get_available_slots`, `book_slot`, `cancel_slot` |
| 2.5 | AI Inference MCP server | `run_triage` (returns mock AI findings), `get_triage_result` |
| 2.6 | Reporting MCP server | `assign_study_to_radiologist`, `get_radiologist_worklist` |
| 2.7 | Notification MCP server | `send_alert`, `send_escalation` |
| 2.8 | MCP Gateway router | Central router that connects agents to correct MCP server |

**Deliverable:** All simulated MCP servers running and testable via direct calls.

---

### Phase 3: Agent Framework & Core Agents
**Duration: ~4–5 hours**

| # | Task | Details |
|---|---|---|
| 3.1 | Base Agent class | Common interface: `name`, `capabilities`, `handleTask()`, `negotiate()` |
| 3.2 | Agent Registry | Central registry of active agents and their capabilities |
| 3.3 | Intake/Order Validation Agent | Validates orders using RIS MCP, checks prior imaging |
| 3.4 | Scheduling & Slotting Agent | Plans scan slots using Scheduling + Scanner MCP |
| 3.5 | Scanner Capability Agent | Monitors scanner fleet status, matches requirements |
| 3.6 | AI Triage Agent | Triggers AI inference, interprets results, flags urgency |
| 3.7 | Reading Worklist Agent | Builds/reprioritizes radiologist worklists |
| 3.8 | Exception/Recovery Agent | Handles failures, triggers replanning |

**Deliverable:** All core agents instantiated, capable of executing individual tasks via MCP tools.

---

### Phase 4: A2A Communication Layer
**Duration: ~3–4 hours**

| # | Task | Details |
|---|---|---|
| 4.1 | A2A message schema | TypeScript types for all message types |
| 4.2 | Redis pub/sub transport | Agent message channels via Redis |
| 4.3 | Message routing | Route messages to correct agent by type |
| 4.4 | Request-Response correlation | Track negotiation threads via `correlationId` |
| 4.5 | Negotiation protocol | Multi-round negotiation with timeout and fallback |
| 4.6 | A2A message persistence | Store all messages in `a2a_messages` table |
| 4.7 | Integration test | Scheduling ↔ Scanner negotiation end-to-end |

**Deliverable:** Agents can communicate, negotiate, and reach decisions autonomously.

---

### Phase 5: Workflow Orchestrator (Gemini-Powered)
**Duration: ~4–5 hours**

| # | Task | Details |
|---|---|---|
| 5.1 | Orchestrator service | Central coordinator that receives events and plans workflows |
| 5.2 | Gemini integration | `@google/genai` for dynamic task decomposition |
| 5.3 | Workflow state machine | States: `CREATED → PLANNING → EXECUTING → MONITORING → COMPLETED/FAILED` |
| 5.4 | Task decomposition | Orchestrator breaks goals into agent-assignable subtasks |
| 5.5 | Dependency graph | Track task dependencies (e.g., validate before schedule) |
| 5.6 | Dynamic replanning | Replan when exceptions or new priorities arrive |
| 5.7 | Workflow persistence | Full state snapshots to PostgreSQL |
| 5.8 | Audit trail logging | Every decision, tool call, and agent action logged |

**Deliverable:** Full end-to-end workflow execution from order → scan → triage → report assignment.

---

### Phase 6: Event Ingestion & Real-Time Engine
**Duration: ~2–3 hours**

| # | Task | Details |
|---|---|---|
| 6.1 | Event ingestion API | `POST /api/events` — accepts RIS orders, scanner events, etc. |
| 6.2 | Event normalization | Standardize event schema regardless of source |
| 6.3 | Event deduplication | Prevent duplicate workflow creation |
| 6.4 | WebSocket server | Socket.IO for streaming events to frontend |
| 6.5 | Event simulator | Script that generates realistic radiology events over time |
| 6.6 | Scanner heartbeat simulator | Periodic status updates, occasional failures |

**Deliverable:** System responds to events in real time, creates/updates workflows dynamically.

---

### Phase 7: Frontend Operations Console
**Duration: ~5–6 hours**

| # | Task | Details |
|---|---|---|
| 7.1 | Next.js project scaffold | App Router, design system setup |
| 7.2 | Global layout & navigation | Sidebar nav, dark theme, responsive shell |
| 7.3 | **Dashboard page** | Live stats: active workflows, scanner status, queue depths, TAT metrics |
| 7.4 | **Workflow Pipeline view** | Visual pipeline showing orders flowing through stages |
| 7.5 | **Workflow Detail page** | Single workflow: timeline, agent actions, A2A messages, state transitions |
| 7.6 | **Scanner Fleet panel** | Real-time scanner status grid (online/offline/busy) |
| 7.7 | **Agent Activity feed** | Live stream of agent decisions and negotiations |
| 7.8 | **Approval Console** | Human-in-the-loop actions for escalated items |
| 7.9 | **Analytics panel** | TAT trends, bottleneck analysis, agent performance |
| 7.10 | WebSocket integration | Real-time updates across all views |

**Deliverable:** Full operational dashboard showing the system in action.

---

### Phase 8: Scenario Demos & Polish
**Duration: ~3–4 hours**

| # | Task | Details |
|---|---|---|
| 8.1 | **Demo: Normal flow** | Order → validate → schedule → scan → triage → report |
| 8.2 | **Demo: Emergency arrival** | STAT case bumps queue, agents renegotiate |
| 8.3 | **Demo: Scanner failure** | Scanner goes offline, Exception Agent redistributes |
| 8.4 | **Demo: Workload rebalance** | Overloaded radiologist → Worklist Agent redistributes |
| 8.5 | Error handling polish | Graceful failures, retry logic, user-facing error states |
| 8.6 | README & documentation | Project overview, setup guide, architecture summary |
| 8.7 | Docker Compose full stack | One command to run everything |

**Deliverable:** Four compelling demo scenarios that showcase autonomous agent behavior.

---

## 10. POC Scope Summary

### In Scope (POC)
- 8 specialized agents with Gemini-powered orchestrator
- 7 simulated MCP servers
- A2A negotiation between agents
- Full workflow lifecycle: order → report assignment
- Real-time operations dashboard
- 4 demo scenarios (normal, emergency, scanner failure, workload rebalance)
- Human approval for escalated decisions
- Audit trail for all actions

### Out of Scope (POC)
- Real PACS/RIS/DICOM integration
- Actual AI model inference (simulated)
- HL7/FHIR compliance
- Multi-site deployment
- Authentication/authorization
- HIPAA-compliant logging
- Technologist Support Agent (simplified to scanner agent capabilities)
- Follow-up Coordination Agent (deferred to post-POC)

---

## 11. Project Structure

```
Radiology-Pipeline-Orchestrator/
├── docker-compose.yml
├── package.json                    # Monorepo root
├── packages/
│   ├── backend/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── drizzle.config.ts
│   │   ├── drizzle/               # Migrations
│   │   └── src/
│   │       ├── index.ts           # Entry point
│   │       ├── config/            # Environment, DB config
│   │       ├── db/
│   │       │   ├── schema.ts      # Drizzle schema
│   │       │   └── seed.ts        # Seed data
│   │       ├── events/
│   │       │   ├── ingestion.ts   # Event normalizer
│   │       │   └── simulator.ts   # Event generator
│   │       ├── agents/
│   │       │   ├── base-agent.ts
│   │       │   ├── registry.ts
│   │       │   ├── intake-agent.ts
│   │       │   ├── scheduling-agent.ts
│   │       │   ├── scanner-agent.ts
│   │       │   ├── triage-agent.ts
│   │       │   ├── worklist-agent.ts
│   │       │   └── exception-agent.ts
│   │       ├── orchestrator/
│   │       │   ├── orchestrator.ts
│   │       │   ├── workflow-state.ts
│   │       │   └── task-planner.ts
│   │       ├── a2a/
│   │       │   ├── message-bus.ts
│   │       │   ├── types.ts
│   │       │   └── negotiation.ts
│   │       ├── mcp/
│   │       │   ├── gateway.ts
│   │       │   ├── ris-server.ts
│   │       │   ├── scanner-server.ts
│   │       │   ├── scheduling-server.ts
│   │       │   ├── ai-inference-server.ts
│   │       │   ├── reporting-server.ts
│   │       │   └── notification-server.ts
│   │       ├── api/
│   │       │   ├── routes.ts
│   │       │   └── websocket.ts
│   │       └── audit/
│   │           └── logger.ts
│   └── frontend/
│       ├── package.json
│       ├── next.config.js
│       ├── app/
│       │   ├── layout.tsx
│       │   ├── page.tsx           # Dashboard
│       │   ├── workflows/
│       │   │   ├── page.tsx       # Pipeline view
│       │   │   └── [id]/page.tsx  # Workflow detail
│       │   ├── scanners/
│       │   │   └── page.tsx       # Scanner fleet
│       │   ├── agents/
│       │   │   └── page.tsx       # Agent feed
│       │   ├── approvals/
│       │   │   └── page.tsx       # HITL console
│       │   └── analytics/
│       │       └── page.tsx
│       ├── components/
│       └── lib/
└── docs/
    └── architecture.md
```

---

## 12. Verification Plan

### Automated Testing
- **MCP servers:** Unit tests for each tool (correct responses, edge cases)
- **A2A messaging:** Integration tests for negotiation round-trips
- **Workflow engine:** End-to-end test for each demo scenario
- **API endpoints:** Route tests for event ingestion and data retrieval

### Manual / Browser Verification
- **Dashboard:** Visually verify real-time updates via browser
- **Scenario demos:** Run each of the 4 scenarios and verify agent behavior in the UI
- **Scanner failure:** Trigger simulated failure and observe recovery cascade
- **Approval flow:** Submit a HITL escalation and approve from the console

### Build Verification
```bash
# Backend builds
npm run build --workspace=packages/backend

# Frontend builds
npm run build --workspace=packages/frontend

# Full stack runs
docker-compose up
```

---

## Open Questions

> [!IMPORTANT]
> **1. Gemini API key:** Do you already have a Gemini API key set up, or should I configure a `.env` template for it?

> [!IMPORTANT]
> **2. POC agent scope:** The idea doc lists 8 agents. For the POC, I recommend starting with **6 core agents** (Intake, Scheduling, Scanner, AI Triage, Worklist, Exception) and deferring Technologist Support and Follow-up Coordination. Does that work?

> [!IMPORTANT]
> **3. Frontend priority:** Should the frontend be as polished as the Hospital project dashboard, or is a functional-but-simpler dashboard acceptable for the initial build?

> [!IMPORTANT]
> **4. Build approach:** Do you want to start building immediately after approving this plan, or do you want to review/iterate on the architecture first?
