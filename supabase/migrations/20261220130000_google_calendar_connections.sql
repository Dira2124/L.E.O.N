begin;

create table public.google_calendar_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  encrypted_token text not null,
  updated_at timestamptz not null default now()
);

alter table public.google_calendar_connections enable row level security;

-- OAuth credentials are accessed only by the LEON backend using the service role.
-- No browser role receives direct access to token material.
revoke all on public.google_calendar_connections from anon, authenticated;

commit;
