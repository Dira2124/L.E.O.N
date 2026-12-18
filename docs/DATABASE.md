# LEON database foundation

The initial schema is prepared in
[`supabase/migrations/20261217160000_initial_database_foundation.sql`](../supabase/migrations/20261217160000_initial_database_foundation.sql).
It has not been applied to the Supabase project.

## Tables and relationships

- `profiles` is created automatically for each Supabase Auth user.
- `academic_terms` own dated term records; `courses` may belong to a term.
- `assignments` are the authoritative academic records and may link to a course
  and calendar category.
- `tasks` may link to a course and/or assignment. `task_dependencies` links
  tasks while enforcing a shared owner.
- `calendar_categories` stores per-user categories, colors, and visibility.
- `calendar_events` stores timed or all-day commitments, event type,
  timezone, recurrence rule, and source/actor metadata.
- `calendar_event_exceptions` stores occurrence-specific overrides and
  cancellations, keyed by the original timed instant or all-day date. The
  database checks the parent series and timed/all-day key shape; application
  logic must verify that the occurrence belongs to the event's recurrence
  rule.
- `calendar_event_tasks` links scheduled events to tasks.
- `user_preferences` stores timezone, default view, week start, and extensible
  JSON settings; defaults are created alongside each profile.
- `calendar_items` is a read-only, security-invoker view that combines native
  events with assignment deadline projections. A deadline is never copied into
  an editable calendar event; change the assignment record to change its
  calendar representation.

All user-owned records reference `auth.users`. Composite owner foreign keys
prevent relationships across users. RLS is enabled on all eleven tables, with
policies only for the `authenticated` role and `auth.uid()` ownership checks.
Anonymous and public table/view privileges are revoked. No policies grant
public access.

The event actor/source fields leave room for academic connectors, external
integrations, and LEON AI. Detailed audit history and AI permission grants
should be introduced in a later migration alongside their application flows.

## Apply later

After review and explicit approval, run this from the repository root with the
Supabase CLI installed and authenticated:

```powershell
supabase db push --project-ref ripidkozbyiwajdxhgpm
```

This command was not run while preparing the migration.
