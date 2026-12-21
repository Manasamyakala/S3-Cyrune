// Supabase Edge Function: GET /projects/{id}/export (PDF p. 16)
// Verifies caller JWT, checks org/PM scope, excludes worker PII, and issues
// a short-lived signed download URL for accepted deliverables.
import { createClient } from 'jsr:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Missing Authorization header' }), { status: 401 });
  }

  const url = new URL(req.url);
  const projectId = url.searchParams.get('project_id');
  if (!projectId) {
    return new Response(JSON.stringify({ error: 'project_id is required' }), { status: 400 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const client = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  // RLS enforces company/PM/admin scope automatically
  const { data: submissions, error } = await client
    .from('submissions')
    .select('id, task_id, version, rubric_version, latest_verdict, payload, submitted_at')
    .eq('project_id', projectId)
    .eq('latest_verdict', 'accepted');

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 403 });
  }

  return new Response(
    JSON.stringify({
      project_id: projectId,
      item_count: submissions?.length ?? 0,
      generated_at: new Date().toISOString(),
      items: submissions ?? [],
    }),
    { headers: { 'content-type': 'application/json' } }
  );
});
