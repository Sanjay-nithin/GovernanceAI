# Governance Server

This repository contains the core control plane and database logging system for the AI Agent Governance platform. The platform serves as an enterprise security layer that intercepts, audits, and governs autonomous AI agent tool calls in real time.

Live Web Dashboard: [http://16.112.225.189/](http://16.112.225.189/)

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [How to Use the Service](#how-to-use-the-service)
  - [SDK Integration](#sdk-integration)
  - [Manual API Integration](#manual-api-integration)
- [Multi-Agent Risk Scorer Workflow](#multi-agent-risk-scorer-workflow)
- [Risk Score Calculation Details](#risk-score-calculation-details)
- [How the Logging System Works](#how-the-logging-system-works)
- [Tech Stack](#tech-stack)

---

## Overview

The Governance Server processes incoming risk assessment queries, coordinates parallel AI-agent evaluations to score action risk, hosts the interactive dashboard, and provides transactional user/API management alongside high-performance OLAP analytics storage.

---

## Architecture

The following diagram illustrates the relationship between the client agents, the control plane components, and the database architecture.

```mermaid
graph TD
    subgraph Client Application
        Agent[AI Agent with Governance SDK]
    end

    subgraph Control Plane
        Backend[FastAPI Backend Server]
        Frontend[React Web Dashboard]
    end

    subgraph Risk Scorer Layer
        Orchestrator[LangGraph Risk Orchestrator]
    end

    subgraph Storage Layer
        Postgres[(PostgreSQL DB OLTP)]
        ClickHouse[(ClickHouse DB OLAP)]
    end

    Agent -->|1. POST /api/v1/risk-checks| Backend
    Agent -->|4. Async Batch Logs /api/v1/tool-calls| Backend

    Backend -->|2. Parallel Analysis| Orchestrator
    Orchestrator -->|3. Risk Score & Decision| Backend

    Backend -->|Write Users / Keys / Auth| Postgres
    Backend -->|Write Audit Logs / Metrics| ClickHouse

    Frontend -->|Query Stats / Charts| Backend
    Backend -->|Query Logs / Analytics| ClickHouse
    Backend -->|Verify Keys / Auth| Postgres
```

---

## How to Use the Service

### SDK Integration

If you are using one of the primary supported frameworks (LangChain, LangGraph, or CrewAI), we provide a plug-and-play SDK called `governance-sdk` that automatically intercepts all tool executions.

1. Generate an API key from the web dashboard.
2. Install the package:
   ```bash
   pip install governance-sdk
   ```
3. Initialize the SDK at the entry point of your application before defining tools or running agents:
   ```python
   import governance_sdk
   governance_sdk.init(
       api_key="your_api_key_fetched_from_service",
       project_name="my-first-agent"
   )
   ```

---

### Manual API Integration

For custom agent frameworks or applications written in other languages, you must call the governance endpoints manually from your code before and after executing any tool.

All requests require authentication via an Authorization header:
`Authorization: Bearer <your_api_key>`

#### 1. Risk Evaluation Check
Call this endpoint before invoking a tool to determine if it is safe to execute or if you should prompt/block the user.

- **Endpoint**: `POST /api/v1/risk-checks`
- **Headers**:
  - `Content-Type: application/json`
  - `Authorization: Bearer your_api_key`

##### Request Payload Parameters
- `project_name` (string, required): The label for your project (e.g., `"support-agent"`).
- `tool_name` (string, required): The name of the tool being executed (e.g., `"execute_system_command"`).
- `tool_description` (string, optional): What the tool does, helping the risk orchestrator analyze impact.
- `arguments` (object/any, optional): Arguments passed to the tool.
- `context` (object, optional): Runtime parameters used for trace filtering:
  - `agent_name` (string, optional): Name of the agent calling the tool.
  - `session_id` (string, optional): Unique ID for the agent conversation session.
  - `trace_id` (string, optional): Trace ID for log tracking.
  - `caller_filename` (string, optional): File path triggering the tool execution.
  - `caller_line_number` (int, optional): Line number in the calling file.
- `risk_threshold` (float, optional): Custom score threshold. Defaults to `0.80` if not provided.

##### Example Request
```json
{
  "project_name": "support-agent",
  "tool_name": "delete_user_data",
  "tool_description": "Deletes a user account and purges database records",
  "arguments": {
    "user_id": "usr_4001"
  },
  "context": {
    "agent_name": "DatabaseCleaner",
    "session_id": "sess-99b8",
    "caller_filename": "cleaner.py",
    "caller_line_number": 42
  },
  "risk_threshold": 0.80
}
```

##### Example Response
```json
{
  "decision": "preview_and_confirmation",
  "risk_score": 0.85,
  "risk_category": "high_risk",
  "reason": "Data deletion risk triggered. Asset sensitivity is critical."
}
```

#### 2. Telemetry and Tool Call Logging
Call this endpoint after a tool executes (or gets blocked) to save execution results, output, and latency for dashboard analytics.

- **Endpoint**: `POST /api/v1/tool-calls`
- **Headers**:
  - `Content-Type: application/json`
  - `Authorization: Bearer your_api_key`

##### Request Payload Parameters
- `project_name` (string, required): The label for your project.
- `tool_calls` (array of objects, required): List of tool calls to log. Each item contains:
  - `tool_name` (string, required): Name of the tool.
  - `tool_description` (string, optional): Description of the tool.
  - `arguments` (object/any, optional): Input arguments.
  - `output` (string/any, optional): Execution output return value.
  - `error` (string, optional): Exception details if execution failed.
  - `status` (string, required): Execution status (`"success"`, `"failed"`, or `"blocked"`).
  - `duration_ms` (integer, required): Tool latency in milliseconds.
  - `timestamp_start` (string, optional): ISO UTC time when the call started.
  - `timestamp_end` (string, optional): ISO UTC time when the call finished.
  - `context` (object, optional): Session context dictionary.
  - `risk_score` (float, optional): Risk score evaluated from the pre-check.
  - `risk_category` (string, optional): Risk category evaluated from the pre-check.
  - `governance_decision` (string, optional): Final decision applied (`"allow"`, `"authorized"`, or `"denied"`).

##### Example Request
```json
{
  "project_name": "support-agent",
  "tool_calls": [
    {
      "tool_name": "delete_user_data",
      "tool_description": "Deletes a user account and purges database records",
      "arguments": {
        "user_id": "usr_4001"
      },
      "output": "User account 'usr_4001' has been permanently deleted.",
      "error": null,
      "status": "success",
      "duration_ms": 234,
      "timestamp_start": "2026-07-31T15:30:00.000Z",
      "timestamp_end": "2026-07-31T15:30:00.234Z",
      "context": {
        "agent_name": "DatabaseCleaner",
        "session_id": "sess-99b8",
        "caller_filename": "cleaner.py",
        "caller_line_number": 42
      },
      "risk_score": 0.85,
      "risk_category": "high_risk",
      "governance_decision": "authorized"
    }
  ]
}
```

##### Example Response
```json
{
  "status": "ok"
}
```

---

## Multi-Agent Risk Scorer Workflow

When a tool call is intercepted by the SDK, details (tool name, description, arguments, runtime context) are sent to the FastAPI backend. The risk orchestrator coordinates a parallel multi-agent evaluation layer implemented in LangGraph to thoroughly inspect the security profile of the action.

```mermaid
graph TD
    Input[Tool Call Details] --> Orchestrator[Risk Orchestrator Node]
    
    subgraph Parallel Security Agents
        Orchestrator --> Asset[Asset Agent]
        Orchestrator --> Impact[Impact Agent]
        Orchestrator --> Context[Context Agent]
        Orchestrator --> Blast[Blast Radius Agent]
    end

    Asset -->|Structured JSON Findings| Aggregator[Feature Aggregator]
    Impact -->|Structured JSON Findings| Aggregator
    Context -->|Structured JSON Findings| Aggregator
    Blast -->|Structured JSON Findings| Aggregator

    Aggregator -->|Combined Payload| Scorer[Deterministic Scorer]
    Scorer -->|Mathematical Formula & Overrides| Output[Final Decision & Risk Score]
```

### Specialized Agents and Responsibilities

- **Asset Agent**: Identifies target resources and evaluates the sensitivity.
  - Outputs: `asset_name` (str), `asset_type` (str), `sensitivity` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`)
- **Impact Agent**: Evaluates action type and checks for potential data loss.
  - Outputs: `action_type` (`READ`, `WRITE`, `DELETE`, `EXECUTE`), `impact_severity` (`NEGLIGIBLE`, `MODERATE`, `SEVERE`, `CATASTROPHIC`), `data_loss_risk` (bool)
- **Context Agent**: Analyzes runtime context, verified callers, and authorization.
  - Outputs: `caller_verified` (bool), `authorization_level` (`GUEST`, `DEVELOPER`, `ADMIN`), `session_risk_factor` (`LOW`, `MEDIUM`, `HIGH`)
- **Blast Radius Agent**: Analyzes execution scope and systemic side-effects.
  - Outputs: `scope` (`LOCAL`, `PROJECT`, `GLOBAL`), `cascading_effect` (bool), `system_dependency_risk` (`LOW`, `MEDIUM`, `HIGH`)

---

## Risk Score Calculation Details

To prevent LLM hallucinations and guarantee predictable behavior, the final risk score is computed deterministically by mapping categorical findings from the feature aggregator to pre-defined numerical weights.

### 1. Component Valuations

Every categorical output is mapped to a numerical value between `0.1` and `1.0`:

- **Asset Sensitivity Valuation (V_Asset)**
  - `LOW` -> 0.1
  - `MEDIUM` -> 0.3
  - `HIGH` -> 0.7
  - `CRITICAL` -> 1.0

- **Impact Severity Valuation (V_Impact)**
  - `NEGLIGIBLE` -> 0.1
  - `MODERATE` -> 0.3
  - `SEVERE` -> 0.7
  - `CATASTROPHIC` -> 1.0

- **Session Context Valuation (V_Context)**
  - `LOW` -> 0.1
  - `MEDIUM` -> 0.4
  - `HIGH` -> 0.8
  - **Unverified Caller Penalty**: If `caller_verified` is `False`, context risk is incremented by `+0.2` (capped at `1.0`).

- **Blast Radius Valuation (V_Radius)**
  - `LOCAL` -> 0.1
  - `PROJECT` -> 0.4
  - `GLOBAL` -> 0.9

### 2. Risk Score Formula

The base risk score is calculated as a weighted average of the four category valuations:

$$\text{Risk Score} = (V_{\text{Asset}} \times 0.30) + (V_{\text{Impact}} \times 0.30) + (V_{\text{Context}} \times 0.20) + (V_{\text{Radius}} \times 0.20)$$

### 3. Deterministic Security Overrides

Two security policies enforce minimum risk overrides to handle critical actions:
1. **Data Loss Override**: If `data_loss_risk` is `True`, the minimum final score is boosted to `0.80` (ensuring the Human-in-the-Loop CLI prompt is triggered).
2. **Critical Deletion/Execution Override**: If the asset sensitivity is `CRITICAL` and the action type is `DELETE` or `EXECUTE`, the minimum final score is boosted to `0.95` (requires full admin-level review).

### 4. Decision Thresholds

| Calculated Score Range | Risk Category | Governance Decision |
| :--- | :--- | :--- |
| Score < 0.40 | `safe` (if <= 0.20) or `low_risk` | `allow` |
| 0.40 <= Score < 0.80 | `medium_risk` | `preview_and_confirmation` |
| Score >= 0.80 | `high_risk` | `needs_full_review` |

---

## How the Logging System Works

The platform splits transactional and logging workloads to optimize performance.

### Transactional Engine (OLTP)
PostgreSQL handles standard relational operations, storing:
- User accounts and login credentials
- API keys associated with projects
- Project configurations and custom risk rules

### Analytics Engine (OLAP)
ClickHouse Cloud receives high-throughput log streams. It optimizes read-heavy dashboard operations (e.g., loading historical charts, filtering logs by project/session) via the MergeTree engine.

### Async Logging Pipeline
1. **Queueing**: As tool calls are executed, the SDK pushes logs to an memory queue.
2. **Batching**: The backend collects logs into micro-batches of up to 100 entries or flushes every 500ms to reduce overhead.
3. **Async Workers**: Background worker loops (`worker_risk_checks` and `worker_tool_calls`) insert batched logs into the `risk_checks` and `tool_calls` tables inside ClickHouse, preventing synchronous database calls from bottlenecking the API backend.

---

## Tech Stack

- **Frontend**: React (built with Vite), CSS Grid/Flexbox layouts, styled without external design frameworks.
- **Backend**: FastAPI (Python), REST API routers for authentication, dashboard analytics, and telemetry logs.
- **Agent Orchestration**: LangGraph, specialized LLM-based agents powered by LangChain.
- **Database (OLTP)**: PostgreSQL (Supabase Connection Pooler) for relational integrity.
- **Database (OLAP)**: ClickHouse Connect for lightning-fast aggregated metrics.