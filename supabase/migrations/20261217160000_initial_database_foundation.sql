begin;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_terms_owner_id_id_key unique (user_id, id),
  constraint academic_terms_date_range_check
    check (starts_on is null or ends_on is null or ends_on >= starts_on),
  constraint academic_terms_name_check check (length(btrim(name)) > 0)
);

create index academic_terms_user_dates_idx
  on public.academic_terms (user_id, starts_on, ends_on);

create table public.calendar_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  color text not null default '#75d9ce',
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_categories_owner_id_id_key unique (user_id, id),
  constraint calendar_categories_name_key unique (user_id, name),
  constraint calendar_categories_name_check check (length(btrim(name)) > 0),
  constraint calendar_categories_color_check check (color ~ '^#[0-9A-Fa-f]{6}$')
);

create index calendar_categories_user_idx
  on public.calendar_categories (user_id);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  academic_term_id uuid,
  course_code text,
  title text not null,
  section text,
  instructor text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint courses_owner_id_id_key unique (user_id, id),
  constraint courses_term_owner_fkey
    foreign key (user_id, academic_term_id)
    references public.academic_terms (user_id, id)
    on delete restrict,
  constraint courses_title_check check (length(btrim(title)) > 0)
);

create unique index courses_term_code_key
  on public.courses (user_id, academic_term_id, course_code)
  where course_code is not null;
create index courses_user_term_idx
  on public.courses (user_id, academic_term_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid,
  category_id uuid,
  title text not null,
  description text,
  due_at timestamptz,
  due_on date,
  due_timezone_id text not null default 'UTC',
  status text not null default 'not_started',
  source_kind text not null default 'student',
  source_system text,
  source_identifier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignments_owner_id_id_key unique (user_id, id),
  constraint assignments_course_owner_fkey
    foreign key (user_id, course_id)
    references public.courses (user_id, id)
    on delete restrict,
  constraint assignments_category_owner_fkey
    foreign key (user_id, category_id)
    references public.calendar_categories (user_id, id)
    on delete restrict,
  constraint assignments_title_check check (length(btrim(title)) > 0),
  constraint assignments_due_representation_check
    check (due_at is null or due_on is null),
  constraint assignments_due_timezone_check
    check (length(btrim(due_timezone_id)) > 0),
  constraint assignments_status_check
    check (status in ('not_started', 'in_progress', 'submitted', 'graded', 'cancelled')),
  constraint assignments_source_kind_check
    check (source_kind in ('student', 'academic_connector', 'external_integration', 'leon_ai')),
  constraint assignments_source_identity_check
    check ((source_system is null) = (source_identifier is null))
);

create unique index assignments_source_identity_key
  on public.assignments (user_id, source_system, source_identifier)
  where source_system is not null;
create index assignments_user_course_idx
  on public.assignments (user_id, course_id);
create index assignments_user_due_at_idx
  on public.assignments (user_id, due_at)
  where due_at is not null;
create index assignments_user_due_on_idx
  on public.assignments (user_id, due_on)
  where due_on is not null;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid,
  assignment_id uuid,
  title text not null,
  description text,
  status text not null default 'open',
  priority text not null default 'normal',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_owner_id_id_key unique (user_id, id),
  constraint tasks_course_owner_fkey
    foreign key (user_id, course_id)
    references public.courses (user_id, id)
    on delete restrict,
  constraint tasks_assignment_owner_fkey
    foreign key (user_id, assignment_id)
    references public.assignments (user_id, id)
    on delete restrict,
  constraint tasks_title_check check (length(btrim(title)) > 0),
  constraint tasks_status_check
    check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  constraint tasks_priority_check
    check (priority in ('low', 'normal', 'high'))
);

create index tasks_user_status_idx on public.tasks (user_id, status);
create index tasks_user_course_idx on public.tasks (user_id, course_id);
create index tasks_user_assignment_idx on public.tasks (user_id, assignment_id);

