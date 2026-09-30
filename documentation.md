# API Documentation Guide

This backend uses two documentation sources:

- Swagger for HTTP REST endpoints
- AsyncAPI for Socket.IO events

## 1) Swagger (HTTP API)

- URL: [http://localhost:3500/api](http://localhost:3500/api) (порт за замовчуванням з `src/main.ts`)
- Covers: REST endpoints, request DTOs, response DTOs, auth requirements.
- **Auth**: `POST /auth/register`, `POST /auth/login` повертають `accessToken` + `csrfToken` і встановлюють HttpOnly **refresh** cookie. `POST /auth/refresh` та `POST /auth/logout` потребують cookie та заголовка `X-CSRF-Token` (деталі — [docs/frontend.md](./docs/frontend.md)). Для перевірки cookie в Postman увімкніть збереження cookies.
- Use it when you need to test endpoints like `POST /boards`, `PATCH /boards/:id`, `DELETE /boards/:id`, `POST /columns`, `PATCH /columns/reorder`, `PATCH /columns/:id`, `DELETE /columns/:id`, `POST /cards`, `PATCH /cards/:id`, `PATCH /cards/:id/move`, `POST /cards/:id/comments`, `DELETE /cards/:id/comments/:commentId`.
- AI chat: `POST /ai/boards/:boardId/chat` returns one JSON object. `POST /ai/boards/:boardId/chat/stream` is SSE (`reply.delta`, then `done`). Both go through **LlmGatewayService** (Gemini and/or Groq; env primary/backup failover); allowlisted intents run through `CardsService` after RBAC. Response includes `provider` + `model`. Angular contract: [docs/frontend.md](./docs/frontend.md). See `.env.sample` for `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `LLM_PRIMARY_PROVIDER`, `LLM_FALLBACK_PROVIDER`.

## 2) AsyncAPI (WebSocket / Socket.IO)

- Spec file: [`asyncapi.yaml`](./asyncapi.yaml)
- Covers:
  - client event: `joinBoard` with payload `{ "boardId": "..." }`
  - server events: `board:joined`, `board:updated`, `board:deleted`, `columns:updated`, `card_created`, `card_updated`, `card_moved`, `comment_added`
  - event payload schemas and descriptions

## 3) Typical workflow

1. Open Swagger and make sure board endpoints work over HTTP.
2. Open `asyncapi.yaml` to see Socket.IO event contracts.
3. Connect Socket.IO client to `http://localhost:3500`. **In Postman, use New → Socket.IO** (not raw WebSocket).
4. Emit `joinBoard` with the target `boardId`. Listen for `board:joined` as confirmation.
5. Trigger `PATCH /boards/:id`, `DELETE /boards/:id`, or column/card operations in Swagger/Postman.
6. Verify `board:updated`, `board:deleted`, `columns:updated`, `card_created`, `card_updated`, `card_moved`, or `comment_added` events are received.

## 4) Optional: render AsyncAPI HTML docs

From backend root (PowerShell):

```powershell
npm run docs:asyncapi
```

Then open:

- `./asyncapi-docs/index.html`

Equivalent one-off command (without script):

```powershell
npx @asyncapi/cli generate fromTemplate asyncapi.yaml @asyncapi/html-template -o .\asyncapi-docs --force-write
```

## Quick links

- Swagger UI: [http://localhost:3500/api](http://localhost:3500/api)
- AsyncAPI spec: [`asyncapi.yaml`](./asyncapi.yaml)
- AI principles: [`LLM.documentation.md`](./LLM.documentation.md)
- AI implementation architecture: [`LLM.Architecture.md`](./LLM.Architecture.md)
- AI functionality (allowlist): [`LLM.functionality.md`](./LLM.functionality.md)
