-- ============================================================================
-- S3 — Safe Security Service
-- Migration 0002: Row Level Security (RLS), Private Helpers & Atomic RPCs
-- Follows PDF pages 15, 16, 23 and Supabase security best practices:
--   - Deny by default on all public tables
--   - Never use user_metadata or deprecated auth.role()
--   - Security-definer helpers live in private schema with empty search_path
--   - Direct browser writes revoked on ledger, roles, payouts, audit_events
-- ============================================================================

-- ============================================================================
-- 1. PRIVATE SECURITY HELPERS (AVOID RECURSIVE RLS)
-- ============================================================================

create or replace function private.has_platform_role(p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_roles pr
    where pr.user_id = (select auth.uid())
      and pr.status = 'active'
      and pr.role = any(p_roles)
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_platform_role(array[
    'admin_ops', 'admin_finance', 'admin_trust', 'admin_security', 'admin_support'
  ]::public.app_role[]);
$$;

create or replace function private.is_org_member(p_org_id uuid, p_roles public.org_member_role[] default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.org_memberships om
    where om.org_id = p_org_id
      and om.user_id = (select auth.uid())
      and om.status = 'active'
      and (p_roles is null or om.role = any(p_roles))
  );
$$;

create or replace function private.is_project_member(p_project_id uuid, p_roles public.project_member_role[] default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    where pm.project_id = p_project_id
      and pm.user_id = (select auth.uid())
      and pm.status = 'active'
      and (p_roles is null or pm.role = any(p_roles))
  ) or exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.manager_id = (select auth.uid())
  );
$$;

create or replace function private.can_read_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and (
        private.is_org_member(p.org_id)
        or private.is_project_member(p.id)
        or private.is_admin()
        or p.status in ('active', 'in_review')
      )
  );
$$;

-- ============================================================================
-- 2. ENABLE RLS & REVOKE DEFAULT PUBLIC/ANON ACCESS
-- ============================================================================

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'platform_roles', 'organizations', 'org_memberships',
    'skills', 'user_skills', 'assessments', 'assessment_attempts',
    'projects', 'project_members', 'project_terms',
    'batches', 'tasks', 'assignments',
    'submissions', 'reviews', 'disputes',
    'documents', 'guidelines', 'exports',
    'client_orders', 'payment_events', 'invoices',
    'ledger_accounts', 'ledger_transactions', 'ledger_entries',
    'payout_batches', 'payouts', 'payout_attempts',
    'support_tickets', 'notifications', 'audit_events', 'outbox'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('revoke all on public.%I from anon, authenticated;', tbl);
  end loop;
end $$;

-- Explicit least-privilege table grants (RLS filters rows further)
grant select, update on public.profiles to authenticated;
grant select on public.platform_roles to authenticated;
grant select, insert, update on public.organizations to authenticated;
grant select, insert, update on public.org_memberships to authenticated;
grant select on public.skills, public.assessments to authenticated;
grant select, insert, update on public.user_skills, public.assessment_attempts to authenticated;
grant select on public.projects, public.project_terms, public.project_members to authenticated;
grant select, insert, update on public.batches, public.tasks, public.guidelines to authenticated;
grant select on public.assignments, public.submissions, public.reviews to authenticated;
grant select, insert on public.disputes to authenticated;
grant update on public.disputes to authenticated;
grant select, insert on public.documents, public.exports to authenticated;
grant select on public.client_orders, public.invoices to authenticated;
grant select on public.ledger_accounts, public.ledger_transactions, public.ledger_entries to authenticated;
grant select on public.payout_batches, public.payouts, public.payout_attempts to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
grant select, update on public.notifications to authenticated;
grant select on public.audit_events to authenticated;

-- ============================================================================
-- 3. RLS POLICIES
-- ============================================================================

-- PROFILES
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.is_admin() or private.has_platform_role(array['pm']::public.app_role[]));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- PLATFORM ROLES (read-only to browser; own roles or admin_trust/security)
create policy platform_roles_select on public.platform_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());

-- ORGANIZATIONS
create policy organizations_select on public.organizations
  for select to authenticated
  using (private.is_org_member(id) or private.is_admin() or created_by = (select auth.uid()));

