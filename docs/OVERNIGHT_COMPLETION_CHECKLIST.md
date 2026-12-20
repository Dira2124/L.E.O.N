# LEON Overnight Completion Checklist

Working branch: `feature/celestial-academic-workspace`

This is the active delivery checklist for closing the larger gaps in the LEON AI Architecture Specification. Status reflects code currently present in this branch, not unverified production readiness.

## A. Academic progress management
- [x] Courses, assignments, tasks, due dates, task status and priority.
- [x] Assignment-to-task links and task dependencies in the database.
- [x] Assignment progress panel with a checklist (subtask-style items).
- [x] Checklist item status, due dates, ordering and completion timestamps.
- [x] Automatic assignment progress percentage derived from checklist completion.
- [x] Follow-up records linked to assignments, with due dates and completion state.
- [x] Cross-assignment follow-up queue with open, completed, dismissed and reopen actions (manually verified).
- [x] Per-user reminder preferences for enablement, lead time and quiet hours (saving and loading manually verified; scheduled delivery is tracked in Section C).

## B. Planning and scheduling intelligence
- [x] Deterministic workload and urgency scoring.
- [x] Available-time calculation from calendar commitments.
- [x] Conflict-aware study-session recommendations.
- [x] Explainable plan generation and user approval before calendar writes (approved sessions remain visible until their scheduled end; add action disappears after approval).
- [ ] Plan refresh when deadlines, workload or availability change (Supabase Realtime subscriptions and refresh-on-focus/visibility implemented; awaiting manual verification).

## C. Proactive intelligence
- [ ] Scheduled background checks for upcoming deadlines, overdue assignments and due/overdue follow-ups (database function and five-minute Supabase Cron job committed; awaiting migration application and live verification).
- [x] Notification-level deduplication enforced by a unique per-user source key; deadline changes generate a new reminder identity when the due value changes.
- [x] In-app notification inbox with unread/read/dismiss states.
- [ ] Configurable reminder lead times and quiet hours (preference persistence verified; scheduled generator now enforces both, awaiting live verification).
- [ ] Permission gates for every consequential action (confirmation guards now cover destructive deletes, course cascades, imported-source removal, Google disconnect and sync, calendar event edits, and AI study-session approval; full action audit and manual verification remain).

## D. University integrations
- [x] Google Calendar connection/import foundation.
- [x] Manual ICS calendar import.
- [ ] Verify Google OAuth configuration and full sync lifecycle (code-level permission cleanup and regression tests are in place; live credential/refresh/sync checks require the configured environment; deployed callback URL verification is intentionally deferred until final deployment).
- [—] Waterloo LEARN connector deferred: do not build or block LEON on this integration.
- [—] Crowdmark connector deferred: do not build or block LEON on this integration.
- [x] University LMS integrations excluded from the current release scope; revisit only if an approved, low-friction student-authorized route becomes available.

## E. Intelligence reliability and model independence
- [x] Gemini provider and conversational academic context.
- [x] Gemini chat and conversational academic context remain the only AI provider in the current release; alternative providers and failover are deferred.
- [x] Calendar category domains and assignment assessment types added through a versioned migration; bounded academic context now exposes record and classification IDs to Gemini.
- [ ] Structured tool/action permissions and confirmation flow (classification schema and Gemini context vocabulary added; typed proposal contract, UI approval and execution still pending).
- [ ] Evaluation scenarios for academic answers, planning, deadlines and unsafe/ambiguous requests.
- [ ] Regression tests for context retrieval, ownership and tool authorization.

## F. Voice and accessibility
- [x] Browser voice dictation into editable chat input.
- [x] Browser speech synthesis for assistant responses.
- [ ] Validate speech quality across supported browsers and devices.
- [ ] Replace browser-dependent dictation with optional local speech recognition if feasible.
- [ ] Validate accessible keyboard and screen-reader flows.

## G. Release readiness
- [ ] Frontend production build and TypeScript checks pass.
- [ ] Backend automated tests pass.
- [ ] Database migrations reviewed and applied in the target Supabase project.
- [ ] End-to-end smoke tests for auth, academic CRUD, chat, calendar and integrations.
- [ ] Environment variables, CORS, OAuth redirect URLs and secrets reviewed.
- [ ] Backup, error handling, logging and deployment instructions verified.

## Delivery rules
1. Prioritize the smallest complete vertical slice that gives a student a usable outcome.
2. Keep database changes in versioned Supabase migrations and enforce user ownership with RLS.
3. Never let an AI-generated plan silently create, change or delete consequential records.
4. Prefer deterministic calculations for dates, progress, workload and permissions; use Gemini for language and explanations.
5. Do not mark an item complete until implementation is committed and the relevant checks or manual verification are recorded.
6. If a feature depends on credentials, external approval or infrastructure outside this repository, mark it blocked rather than pretending it is complete.

## Current release posture
The academic workspace, calendar foundation and Gemini chat exist. The largest remaining delivery risks are the assignment progress workflow, actual planning logic, scheduled proactive checks, university LMS connectors, automated test coverage and deployment verification.
