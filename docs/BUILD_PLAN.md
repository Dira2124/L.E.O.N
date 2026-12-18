# LEON Build Plan

## Milestone 1 — Foundation
- [x] Establish frontend and backend project structure
- [x] Create initial dashboard shell
- [x] Create placeholder sections for tasks, calendar, courses and assistant
- [x] Create FastAPI health endpoint
- [ ] Install dependencies and run locally
- [ ] Confirm design direction and refine dashboard

## Milestone 2 — Data foundation
- Supabase project and environment configuration
- Authentication and user profiles
- Initial relational schema
- Row-level security policies

## Milestone 3 — Academic organization
- [x] Courses: create, edit, list and delete (with relationship safeguards)
- [x] Assignments: create, edit, list and delete, with timed or all-day deadlines
- [x] Tasks: create, edit, complete/reopen, list and delete
- [x] Native calendar: create/edit/delete personal events and display assignment deadlines
- [ ] Apply and verify the initial Supabase schema migration
- [ ] Replace the Overview preview task data with live Supabase data
- [ ] Connect academic records to LEON's authenticated context retrieval

## Milestone 4 — LEON Intelligence
- Provider abstraction
- Backend orchestration
- Context retrieval
- Permission-checked tool calling
- Evaluation scenarios

## Milestone 5 — Proactivity
- Background monitoring
- Deadline-change detection
- Notifications
- Permission-configurable actions

## Milestone 6 — Integrations
- Calendar integrations
- Waterloo LEARN connector research and implementation
- Crowdmark connector research and implementation
- LEON Connect browser extension


## Current academic-data milestone notes

The academic pages use the existing owner-scoped Supabase tables and rely on
Row Level Security for account isolation. The calendar reads the
`calendar_items` view so assignment deadlines appear alongside personal
calendar events; deadline projections are read-only in the calendar and are
edited from the Assignments tab.

**Deployment prerequisite:** the initial migration is still unapplied. Review
`docs/DATABASE.md` and apply the migration to the intended Supabase project
before expecting the new screens to work. Do not put service-role credentials
in the frontend. This milestone does not include Google, Apple, or Outlook
calendar-provider authorization or synchronization.