create table public.task_dependencies (
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid not null,
  depends_on_task_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id, depends_on_task_id),
  constraint task_dependencies_task_owner_fkey
    foreign key (user_id, task_id)
    references public.tasks (user_id, id)
    on delete cascade,
  constraint task_dependencies_dependency_owner_fkey
    foreign key (user_id, depends_on_task_id)
    references public.tasks (user_id, id)
    on delete cascade,
  constraint task_dependencies_no_self_check check (task_id <> depends_on_task_id)
);

create index task_dependencies_dependency_idx
  on public.task_dependencies (user_id, depends_on_task_id);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid,
  category_id uuid,
  title text not null,
  description text,
  event_type text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  start_date date,
  end_date_exclusive date,
  timezone_id text not null default 'UTC',
  recurrence_rule text,
  source_kind text not null default 'student',
  source_system text,
  source_identifier text,
  created_by_kind text not null default 'student',
  last_modified_by_kind text not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_owner_id_id_key unique (user_id, id),
  constraint calendar_events_course_owner_fkey
    foreign key (user_id, course_id)
    references public.courses (user_id, id)
    on delete restrict,
  constraint calendar_events_category_owner_fkey
    foreign key (user_id, category_id)
    references public.calendar_categories (user_id, id)
    on delete restrict,
  constraint calendar_events_title_check check (length(btrim(title)) > 0),
  constraint calendar_events_event_type_check
    check (event_type in ('fixed_commitment', 'deadline', 'flexible_session', 'optional_commitment')),
  constraint calendar_events_no_stored_deadline_check check (event_type <> 'deadline'),
  constraint calendar_events_time_representation_check
    check (
      (
        starts_at is not null
        and ends_at is not null
        and starts_at < ends_at
        and start_date is null
        and end_date_exclusive is null
      )
      or
      (
        starts_at is null
        and ends_at is null
        and start_date is not null
        and end_date_exclusive is not null
        and start_date < end_date_exclusive
      )
    ),
  constraint calendar_events_timezone_check check (length(btrim(timezone_id)) > 0),
  constraint calendar_events_source_kind_check
    check (source_kind in ('student', 'external_integration', 'academic_connector', 'leon_ai')),
  constraint calendar_events_actor_kinds_check
    check (
      created_by_kind in ('student', 'external_integration', 'academic_connector', 'leon_ai')
      and last_modified_by_kind in ('student', 'external_integration', 'academic_connector', 'leon_ai')
    ),
  constraint calendar_events_source_identity_check
    check ((source_system is null) = (source_identifier is null))
);

create unique index calendar_events_source_identity_key
  on public.calendar_events (user_id, source_system, source_identifier)
  where source_system is not null;
create index calendar_events_user_timed_range_idx
  on public.calendar_events (user_id, starts_at, ends_at)
  where starts_at is not null;
create index calendar_events_user_all_day_range_idx
  on public.calendar_events (user_id, start_date, end_date_exclusive)
  where start_date is not null;
create index calendar_events_user_category_idx
  on public.calendar_events (user_id, category_id);
create index calendar_events_user_course_idx
  on public.calendar_events (user_id, course_id);

