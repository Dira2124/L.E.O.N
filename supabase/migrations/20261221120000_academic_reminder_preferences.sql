begin;

create table public.academic_reminder_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  lead_time_minutes integer not null default 1440,
  quiet_hours_start time,
  quiet_hours_end time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_reminder_preferences_lead_time_check
    check (lead_time_minutes in (60, 360, 1440, 2880, 10080)),
  constraint academic_reminder_preferences_quiet_hours_check
    check ((quiet_hours_start is null) = (quiet_hours_end is null))
);

create trigger academic_reminder_preferences_set_updated_at
  before update on public.academic_reminder_preferences
  for each row execute function public.set_updated_at();

alter table public.academic_reminder_preferences enable row level security;

create policy academic_reminder_preferences_owner_access
  on public.academic_reminder_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.academic_reminder_preferences from public, anon;
grant select, insert, update, delete on public.academic_reminder_preferences to authenticated;

commit;
