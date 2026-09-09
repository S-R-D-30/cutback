# 🎬 CUTBACK

> **AI Audience Intelligence for Streaming — Detect. Investigate. Predict. Intervene.**

CUTBACK is an AI-powered audience intelligence system for streaming studios. It analyzes scene-level viewer telemetry in **ClickHouse**, uses **Google Gemini on Vertex AI** and **Google Agent Development Kit (ADK)** to investigate audience anomalies through **ClickHouse MCP**, and gives producers a workflow for testing potential narrative interventions.

Instead of stopping at:

> "Viewers are dropping here."

CUTBACK aims to answer:

> **"Where are viewers leaving, why might it be happening, what is the risk, and what could we test next?"**

---

## ✨ Why CUTBACK?

Streaming platforms generate enormous amounts of behavioral data, but raw analytics do not automatically become useful creative decisions.

CUTBACK connects the analytics and decision-making loop:

```text
Viewer Telemetry
       │
       ▼
   ClickHouse
       │
       ▼
Anomaly Detection
       │
       ▼
 Google AI Agent
       │
       ▼
Evidence-Based Investigation
       │
       ▼
 Intervention Recommendation
       │
       ▼
 What-If / A-B Simulation
       │
       ▼
 Retention Outcome
```

The system is designed around a simple loop:

**👀 Observe → 🚨 Detect → 🔎 Investigate → 🔮 Predict → 🎬 Intervene → 📈 Measure → 🧠 Learn**

---

# 🚀 What CUTBACK Does

### 🚨 1. Detect audience anomalies

CUTBACK analyzes scene-level viewing behavior and identifies sequential drops in audience retention.

The anomaly system is configurable through:

- **Retention Drop Sensitivity (%)**
- **Minimum Cohort Size**

This allows producers to control how sensitive the system should be and avoid treating very small viewer groups as meaningful signals.

### 🔎 2. Investigate the anomaly

When an anomaly is detected, the Director Agent can query ClickHouse through MCP.

The investigation workflow includes:

1. Calculating average `watch_duration` for scenes.
2. Counting unique viewers.
3. Identifying severe scene-level drops.
4. Performing deeper device-level analysis when appropriate.
5. Comparing alternative hypotheses.
6. Producing a structured diagnostic report.

The goal is to distinguish between possibilities such as:

- 🎭 Content / creative issue
- 📱 Device-specific issue
- ✅ No significant anomaly

### 🔮 3. Predict risk

CUTBACK uses the observed audience trajectory to help estimate what could happen if a retention problem continues.

### 🎬 4. Test interventions

The producer can select configurable narrative levers such as:

- **Inject Suspense Beat** — +25s projected retention
- **Resolve Character Conflict** — +20s projected retention
- **Increase Scene Pacing** — +15s projected retention

Multiple levers can be combined in a What-If simulation.

### 💾 5. Persist configuration

The Configuration tab is backed by ClickHouse rather than temporary frontend state.

Two dedicated tables store:

```text
cutback_system_config
cutback_intervention_registry
```

Therefore, custom anomaly thresholds and intervention levers survive application reloads.

### 💬 6. Ask CUTBACK

Producers can also ask questions in natural language.

The conversational agent determines what telemetry needs to be queried, uses ClickHouse through MCP, and returns a data-driven answer.

---

# 🏗️ Architecture

