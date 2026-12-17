# AI Assistant Architecture (NestJS)

How the kanban AI assistant is implemented in this backend.  
Principles and trust model: [`LLM.documentation.md`](./LLM.documentation.md).  
Allowlist of what the assistant may do: [`LLM.functionality.md`](./LLM.functionality.md).

The assistant is **not** a browser → model call. The path is:

**Angular → NestJS BFF (`AiModule`) → Provider Gateway → Gemini and/or Groq**

API keys and permission checks stay on the server. The client only sends a chat message and renders the JSON reply.

## Request path

```
POST /ai/boards/:boardId/chat          JSON
POST /ai/boards/:boardId/chat/stream   SSE (reply.delta, then done)
  JWT + BoardPermissionGuard (board:read)
    → AiInputService
    → ContextAggregatorService
    → LlmOrchestratorService
         → LlmGatewayService (primary → failover backup)
              → GeminiProvider (@ai-sdk/google) and/or GroqProvider (@ai-sdk/groq)
    → ActionEngineService     (CardsService + RBAC + same-board check)
    → AiAuditService
```

HTTP contract:

- Body: `{ message: string, focusedCardId?: string }`
- JSON response: `{ reply, intents, executedActions, provider, model, contextSummary, auditId }`
- SSE events: `reply.delta` `{ text }`, then `done` with the same JSON shape. `error` `{ message }` if the stream fails after headers are sent.

## Module chain → classes

| Architecture step | Nest class | Responsibility |
| --- | --- | --- |
| Input | `AiInputService` | Trim / reject empty messages (DTO also uses class-validator) |
| Context Aggregator | `ContextAggregatorService` | Live board via `BoardsService`; lexical card ranking when the board exceeds 50 cards |
| LLM Orchestrator | `LlmOrchestratorService` | Prompts, delegates to gateway, maps result |
| Provider Gateway | `LlmGatewayService` | Env primary/backup order; catch retryable errors; silent failover |
| Gemini strategy | `GeminiProvider` | Google models + intra-provider model chain |
| Groq strategy | `GroqProvider` | GroqCloud Llama model |
| Action Engine | `ActionEngineService` | Allowlist, Zod re-parse, same-board scope, RBAC, then `CardsService` |
| Audit | `AiAuditService` | Writes `ai_audit_logs` (`auditId` = document `_id`; stores `provider` + `model`) |

Controller: [`src/ai/ai.controller.ts`](src/ai/ai.controller.ts)  
Facade: [`src/ai/ai.service.ts`](src/ai/ai.service.ts)

## Provider Gateway (Strategy + Failover)

Providers live under [`src/ai/providers/`](src/ai/providers/):

- `LlmProvider` interface — `generate` / `stream` with shared Zod schema
- `LlmProviderError` — maps SDK failures; `retryable` for failover
- `LlmGatewayService` — tries primary, on retryable failure logs `llm_provider_failover` and calls backup with the same prompts
- Groq uses a flat wire schema (`llmOutputSchemaStrict`, no `oneOf`) then `normalizeLlmOutput` (coerce bare intent arrays, strip nulls) → soft `llmOutputSchema`. Structured-output schema mismatch is retryable for provider failover.

**Retryable for cross-provider failover:** HTTP `403`, `404`, `429`, `503`; status names `NOT_FOUND`, `PERMISSION_DENIED`, `RESOURCE_EXHAUSTED`, `UNAVAILABLE`, `TOO_MANY_REQUESTS`; network/timeouts.  
SSE failover runs **only before the first reply delta** is yielded (no mid-stream provider switch).

Inside Gemini, models still chain: `LLM_MODEL` → `gemini-3.8-flash` → `gemini-2.5-flash` → `gemini-2.5-flash-lite` before escalating to the backup provider.

```mermaid
flowchart LR
  chat[POST_ai_boards_boardId_chat]
  input[AiInputService]
  ctx[ContextAggregatorService]
  orch[LlmOrchestratorService]
  gateway[LlmGatewayService]
  gemini[GeminiProvider]
  groq[GroqProvider]
  action[ActionEngineService]
  audit[AiAuditService]
  chat --> input --> ctx --> orch --> gateway
  gateway -->|primary| gemini
  gateway -->|failover| groq
  gateway --> orch
  orch --> action --> audit
```

### Environment

| Variable | Required | Default |
| --- | --- | --- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | if Gemini in chain | — |
| `GROQ_API_KEY` | if Groq in chain | — |
| `LLM_PRIMARY_PROVIDER` | no | `gemini` |
| `LLM_FALLBACK_PROVIDER` | no | `groq` (or the other provider when primary is `groq`) |
| `LLM_MODEL` | no | preferred Gemini model first; else `gemini-3.8-flash` |
| `GROQ_LLM_MODEL` | no | `llama-3.1-8b-instant` |

At least one configured provider in the resolved chain is required.  
Missing all keys → HTTP `503` (`LLM is not configured`).  
Both providers fail → HTTP `502` (`LLM provider request failed`).  
Raw provider errors and API keys are never returned or logged in full.

Swap roles without code changes, e.g. free-tier Groq first:

```
LLM_PRIMARY_PROVIDER=groq
LLM_FALLBACK_PROVIDER=gemini
```

## What stays on the server

- Provider API keys
- Prompt assembly and structured-output validation
- RBAC: `JwtAuthGuard` + `BoardPermissionGuard` + `board:read` on the chat route
- Mutations: Action Engine calls `CardsService` only after `hasPermission` and a same-board check — never raw model JSON against MongoDB

The model never sees other users’ credentials and has no direct database access.

## Current vs next

| Now | Later |
| --- | --- |
| JSON chat and SSE `POST .../chat/stream` | Angular widget in the SPA repo |
| Gemini + Groq via env primary/backup | Additional providers behind the same interface |
| Allowlisted intents execute via `CardsService` | Optional confirm step before mutations |
| `ai_audit_logs` collection | Optional board history endpoint |
| Lexical retrieval above 50 cards | Embeddings / vector search |

## Related docs

- [`LLM.documentation.md`](./LLM.documentation.md) — trust principle
- [`LLM.functionality.md`](./LLM.functionality.md) — capability allowlist
- Ukrainian copy: [`docs/LLM.Architecture.md`](./docs/LLM.Architecture.md)