create table public.calendar_event_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  calendar_event_id uuid not null,
  occurrence_starts_at timestamptz,
  occurrence_start_date date,
  is_cancelled boolean not null default false,
  override_title text,
  override_description text,
  override_starts_at timestamptz,
  override_ends_at timestamptz,
  override_start_date date,
  override_end_date_exclusive date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_event_exceptions_owner_id_id_key unique (user_id, id),
  constraint calendar_event_exceptions_event_owner_fkey
    foreign key (user_id, calendar_event_id)
    references public.calendar_events (user_id, id)
    on delete cascade,
  constraint calendar_event_exceptions_occurrence_identity_check
    check ((occurrence_starts_at is not null) <> (occurrence_start_date is not null)),
  constraint calendar_event_exceptions_override_time_check
    check (
      (
        override_starts_at is null
        and override_ends_at is null
        and override_start_date is null
        and override_end_date_exclusive is null
      )
      or
      (
        override_starts_at is not null
        and override_ends_at is not null
        and override_starts_at < override_ends_at
        and override_start_date is null
        and override_end_date_exclusive is null
      )
      or
      (
        override_starts_at is null
        and override_ends_at is null
        and override_start_date is not null
        and override_end_date_exclusive is not null
        and override_start_date < override_end_date_exclusive
      )
    ),
  constraint calendar_event_exceptions_cancelled_override_check
    check (
      not is_cancelled
      or (
        override_title is null
        and override_description is null
        and override_starts_at is null
        and override_ends_at is null
        and override_start_date is null
        and override_end_date_exclusive is null
      )
    ),
  constraint calendar_event_exceptions_non_cancelled_override_check
    check (
      is_cancelled
      or override_title is not null
      or override_description is not null
      or override_starts_at is not null
      or override_ends_at is not null
      or override_start_date is not null
      or override_end_date_exclusive is not null
    ),
  constraint calendar_event_exceptions_override_title_check
    check (override_title is null or length(btrim(override_title)) > 0)
);

create unique index calendar_event_exceptions_timed_occurrence_key
  on public.calendar_event_exceptions (user_id, calendar_event_id, occurrence_starts_at)
  where occurrence_starts_at is not null;
create unique index calendar_event_exceptions_all_day_occurrence_key
  on public.calendar_event_exceptions (user_id, calendar_event_id, occurrence_start_date)
  where occurrence_start_date is not null;
create index calendar_event_exceptions_event_idx
  on public.calendar_event_exceptions (user_id, calendar_event_id);

create table public.calendar_event_tasks (
  user_id uuid not null references auth.users (id) on delete cascade,
  calendar_event_id uuid not null,
  task_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, calendar_event_id, task_id),
  constraint calendar_event_tasks_event_owner_fkey
    foreign key (user_id, calendar_event_id)
    references public.calendar_events (user_id, id)
    on delete cascade,
  constraint calendar_event_tasks_task_owner_fkey
    foreign key (user_id, task_id)
    references public.tasks (user_id, id)
    on delete cascade
);

create index calendar_event_tasks_task_idx
  on public.calendar_event_tasks (user_id, task_id);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  timezone_id text not null default 'UTC',
  default_calendar_view text not null default 'week',
  week_starts_on smallint not null default 0,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_preferences_timezone_check check (length(btrim(timezone_id)) > 0),
  constraint user_preferences_view_check
    check (default_calendar_view in ('month', 'week', 'day')),
  constraint user_preferences_week_start_check
    check (week_starts_on between 0 and 6),
  constraint user_preferences_settings_object_check
    check (jsonb_typeof(settings) = 'object')
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger academic_terms_set_updated_at
  before update on public.academic_terms
  for each row execute function public.set_updated_at();
create trigger courses_set_updated_at
  before update on public.courses
  for each row execute function public.set_updated_at();
create trigger assignments_set_updated_at
  before update on public.assignments
  for each row execute function public.set_updated_at();
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();
create trigger calendar_categories_set_updated_at
  before update on public.calendar_categories
  for each row execute function public.set_updated_at();
create trigger calendar_events_set_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();
create trigger calendar_event_exceptions_set_updated_at
  before update on public.calendar_event_exceptions
  for each row execute function public.set_updated_at();
create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

create or replace function public.validate_calendar_event_exception()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent_recurrence_rule text;
  parent_starts_at timestamptz;
  parent_start_date date;
begin
  select events.recurrence_rule, events.starts_at, events.start_date
    into parent_recurrence_rule, parent_starts_at, parent_start_date
    from public.calendar_events as events
    where events.id = new.calendar_event_id
      and events.user_id = new.user_id;

  if not found then
    raise exception 'Calendar event exception must reference an event owned by the same user';
  end if;

  if parent_recurrence_rule is null or length(btrim(parent_recurrence_rule)) = 0 then
    raise exception 'Calendar event exceptions require a recurring event';
  end if;

  if (parent_starts_at is not null) <> (new.occurrence_starts_at is not null) then
    raise exception 'Timed event exceptions must identify a timed occurrence';
  end if;

  if (parent_start_date is not null) <> (new.occurrence_start_date is not null) then
    raise exception 'All-day event exceptions must identify an all-day occurrence';
  end if;

  return new;
