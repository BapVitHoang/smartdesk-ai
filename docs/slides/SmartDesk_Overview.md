---
marp: false
theme: default
paginate: true
style: |
  section { font-size: 24px; }
  h1, h2 { color: #4F46E5; }
  code { font-size: 18px; }
---

# SmartDesk AI
### Intelligent Customer Support & Knowledge Synthesizer

A multi-tenant customer support platform powered by **RAG**, **active knowledge verification**, and an **AI Copilot** for ticket triage.

Team: Dev A (AI Engine & QA) · Dev B (Platform & Integrator) · Dev C (Frontend UX & Docs)

---

## 1. Problem & Goals

**Problem**
- High volume of repetitive questions (login, billing, policies) → overloaded agents, slow responses, inconsistent answers.
- Naive LLM chatbots hallucinate and stop working when the API fails or hits rate limits (HTTP 429).

**Goals**
- Instant answers **with source citations** (`doc_id`, `title`, `page`, `snippet`), grounded only in approved knowledge.
- Automatic ticket triage `#TICK-XXXX`, SLA calculation (Urgent 2h · High 4h · Medium 8h · Low 24h), and draft replies.
- **Always available**: automatic switch to BM25 fallback when AI fails or times out.
- Latency target < 1,500ms (p95 < 2,000ms), LLM timeout capped at 4.0s.

---

## 2. System Architecture

```text
┌──────────── Frontend SPA (React 19 + Vite 6 + Tailwind v4 + TS) ────────────┐
│ ChatView │ TicketFormView │ AgentDashboardView │ KnowledgeManagerView        │
│              services/api (API client + offline fallback data.ts)            │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ HTTP REST / SSE
┌──────────────────── Backend FastAPI (Python 3.11+, Async) ───────────────────┐
│ core/security (sanitize, prompt-injection, PII redaction) · core/prompts     │
│ RAG Service │ Ticket Copilot │ Document Ingestion │ Verification │ Agent Tools│
└───────┬───────────────────────────────┬──────────────────────────────────────┘
        │                               │
┌───────▼──────── AI Layer ─────────┐ ┌─▼────────── Data Layer ─────────────────┐
│ Gemini gemini-3.5-flash-lite      │ │ PostgreSQL 16 + pgvector (Docker)        │
│ + gemini-embedding-001            │ │ ↘ Async SQLite (aiosqlite) for local dev │
│ Ollama qwen2.5:3b + nomic-embed   │ │ seed_faq.json · sample_documents         │
│ Fallback: Okapi BM25 (non-AI)     │ └──────────────────────────────────────────┘
└───────────────────────────────────┘
```

---

## 3. Key Features

| Area | Description |
| :--- | :--- |
| **AI Chat RAG** | Workspace-scoped answers, `temperature=0.2`, citation badges, SSE streaming |
| **Cost-Guard & Fallback** | Timeout / HTTP 429 / error → 60s API cooldown, answers served by BM25 (`is_fallback: true`) |
| **Security** | Prompt injection blocking (HTTP 400 `PROMPT_SECURITY_VIOLATION`), PII redaction, JWT + Google OAuth2, RBAC |
| **Ticket & AI Copilot** | `#TICK-XXXX` generation, category tagging, SLA, draft replies requiring agent approval |
| **Agent Dashboard** | Filter by status (Open/Pending/Resolved), priority, category, and search |
| **Knowledge Studio** | Upload `.pdf/.txt/.md` → chunk → embed → 3-stage verification (Synthetic QA → RAG Test → AI Judge) before publishing |
| **Telemetry** | Token, latency, and AI cost tracking |

---

## 4. Tech Stack, Operations & Team Workflow

**Tech stack**
- Frontend: React 19, Vite 6, Tailwind CSS v4, TypeScript, Lucide, Motion
- Backend: FastAPI async, SQLAlchemy 2.0, Pydantic v2
- AI: Google Gemini / Ollama (selected via `AI_PROVIDER`), BM25 fallback
- Deployment: Docker Compose (PostgreSQL + Backend + Frontend Nginx), Windows script `scripts/start_all.bat`

**Quality & Collaboration**
- Testing: `pytest backend/tests/`, `npm run lint` & `npm run build`, GitHub Actions CI
- Module ownership (Dev A / B / C), frozen shared contract files, enforced by `scripts/check_ownership.py`
- Docs: Architecture, API Contract, Design, ADR-001..004, Test Acceptance