create policy organizations_insert on public.organizations
  for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy organizations_update on public.organizations
  for update to authenticated
  using (private.is_org_member(id, array['owner', 'admin']::public.org_member_role[]) or private.is_admin())
  with check (private.is_org_member(id, array['owner', 'admin']::public.org_member_role[]) or private.is_admin());

-- ORG MEMBERSHIPS
create policy org_memberships_select on public.org_memberships
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_member(org_id) or private.is_admin());

create policy org_memberships_insert on public.org_memberships
  for insert to authenticated
  with check (
    private.is_org_member(org_id, array['owner', 'admin']::public.org_member_role[])
    or private.is_admin()
    or (user_id = (select auth.uid()) and role = 'owner')
  );

create policy org_memberships_update on public.org_memberships
  for update to authenticated
  using (private.is_org_member(org_id, array['owner', 'admin']::public.org_member_role[]) or private.is_admin())
  with check (private.is_org_member(org_id, array['owner', 'admin']::public.org_member_role[]) or private.is_admin());

-- SKILLS & ASSESSMENTS
create policy skills_select on public.skills for select to authenticated using (true);
create policy assessments_select on public.assessments for select to authenticated using (is_active or private.is_admin());

create policy user_skills_select on public.user_skills
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin() or private.has_platform_role(array['pm']::public.app_role[]));

create policy user_skills_insert_own on public.user_skills
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy user_skills_update_own on public.user_skills
  for update to authenticated
  using (user_id = (select auth.uid()) or private.is_admin())
  with check (user_id = (select auth.uid()) or private.is_admin());

create policy attempts_select on public.assessment_attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());

create policy attempts_insert_own on public.assessment_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy attempts_update_own on public.assessment_attempts
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'in_progress')
  with check (user_id = (select auth.uid()));

-- PROJECTS & TERMS
create policy projects_select on public.projects
  for select to authenticated
  using (
    private.is_org_member(org_id)
    or private.is_project_member(id)
    or private.is_admin()
    or (status in ('active', 'in_review') and private.has_platform_role(array['worker']::public.app_role[]))
  );

create policy project_terms_select on public.project_terms
  for select to authenticated
  using (private.can_read_project(project_id));

create policy project_members_select on public.project_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_project_member(project_id, array['manager']::public.project_member_role[])
    or private.is_admin()
  );

-- BATCHES & GUIDELINES
create policy batches_select on public.batches
  for select to authenticated
  using (private.can_read_project(project_id));

create policy batches_manage on public.batches
  for insert to authenticated
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

create policy batches_update on public.batches
  for update to authenticated
  using (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin())
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

create policy guidelines_select on public.guidelines
  for select to authenticated
  using (private.can_read_project(project_id));

create policy guidelines_manage on public.guidelines
  for insert to authenticated
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

create policy guidelines_update on public.guidelines
  for update to authenticated
  using (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin())
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

-- TASKS (workers see assigned items or non-gold metadata summary on active projects)
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    private.is_project_member(project_id, array['manager', 'reviewer']::public.project_member_role[])
    or private.is_admin()
    or exists (
      select 1 from public.assignments a
      where a.task_id = tasks.id and a.assignee_id = (select auth.uid())
    )
    or (
      not is_gold
      and exists (
        select 1 from public.projects p
        where p.id = tasks.project_id
          and (private.is_org_member(p.org_id) or p.status = 'active')
      )
    )
  );

create policy tasks_manage on public.tasks
  for insert to authenticated
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

create policy tasks_update on public.tasks
  for update to authenticated
  using (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin())
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

-- ASSIGNMENTS (PDF p. 23 guarded worker read policy)
create policy worker_reads_own_assignments on public.assignments
  for select to authenticated
  using (
    assignee_id = (select auth.uid())
    or private.is_project_member(project_id, array['manager', 'reviewer']::public.project_member_role[])
    or private.is_admin()
  );

