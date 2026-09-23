# AI Assistant on the Kanban Board (LLM Architecture)

The kanban AI assistant is **not** a direct LLM call from the browser. The chain is:

**client → BFF/proxy → model API**

API keys and permission checks live only on the server. The client owns UI and state; streaming (SSE) is used for UX.

## Module chain

```
Input → Context Aggregator → LLM Orchestrator → Action Engine → Audit
```

### 1. Input

Chat / widget on the client. Input validation before the request hits the server (length, format, empty messages, etc.).

### 2. Context Aggregator

Collects relevant board context: cards, comments, deadlines. Optionally RAG (search over card history / descriptions) to keep the prompt bounded.

### 3. LLM Orchestrator

Prompt construction and model routing (lighter vs stronger model depending on the task). The single place that calls the external LLM API.

### 4. Action Engine

Parses structured intents from the model response, for example:

- “create a card”
- “move a deadline”
- “add a comment”

Intents map **only** to allowed internal API calls on the server (JWT / Owner–Editor–Viewer RBAC). The model never mutates data directly.

### 5. Audit

Logging: who asked what, which intent ran, and when. User feedback (success / denied / needs clarification).

## Security (core idea)

| Layer | Responsibility |
|-------|----------------|
| **Client** | Chat UI, local state, rendering the streamed reply |
| **BFF / proxy** | Session validation, RBAC, model secrets, LLM calls, actions via internal services |
| **LLM API** | Text / structured-intent generation — no access to MongoDB or user credentials |

- Model API keys **never** reach the browser.
- Every board mutation goes through existing backend guards and services.
- Streaming (SSE) improves UX but does not change the trust model: tokens and permissions are checked on the server.

## Trust principle

> The client proposes an intent via chat. The server decides whether it can run and how — through its own Action Engine, not by blindly executing the model’s reply.
