# BrandPilot AI

**Chat. Create. Automate.**

BrandPilot AI is a conversation-first AI workspace for managing business projects, developing marketing strategies, generating branded posters, and automating scheduled social media content.

## Features

- **Conversation-First Workspace (`web/`):**
  - Pure black & neutral gray ChatGPT-inspired UI (`#000000`, `#1B1B1B`, `#262626`) with light/dark theme toggle.
  - Persistent leftmost navigation rail (**Home**, **Chats**, **Automations**, **Asset Library**, **Settings**) + collapsible project/thread sidebar.
  - Streaming AI responses (SSE), Markdown rendering, edit & resend, regenerate, and clipboard image paste / drag-and-drop.
  - **Voice Input & Read Aloud:** Browser Web Speech API dictation (English & বাংলা) with live audio waveform bars, hands-free conversation mode, and inline voiceover mic buttons on description/prompt fields.
- **Project Management & Nested Files:**
  - Create independent projects with nested folders and default files (`Instructions`, `Assets & Brand`, `Notes`).
  - Toggle which files are injected into the AI context; draft or update files with AI directly in the editor.
- **Free-First Multi-Provider AI & Routing (`server/` + `web/`):**
  - **Google Gemini** (free-tier Flash models, multimodal image understanding).
  - **Experiential Labs** (`https://api.experientiallabs.ai/v1`, multi-model gateway for DeepSeek, Claude Haiku, GPT-6 Luna, Gemini).
  - **Cloudflare Workers AI** (free-tier FLUX.1 / SDXL image generation).
  - **Ollama & ComfyUI** (automatic local detection).
  - **ChatGPT / OpenAI** (optional fallback API key or OAuth PKCE).
  - **Free-Only Mode** enabled by default, plus live capability testing and usage/quota progress bars.
- **AI Poster Studio & Asset Library:**
  - Generates clean, text-free AI backgrounds and programmatically composites your uploaded company logo, headline, subtext, CTA, and brand colors onto 1024×1024 PNG/JPG posters.
  - 4 layout styles (`Bold Bottom`, `Minimal Center`, `Top Banner`, `Clean Image + Logo Only`).
- **Workflow Automations & Meta Graph API Publishing:**
  - Three workflow creation modes (**Auto-configure with AI**, **Basic Flow**, and **Visual Workflow Canvas** with right-side Node Inspector drawer).
  - Supports multiple daily run times (e.g., Morning, Evening, Night), project context injection, approval gates, and direct publishing to **Facebook Pages** via Meta Graph API v21.0.
- **Authentication & Per-User Isolation:**
  - Supports **Supabase Auth** (email/password, Google OAuth, email verification, password recovery, RLS) or **Local Browser Accounts** (salted SHA-256) when Supabase env vars are omitted.
  - Per-user encrypted backend credential vault (`AES-256-GCM`).

## Repository Structure

```text
BrandPilot-AI/
├── web/                  # React + TypeScript + Vite + Tailwind CSS v4 + Zustand frontend
├── server/               # Node.js backend API, AES-256-GCM vault, AI proxy & scheduler
├── supabase/migrations/  # PostgreSQL migrations and Row-Level Security policies
└── docs/                 # Architecture and deployment documentation
```

## Quick Start

### 1. Start the Backend Server

Requires Node.js 20+ (tested on Node 24).

```bash
node server/index.mjs
```

The backend listens on `http://localhost:8787` and stores encrypted per-user credentials in `server/data/` (gitignored).

### 2. Start the Frontend

```bash
cd web
npm install
npm run dev
```

Open **http://localhost:5173/**. Vite proxies `/api/*` requests to `http://localhost:8787`.

### 3. Optional Environment Variables (`web/.env`)

Copy `web/.env.example` to `web/.env` if you want Supabase cloud auth/sync or ChatGPT OAuth:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_OPENAI_OAUTH_CLIENT_ID=
VITE_OPENAI_OAUTH_SCOPES=openid profile email offline_access
```

## Tests & Build

```bash
cd web
npx tsc -b        # TypeScript check
npx vitest run    # Run unit tests
npm run build     # Production build
```

## Documentation

- [Architecture & Security](docs/architecture.md)
- [Deployment & Supabase Setup](docs/deployment.md)
