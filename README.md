# S3 — Safe Security Service Platform

## Tech Stack 
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **Routing & Data:** React Router v7, TanStack Query v5, Zod
- **Icons:** Lucide React
- **Backend & Database:** Supabase Auth, PostgreSQL, Private Storage, Edge Functions 
- **Payments Architecture:** Balanced double-entry INR paise ledger + idempotent webhook Edge Function


## Setup
1. Copy `.env.example` to `.env.local` and set:
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
   ```
2. Run locally:
   ```bash
   npm install
   npm run dev
   ```