```text
┌───────────────────────────────────────────────────────────────┐
│                         CUTBACK UI                            │
│                     React + TypeScript                       │
│                                                               │
│  Control Room │ Investigation │ Alerts │ Configuration │ Chat │
└──────────────────────────────┬────────────────────────────────┘
                               │ REST API / SSE
                               ▼
┌───────────────────────────────────────────────────────────────┐
│                         FastAPI                               │
│                           main.py                             │
│                                                               │
│  /api/episodes          /api/investigate                     │
│  /api/config            /api/interventions                   │
│  /api/deploy-fix        /api/chat                             │
│  /api/overview/stream                                         │
└──────────────┬───────────────────────┬────────────────────────┘
               │                       │
               │                       ▼
               │              ┌───────────────────────┐
               │              │ Google ADK Agents     │
               │              │                       │
               │              │ • Director Agent      │
               │              │ • Chat Analyst        │
               │              │ • Intervention Agent  │
               │              └───────────┬───────────┘
               │                          │
               │                    MCP / SQL
               │                          │
               ▼                          ▼
┌───────────────────────────────────────────────────────────────┐
│                     ClickHouse Cloud                          │
│                                                               │
│  viewing_events                                                │
│  cutback_system_config                                         │
│  cutback_intervention_registry                                 │
└───────────────────────────────────────────────────────────────┘
```

---

# 🧰 Technology Stack

## Google Cloud / Google AI

- **Google Cloud Vertex AI**
- **Gemini 2.5 Flash**
- **Google Agent Development Kit (ADK)**

## ClickHouse

- **ClickHouse Cloud**
- **ClickHouse**
- **ClickHouse MCP**
- **Model Context Protocol (MCP)**

## Application

- **Python**
- **FastAPI**
- **React**
- **TypeScript**
- **Tailwind CSS**
- **Recharts**
- **SQL**
- **REST API**
- **Server-Sent Events (SSE)**

---

# 📁 Project Structure

A recommended repository structure is:

```text
CUTBACK/
│
├── frontend/
│   ├── src/
│   │   └── App.tsx
│   ├── package.json
│   └── ...
│
├── backend/
│   ├── main.py
│   ├── agent.py
│   ├── requirements.txt
│   └── ...
│
├── sql/
│   ├── schema.sql
│   └── seed.sql
│
├── .env.example
├── LICENSE
├── README.md
└── ...
```

> Adapt the directory names above to match the final repository structure before submission. The repository should contain **all source code, assets, and setup instructions required to run the project**.

---

# ⚡ Quick Start

## 1. Prerequisites

Install:

- Python 3.10+
- Node.js 18+
- npm
- A Google Cloud project with Vertex AI enabled
- A ClickHouse Cloud instance
- Git

You will also need credentials/configuration for:

- Google Cloud / Vertex AI
- ClickHouse Cloud
- ClickHouse MCP

---

# ☁️ Google Cloud Setup

CUTBACK uses Gemini through Vertex AI.

The backend configures Vertex AI with:

```python
os.environ["GOOGLE_GENAI_USE_VERTEXAI"] = "1"
os.environ["GOOGLE_CLOUD_PROJECT"] = os.getenv(
    "GOOGLE_CLOUD_PROJECT",
    "YOUR_GOOGLE_CLOUD_PROJECT"
)
os.environ["GOOGLE_CLOUD_LOCATION"] = os.getenv(
    "GOOGLE_CLOUD_LOCATION",
    "us-central1"
)
```

Before running the application:

1. Create/select a Google Cloud project.
2. Enable Vertex AI.
3. Configure Google Cloud authentication.
4. Set the project ID and region in your environment.
5. Ensure the account running the application can access Vertex AI.

For local development, use your normal Google Cloud authentication method and **never commit credentials to Git**.

---

# 🗄️ ClickHouse Setup

CUTBACK uses ClickHouse Cloud for viewer telemetry and persistent configuration.

The application expects the following main analytics table:

```text
viewing_events
```

The agent is designed around fields including:

```text
event_id
viewer_id
episode_id
scene_id
timestamp
watch_duration
device
viewer_type
```

## Persistent configuration tables

Create these tables once in ClickHouse Cloud:

```sql
CREATE TABLE IF NOT EXISTS cutback_system_config
(
    config_id UInt8,
    retentionDropSensitivity UInt32,
    minimumCohortSize UInt32,
    updated_at DateTime DEFAULT now()
)
ENGINE = ReplacingMergeTree(updated_at)
ORDER BY config_id;

CREATE TABLE IF NOT EXISTS cutback_intervention_registry
(
    id String,
    name String,
    weight Int32,
    updated_at DateTime DEFAULT now()
)
ENGINE = ReplacingMergeTree(updated_at)
ORDER BY id;
```

Seed the default threshold configuration:

```sql
INSERT INTO cutback_system_config
(
    config_id,
    retentionDropSensitivity,
    minimumCohortSize
)
SELECT
    1,
    35,
    50
WHERE NOT EXISTS
(
    SELECT 1
    FROM cutback_system_config
    WHERE config_id = 1
);
```

Seed the initial intervention registry:

```sql
INSERT INTO cutback_intervention_registry (id, name, weight)
SELECT 'suspense', 'Inject Suspense Beat', 25
WHERE NOT EXISTS
(
    SELECT 1
    FROM cutback_intervention_registry
    WHERE id = 'suspense'
);

INSERT INTO cutback_intervention_registry (id, name, weight)
SELECT 'conflict', 'Resolve Character Conflict', 20
WHERE NOT EXISTS
(
    SELECT 1
    FROM cutback_intervention_registry
    WHERE id = 'conflict'
);

INSERT INTO cutback_intervention_registry (id, name, weight)
SELECT 'pacing', 'Increase Scene Pacing', 15
WHERE NOT EXISTS
(
    SELECT 1
    FROM cutback_intervention_registry
    WHERE id = 'pacing'
);
```

---

# 🔐 Environment Variables

Create a local `.env` file.

Example:

```env
# Google Cloud / Vertex AI
GOOGLE_CLOUD_PROJECT=YOUR_GOOGLE_CLOUD_PROJECT
GOOGLE_CLOUD_LOCATION=us-central1

# ClickHouse Cloud
CLICKHOUSE_HOST=YOUR_CLICKHOUSE_HOST
CLICKHOUSE_PORT=8443
CLICKHOUSE_USER=YOUR_CLICKHOUSE_USER
CLICKHOUSE_PASSWORD=YOUR_CLICKHOUSE_PASSWORD

# Frontend -> Backend
VITE_API_BASE_URL=http://127.0.0.1:8000
```

### ⚠️ Important

**Never commit `.env` to the public repository.**

Add it to `.gitignore`:

```gitignore
.env
.env.*
!.env.example
node_modules/
__pycache__/
.venv/
mcp_venv/
dist/
```

---

# 🐍 Backend Setup

From the backend directory:

```bash
python -m venv .venv
```

### Windows

```bash
.venv\Scripts\activate
```

### macOS / Linux

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the API:

```bash
uvicorn main:app --reload --port 8000
```

The backend should then be available at:

```text
http://127.0.0.1:8000
```

---

# 🤖 ClickHouse MCP Setup

CUTBACK's AI agents connect to ClickHouse through the ClickHouse MCP server.

The backend launches the MCP executable and supplies the ClickHouse connection through environment variables:

```text
CLICKHOUSE_HOST
CLICKHOUSE_USER
CLICKHOUSE_PASSWORD
CLICKHOUSE_PORT
```

The current implementation expects the MCP executable at:

```text
mcp_venv\Scripts\mcp-clickhouse.exe
```

If your final repository uses a different MCP installation path, update the path in `agent.py` accordingly.

The important requirement is that the running application actually starts the ClickHouse MCP server and the AI agents receive the MCP toolset at runtime.

---

# ⚛️ Frontend Setup

From the frontend directory:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

The frontend reads:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

and communicates with the FastAPI backend.

---

