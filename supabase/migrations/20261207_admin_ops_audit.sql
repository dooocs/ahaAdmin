-- Audit log table for ahaAdmin privileged operations (admin-ops Edge Function).
-- Writes are restricted to service_role (Edge Function only); browser clients
-- can only read audit records when signed in as the authorized admin UUID.

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  actor_email text,
  action text not null,
  target_repo text not null,
  target_workflow text,
  payload jsonb not null default '{}'::jsonb,
  status text not null check (status in ('ok', 'error')),
  response_summary text,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created_at
  on public.admin_audit_logs (created_at desc);

alter table public.admin_audit_logs enable row level security;

revoke all on public.admin_audit_logs from public, anon, authenticated;
grant select on public.admin_audit_logs to authenticated;
grant all on public.admin_audit_logs to service_role;

do $$
declare
  admin_uid constant uuid := 'e3bffb6b-3a56-4c40-b47f-8bcb2de7916a';
begin
  drop policy if exists "aha admin can read admin_audit_logs" on public.admin_audit_logs;
  create policy "aha admin can read admin_audit_logs"
    on public.admin_audit_logs
    for select
    to authenticated
    using (auth.uid() = admin_uid);
end $$;