end;
$$;

create trigger calendar_event_exceptions_validate
  before insert or update on public.calendar_event_exceptions
  for each row execute function public.validate_calendar_event_exception();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, display_name)
select
  users.id,
  nullif(btrim(users.raw_user_meta_data ->> 'full_name'), '')
from auth.users as users
on conflict (id) do nothing;

insert into public.user_preferences (user_id)
select profiles.id
from public.profiles
on conflict (user_id) do nothing;

alter table public.profiles enable row level security;
alter table public.academic_terms enable row level security;
alter table public.courses enable row level security;
alter table public.assignments enable row level security;
alter table public.tasks enable row level security;
alter table public.task_dependencies enable row level security;
alter table public.calendar_categories enable row level security;
alter table public.calendar_events enable row level security;
alter table public.calendar_event_exceptions enable row level security;
alter table public.calendar_event_tasks enable row level security;
alter table public.user_preferences enable row level security;

create policy profiles_owner_access on public.profiles
  for all to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy academic_terms_owner_access on public.academic_terms
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy courses_owner_access on public.courses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy assignments_owner_access on public.assignments
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy tasks_owner_access on public.tasks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy task_dependencies_owner_access on public.task_dependencies
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy calendar_categories_owner_access on public.calendar_categories
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy calendar_events_owner_access on public.calendar_events
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy calendar_event_exceptions_owner_access on public.calendar_event_exceptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy calendar_event_tasks_owner_access on public.calendar_event_tasks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy user_preferences_owner_access on public.user_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create view public.calendar_items
with (security_invoker = true)
as
select
  events.id,
  'event'::text as item_kind,
  events.user_id,
  events.title,
  events.description,
  events.event_type,
  events.category_id,
  events.course_id,
  null::uuid as assignment_id,
  events.starts_at,
  events.ends_at,
  events.start_date,
  events.end_date_exclusive,
  events.timezone_id,
  events.recurrence_rule,
  events.source_kind,
  events.source_system,
  events.source_identifier,
  events.created_at,
  events.updated_at
from public.calendar_events as events
union all
select
  assignments.id,
  'assignment_deadline'::text as item_kind,
  assignments.user_id,
  assignments.title,
  assignments.description,
  'deadline'::text as event_type,
  assignments.category_id,
  assignments.course_id,
  assignments.id as assignment_id,
  assignments.due_at as starts_at,
  null::timestamptz as ends_at,
  assignments.due_on as start_date,
  case
    when assignments.due_on is not null then assignments.due_on + 1
    else null::date
  end as end_date_exclusive,
  assignments.due_timezone_id as timezone_id,
  null::text as recurrence_rule,
  assignments.source_kind,
  assignments.source_system,
  assignments.source_identifier,
  assignments.created_at,
  assignments.updated_at
from public.assignments
where assignments.due_at is not null or assignments.due_on is not null;

revoke all on public.profiles, public.academic_terms, public.courses,
  public.assignments, public.tasks, public.task_dependencies,
  public.calendar_categories, public.calendar_events, public.calendar_event_exceptions,
  public.calendar_event_tasks, public.user_preferences
from public, anon;
grant select, insert, update, delete on public.profiles, public.academic_terms,
  public.courses, public.assignments, public.tasks, public.task_dependencies,
  public.calendar_categories, public.calendar_events, public.calendar_event_exceptions,
  public.calendar_event_tasks, public.user_preferences
to authenticated;

revoke all on public.calendar_items from public, anon;
grant select on public.calendar_items to authenticated;

grant execute on function public.set_updated_at() to authenticated;

commit;
