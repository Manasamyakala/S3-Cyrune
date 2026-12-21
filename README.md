# S3 — Safe Security Service Platform

## Tech Stack 
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **Routing & Data:** React Router v7, TanStack Query v5, Zod
- **Icons:** Lucide React
- **Backend & Database:** Supabase Auth, PostgreSQL (RLS + atomic RPCs), Private Storage, Edge Functions (TypeScript/Deno)
- **Payments Architecture:** Balanced double-entry INR paise ledger + idempotent webhook Edge Function (`payment-webhook`)


## Setup
1. Copy `.env.example` to `.env.local` and set:
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
   ```
2. Apply SQL migrations to Supabase:
   - [0001_s3_schema.sql](supabase/migrations/0001_s3_schema.sql)
   - [0002_s3_rls_and_rpcs.sql](supabase/migrations/0002_s3_rls_and_rpcs.sql)
   - Optional pilot tracks & private buckets: [seed.sql](supabase/seed.sql)
3. Deploy Edge Functions (optional, for webhooks & exports):
   - `supabase/functions/payment-webhook/index.ts`
   - `supabase/functions/project-export/index.ts`
4. Run locally:
   ```bash
   npm install
   npm run dev
   ```