-- SUBMISSIONS & REVIEWS
create policy submissions_select on public.submissions
  for select to authenticated
  using (
    worker_id = (select auth.uid())
    or private.is_project_member(project_id, array['manager', 'reviewer']::public.project_member_role[])
    or private.is_admin()
    or exists (
      select 1 from public.projects p
      where p.id = submissions.project_id and private.is_org_member(p.org_id)
    )
  );

create policy reviews_select on public.reviews
  for select to authenticated
  using (
    reviewer_id = (select auth.uid())
    or private.is_project_member(project_id, array['manager']::public.project_member_role[])
    or private.is_admin()
    or exists (
      select 1 from public.submissions s
      where s.id = reviews.submission_id and s.worker_id = (select auth.uid())
    )
  );

-- DISPUTES
create policy disputes_select on public.disputes
  for select to authenticated
  using (
    raised_by = (select auth.uid())
    or private.is_project_member(project_id, array['manager', 'reviewer']::public.project_member_role[])
    or private.is_admin()
  );

create policy disputes_insert on public.disputes
  for insert to authenticated
  with check (raised_by = (select auth.uid()));

create policy disputes_update on public.disputes
  for update to authenticated
  using (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin())
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

-- DOCUMENTS & EXPORTS
create policy documents_select on public.documents
  for select to authenticated
  using (private.is_org_member(org_id) or (project_id is not null and private.is_project_member(project_id)) or private.is_admin());

create policy documents_insert on public.documents
  for insert to authenticated
  with check (private.is_org_member(org_id) or private.is_admin());

