
create type public.app_role as enum ('admin', 'user');
create type public.guard_action as enum ('log', 'rate_limit', 'temporary_block', 'block_prompt', 'lock_session');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users can read their own roles" on public.user_roles
  for select to authenticated using (user_id = auth.uid());

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- First account to sign up becomes the admin; later accounts get no role.
create or replace function public.assign_first_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin')
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.assign_first_admin() from public, anon, authenticated;
create trigger on_auth_user_created_assign_first_admin
  after insert on auth.users
  for each row execute function public.assign_first_admin();

create table public.settings (
  id boolean primary key default true check (id),
  agent_enabled boolean not null default true,
  ai_enabled boolean not null default true,
  bf_threshold integer not null default 5 check (bf_threshold between 1 and 100),
  bf_window_seconds integer not null default 60 check (bf_window_seconds between 10 and 3600),
  block_minutes integer not null default 15 check (block_minutes between 1 and 1440),
  rate_limit_per_minute integer not null default 3 check (rate_limit_per_minute between 1 and 60),
  ai_confidence_threshold numeric not null default 0.7 check (ai_confidence_threshold between 0 and 1),
  medium_risk_threshold integer not null default 40 check (medium_risk_threshold between 1 and 99),
  high_risk_threshold integer not null default 70 check (high_risk_threshold between 2 and 100),
  updated_at timestamptz not null default now()
);
grant select, update on public.settings to authenticated;
grant all on public.settings to service_role;
alter table public.settings enable row level security;
create policy "Admins read settings" on public.settings for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
create policy "Admins update settings" on public.settings for update to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
insert into public.settings (id) values (true);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  type text not null check (type in ('brute_force', 'prompt_injection')),
  source text not null,
  source_label text,
  account text,
  session_id text,
  risk_score integer not null check (risk_score between 0 and 100),
  risk_level text not null check (risk_level in ('low', 'medium', 'high')),
  status text not null check (status in ('logged', 'mitigated', 'pending_approval', 'rejected', 'undone')),
  detected_by text not null check (detected_by in ('rules', 'ai', 'rules+ai')),
  reasoning text not null default '',
  evidence jsonb not null default '{}'::jsonb,
  response_ms integer
);
create index incidents_created_at_idx on public.incidents (created_at desc);
create index incidents_source_idx on public.incidents (source, created_at desc);
create index incidents_session_idx on public.incidents (session_id, created_at desc);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('login', 'chat')),
  source text not null,
  source_label text,
  lat double precision,
  lon double precision,
  account text,
  session_id text,
  content text,
  outcome text not null check (outcome in ('allowed', 'failed', 'blocked', 'rate_limited', 'prompt_blocked')),
  simulated boolean not null default false,
  rules_flag boolean not null default false,
  ai_flag boolean,
  final_flag boolean not null default false,
  matched_rules text[] not null default '{}',
  ai_label text,
  ai_confidence numeric,
  ai_reason text,
  rules_ms integer,
  total_ms integer,
  incident_id uuid references public.incidents(id) on delete set null
);
create index events_created_at_idx on public.events (created_at desc);
create index events_source_idx on public.events (kind, source, created_at desc);
create index events_account_idx on public.events (kind, account, created_at desc);
create index events_incident_idx on public.events (incident_id);

-- Ground truth for simulated traffic. Kept apart from events so detection code never selects it.
create table public.event_labels (
  event_id uuid primary key references public.events(id) on delete cascade,
  truth text not null check (truth in ('attack', 'benign'))
);

create table public.actions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  action public.guard_action not null,
  status text not null check (status in ('executed', 'pending_approval', 'rejected', 'undone')),
  automatic boolean not null default true,
  decided_by text not null default 'agent',
  reason text not null default '',
  executed_at timestamptz,
  undone_at timestamptz
);
create index actions_incident_idx on public.actions (incident_id);

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  action_id uuid not null references public.actions(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  kind public.guard_action not null check (kind in ('rate_limit', 'temporary_block', 'lock_session')),
  target_type text not null check (target_type in ('source', 'account', 'session')),
  target text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index blocks_target_idx on public.blocks (target_type, target, expires_at desc);
create index blocks_action_idx on public.blocks (action_id);
create index blocks_incident_idx on public.blocks (incident_id);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  action_id uuid not null unique references public.actions(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz
);
create index approvals_incident_idx on public.approvals (incident_id);
create index approvals_status_idx on public.approvals (status, created_at desc);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor text not null,
  event text not null,
  incident_id uuid,
  action_id uuid,
  details jsonb not null default '{}'::jsonb
);
create index audit_log_created_at_idx on public.audit_log (created_at desc);
create index audit_log_incident_idx on public.audit_log (incident_id);

grant select, insert, update, delete on public.incidents, public.events, public.event_labels,
  public.actions, public.blocks, public.approvals to authenticated;
grant select, insert on public.audit_log to authenticated;
grant all on public.incidents, public.events, public.event_labels, public.actions, public.blocks,
  public.approvals, public.audit_log to service_role;

alter table public.incidents enable row level security;
alter table public.events enable row level security;
alter table public.event_labels enable row level security;
alter table public.actions enable row level security;
alter table public.blocks enable row level security;
alter table public.approvals enable row level security;
alter table public.audit_log enable row level security;

create policy "Admins manage incidents" on public.incidents for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage events" on public.events for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage event labels" on public.event_labels for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage actions" on public.actions for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage blocks" on public.blocks for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage approvals" on public.approvals for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins read audit log" on public.audit_log for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
create policy "Admins append audit log" on public.audit_log for insert to authenticated
  with check (public.has_role(auth.uid(), 'admin'));

alter publication supabase_realtime add table public.events;
alter publication supabase_realtime add table public.incidents;
alter publication supabase_realtime add table public.approvals;
