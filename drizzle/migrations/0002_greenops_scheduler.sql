create type public.pipeline_job_type as enum ('hotfix', 'nightly_build', 'test_suite');
create type public.pipeline_job_urgency as enum ('normal', 'urgent');
create type public.pipeline_job_status as enum ('queued', 'running', 'completed');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  job_type public.pipeline_job_type not null,
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  energy_kwh numeric(10,3) not null check (energy_kwh > 0 and energy_kwh <= 100000),
  deadline timestamptz not null,
  urgency public.pipeline_job_urgency not null default 'normal',
  status public.pipeline_job_status not null default 'queued',
  created_by uuid,
  created_at timestamptz not null default now()
);
create index jobs_status_idx on public.jobs (status);
create index jobs_created_at_idx on public.jobs (created_at desc);

create table public.carbon_forecasts (
  slot_start timestamptz primary key,
  slot_end timestamptz not null,
  intensity integer not null check (intensity >= 0),
  intensity_index text,
  fetched_at timestamptz not null default now()
);

create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs(id) on delete cascade,
  decision text not null check (decision in ('immediate_urgent', 'low_carbon_window', 'immediate_best', 'no_window_fits', 'no_forecast')),
  reason text not null,
  planned_start timestamptz not null,
  planned_end timestamptz not null,
  planned_intensity numeric(8,2),
  baseline_intensity numeric(8,2),
  planned_co2_g numeric(14,2),
  baseline_co2_g numeric(14,2),
  saved_co2_g numeric(14,2),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index job_runs_planned_start_idx on public.job_runs (planned_start);
create index job_runs_open_idx on public.job_runs (started_at) where finished_at is null;

grant select, insert, update, delete on public.jobs, public.carbon_forecasts, public.job_runs to authenticated;
grant all on public.jobs, public.carbon_forecasts, public.job_runs to service_role;

alter table public.jobs enable row level security;
alter table public.carbon_forecasts enable row level security;
alter table public.job_runs enable row level security;

create policy "Admins manage pipeline jobs" on public.jobs for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage carbon forecasts" on public.carbon_forecasts for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins manage job runs" on public.job_runs for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));