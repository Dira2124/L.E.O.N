begin;

create table public.academic_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  severity text not null default 'info',
  title text not null,
  body text not null default '',
  source_key text not null,
  action_label text,
  action_path text,
  read_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint academic_notifications_category_check
    check (category in ('deadline', 'overdue', 'follow_up', 'system')),
  constraint academic_notifications_severity_check
    check (severity in ('info', 'attention', 'urgent')),
  constraint academic_notifications_title_check
    check (length(btrim(title)) between 1 and 240),
  constraint academic_notifications_body_check
    check (length(body) <= 2000),
  constraint academic_notifications_source_key_check
    check (length(btrim(source_key)) between 1 and 300),
  constraint academic_notifications_owner_source_unique unique (user_id, source_key)
);

create index academic_notifications_inbox_idx
  on public.academic_notifications(user_id, created_at desc)
  where dismissed_at is null;

create index academic_notifications_unread_idx
  on public.academic_notifications(user_id, created_at desc)
  where read_at is null and dismissed_at is null;

alter table public.academic_notifications enable row level security;

create policy academic_notifications_owner_access
  on public.academic_notifications
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.academic_notifications from public, anon;
grant select, insert, update, delete on public.academic_notifications to authenticated;

commit;
