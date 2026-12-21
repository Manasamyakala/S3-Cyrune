-- ============================================================================
-- S3 — Safe Security Service
-- Optional Pilot Seed Data (Run ONLY in dev/staging via SQL Editor or CLI)
-- Zero static data lives in the React frontend; everything is read from DB.
-- ============================================================================

-- Core Skill Tracks (PDF p. 5: Telugu, Hindi, English AI evaluation)
insert into public.skills (slug, name, category, language, description)
values
  ('telugu-ai-eval', 'Telugu Response Evaluation', 'AI Evaluation', 'Telugu', 'Evaluate fluency, factuality, and cultural accuracy of Telugu and Hinglish/Tenglish AI responses.'),
  ('hindi-ai-eval', 'Hindi Response Evaluation', 'AI Evaluation', 'Hindi', 'Compare and rank Hindi AI responses for helpfulness, grounding, and tone.'),
  ('english-factuality', 'English Factuality & Grounding', 'Quality Assurance', 'English', 'Verify claims in English assistant answers against provided reference context.'),
  ('sentiment-labeling', 'Multilingual Sentiment Labeling', 'Data Labeling', 'Multilingual', 'Classify customer feedback and product reviews across English, Telugu, and Hindi.')
on conflict (slug) do nothing;

-- Assessments for those tracks
insert into public.assessments (skill_id, title, rubric_version, instructions, pass_score_pct, time_limit_minutes, permitted_retakes)
select id, name || ' Qualification', 'v1.0',
  'Read each redacted prompt carefully, compare Response A and B against the S3 rubric, and submit structured reasoning.',
  80, 20, 2
from public.skills
on conflict do nothing;

-- Storage buckets (private by default per PDF p. 13)
insert into storage.buckets (id, name, public)
values
  ('s3-uploads', 's3-uploads', false),
  ('s3-exports', 's3-exports', false),
  ('s3-guidelines', 's3-guidelines', false)
on conflict (id) do nothing;
