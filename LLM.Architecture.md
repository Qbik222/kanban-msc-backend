# AI Assistant Architecture (NestJS)

How the kanban AI assistant is implemented in this backend.  
Principles and trust model: [`LLM.documentation.md`](./LLM.documentation.md).  
Allowlist of what the assistant may do: [`LLM.functionality.md`](./LLM.functionality.md).

The assistant is **not** a browser → model call. The path is:

**Angular → NestJS BFF (`AiModule`) → Gemini API**

API keys and permission checks stay on the server. The client only sends a chat message and renders the JSON reply.

## Request path

```
POST /ai/boards/:boardId/chat          JSON
POST /ai/boards/:boardId/chat/stream   SSE (reply.delta, then done)
  JWT + BoardPermissionGuard (board:read)
    → AiInputService
    → ContextAggregatorService
    → LlmOrchestratorService  →  Gemini (generateObject or streamText + Output.object)
    → ActionEngineService     (CardsService + RBAC + same-board check)
    → AiAuditService
```

HTTP contract:

- Body: `{ message: string, focusedCardId?: string }`
- JSON response: `{ reply, intents, executedActions, contextSummary, auditId }`
- SSE events: `reply.delta` `{ text }`, then `done` with the same JSON shape. `error` `{ message }` if the stream fails after headers are sent.

## Module chain → classes

| Architecture step | Nest class | Responsibility |
| --- | --- | --- |
| Input | `AiInputService` | Trim / reject empty messages (DTO also uses class-validator) |
| Context Aggregator | `ContextAggregatorService` | Live board snapshot via `BoardsService` (capped cards/comments, no RAG) |
| LLM Orchestrator | `LlmOrchestratorService` | Prompts, Gemini call, Zod parse |
| Action Engine | `ActionEngineService` | Allowlist, Zod re-parse, same-board scope, RBAC, then `CardsService` |
| Audit | `AiAuditService` | Writes `ai_audit_logs` (`auditId` = document `_id`) |

Controller: [`src/ai/ai.controller.ts`](src/ai/ai.controller.ts)  
Facade: [`src/ai/ai.service.ts`](src/ai/ai.service.ts)

## Orchestrator internals

[`src/ai/llm-orchestrator.service.ts`](src/ai/llm-orchestrator.service.ts) is the only place that talks to an external model.

- **SDK:** Vercel AI SDK (`generateObject` for JSON, `streamText` + `Output.object` for SSE)
- **Provider:** Google Gemini via `@ai-sdk/google`
- **Schema:** [`src/ai/llm.schema.ts`](src/ai/llm.schema.ts) — `{ reply, intents[] }` with a `discriminatedUnion` on intent `type` (max 3)
- **Prompts:** [`src/ai/llm-prompt.ts`](src/ai/llm-prompt.ts) — system rules + user message + compact context JSON

```mermaid
flowchart LR
  chat[POST_ai_boards_boardId_chat]
  input[AiInputService]
  ctx[ContextAggregatorService]
  orch[LlmOrchestratorService]
  gemini[Gemini_API]
  action[ActionEngineService]
  audit[AiAuditService]
  chat --> input --> ctx --> orch
  orch --> gemini
  gemini --> orch
  orch --> action --> audit
```

### Environment

| Variable | Required | Default |
| --- | --- | --- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | yes | — |
| `LLM_MODEL` | no | `gemini-2.0-flash` |

Missing key → HTTP `503` (`LLM is not configured`).  
Provider / parse failures → HTTP `502` (`LLM provider request failed`).  
Raw Gemini errors and the API key are never returned or logged.

## What stays on the server

- Gemini API key
- Prompt assembly and structured-output validation
- RBAC: `JwtAuthGuard` + `BoardPermissionGuard` + `board:read` on the chat route
- Mutations: Action Engine calls `CardsService` only after `hasPermission` and a same-board check — never raw model JSON against MongoDB

The model never sees other users’ credentials and has no direct database access.

## Current vs next

| Now | Later |
| --- | --- |
| JSON chat and SSE `POST .../chat/stream` | Angular widget in the SPA repo |
| Gemini + Zod intents | Optional provider swap via env / adapter |
| Allowlisted intents execute via `CardsService` | Optional confirm step before mutations |
| `ai_audit_logs` collection | Optional board history endpoint |
| Live board snapshot only | Optional RAG |

## Related docs

- [`LLM.documentation.md`](./LLM.documentation.md) — trust principle
- [`LLM.functionality.md`](./LLM.functionality.md) — capability allowlist
- Ukrainian copy: [`docs/LLM.Architecture.md`](./docs/LLM.Architecture.md)
