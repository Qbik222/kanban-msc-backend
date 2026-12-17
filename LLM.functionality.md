# AI Assistant Functionality (v1 draft)

What the integrated assistant **may** and **must not** do on the kanban board.  
Architecture (principles): [`LLM.documentation.md`](./LLM.documentation.md).  
Implementation: [`LLM.Architecture.md`](./LLM.Architecture.md).

Status: **Orchestrator live (Provider Gateway: Gemini + Groq, Zod intents)**. Action Engine executes allowlisted intents through `CardsService` after RBAC and a same-board check.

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
| `create_card` | `card:create` | Needs `columnId`, `title`; optional `description`, `priority`, `assigneeId`, `startDate`/`endDate` (deadline on create) |
| `update_card` | `card:update` | Needs `cardId` + patch fields |
| `move_card` | `card:move` | Needs `cardId`, `targetColumnId` |
| `set_deadline` | `card:update` | Needs `cardId`, deadline range |
| `add_comment` | `comment:create` | Needs `cardId`, `text` |

At most **5** intents per chat turn. When the user asks the assistant to invent / decide / generate / just test, the model should invent reasonable card content and emit intents instead of endless clarification.

## Explicitly out of scope (v1)

- Direct LLM calls from the browser
- Vector embeddings and cross-board search (retrieval is lexical, on the current board only)
- Deleting boards, columns, or cards (soft or permanent)
- Inviting / changing / removing members
- Executing arbitrary code or raw Mongo queries suggested by the model
- Multi-board “project manager” agents
- LangGraph-style multi-step autonomous loops

## Context the model may see

- Current user chatting with the assistant: `currentUser.id`, `currentUser.name` (no email)
- Board title and ids
- Columns (id, title, order)
- Cards (id, title, description snippet, column, priority, deadline, assignee, taskComplete)
- Recent comments (truncated) on cards; optional focus via `focusedCardId`

Context is **truncated** (card/comment caps). On boards with more than 50 cards, cards are ranked by token overlap with the user message (`retrievalMode`: `ranked`, or `fallback` when nothing matches). Smaller boards send every card (`full`). All columns are always included. No secrets, tokens, or other users’ credentials.

## Trust rules

1. Model output is a **proposal** (text + optional structured intents).
2. Action Engine validates intents with a schema and allowlist.
3. Each intent is executed only via existing Nest services / guards.
4. Viewer: text answers only; mutation intents are rejected and audited.
5. All chat turns and executed/rejected intents are audit-logged.

## HTTP surface

- `POST /ai/boards/:boardId/chat` — JWT + `board:read`
- Body: `{ message: string, focusedCardId?: string }`
- Response (non-streaming): `{ reply, intents, executedActions, provider, model, contextSummary, auditId }`
- `POST /ai/boards/:boardId/chat/stream` — same auth and body; `text/event-stream` with `reply.delta`, then `done` (same JSON shape). Use `fetch`, not `EventSource` (Bearer token).
- `executedActions[].status` is `executed` or `rejected` (`entityId` is the card id when executed). A rejected intent does not fail the chat response.
- `provider` is `gemini` or `groq` (after optional silent failover). `model` is the concrete model id.

## LLM configuration

Providers: **Google Gemini** (`@ai-sdk/google`) and **GroqCloud Llama** (`@ai-sdk/groq`) behind `LlmGatewayService`. Gemini uses soft Zod; Groq uses a strict schema then normalizes.

```
GOOGLE_GENERATIVE_AI_API_KEY=   # required if Gemini is in the chain
GROQ_API_KEY=                   # required if Groq is in the chain
LLM_PRIMARY_PROVIDER=gemini     # gemini | groq
LLM_FALLBACK_PROVIDER=groq      # gemini | groq
LLM_MODEL=gemini-3.8-flash      # preferred Gemini model
GROQ_LLM_MODEL=llama-3.1-8b-instant
```

Gemini model candidates (deduped): `LLM_MODEL` (if set) → `gemini-3.8-flash` → `gemini-2.5-flash` → `gemini-2.5-flash-lite`. Retryable Gemini failures escalate to the backup provider when configured.

Groq structured output uses a **strict** Zod schema (`llmOutputSchemaStrict`: optional fields as `null`, not omitted). After the call, nulls are stripped and re-validated with `llmOutputSchema` so Action Engine sees the same soft payload shape as Gemini.

Do not commit keys. No configured provider → HTTP 503. Upstream / parse failure after failover → HTTP 502.

## Implementation roadmap

1. ✅ Module skeleton + context stub path  
2. ✅ Real LLM Orchestrator (AI SDK + Zod + Gemini)  
3. ✅ Action Engine wired to CardsService  
4. ✅ SSE streaming + Angular client contract (`docs/frontend.md`)  
5. ✅ Persistent `AiAuditLog` collection (`ai_audit_logs`)  
6. ✅ Lexical RAG in the Context Aggregator (`full` / `ranked` / `fallback`)  
7. ✅ Provider Gateway failover (Gemini ↔ Groq, env primary/backup)
