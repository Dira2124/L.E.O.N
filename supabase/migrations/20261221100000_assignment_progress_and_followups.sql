begin;

create table public.assignment_checklist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  assignment_id uuid not null,
  title text not null,
  notes text,
  due_on date,
  position integer not null default 0,
  is_completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignment_checklist_items_owner_id_id_key unique (user_id, id),
  constraint assignment_checklist_items_assignment_owner_fkey
    foreign key (user_id, assignment_id)
    references public.assignments(user_id, id) on delete cascade,
  constraint assignment_checklist_items_title_check check (length(btrim(title)) > 0),
  constraint assignment_checklist_items_position_check check (position >= 0),
  constraint assignment_checklist_items_completion_check
    check ((is_completed and completed_at is not null) or (not is_completed and completed_at is null))
);

create index assignment_checklist_items_assignment_idx
  on public.assignment_checklist_items(user_id, assignment_id, position, created_at);

create table public.academic_follow_ups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  assignment_id uuid,
  task_id uuid,
  title text not null,
  notes text,
  due_at timestamptz,
  status text not null default 'open',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_follow_ups_owner_id_id_key unique (user_id, id),
  constraint academic_follow_ups_assignment_owner_fkey
    foreign key (user_id, assignment_id)
    references public.assignments(user_id, id) on delete cascade,
  constraint academic_follow_ups_task_owner_fkey
    foreign key (user_id, task_id)
    references public.tasks(user_id, id) on delete cascade,
  constraint academic_follow_ups_target_check check ((assignment_id is not null) <> (task_id is not null)),
  constraint academic_follow_ups_title_check check (length(btrim(title)) > 0),
  constraint academic_follow_ups_status_check check (status in ('open', 'completed', 'dismissed')),
  constraint academic_follow_ups_completion_check
    check ((status = 'completed' and completed_at is not null) or (status <> 'completed' and completed_at is null))
);

create index academic_follow_ups_user_due_idx
  on public.academic_follow_ups(user_id, due_at) where status = 'open';
create index academic_follow_ups_assignment_idx
  on public.academic_follow_ups(user_id, assignment_id) where assignment_id is not null;
create index academic_follow_ups_task_idx
  on public.academic_follow_ups(user_id, task_id) where task_id is not null;

create trigger assignment_checklist_items_set_updated_at
  before update on public.assignment_checklist_items
  for each row execute function public.set_updated_at();
create trigger academic_follow_ups_set_updated_at
  before update on public.academic_follow_ups
  for each row execute function public.set_updated_at();

alter table public.assignment_checklist_items enable row level security;
alter table public.academic_follow_ups enable row level security;

create policy assignment_checklist_items_owner_access on public.assignment_checklist_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy academic_follow_ups_owner_access on public.academic_follow_ups
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- RLS controls row ownership; authenticated users also need table privileges to access the tables.
revoke all on public.assignment_checklist_items, public.academic_follow_ups from public, anon;
grant select, insert, update, delete on public.assignment_checklist_items, public.academic_follow_ups to authenticated;

commit;
