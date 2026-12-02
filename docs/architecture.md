# Architecture & Security

## System Overview

BrandPilot AI separates the client workspace (`web/`) from credential storage, provider proxying, and scheduled execution (`server/`).

```text
┌───────────────────────────┐        /api/*         ┌─────────────────────────────┐
│  React + Vite Frontend    │ ────────────────────► │  Node.js Backend (:8787)    │
│  - Zustand + localStorage │                       │  - AES-256-GCM Vault        │
│  - Canvas Poster Studio   │ ◄──── SSE stream ──── │  - Gemini / Experiential /  │
│  - Visual Workflow Canvas │                       │    Cloudflare / Meta Proxy  │
└───────────────────────────┘                       │  - 60s Automation Scheduler │
                                                    └─────────────────────────────┘
```

## Credential Security & User Isolation

1. **Backend-Only Secrets:** API keys (Gemini, Experiential Labs, Cloudflare Workers AI, OpenAI) and Facebook Page Access Tokens are encrypted at rest with **AES-256-GCM** in `server/data/vault.enc.json` using a 256-bit key (`server/data/.vault.key` or `BRANDPILOT_VAULT_KEY`).
2. **No Secret Leakage:** `GET /api/providers` and `GET /api/social/facebook` return only safe metadata (connection status, model list, masked account ID, usage counts). Raw keys are never sent back to the browser.
3. **Per-User Isolation:** Every backend request is scoped by `X-User-Id`. Frontend `localStorage` is also namespaced by user ID (`brandpilot-ai-v1:<userId>`), and switching accounts rehydrates cleanly without cross-user leakage.
4. **Validated AI UI Cards:** AI responses can request interactive UI cards (`project_creation`, `task_plan`, `poster_studio`, `suggestions`) via `brandpilot-card` fenced blocks. Every card is validated against a strict `zod` schema in `web/src/ai/cards.ts`; unknown cards are dropped and arbitrary AI code is never executed.

## Model Routing & Free-Only Mode

`web/src/ai/router.ts` routes requests by task type:
- **Chat / Strategy / Captions:** `Preferred Provider` → `Google Gemini` → `Experiential Labs` → `Ollama (Local)` → `OpenAI` (only if `Free-Only Mode` is disabled).
- **Images / Poster Backgrounds:** `Cloudflare Workers AI` → `Experiential Labs` → `ComfyUI (Local)`.

## Current Limitations

- **Client-side Multi-Step Tasks:** Multi-step `task_plan` runs execute in the browser tab. Refreshing preserves completed steps and marks interrupted tasks as `paused` for resumption.
- **Scheduled Automations:** Daily/weekly automations sync to `server/index.mjs` and run on a 60-second interval while the Node.js server process is running.
- **Voice Input / TTS:** Uses the browser's Web Speech API (Chrome, Edge, Safari). Bangla read-aloud requires an OS-installed Bangla voice.
