
-- PDFOrbit Migration 005
-- Tool registry and client-write permission hardening.
-- Usage RPC definitions are finalized in Migration 006.

create table if not exists public.registered_tools (
  slug text primary key,
  canonical_name text not null,
  kind text not null check (kind in ('tool', 'smart')),
  is_enabled boolean not null default true,
  created_at timestamptz not null default pg_catalog.now()
);

alter table public.registered_tools enable row level security;

revoke all on table public.registered_tools
  from public, anon, authenticated;

insert into public.registered_tools(slug, canonical_name, kind, is_enabled) values
  ('merge-pdf', 'Merge PDF', 'tool', true),
  ('split-pdf', 'Split PDF', 'tool', true),
  ('organize-pdf', 'Organize PDF', 'tool', true),
  ('scan-to-pdf', 'Scan to PDF', 'tool', true),
  ('delete-pdf-pages', 'Delete PDF Pages', 'tool', true),
  ('extract-pdf-pages', 'Extract PDF Pages', 'tool', true),
  ('compress-pdf', 'Compress PDF', 'tool', true),
  ('repair-pdf', 'Repair PDF', 'tool', true),
  ('pdf-to-word', 'PDF to Word', 'tool', true),
  ('word-to-pdf', 'Word to PDF', 'tool', true),
  ('pdf-to-powerpoint', 'PDF to PowerPoint', 'tool', true),
  ('powerpoint-to-pdf', 'PowerPoint to PDF', 'tool', true),
  ('pdf-to-excel', 'PDF to Excel', 'tool', true),
  ('excel-to-pdf', 'Excel to PDF', 'tool', true),
  ('pdf-to-jpg', 'PDF to JPG', 'tool', true),
  ('jpg-to-pdf', 'JPG to PDF', 'tool', true),
  ('html-to-pdf', 'HTML to PDF', 'tool', true),
  ('edit-pdf', 'Edit PDF', 'tool', true),
  ('watermark-pdf', 'Watermark PDF', 'tool', true),
  ('rotate-pdf', 'Rotate PDF', 'tool', true),
  ('page-numbers', 'Page Numbers', 'tool', true),
  ('crop-pdf', 'Crop PDF', 'tool', true),
  ('pdf-forms', 'PDF Forms', 'tool', true),
  ('sign-pdf', 'Sign PDF', 'tool', true),
  ('protect-pdf', 'Protect PDF', 'tool', true),
  ('unlock-pdf', 'Unlock PDF', 'tool', true),
  ('ai-summarizer', 'AI Summarizer', 'tool', true),
  ('translate-pdf', 'Translate PDF', 'tool', true),
  ('smart-privacy-security-center', 'Privacy & Security Center', 'smart', true),
  ('smart-bangla-english-ocr', 'Bangla & English OCR', 'smart', true),
  ('smart-ai-pdf-assistant', 'Smart AI PDF Assistant', 'smart', true),
  ('smart-student-workspace', 'Student Document Workspace', 'smart', true),
  ('smart-batch-processing', 'Batch PDF Processing', 'smart', true),
  ('smart-pdf-comparison', 'Smart PDF Comparison', 'smart', true),
  ('smart-custom-workflows', 'Custom PDF Workflows', 'smart', true),
  ('smart-quality-checker', 'Smart Quality Checker', 'smart', true),
  ('smart-accessibility-checker', 'PDF Accessibility Checker', 'smart', true),
  ('smart-cross-pdf-search', 'Cross-PDF Knowledge Search', 'smart', true),
  ('smart-document-insights', 'PDF Intelligence & Insights', 'smart', true)
on conflict (slug) do update
set canonical_name = excluded.canonical_name,
    kind = excluded.kind,
    is_enabled = excluded.is_enabled;

-- Clients must not forge usage records.
drop policy if exists "Users can insert own usage"
  on public.usage_records;

revoke insert, update, delete on table public.usage_records
  from public, anon, authenticated;

-- History remains readable under the existing user/admin SELECT policies.
-- Users retain their existing own-history DELETE permission.
drop policy if exists "Users can insert own history"
  on public.processing_history;

revoke insert, update on table public.processing_history
  from public, anon, authenticated;

-- Legacy consume_usage bypasses operation_id reservation lifecycle.
-- It must not be callable by client roles or service_role.
revoke execute on function public.consume_usage(text, integer)
  from public, anon, authenticated, service_role;

-- Reservation lifecycle RPCs remain available to authenticated users.
revoke execute on function public.reserve_usage(uuid, text, integer)
  from public, anon;

grant execute on function public.reserve_usage(uuid, text, integer)
  to authenticated;

revoke execute on function public.complete_usage(uuid, text, text, text)
  from public, anon;

grant execute on function public.complete_usage(uuid, text, text, text)
  to authenticated;

revoke execute on function public.refund_usage(uuid, text, text, text)
  from public, anon;

grant execute on function public.refund_usage(uuid, text, text, text)
  to authenticated;
