# AI Assistant Functionality (v1 draft)

What the integrated assistant **may** and **must not** do on the kanban board.  
Architecture (principles): [`LLM.documentation.md`](./LLM.documentation.md).  
Implementation: [`LLM.Architecture.md`](./LLM.Architecture.md).

Status: **Orchestrator live (Gemini + Zod)**. Action Engine executes allowlisted intents through `CardsService` after RBAC and a same-board check.

## Scope (v1)

Assistant is scoped to **one board per request** (`boardId`).  
Access requires `board:read`. Mutations run only through Action Engine + existing RBAC.

| Capability | Owner | Editor | Viewer |
| --- | --- | --- | --- |
| Q&A about board context | ✅ | ✅ | ✅ |
| `create_card` | ✅ | ✅ | ❌ |
| `update_card` (title, description, priority, assignee) | ✅ | ✅ | ❌ |
| `move_card` | ✅ | ✅ | ❌ |
| `set_deadline` | ✅ | ✅ | ❌ |
| `add_comment` | ✅ | ✅ | ✅ |
| Soft/hard delete card or board | ❌ | ❌ | ❌ |
| Member / role management | ❌ | ❌ | ❌ |
| Cross-board or cross-team actions | ❌ | ❌ | ❌ |

## Allowed intents (v1 allowlist)

| Intent | Required permission | Notes |
| --- | --- | --- |
| *(none — text reply only)* | `board:read` | Default for Q&A |
| `create_card` | `card:create` | Needs `columnId`, `title` |
| `update_card` | `card:update` | Needs `cardId` + patch fields |
| `move_card` | `card:move` | Needs `cardId`, `targetColumnId` |
| `set_deadline` | `card:update` | Needs `cardId`, deadline range |
| `add_comment` | `comment:create` | Needs `cardId`, `text` |

## Explicitly out of scope (v1)

- Direct LLM calls from the browser
- RAG / vector search (Context Aggregator uses live board snapshot only)
- Deleting boards, columns, or cards (soft or permanent)
- Inviting / changing / removing members
- Executing arbitrary code or raw Mongo queries suggested by the model
- Multi-board “project manager” agents
- LangGraph-style multi-step autonomous loops

## Context the model may see

- Board title and ids
- Columns (id, title, order)
- Cards (id, title, description snippet, column, priority, deadline, assignee, taskComplete)
- Recent comments (truncated) on cards; optional focus via `focusedCardId`

Context is **truncated** (card/comment caps) to keep prompts bounded. No secrets, tokens, or other users’ credentials.

## Trust rules

1. Model output is a **proposal** (text + optional structured intents).
2. Action Engine validates intents with a schema and allowlist.
3. Each intent is executed only via existing Nest services / guards.
4. Viewer: text answers only; mutation intents are rejected and audited.
5. All chat turns and executed/rejected intents are audit-logged.

## HTTP surface

- `POST /ai/boards/:boardId/chat` — JWT + `board:read`
- Body: `{ message: string, focusedCardId?: string }`
- Response (non-streaming): `{ reply, intents, executedActions, contextSummary, auditId }`
- `POST /ai/boards/:boardId/chat/stream` — same auth and body; `text/event-stream` with `reply.delta`, then `done` (same JSON shape). Use `fetch`, not `EventSource` (Bearer token).
- `executedActions[].status` is `executed` or `rejected` (`entityId` is the card id when executed). A rejected intent does not fail the chat response.

## LLM configuration

Provider: **Google Gemini** via Vercel AI SDK + Zod structured output.

```
GOOGLE_GENERATIVE_AI_API_KEY=   # required (Google AI Studio)
LLM_MODEL=gemini-2.0-flash      # optional
```

Do not commit the key. Missing key → HTTP 503. Upstream / parse failure → HTTP 502.

## Implementation roadmap

1. ✅ Module skeleton + context stub path  
2. ✅ Real LLM Orchestrator (AI SDK + Zod + Gemini)  
3. ✅ Action Engine wired to CardsService  
4. ✅ SSE streaming + Angular client contract (`docs/frontend.md`)  
5. ✅ Persistent `AiAuditLog` collection (`ai_audit_logs`)  
6. ⬜ Optional RAG (v1.1)