# 🔌 API Overview

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/episodes` | GET | Load available episodes |
| `/api/investigate` | POST | Run AI investigation for an episode |
| `/api/overview/stream` | GET | Stream live system overview through SSE |
| `/api/config` | GET | Load persisted anomaly thresholds |
| `/api/config` | POST | Persist anomaly thresholds |
| `/api/interventions` | GET | Load intervention registry |
| `/api/interventions` | POST | Add an intervention lever |
| `/api/interventions/{id}` | DELETE | Remove an intervention lever |
| `/api/deploy-fix` | POST | Run intervention simulation / evaluation |
| `/api/chat` | POST | Ask CUTBACK a natural-language analytics question |

---

# ⚙️ Configuration Persistence

The Configuration tab is intentionally backed by ClickHouse.

When a producer clicks **Apply Thresholds**:

```text
React
  │
  │ POST /api/config
  ▼
FastAPI
  │
  │ INSERT / UPDATE
  ▼
cutback_system_config
  │
  ▼
ClickHouse Cloud
```

When the page reloads:

```text
ClickHouse Cloud
       │
       ▼
GET /api/config
       │
       ▼
React Configuration UI
```

The same pattern is used for the intervention registry:

```text
Add Lever / Remove
        │
        ▼
FastAPI
        │
        ▼
cutback_intervention_registry
        │
        ▼
ClickHouse Cloud
```

This prevents custom configuration from disappearing when the website is refreshed.

---

# 🧠 Agent Workflows

## 🎯 Director Agent

The Director Agent is responsible for diagnostic investigation.

It:

1. Receives an episode to investigate.
2. Queries `viewing_events`.
3. Calculates scene-level audience behavior.
4. Identifies severe retention drops.
5. Performs device-level analysis when required.
6. Evaluates alternative hypotheses.
7. Produces a structured diagnostic report.
8. Recommends a simulated intervention experiment.

---

## 💬 Conversational Analyst

The conversational agent allows producers to ask natural-language questions about the telemetry.

Example:

```text
Which scene had the biggest retention problem in Episode E05?
```

The agent determines the appropriate ClickHouse query, executes it through MCP, and returns the result in a readable format.

---

## 🧪 Intervention Evaluator

After a producer selects intervention levers, CUTBACK can evaluate the simulated intervention against the episode's observed baseline.

The evaluator compares:

```text
Pre-Fix Average
       ↓
Intervention
       ↓
Post-Fix Average
```

and classifies the result as:

- **SUCCESS**
- **PARTIAL IMPROVEMENT**
- **FAILURE**

---

# 🎬 Example User Flow

### Step 1 — Open the Control Room

The producer sees the current system overview and audience anomalies.

### Step 2 — Select an episode

The producer chooses an episode requiring investigation.

### Step 3 — Investigate

CUTBACK's Director Agent queries ClickHouse through MCP.

### Step 4 — Understand the problem

The system presents:

- Retention trajectory
- Worst scene
- Device-level evidence
- AI investigation report
- Root-cause hypothesis
- Predictive risk

### Step 5 — Choose an intervention

The producer selects one or more narrative levers.

Example:

```text
✓ Inject Suspense Beat       +25s
✓ Increase Scene Pacing      +15s
```

### Step 6 — Run the experiment

CUTBACK simulates the combined intervention and evaluates the outcome.

### Step 7 — Configure the system

The producer can change:

```text
Retention Drop Sensitivity
Minimum Cohort Size
```

and add/remove custom intervention levers.

### Step 8 — Reload

The configuration remains because it is persisted in ClickHouse.

---

# 🧪 Example Intervention Model

For the prototype, each intervention has a configurable retention-recovery weight.

For selected interventions:

$$
W_{total} = \sum_{i=1}^{n} W_i
$$

The simulated retention improvement is then evaluated against the detected anomaly floor and the episode's healthy baseline.

For example:

```text
Inject Suspense Beat       +25s
Increase Scene Pacing      +15s
────────────────────────────────
Combined projected impact  +40s
```

> These intervention weights are a prototype simulation mechanism, not a claim that a real-world creative change will always produce exactly the stated number of seconds.

---

# 🔒 Security Notes

This project is intended as a hackathon prototype.

Before production deployment:

- Use secret management instead of `.env` credentials.
- Restrict ClickHouse permissions.
- Restrict CORS origins.
- Add authentication and authorization.
- Validate all API inputs.
- Add rate limiting.
- Add audit logging.
- Use separate development and production databases.
- Never expose ClickHouse credentials to the frontend.

---

# 🏆 Hackathon Submission Notes

CUTBACK is built for the **ClickHouse partner track**.

The project demonstrates actual runtime use of:

### Google Cloud

- Google Cloud Vertex AI
- Gemini 2.5 Flash
- Google Agent Development Kit (ADK)

### Partner Technology

- ClickHouse Cloud
- ClickHouse
- ClickHouse MCP
- Model Context Protocol (MCP)

The AI agents do not merely reference these technologies in documentation: the application uses them as part of the runtime workflow.

---

# 🎥 3-Minute Demo / Trailer Structure

The hackathon requires a **3-minute demo video**, not a cinematic trailer.

A suggested structure:

```text
00:00 – 00:20
Problem
"Streaming teams know viewers are leaving, but not always why."

