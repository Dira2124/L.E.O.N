alter table public.tasks add column due_on date;
create index tasks_user_due_on_idx on public.tasks (user_id, due_on) where due_on is not null;
