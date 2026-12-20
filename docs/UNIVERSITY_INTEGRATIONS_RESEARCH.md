# University integration research: Waterloo LEARN and Crowdmark

Research snapshot: 2026-12-20

## Executive decision

Do not implement browser-password scraping, session-cookie reuse, undocumented student endpoints, or a guessed OAuth flow for either service. Build only against institution-approved APIs and documented user-authorized flows.

The first supported integration target should be Waterloo LEARN (D2L Brightspace), subject to University of Waterloo approval and registered application credentials. Crowdmark should initially be treated as a course/assessment destination linked from LEARN, not as an independently authenticated student API integration.

## Waterloo LEARN

- Waterloo identifies LEARN as its Brightspace-based learning management system and centrally licensed/managed service.
- Waterloo's integration guidance says third-party tools are reviewed through its privacy and security processes. General LEARN integration questions go to learnhelp@uwaterloo.ca.
- D2L distinguishes LTI from REST: LTI is a standardized launch/context mechanism; REST exposes LMS objects such as courses, memberships, content, assessments, grades and announcements.
- LEON's use case (read a student's own courses, assignment deadlines and relevant course work) is a REST data-access use case, not merely an LTI launch.
- A production REST integration requires an institution-registered/approved application, an agreed OAuth/API authorization flow, explicit scopes/permissions and a supported API base URL. Do not assume a student can self-register a client or that a generic D2L tenant's app-registration flow is enabled at Waterloo.
- Required discovery with Waterloo IST/LEARN support: approved student-authorized OAuth flow, developer application registration, supported Brightspace API version/base URL, scopes/endpoints permitted for student accounts, rate limits, and privacy/security review requirements.

Official references:
- Waterloo LEARN service and integration guidance: https://uwaterloo.ca/educational-technology-hub/catalogs/centrally-supported-tools/learn
- Waterloo LEARN privacy and third-party tool data-sharing guidance: https://uwaterloo.atlassian.net/wiki/spaces/ISTKB/pages/44088164615/LEARN+Privacy+information+and+other+tools
- D2L explanation of LTI vs REST: https://docs.blackboard.com/docs/blackboard/rest-apis/getting-started/lti-or-rest

## Crowdmark

- Crowdmark documents two Brightspace integration models: historical API-based course integration and newer LTI 1.3 integration.
- In the documented LTI workflow, an instructor adds a Crowdmark module/link to the LMS course. The first launch connects the course; course roster/team synchronization is initiated within Crowdmark by instructors. This is not a general-purpose student OAuth API for LEON.
- Crowdmark states that assessments may not automatically appear in the LMS. Students access assessments through Crowdmark or an instructor-provided LMS link. Students may see assignments/grades only after instructors distribute an assessment or return graded work.
- Crowdmark says historical API integrations were provided to institutions and that authorized instructors can access score data through an API; its published material directs API experimentation requests to support. This does not establish that a student-facing third-party app can obtain an API key or read an individual student's submissions/grades.
- Therefore, do not scrape Crowdmark pages or use undocumented endpoints. First request written confirmation from Crowdmark about an approved student-authorized API, supported endpoints, token model, scopes and terms. If unavailable, provide safe course/assessment links and user-directed navigation only.

Official references:
- Crowdmark Brightspace integration models and student access: https://www.crowdmark.com/help/how-does-crowdmark-work-with-brightspace/
- Crowdmark API vs LTI 1.3: https://www.crowdmark.com/help/api-vs-lti-1-3/
- Crowdmark student access to assignments and grades: https://www.crowdmark.com/help/accessing-assignments-and-grades/
- Crowdmark API access information for authorized instructors: https://www.crowdmark.com/blog/productivity-flexibility-and-insight-from-crowdmark/

## Proposed LEON integration sequence

1. Obtain Waterloo approval and the supported student OAuth/API registration details.
2. Implement LEARN OAuth authorization-code flow on the backend with state/PKCE as required by the approved provider flow; keep client secrets and refresh tokens server-side, encrypt tokens at rest, and never request or store a WatIAM password.
3. Start with least-privilege, read-only endpoints for the signed-in student's courses and assignments/deadlines. Do not import classmates' identities, rosters, private discussion content or grades unless separately approved and necessary.
4. Normalize source records into LEON with stable (user_id, source_system, source_identifier) identity, source timestamps, last-seen metadata and explicit update behavior. Never overwrite student-created records.
5. Add preview/approval before first import; show changed fields before updates; disconnect must revoke/delete stored credentials and provide a clear policy for already-imported copies.
6. Investigate Crowdmark API access independently. Until written access is confirmed, support safe link-out from a LEARN course and avoid representing it as synced.
7. Add connector contract tests, ownership tests, token-refresh/revocation tests, duplicate/update tests and audit logging before enabling production sync.

## Current status and blockers

- No Waterloo LEARN API client credentials or approval details are present in this repository.
- No Crowdmark student API credentials or documented student OAuth/API contract are present.
- No connector credentials are requested or stored by this research step.
- The current Google Calendar integration is separate and must not be reused as an LMS authorization model.


## Revised LEARN direction: student-authorized browser companion

Research update: 2026-12-20

WATnow's public repository (https://github.com/EricJujianZou/watnow) demonstrates a different technical approach from a separately registered institutional OAuth client. Its Chrome/Firefox extension reads Brightspace REST endpoints from the student's already-authenticated browser session, using same-origin requests and read-only GET methods. Its implementation includes course enrollment discovery, the content due-items feed, tool-specific fallback readers, periodic refresh, and local browser storage. Its README describes Waterloo LEARN support and optional Crowdmark student-session reads.

This is useful implementation evidence, not proof of Waterloo endorsement or a guarantee that every endpoint is supported for every student account. LEON will use the pattern as a reference, independently implement its own connector, and validate every endpoint against the student's own live session. LEON will not copy WATnow source code.

### First prototype committed

A minimal Chrome Manifest V3 companion now lives in `integrations/learn-companion/`. It:

- Runs only on `https://learn.uwaterloo.ca/*`.
- Uses the student's existing signed-in browser tab and same-origin GET requests.
- Reads Brightspace API versions, the current user's display name, active course enrollments, and the cross-course due-items feed.
- Exports a versioned `leon.learn-export.v1` JSON file locally after an explicit user action.
- Does not read passwords or cookies, upload data, or write to LEARN.

This is an initial data-acquisition prototype only. It does not yet import into Supabase, perform background synchronization, implement tool-specific fallback readers, or verify all response/pagination shapes against the user's live account. The export may contain private academic information and must remain under the student's control.

### Revised implementation sequence

1. Verify the prototype against the user's live Waterloo LEARN session and refine API response handling using sanitized observations only.
2. Build a LEON import preview for `leon.learn-export.v1`; show course matches, new assignments, duplicates, and changed deadlines before any database write.
3. Persist stable source identities for courses and assignments and make repeat imports idempotent without overwriting student-created records.
4. Add source change detection, explicit update approval, and disconnect/removal semantics.
5. Add Brightspace tool-specific readers only where the student's own API responses confirm they are necessary and accessible.
6. Evaluate a more seamless companion-to-LEON authenticated transfer only after the local export/import workflow is safe and proven.

The previous institutional API/OAuth registration route remains an alternative that may be pursued if Waterloo provides an approved application model. It is no longer treated as a prerequisite for the initial student-controlled prototype.