00:20 – 00:45
CUTBACK overview
Show the Control Room.

00:45 – 01:20
Anomaly detection
Show an episode with a retention drop.

01:20 – 01:55
AI investigation
Run the Director Agent and show its ClickHouse-backed analysis.

01:55 – 02:25
Intervention
Select narrative levers and run the What-If / intervention experiment.

02:25 – 02:45
Configuration
Change thresholds or add an intervention lever.

02:45 – 03:00
Persistence + closing
Refresh the application and demonstrate that the configuration remains.

End:
"Don't just detect the drop. Understand it. Test it. CUTBACK."
```

---

# 📦 Submission Checklist

Before submitting to Devpost, verify every item:

- [ ] Hosted project URL works without requiring local setup.
- [ ] 3-minute demo video is publicly accessible.
- [ ] Demo is in English or has English subtitles.
- [ ] Public GitHub / GitLab / Bitbucket repository.
- [ ] Repository contains all source code.
- [ ] Repository contains required assets and setup instructions.
- [ ] `README.md` explains how to run the project.
- [ ] `LICENSE` contains a complete OSI-approved open-source license.
- [ ] `.env` and secrets are excluded from Git.
- [ ] Google Cloud products are actually imported/called in code.
- [ ] ClickHouse is actually used at runtime.
- [ ] ClickHouse MCP is actually used by the agent workflow.
- [ ] Partner track is set to **ClickHouse**.
- [ ] Hosted application can demonstrate the core workflow.
- [ ] Configuration persistence can be demonstrated.
- [ ] Devpost submission form is complete.
- [ ] Official hackathon rules have been reviewed.

---

# 🌟 What We Built

CUTBACK is more than an analytics dashboard.

It is a prototype of an **AI-powered decision loop for streaming production**:

```text
             👀 AUDIENCE
                  │
                  ▼
             📊 TELEMETRY
                  │
                  ▼
            🚨 ANOMALY
                  │
                  ▼
          🤖 AI INVESTIGATION
                  │
                  ▼
            🔮 PREDICT RISK
                  │
                  ▼
          🎬 TEST INTERVENTION
                  │
                  ▼
            📈 MEASURE RESULT
                  │
                  ▼
             🧠 LEARN
```

Our vision is not to replace writers, directors, or producers.

It is to give them a faster, evidence-based understanding of what the audience is experiencing — and a way to test what they could do next.

> **Don't just tell the studio that viewers are leaving. Help them understand why — and decide what to try next.** 🎬

---

# 👥 Team

**CUTBACK — AI Audience Intelligence for Streaming**

Built for the **Agentic Cinema: The Blockbuster Hackathon**.

---

## 📄 License

This project is open source under the **MIT License**.

See [`LICENSE`](LICENSE) for the complete license text.
