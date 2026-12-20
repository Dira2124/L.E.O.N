begin;

-- RLS enforces per-user ownership; table privileges allow authenticated clients to use the tables.
revoke all on public.assignment_checklist_items, public.academic_follow_ups from public, anon;
grant select, insert, update, delete on public.assignment_checklist_items, public.academic_follow_ups to authenticated;

commit;