create policy exports_select on public.exports
  for select to authenticated
  using (private.is_org_member(org_id) or private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

create policy exports_insert on public.exports
  for insert to authenticated
  with check (private.is_project_member(project_id, array['manager']::public.project_member_role[]) or private.is_admin());

-- BILLING & INVOICES
create policy client_orders_select on public.client_orders
  for select to authenticated
  using (private.is_org_member(org_id) or private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

create policy invoices_select on public.invoices
  for select to authenticated
  using (private.is_org_member(org_id) or private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

-- LEDGER & PAYOUTS (Strictly read-only via RLS; written only by guarded RPCs/server)
create policy ledger_accounts_select on public.ledger_accounts
  for select to authenticated
  using (owner_user_id = (select auth.uid()) or private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

create policy ledger_tx_select on public.ledger_transactions
  for select to authenticated
  using (private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

create policy ledger_entries_select on public.ledger_entries
  for select to authenticated
  using (private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

create policy payout_batches_select on public.payout_batches
  for select to authenticated
  using (private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

create policy payouts_select on public.payouts
  for select to authenticated
  using (worker_id = (select auth.uid()) or private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

create policy payout_attempts_select on public.payout_attempts
  for select to authenticated
  using (private.has_platform_role(array['admin_finance', 'admin_ops']::public.app_role[]));

-- SUPPORT, NOTIFICATIONS & AUDIT EVENTS
create policy tickets_select on public.support_tickets
  for select to authenticated
  using (user_id = (select auth.uid()) or (org_id is not null and private.is_org_member(org_id)) or private.is_admin());

create policy tickets_insert on public.support_tickets
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy tickets_update on public.support_tickets
  for update to authenticated
  using (user_id = (select auth.uid()) or private.is_admin())
  with check (user_id = (select auth.uid()) or private.is_admin());

create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy audit_events_select on public.audit_events
  for select to authenticated
  using (actor_id = (select auth.uid()) or private.is_admin());

-- ============================================================================
-- 4. GUARDED ATOMIC RPCS (PDF p. 16 API CONTRACTS)
-- ============================================================================

-- Create draft project brief + initial immutable terms
create or replace function public.create_project_brief(
  p_org_id uuid,
  p_title text,
  p_description text,
  p_project_type text,
  p_language_scope text[],
  p_sensitivity_tier text,
  p_total_target_items integer,
  p_unit_rate_paise bigint,
  p_budget_paise bigint,
  p_quality_target_pct numeric,
  p_rights_attested boolean,
  p_deadline_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_project_id uuid;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  if not (private.is_org_member(p_org_id) or private.is_admin()) then
    raise exception 'Forbidden: not a member of this organization';
  end if;
  if coalesce(trim(p_title), '') = '' then
    raise exception 'Project title is required';
  end if;

  insert into public.projects (
    org_id, title, description, project_type, language_scope, sensitivity_tier,
    status, budget_paise, unit_rate_paise, total_target_items, quality_target_pct,
    rights_attested, deadline_at, created_by
  ) values (
    p_org_id, trim(p_title), p_description, coalesce(p_project_type, 'ai_response_evaluation'),
    coalesce(p_language_scope, array['English']), coalesce(p_sensitivity_tier, 'standard'),
    'draft', greatest(p_budget_paise, 0), greatest(p_unit_rate_paise, 0),
    greatest(p_total_target_items, 0), coalesce(p_quality_target_pct, 95),
    coalesce(p_rights_attested, false), p_deadline_at, v_uid
  )
  returning id into v_project_id;

  insert into public.project_terms (
    project_id, version, unit_rate_paise, client_unit_price_paise,
    approval_window_days, revision_limit, double_review_pct, created_by
  ) values (
    v_project_id, 1, greatest(p_unit_rate_paise, 0),
    round(greatest(p_unit_rate_paise, 0) * 1.6)::bigint,
    7, 2, 20.00, v_uid
  );

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id, metadata)
  values ('company', v_uid, 'project.created', 'project', v_project_id::text, jsonb_build_object('org_id', p_org_id, 'title', p_title));

  return v_project_id;
end;
$$;

-- Submit project brief (draft -> submitted) and lock initial terms
create or replace function public.submit_project_brief(p_project_id uuid)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_project public.projects;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;

  select * into v_project from public.projects where id = p_project_id for update;
  if not found then raise exception 'Project not found'; end if;
  if not (private.is_org_member(v_project.org_id) or private.is_admin()) then
    raise exception 'Forbidden';
  end if;
  if v_project.status <> 'draft' then
    raise exception 'Only draft projects can be submitted';
  end if;
  if not v_project.rights_attested then
    raise exception 'Data rights attestation is required before submitting';
  end if;

  update public.projects set status = 'submitted' where id = p_project_id returning * into v_project;
  update public.project_terms set locked_at = now() where project_id = p_project_id and locked_at is null;

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id)
  values ('company', v_uid, 'project.submitted', 'project', p_project_id::text);

  return v_project;
end;
$$;

-- Admin / Ops transition project state (approve, fund, publish, pause, close)
create or replace function public.admin_transition_project(
  p_project_id uuid,
  p_target_status public.project_status,
  p_reason text default null
)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_project public.projects;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  if not private.has_platform_role(array['admin_ops', 'admin_finance']::public.app_role[]) then
    raise exception 'Forbidden: Ops or Finance permission required';
  end if;

  select * into v_project from public.projects where id = p_project_id for update;
  if not found then raise exception 'Project not found'; end if;

  update public.projects
  set status = p_target_status,
      publish_at = case when p_target_status = 'active' and publish_at is null then now() else publish_at end
  where id = p_project_id
  returning * into v_project;

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id, metadata)
  values ('admin', v_uid, 'project.status_changed', 'project', p_project_id::text,
    jsonb_build_object('new_status', p_target_status, 'reason', p_reason));

  return v_project;
end;
$$;

-- Atomic task claim using SELECT ... FOR UPDATE SKIP LOCKED (PDF p. 16)
create or replace function public.claim_next_task(p_project_id uuid)
returns public.assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_task public.tasks;
  v_assignment public.assignments;
  v_project public.projects;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;

  select * into v_project from public.projects where id = p_project_id;
  if not found or v_project.status <> 'active' then
    raise exception 'Project is not active for task claims';
  end if;

  -- Re-use existing active lease if worker already has one for this project
  select * into v_assignment
  from public.assignments
  where project_id = p_project_id
    and assignee_id = v_uid
    and state = 'leased'
    and lease_expires_at > now()
  order by created_at desc
  limit 1;

  if found then
    return v_assignment;
  end if;

  -- Atomically lock next available task
  select * into v_task
  from public.tasks
  where project_id = p_project_id
    and state = 'available'
    and not is_gold
  order by created_at asc
  limit 1
  for update skip locked;

  if not found then
    raise exception 'No available tasks in this project queue right now';
  end if;

  update public.tasks set state = 'leased' where id = v_task.id;

  insert into public.assignments (
    project_id, task_id, assignee_id, slot_number, state, lease_expires_at
  ) values (
    p_project_id, v_task.id, v_uid, 1, 'leased', now() + interval '45 minutes'
  )
  returning * into v_assignment;

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id, metadata)
  values ('worker', v_uid, 'task.claimed', 'assignment', v_assignment.id::text, jsonb_build_object('task_id', v_task.id));

  return v_assignment;
end;
$$;

-- Submit assignment with idempotency key & lease check
create or replace function public.submit_assignment(
  p_assignment_id uuid,
  p_payload jsonb,
  p_idempotency_key text
)
returns public.submissions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_assignment public.assignments;
  v_task public.tasks;
  v_submission public.submissions;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;

  -- Return existing submission on idempotent retry
  select * into v_submission from public.submissions where idempotency_key = p_idempotency_key;
  if found then return v_submission; end if;

  select * into v_assignment from public.assignments where id = p_assignment_id for update;
  if not found then raise exception 'Assignment not found'; end if;
  if v_assignment.assignee_id <> v_uid then raise exception 'Forbidden: not your assignment'; end if;
  if v_assignment.state <> 'leased' then raise exception 'Assignment is no longer open for submission'; end if;
  if v_assignment.lease_expires_at <= now() then
    update public.assignments set state = 'expired' where id = p_assignment_id;
    update public.tasks set state = 'available' where id = v_assignment.task_id;
    raise exception 'Task lease expired before submission';
  end if;

  select * into v_task from public.tasks where id = v_assignment.task_id for update;

  insert into public.submissions (
    project_id, task_id, assignment_id, worker_id, version, payload, idempotency_key, rubric_version
  ) values (
    v_assignment.project_id, v_assignment.task_id, v_assignment.id, v_uid, 1,
    p_payload, p_idempotency_key, v_task.rubric_version
  )
  returning * into v_submission;

  update public.assignments set state = 'submitted', completed_at = now() where id = p_assignment_id;
  update public.tasks set state = 'in_review' where id = v_assignment.task_id;

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id, metadata)
  values ('worker', v_uid, 'assignment.submitted', 'submission', v_submission.id::text, jsonb_build_object('task_id', v_task.id));

  return v_submission;
end;
$$;

-- Review submission (independent reviewer; creates balanced ledger payable on accept)
create or replace function public.review_submission(
  p_submission_id uuid,
  p_verdict public.review_verdict,
  p_reason_code text default null,
  p_notes text default null,
  p_score numeric default null
)
returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_submission public.submissions;
  v_task public.tasks;
  v_review public.reviews;
  v_tx_id uuid;
  v_exp_acct uuid;
  v_pay_acct uuid;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;

  select * into v_submission from public.submissions where id = p_submission_id for update;
  if not found then raise exception 'Submission not found'; end if;
  if v_submission.worker_id = v_uid then
    raise exception 'Separation of duties: cannot review your own submission';
  end if;
  if not (private.is_project_member(v_submission.project_id, array['manager', 'reviewer']::public.project_member_role[]) or private.is_admin()) then
    raise exception 'Forbidden: reviewer or manager access required';
  end if;

  select * into v_task from public.tasks where id = v_submission.task_id for update;

  insert into public.reviews (
    project_id, submission_id, reviewer_id, verdict, reason_code, notes, score
  ) values (
    v_submission.project_id, p_submission_id, v_uid, p_verdict, p_reason_code, p_notes, p_score
  )
  returning * into v_review;

  update public.submissions set latest_verdict = p_verdict where id = p_submission_id;

  update public.tasks
  set state = case p_verdict
    when 'accepted' then 'accepted'::public.task_state
    when 'rework' then 'rework'::public.task_state
    when 'rejected' then 'rejected'::public.task_state
    else 'disputed'::public.task_state
  end
  where id = v_task.id;

  -- On acceptance: write balanced double-entry ledger transaction + single payable record
  if p_verdict = 'accepted' and v_task.unit_rate_paise > 0 then
    insert into public.ledger_transactions (source_type, source_id, description, currency)
    values ('submission_accepted', p_submission_id::text, 'Accepted task payable', 'INR')
    on conflict (source_type, source_id) do nothing
    returning id into v_tx_id;

    if v_tx_id is not null then
      select id into v_exp_acct from public.ledger_accounts where code = 's3_platform_expense';
      select id into v_pay_acct from public.ledger_accounts where code = 's3_worker_payables';

      insert into public.ledger_entries (transaction_id, account_id, direction, amount_paise, currency)
      values
        (v_tx_id, v_exp_acct, 'debit', v_task.unit_rate_paise, 'INR'),
        (v_tx_id, v_pay_acct, 'credit', v_task.unit_rate_paise, 'INR');

      insert into public.payouts (
        worker_id, project_id, submission_id, ledger_transaction_id,
        amount_paise, currency, state, idempotency_key
      ) values (
        v_submission.worker_id, v_submission.project_id, p_submission_id, v_tx_id,
        v_task.unit_rate_paise, 'INR', 'payable', 'payable:' || p_submission_id::text
      )
      on conflict (idempotency_key) do nothing;

      update public.projects
      set spent_paise = spent_paise + v_task.unit_rate_paise
      where id = v_submission.project_id;
    end if;
  end if;

  insert into public.notifications (user_id, title, body, category)
  values (
    v_submission.worker_id,
    'Submission ' || p_verdict::text,
    coalesce(p_notes, 'Your submitted task has been reviewed with status: ' || p_verdict::text),
    'review'
  );

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id, metadata)
  values ('qa', v_uid, 'submission.reviewed', 'review', v_review.id::text, jsonb_build_object('verdict', p_verdict, 'reason_code', p_reason_code));

  return v_review;
end;
$$;

-- Approve payout batch (finance maker/checker separation of duties)
create or replace function public.approve_payout_batch(p_batch_id uuid)
returns public.payout_batches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_batch public.payout_batches;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  if not private.has_platform_role(array['admin_finance']::public.app_role[]) then
    raise exception 'Forbidden: finance approver role required';
  end if;

  select * into v_batch from public.payout_batches where id = p_batch_id for update;
  if not found then raise exception 'Payout batch not found'; end if;
  if v_batch.prepared_by = v_uid then
    raise exception 'Maker/checker violation: preparer cannot approve own payout batch';
  end if;
  if v_batch.status not in ('draft', 'pending_approval') then
    raise exception 'Payout batch cannot be approved in current status';
  end if;

  update public.payout_batches
  set status = 'approved', approved_by = v_uid, approved_at = now()
  where id = p_batch_id
  returning * into v_batch;

  update public.payouts
  set state = 'processing'
  where payout_batch_id = p_batch_id and state = 'payable';

  insert into public.outbox (event_type, payload)
  values ('payout_batch.approved', jsonb_build_object('batch_id', p_batch_id, 'batch_code', v_batch.batch_code));

  insert into public.audit_events (scope, actor_id, action, resource_type, resource_id)
  values ('finance', v_uid, 'payout_batch.approved', 'payout_batch', p_batch_id::text);

  return v_batch;
end;
$$;

-- Restrict RPC execute privileges strictly to authenticated users
revoke execute on function public.create_project_brief from public, anon;
revoke execute on function public.submit_project_brief from public, anon;
revoke execute on function public.admin_transition_project from public, anon;
revoke execute on function public.claim_next_task from public, anon;
revoke execute on function public.submit_assignment from public, anon;
revoke execute on function public.review_submission from public, anon;
revoke execute on function public.approve_payout_batch from public, anon;

grant execute on function public.create_project_brief to authenticated;
grant execute on function public.submit_project_brief to authenticated;
grant execute on function public.admin_transition_project to authenticated;
grant execute on function public.claim_next_task to authenticated;
grant execute on function public.submit_assignment to authenticated;
grant execute on function public.review_submission to authenticated;
grant execute on function public.approve_payout_batch to authenticated;
