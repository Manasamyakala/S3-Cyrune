# S3 — Safe Security Service Platform

Full implementation of the **S3 Operating Blueprint** (25-page PDF) with a **Crystal Blue & Pure White** UI, **four dynamic role-based dashboards**, a **3-panel AI response comparison workbench**, and **100% live Supabase PostgreSQL data** (zero static dashboard arrays).

## Tech Stack (per Blueprint p. 12 & p. 23)
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **Routing & Data:** React Router v7, TanStack Query v5, Zod
- **Icons:** Lucide React
- **Backend & Database:** Supabase Auth, PostgreSQL (RLS + atomic RPCs), Private Storage, Edge Functions (TypeScript/Deno)
- **Payments Architecture:** Balanced double-entry INR paise ledger + idempotent webhook Edge Function (`payment-webhook`)

## Dashboards
- `/` — Public overview & lifecycle landing page
- `/auth` — Supabase Auth sign-in / sign-up
- `/worker` — **Dashboard 01: Contributor** (Overview, Discover Projects, My Tasks, Skills & Tests, INR Earnings Ledger, Support & Appeals)
- `/manager` — **Dashboard 02: Project Manager** (Overview, Projects, Batches, Talent Pool, Blind Review Queue, Quality Receipt Reports)
- `/company` — **Dashboard 03: Company** (Overview, New Project Brief Builder, My Projects, Quality Reports/Exports, Billing/Invoices, Team)
- `/admin` — **Dashboard 04: Platform Admin** (Control Centre Overview, Organizations, Contributors, Project Approval State Machine, Finance/Payout Batches/Ledger, Trust & Safety Disputes)
- `/workbench/:assignmentId` — **3-Panel AI Response Evaluation Workbench** (live lease countdown, structured rationale, error tags, confidence, idempotent submission)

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
