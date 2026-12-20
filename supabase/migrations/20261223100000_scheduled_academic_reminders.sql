begin;

-- Supabase-hosted Postgres supports pg_cron for database-native scheduled work.
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.generate_academic_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  run_at timestamptz := pg_catalog.now();
begin
  with enabled_users as (
    select
      preferences.user_id,
      preferences.lead_time_minutes,
      preferences.quiet_hours_start,
      preferences.quiet_hours_end,
      user_preferences.timezone_id,
      (pg_catalog.timezone(user_preferences.timezone_id, run_at))::time as local_time
    from public.academic_reminder_preferences as preferences
    join public.user_preferences
      on user_preferences.user_id = preferences.user_id
    where preferences.enabled = true
  ),
  eligible_users as (
    select *
    from enabled_users
    where quiet_hours_start is null
      or not (
        case
          when quiet_hours_start < quiet_hours_end
            then local_time >= quiet_hours_start and local_time < quiet_hours_end
          else local_time >= quiet_hours_start or local_time < quiet_hours_end
        end
      )
  ),
  assignment_deadlines as (
    select
      assignments.user_id,
      assignments.id,
      assignments.title,
      assignments.due_at,
      assignments.due_on,
      assignments.due_timezone_id,
      case
        when assignments.due_at is not null then assignments.due_at
        else ((assignments.due_on + 1)::timestamp at time zone assignments.due_timezone_id) - interval '1 second'
      end as due_instant,
      coalesce(assignments.due_at::text, assignments.due_on::text) as due_identity
    from public.assignments as assignments
    where (assignments.due_at is not null or assignments.due_on is not null)
      and assignments.status not in ('submitted', 'graded', 'cancelled')
  ),
  candidates as (
    select
      deadlines.user_id,
      case when deadlines.due_instant < run_at then 'overdue' else 'deadline' end as category,
      case when deadlines.due_instant < run_at then 'urgent' else 'attention' end as severity,
      case when deadlines.due_instant < run_at
        then 'Assignment overdue: ' || deadlines.title
        else 'Upcoming deadline: ' || deadlines.title
      end as title,
      case
        when deadlines.due_instant < run_at
          then 'This assignment deadline has passed.'
        when deadlines.due_on is not null
          then 'Due ' || pg_catalog.to_char(deadlines.due_on, 'FMMon DD, YYYY') || '.'
        else 'Due ' || pg_catalog.to_char(
          pg_catalog.timezone(deadlines.due_timezone_id, deadlines.due_instant),
          'FMMon DD, YYYY at FMHH12:MI AM'
        ) || '.'
      end as body,
      'assignment:' || deadlines.id::text || ':' || deadlines.due_identity || ':' ||
        case when deadlines.due_instant < run_at then 'overdue' else 'upcoming' end as source_key,
      'Review assignment'::text as action_label,
      '/assignments'::text as action_path
    from assignment_deadlines as deadlines
    join eligible_users as users on users.user_id = deadlines.user_id
    where deadlines.due_instant < run_at
       or deadlines.due_instant between run_at
         and run_at + pg_catalog.make_interval(mins => users.lead_time_minutes)

    union all

    select
      follow_ups.user_id,
      'follow_up'::text as category,
      case when follow_ups.due_at < run_at then 'urgent' else 'attention' end as severity,
      case when follow_ups.due_at < run_at
        then 'Follow-up overdue: ' || follow_ups.title
        else 'Follow-up due soon: ' || follow_ups.title
      end as title,
      case when follow_ups.due_at < run_at
        then 'This follow-up is past its due date.'
        else 'Due ' || pg_catalog.to_char(
          pg_catalog.timezone(users.timezone_id, follow_ups.due_at),
          'FMMon DD, YYYY at FMHH12:MI AM'
        ) || '.'
      end as body,
      'follow_up:' || follow_ups.id::text || ':' || follow_ups.due_at::text || ':' ||
        case when follow_ups.due_at < run_at then 'overdue' else 'upcoming' end as source_key,
      'Review follow-up'::text as action_label,
      '/follow-ups'::text as action_path
    from public.academic_follow_ups as follow_ups
    join eligible_users as users on users.user_id = follow_ups.user_id
    where follow_ups.status = 'open'
      and follow_ups.due_at is not null
      and (
        follow_ups.due_at < run_at
        or follow_ups.due_at between run_at
          and run_at + pg_catalog.make_interval(mins => users.lead_time_minutes)
      )
  )
  insert into public.academic_notifications (
    user_id, category, severity, title, body, source_key, action_label, action_path
  )
  select
    candidates.user_id,
    candidates.category,
    candidates.severity,
    candidates.title,
    candidates.body,
    candidates.source_key,
    candidates.action_label,
    candidates.action_path
  from candidates
  on conflict (user_id, source_key) do nothing;
end;
$$;

revoke all on function public.generate_academic_reminders() from public, anon, authenticated;
grant execute on function public.generate_academic_reminders() to postgres;

-- Five-minute cadence gives near-real-time reminders without frequent polling.
select cron.schedule(
  'leon-academic-reminders',
  '*/5 * * * *',
  'select public.generate_academic_reminders();'
);

commit;
