# Deployment & Setup Guide

## Local Development

1. Start the backend:
   ```bash
   node server/index.mjs
   ```
   Optional backend environment variables:
   - `PORT` (default: `8787`)
   - `BRANDPILOT_VAULT_KEY` (passphrase used to derive the AES-256-GCM encryption key; if omitted, a random key is generated at `server/data/.vault.key`)

2. Start the frontend:
   ```bash
   cd web
   npm install
   npm run dev
   ```

## Supabase Setup (Optional Cloud Auth & Sync)

Without Supabase environment variables, BrandPilot AI runs in **Local Account Mode** (salted SHA-256 browser accounts). To enable cloud sync, Google Sign-In, email verification, and password recovery:

1. Create a Supabase project.
2. Run the SQL migration in [`supabase/migrations/0001_user_state.sql`](../supabase/migrations/0001_user_state.sql) via the Supabase SQL Editor. This creates `public.user_state` with Row-Level Security policies restricting each user to their own row.
3. Enable **Email** (with confirmation) and **Google** providers in **Authentication → Providers**.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `web/.env`.

## Production Hosting

- **Frontend (`web/`):** Deploy to Vercel or Netlify (`npm run build`, output `web/dist`). Configure `/api/*` rewrites/proxy to your backend URL.
- **Backend (`server/`):** Deploy `server/index.mjs` to Railway, Render, or a VPS with persistent disk storage for `server/data/` and set `BRANDPILOT_VAULT_KEY`.
